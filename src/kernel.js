// src/kernel.js — the kernel. The ONLY privileged module in the codebase.
//
// Design contract (after DeepSeek's Cordis / "everything is a plugin"):
//  1. No privileged core: the kernel owns exactly four things — the plugin
//     lifecycle, the dependency graph, the event bus + append-only ledger, and
//     capability contexts handed to plugins. Every feature of the src
//     (rendering, species, minds, UI, audio…) lives in a plugin.
//  2. Temporal composability: installing a plugin returns a handle; every
//     registration a plugin makes via its context returns a disposer. Removing
//     a plugin disposes in reverse order — no debris.
//  3. Spatial composability: plugins declare `requires`; the kernel resolves
//     the graph at runtime, and removing a plugin first (transitively) removes
//     its dependents — the graph reshapes instead of dangling.
//  4. Visible = logged: every bus event and log line lands in a bounded
//     append-only ledger, inspectable from the UI.

const LOG_LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

export class Kernel {
  constructor({ ledgerSize = 600 } = {}) {
    this.plugins = new Map();      // id -> record {def, status, disposables[], error?}
    this.services = new Map();     // id -> api object (provided by plugin of same id)
    this.order = [];               // installation order
    this.ledger = [];              // append-only, bounded
    this.ledgerSize = ledgerSize;
    this.listeners = new Map();    // evt -> Set<fn>
    this.status = 'constructed';   // constructed | booting | live
    this.tick = 0;
    this.hooks = new Map();        // phase -> Array<{fn, owner}>  (sorted lazily)
    this.bootQueue = [];
    this.registries = new Map();   // kind -> Map(key -> entry)   (removal-safe)
  }

  /** Domain registries. Plugins aggregate from here; entries auto-clean. */
  registry(kind) {
    if (!this.registries.has(kind)) this.registries.set(kind, new Map());
    return this.registries.get(kind);
  }

  // -- registry ---------------------------------------------------------------
  /** Queue a plugin for installation at the next boot(). */
  use(def) {
    if (!def?.id) throw new Error('plugin manifest missing id');
    if (this.plugins.has(def.id)) throw new Error(`plugin '${def.id}' already registered`);
    this.plugins.set(def.id, { def, status: 'queued', disposables: [] });
    this.bootQueue.push(def.id);
    return this;
  }

  async boot() {
    this.status = 'booting';
    this._emit('kernel:booting', { plugins: [...this.plugins.keys()] });
    while (this.bootQueue.length) {
      const batch = this._readyBatch();
      if (!batch.length) {
        const detail = this.bootQueue
          .map((id) => `${id} (missing: ${this._missingDeps(id).join(', ') || 'cycle?'})`)
          .join('; ');
        throw new Error(`unresolvable plugin requires: ${detail}`);
      }
      for (const id of batch) await this._install(id);
    }
    this.status = 'live';
    this._emit('kernel:ready', {});
    return this;
  }

  /** ids whose requires are all satisfied by installed services. */
  _readyBatch() {
    return this.bootQueue.filter((id) => {
      const rec = this.plugins.get(id);
      return (rec.def.requires ?? []).every((r) => this.services.has(r));
    });
  }

  _missingDeps(id) {
    return (this.plugins.get(id)?.def.requires ?? []).filter((r) => !this.services.has(r));
  }

  async _install(id) {
    const rec = this.plugins.get(id);
    this.bootQueue = this.bootQueue.filter((q) => q !== id);
    const def = rec.def;
    for (const req of def.requires ?? []) {
      if (!this.services.has(req)) throw new Error(`${id} requires '${req}' which is not installed`);
    }
    const ctx = this._context(id, rec);
    rec.ctx = ctx;
    rec.status = 'starting';
    try {
      await def.setup(ctx);
      // every installed plugin is addressable as a service, even an empty one —
      // dependency resolution keys on existence, not richness.
      if (!this.services.has(id)) this.services.set(id, {});
      rec.status = 'live';
      this.order.push(id);
      this._emit('plugin:loaded', { id, version: def.version ?? '0.0.0', order: this.order.length });
    } catch (err) {
      rec.status = 'failed';
      rec.error = err;
      // undo partial registrations (temporal composability, even for failures)
      this._disposeAll(rec);
      console.error(`[kernel] plugin '${id}' failed:`, err);
      this._emit('plugin:failed', { id, error: String(err?.message ?? err) });
    }
  }

  /** Remove a plugin and every transitive dependent, reversing effects. */
  async remove(id) {
    const rec = this.plugins.get(id);
    if (!rec || rec.status !== 'live') return; // idempotent
    const dependents = this._dependentsOf(id);
    for (const dep of dependents) await this.remove(dep); // reshape the graph first
    const rec2 = this.plugins.get(id);
    try { await rec2.def.teardown?.(rec2.ctx); } catch (err) { console.error(err); }
    this._disposeAll(rec);
    rec.status = 'removed';
    this.services.delete(id);
    this._emit('plugin:removed', { id });
    this.log('info', `plugin removed: ${id}`, 'kernel');
  }

  _dependentsOf(id) {
    const direct = [...this.plugins.values()]
      .filter((r) => r.status === 'live' && (r.def.requires ?? []).includes(id))
      .map((r) => r.def.id);
    const all = [];
    for (const d of direct) all.push(d, ...this._dependentsOf(d));
    return [...new Set(all)];
  }

  _disposeAll(rec) {
    while (rec.disposables.length) {
      const d = rec.disposables.pop();
      try { d(); } catch (err) { console.error('[kernel] dispose failed', err); }
    }
    // hooks owned by this plugin
    for (const [phase, list] of this.hooks) {
      this.hooks.set(phase, list.filter((h) => h.owner !== rec.def.id));
    }
  }

  // -- capability context (what plugins are allowed to do) --------------------
  _context(id, rec) {
    const kernel = this;
    const track = (fn) => { rec.disposables.push(fn); return fn; };
    const ctx = {
      id,
      get kernel() { return kernel; },
      deps: new Proxy({}, { get: (_, key) => {
        const svc = kernel.services.get(String(key));
        if (!svc) throw new Error(`plugin ${id}: dependency '${String(key)}' not available`);
        return svc;
      } }),
      dep(name) { return kernel.services.get(name) ?? null; },

      on(evt, fn) {
        const set = kernel.listeners.get(evt) ?? kernel.listeners.set(evt, new Set()).get(evt);
        set._v = (set._v ?? 0) + 1; // bust the emit snapshot cache (audit #4)
        set.add(fn);
        set._v = (set._v ?? 0) + 1; // r10s: bump on ADD too — a remove+add
        // between emits (size unchanged, singly-bumped) served a stale
        // snapshot: disposed listener called, new one silent (audit B14)
        return track(() => { set.delete(fn); set._v = (set._v ?? 0) + 1; });
      },

      /** DOM/event-target listener with the same lifetime guarantees as `on`. */
      listen(target, type, fn, opts) {
        if (!target) return () => {}; // r134: the headless wide-boot passes null canvases — a silent no-op disposable
        target.addEventListener(type, fn, opts);
        return track(() => target.removeEventListener(type, fn, opts));
      },
      emit(evt, payload) { return kernel._emit(evt, payload, id); },

      every(phase, fn) {
        const list = kernel.hooks.get(phase) ?? kernel.hooks.set(phase, []).get(phase);
        const entry = { fn, owner: id, seq: kernel._seq = (kernel._seq ?? 0) + 1 };
        list._v = (list._v ?? 0) + 1; // r10s: same cure for the phase cache
        list.push(entry);
        return track(() => { const i = list.indexOf(entry); if (i >= 0) list.splice(i, 1); list._v = (list._v ?? 0) + 1; });
      },

      /** Expose a service under this plugin's id; deps resolve by id. */
      provide(api) {
        if (kernel.services.has(id)) throw new Error(`service '${id}' already provided`);
        kernel.services.set(id, api);
        return track(() => kernel.services.delete(id));
      },

      log(level, message, data) { return kernel.log(level, message, id, data); },

      // domain capabilities — registered into typed, removal-safe registries.
      // `addX(x)` requires x.id; the disposer unregisters. Consumers read
      // kernel.registry('minds') etc, or listen to registry:* events.
      addMind: (m) => _reg('minds', m),
      addCommand: (c) => _reg('commands', c),
      addPanelTab: (t) => _reg('panelTabs', t),
      addSetting: (s) => _reg('settings', s),
      addStat: (s) => _reg('stats', s),
      addSpeciesKind: (k) => _reg('speciesKinds', k),
    };

    const _reg = (kind, entry) => {
      if (!entry?.id) throw new Error(`plugin ${id}: ${kind} entry missing id`);
      const map = kernel.registry(kind);
      if (map.has(entry.id)) throw new Error(`duplicate ${kind} id '${entry.id}' from ${id}`);
      map.set(entry.id, { ...entry, plugin: id });
      queueMicrotask(() => kernel._emit(`registry:${kind}`, { id: entry.id, plugin: id }));
      return track(() => { map.delete(entry.id); kernel._emit(`registry:${kind}:removed`, { id: entry.id }); });
    };
    return ctx;
  }

  // -- bus + ledger -----------------------------------------------------------
  /** runner/test-grade subscription — no plugin lifetime to track; the
   * returned disposer removes it. The snapshot-bust discipline matches ctx.on
   * (audit #4 / r10s): every membership change bumps _v. */
  on(evt, fn) {
    const set = this.listeners.get(evt) ?? this.listeners.set(evt, new Set()).get(evt);
    set._v = (set._v ?? 0) + 1;
    set.add(fn);
    set._v = (set._v ?? 0) + 1;
    return () => { set.delete(fn); set._v = (set._v ?? 0) + 1; };
  }

  _emit(evt, payload, src = 'kernel') {
    this.ledgerPush({ t: Date.now(), tick: this.tick, src, evt, data: payload });
    const set = this.listeners.get(evt);
    if (set) {
      // size+version-keyed frozen snapshot (audit #4): the old per-emit [...set]
      // spread ran 14-20k/s at population — pure allocation. Rebuild only when
      // the listener set changes (any add/remove bumps `_v`).
      const v = set._v ?? 0;
      let arr = set._arr;
      if (!arr || set._arrV !== v || arr.length !== set.size) arr = set._arr = [...set];
      set._arrV = v;
      for (let i = 0; i < arr.length; i++) {
        try { arr[i](payload, evt); } catch (err) { console.error(`[bus] ${evt}`, err); }
      }
    }
  }

  ledgerPush(entry) {
    this.ledger.push(entry);
    // amortized trim (r2b): the old every-push splice was O(n) at cap —
    // thousands of events/s at 8× made the ledger a top-5 burner
    if (this.ledger.length > this.ledgerSize + (this.ledgerSize >> 2)) {
      this.ledger.splice(0, this.ledger.length - this.ledgerSize);
    }
  }

  log(level, message, src = 'kernel', data) {
    if (LOG_LEVELS[level] >= LOG_LEVELS.warn) console[level === 'warn' ? 'warn' : 'error'](`[${src}] ${message}`);
    this.ledgerPush({ t: Date.now(), tick: this.tick, src, evt: 'log', data: { level, message } });
  }

  /** Run a sim phase. Hooks are FIFO; a throwing hook is skipped, not fatal.
   * The fn list is a parallel flat array cached on the hook array (r2c): the
   * per-call {fn} destructure across a Map of object arrays was 8.7% of cpu —
   * pure dispatch tax at 7 phases × hundreds of ticks/s. */
  runPhase(phase, arg) {
    const list = this.hooks.get(phase);
    const timed = this._phaseCbs?.size > 0; // dev instrument — one truthy-check when idle
    const t0 = timed ? performance.now() : 0;
    if (list) {
      let fns = list._fns;
      if (!fns || list._fnsV !== list._v) { // r10s: version-keyed, not length —
        // a same-length dispose/re-add kept stale fns until length changed
        list._fnsV = list._v ?? 0;
        fns = list._fns = new Array(list.length);
        for (let i = 0; i < list.length; i++) fns[i] = list[i].fn;
      }
      for (let i = 0; i < fns.length; i++) {
        try { const r = fns[i](arg, phase); if (r !== undefined) arg = r; } catch (err) { console.error(`[hook ${phase}]`, err); }
      }
    }
    if (timed) {
      const dt = performance.now() - t0;
      for (const cb of this._phaseCbs) { try { cb(phase, dt); } catch (err) { console.error(`[phase ${phase}]`, err); } }
    }
    return arg;
  }

  /** Dev instrumentation: observe phase timings — cb(phase, ms) after each
   * runPhase, empty phases included. The ?probe plugin subscribes; nothing
   * pays when nobody listens. Returns a disposer. */
  onPhase(cb) {
    (this._phaseCbs ??= new Set()).add(cb);
    return () => this._phaseCbs?.delete(cb);
  }

  get(id) { return this.services.get(id) ?? null; }
  /** Public bus emit — the facade's voice for out-of-plugin callers (chat's
   * /commands; the tests' _emit is the same door unprefixed). cr2 P2-14: its
   * absence made every /spawn die as `K.emit is not a function`. */
  emit(evt, payload) { return this._emit(evt, payload, 'kernel'); }
  listPlugins() { return [...this.plugins.values()].map((r) => ({ id: r.def.id, status: r.status, requires: r.def.requires ?? [], error: r.error?.message })); }
}
