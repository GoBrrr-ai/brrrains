// src/plugins/persistence.js — the run survives the tab. Autosaves the whole
// living state (creatures w/ brains, plants, species tree, counters, tick) to
// localStorage on an interval and on page hide; resumes on boot unless erased.
// The RESET lives in menu › settings › run, next to the autosave knobs — persistence
// is a setting like any other, not chrome.

import { complexity, N_OUT, blendRows, serialize as brainShape } from '../core/neural.js';
import { simRandom } from '../core/util.js'; // r10dr

const KEY = 'brrrains.run.v3'; // v3 schema + carry/items/trees (counts drift; see wiki features.md)
export const HIST_KEY = 'brrrains.runhist.v1'; // the run-history key's single source (CR M5)
export const RUN_KEY = KEY; // the single source — ?tiny erases it (audit: main.js hardcoded the string)
const hasLS = typeof localStorage !== 'undefined';
const hasDOM = typeof document !== 'undefined';

/** 4-decimal numbers — Float32 junk digits ("0.30000001192092896") were most
 * of the save's bulk; ~1e4 precision is far below mutation noise (r5). */
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const r4arr = (a) => Array.from(a ?? [], r4);

/** Numbers, numeric arrays and typed arrays only — brains are the bulk. */
/** Int8-quantized base64 for the big weight views: ~1.33 chars/float vs ~7
 * for 4-decimal arrays — the difference between a quota throw and a fit at
 * 1k+ creatures. Fixed ±4 range ⇒ err ≤0.016, far under mutation noise. */
const Q8 = 'q8:';
const B64 = 'b64:';
const b64of = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64enc = (view) => Q8 + b64of((() => {
  const f = view, out = new Int8Array(f.length);
    for (let i = 0; i < f.length; i++) out[i] = Math.round((Math.min(4, Math.max(-4, f[i])) + 4) / 8 * 255) - 128;
  return new Uint8Array(out.buffer);
})());
const q8dec = (str) => {
  const bin = atob(str.slice(Q8.length));
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const q = new Int8Array(u8.buffer);
  const out = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) out[i] = (q[i] + 128) / 255 * 8 - 4;
  return out;
};
const b64decF32 = (str) => { // legacy b64 Float32 (one release)
  const bin = atob(str.slice(B64.length));
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Float32Array(u8.buffer);
};
export const serBrain = (b) => {
  if (!b) return null;
  // v4 (r10): the layered shape — h + per-matrix b64. Legacy flat brains are
  // produced by nothing anymore; hydrateBrain still READS them.
  if (b.W) {
    // S2 r10v: ONE shape-owner — core serialize names the fields; this is
    // just its transport encoding (±4 b64). a brain field added there
    // flows here without a second hand-list.
    const sh = brainShape(b);
    return {
      h: sh.h, obs: b.obs, mem: b.mem, v: 4,
      W: sh.W.map((w) => b64enc(Float32Array.from(w))),
      B: sh.B.map((x) => b64enc(Float32Array.from(x))),
      memW: b64enc(Float32Array.from(sh.memW)),
      etaR: sh.etaR ? b64enc(Float32Array.from(sh.etaR)) : undefined,
      state: r4arr(sh.state ?? []),
    };
  }
  const o = {};
  for (const k in b) {
    const v = b[k];
    if (typeof v === 'number') o[k] = v;
    else if (ArrayBuffer.isView(v)) o[k] = v.length >= 16 ? b64enc(v) : r4arr(v);
    else if (Array.isArray(v) && v.every((n) => typeof n === 'number')) o[k] = v;
  }
  return o;
};
/** ±4-quantized Int8 view helper — retained for tools; serBrain uses b64enc. */
export const hydrateBrain = (src, dst) => {
  if (!src || !dst) return false;
  let touched = 0;
  // shape-aware 2D min-copy: row/col min — ANY shape mismatch lands ALIGNED
  // instead of stride-scrambling. Legacy flat (w1/w2/w3 + h1/h2) maps:
  // w1→W[0], w2→W[1], w3→LAST (the output head), whatever the new depth. (r10)
  const copy2D = (d, dR, dC, s, sR, sC) => {
    const R = Math.min(dR, sR), C2 = Math.min(dC, sC);
    for (let r = 0; r < R; r++) for (let c = 0; c < C2; c++) d[r * dC + c] = s[r * sC + c];
    return R > 0 && C2 > 0 ? 1 : 0;
  };
  const asT = (v) => typeof v === 'string' ? (v.startsWith(Q8) ? q8dec(v) : v.startsWith(B64) ? b64decF32(v) : null)
    : ArrayBuffer.isView(v) ? v
    : Array.isArray(v) && v.every((x) => typeof x === 'number') ? Float32Array.from(v) // S2 r10v: core-serialize shape hydrates too
    : null;
  const dIn = dst.obs + dst.mem;
  if (Array.isArray(src.W)) {
    // v4 layered
    const sW = src.W.map(asT).filter(Boolean);
    const sH = (src.h ?? []).map((n) => n | 0);
    const sIn = (src.obs ?? dst.obs) + (src.mem ?? dst.mem);
    const sWidths = [sIn, ...sH];
    dst.W.forEach((W, k) => {
      const t = sW[k];
      if (!t) return;
      const dOut = k < dst.h.length ? dst.h[k] : N_OUT;
      const sOut = k < sH.length ? sH[k] : k === sH.length ? N_OUT : 0; // src last = output head
      touched += copy2D(W, dOut, k === 0 ? dIn : dst.h[k - 1], t, sOut, sWidths[k] ?? sIn);
    });
    const sB = (src.B ?? []).map(asT).filter(Boolean);
    dst.B.forEach((B, k) => { const t = sB[k]; if (t) { const n = Math.min(B.length, t.length); for (let i = 0; i < n; i++) B[i] = t[i]; touched++; } });
    const mw = asT(src.memW);
    if (mw && ArrayBuffer.isView(dst.memW)) { const n = Math.min(dst.memW.length, mw.length); for (let i = 0; i < n; i++) dst.memW[i] = mw[i]; touched++; }
    if (Array.isArray(src.state) && ArrayBuffer.isView(dst.state)) { const n = Math.min(dst.state.length, src.state.length); for (let i = 0; i < n; i++) dst.state[i] = src.state[i]; touched++; }
    { const er = asT(src.etaR); if (er && ArrayBuffer.isView(dst.etaR)) { const n = Math.min(dst.etaR.length, er.length); for (let i = 0; i < n; i++) dst.etaR[i] = er[i]; touched++; } } // r10m
    return touched > 0;
    }
  // ── legacy flat ────────────────────────────────────────────────────────────
  const sH1 = src.h1 ?? dst.h1, sH2e = Math.max(1, src.h2 ?? 0);
  const sMem = src.mem ?? dst.mem, sIn = (src.obs ?? dst.obs) + sMem;
  const legacyW = [asT(src.w1), asT(src.w2), asT(src.w3)];
  const lastK = dst.W.length - 1;
  dst.W.forEach((W, k) => {
    let t = null, sRows = 0, sCols = 0;
    if (k === 0 && legacyW[0]) { t = legacyW[0]; sRows = sH1; sCols = sIn; }
    else if (k === 1 && legacyW[1] && sH2e > 0 && dst.h.length > 1) { t = legacyW[1]; sRows = sH2e; sCols = sH1; }
    else if (k === lastK && legacyW[2]) { t = legacyW[2]; sRows = N_OUT; sCols = Math.max(1, sH2e > 0 ? sH2e : sH1); }
    else if (legacyW[2] && k === lastK) { /* covered */ }
    if (!t) return;
    touched += copy2D(W, k < dst.h.length ? dst.h[k] : N_OUT, k === 0 ? dIn : dst.h[k - 1], t, sRows, sCols);
  });
  // legacy biases: b1/b2/b3 → same slots
  const legacyB = [src.b1, src.b2, src.b3].map((x) => Array.isArray(x) ? Float32Array.from(x) : x && x.buffer ? x : null);
  dst.B.forEach((B, k) => {
    let t = null;
    if (k === 0) t = legacyB[0];
    else if (k === 1 && dst.h.length > 1) t = legacyB[1];
    else if (k === dst.B.length - 1) t = legacyB[2];
    if (!t) return;
    const n = Math.min(B.length, t.length);
    for (let i = 0; i < n; i++) B[i] = t[i];
    touched++;
  });
  const mw = asT(src.memW);
  if (mw && ArrayBuffer.isView(dst.memW)) { const n = Math.min(dst.memW.length, mw.length); for (let i = 0; i < n; i++) dst.memW[i] = mw[i]; touched++; }
  for (const k in src) {
    if (['w1', 'w2', 'w3', 'b1', 'b2', 'b3', 'memW', 'h1', 'h2', 'h3', 'obs', 'mem', 'state'].includes(k)) continue;
    const v = src[k];
    if (typeof v === 'number' && typeof dst[k] === 'number') { dst[k] = v; touched++; }
  }
  if (Array.isArray(src.state) && ArrayBuffer.isView(dst.state)) { const n = Math.min(dst.state.length, src.state.length); for (let i = 0; i < n; i++) dst.state[i] = src.state[i]; touched++; }
  return touched > 0;
};

const CREATURE_FIELDS = [
  'x', 'y', 'heading', 'vel', 'energy', 'age', 'generation', 'sex', 'kills', 'children',
  'meals', 'dist', 'mateCool', 'attackCool', 'bornTick', 'name', 'publishedId', 'nurtured',
];

export const persistencePlugin = {
  id: 'persistence',
  version: '1.0.0',
  requires: ['settings', 'time', 'world', 'creature', 'ecology'],
  setup(ctx) {
    const S = ctx.deps.settings;
    const time = ctx.deps.time;
    const world = ctx.deps.world;
    const creatureApi = ctx.deps.creature;
    const eco = ctx.deps.ecology;

    // the rename's leftovers: the emojai-era keys squat ~5MB of quota (the
    // 2026-11 audit's save QuotaExceeded — a 2.9MB legacy run blocks even
    // its own copy). Shed the orphans; keep only a history worth adopting.
    // The legacy run's fallback-read window is past — weeks stale.
    if (hasLS) {
      try { localStorage.removeItem('emojai.run.v2'); } catch { /* private */ }
      try { localStorage.removeItem('emojai.run.v3'); } catch { /* */ }
      try {
        const h = localStorage.getItem('emojai.runhist.v1');
        if (h) {
          if (!localStorage.getItem(HIST_KEY)) localStorage.setItem(HIST_KEY, h);
          localStorage.removeItem('emojai.runhist.v1');
        }
      } catch { /* history is a nicety */ }
    }

    for (const spec of [
      // dev mode (r9, user): the DEFAULT is a laboratory — no autosave, no
      // resume, genesis every launch. Turn it off to keep a persistent world;
      // the knobs below then behave classically.
      { id: 'run.devmode', label: 'Dev mode — fresh world every launch', hint: 'on: no autosave, no resume — every boot is genesis. off: the persistence knobs below apply', type: 'bool', default: true, tab: 'run' },
      { id: 'persistence.enabled', label: 'Autosave the run (dev mode off)', type: 'bool', default: false, tab: 'run' },
      { id: 'persistence.resume', label: 'Resume on launch (dev mode off)', type: 'bool', default: true, tab: 'run' },
      { id: 'persistence.every', label: 'Autosave every (seconds)', type: 'range', min: 5, max: 120, step: 5, default: 60, tab: 'run' },
      { id: 'persistence.saveNow', type: 'action', action: 'saveNow', label: '⬇ save now', tab: 'run' },
      { id: 'persistence.reset', type: 'action', action: 'reset', label: '⟲ erase & reseed world', tab: 'run' },
    ]) ctx.addSetting(spec);

    let lastSave = 0;
    let restored = false;
    let resetting = false;
    let warned = 0;
    const stats = { saves: 0, lastTick: -1, lastAt: 0, bytes: 0 };
    const devMode = () => S.get('run.devmode') ?? true; // the master lab switch (r9)

    // -- snapshot ---------------------------------------------------------------
    const snapshot = () => {
      const creaturesArr = [...world.all('creature')];
      return ({
      v: 3, at: Date.now(), tick: time.tick,
      nextId: Math.max(0, ...world.entities.map((e) => Number(String(e.id).slice(1)) || 0)) + 1,
      species: (() => {
        // extinct species accumulate forever — prune the tail, keep the recent
        // 60 for pedigree coloring (the 900KB species blob was quota poison, r5)
        const alive = eco.species.filter((s) => !s.extinct);
        const dead = eco.species.filter((s) => s.extinct).slice(-60);
        return [...alive, ...dead].map((s) => ({ ...s, prototype: r4arr(s.prototype ?? []) }));
      })(),
      counters: eco.stats,
      creatures: creaturesArr.map((c) => ({
        id: c.id,
        ...Object.fromEntries(CREATURE_FIELDS.map((f) => [f, typeof c[f] === 'number' ? +c[f] : (c[f] ?? null)])),
        mindId: c.mindId === 'human+' ? 'human' : c.mindId,
        speciesId: c.species?.id ?? null,
        parents: c.parents ?? null,
        genes: r4arr(c.genes),
        body: c.body ?? null,
        carry: c.carry ?? null,
        brain: serBrain(c.brain),
      })),
      plants: [...world.all('plant')].map((p) => ({ x: p.x, y: p.y, energy: p.energy, maxEnergy: p.maxEnergy })),
      trees: [...world.all('tree')].map((t) => [t.x, t.y, t.stage ?? 0, +(t.growth ?? 0).toFixed(1), t.fruit ?? 0, +(t.fruitT ?? 0).toFixed(2), t.wob ?? 0, t.cap ?? 0]), // r10h: cap rides; r8g trees carry no stage/growth/fruitT — the serde tolerates its own producer (P1 round-trip find)
      shrubs: [...world.all('shrub')].map((h) => [h.x, h.y, h.fruit ?? 0, h.cap ?? 3]), // r36: the understory rides
      items: [...world.all('item')].map((it) => [it.type, it.x, it.y]),
      terrain: ctx.kernel.get('terrain')?.snapshot?.() ?? null,
      resources: ctx.kernel.get('resources')?.snapshot?.() ?? null,
      // r116-cr2: the unborn and the honors ride — ghost-births and hall
      // resets were the load ring's two silent losses
      // r116-cr2: parents ride POSITIONALLY (the restore mints fresh ids; the
      // pair join is the same positional contract as carry/nurtured)
      pregnancies: (() => {
        const idx = new Map(creaturesArr.map((c, i) => [c.id, i]));
        return (eco.pregnanciesPure?.() ?? []).map((p) => ({
          ...p, motherIdx: idx.get(p.motherId) ?? -1, fatherIdx: idx.get(p.fatherId) ?? -1,
        }));
      })(),
      hall: eco.hallPure?.() ?? null,
    });
    };

    const put = (data) => { localStorage.setItem(KEY, data); return data; };
    const save = (force = false, loud = false) => {
      if (!force && (devMode() || !S.get('persistence.enabled') || !hasLS)) return false; // r35: force — the menu's 💾 writes regardless of dev mode
      // r37: an UNSTARTED world (front door up, clock never run) has neither
      // clock nor life — snapshotting it on pagehide would overwrite a real
      // save with an empty world. Nothing to preserve, nothing written.
      if (time.tick === 0 && !world.count('creature') && !world.count('tree')) return false;
      try {
        let data = JSON.stringify(snapshot());
        try {
          data = put(data);
        } catch (quotaErr) {
          // quota: shed the heavy extras and retry — a slim save beats none (r5).
          // These shed REAL weight: items/plants tail/extinct species.
          const slim = snapshot();
          slim.items = [];
          if (slim.plants?.length > 400) slim.plants = slim.plants.slice(0, 400);
          if (slim.species) slim.species = slim.species.filter((s) => !s.extinct).concat(slim.species.filter((s) => s.extinct).slice(-10));
          data = put(JSON.stringify(slim));
        }
        stats.saves++; stats.lastTick = time.tick; stats.lastAt = Date.now(); stats.bytes = data.length;
        if (loud) ctx.emit('ui:toast', { message: `⬇ run saved — tick ${time.tick}, ${(data.length / 1024) | 0} KB` });
        return true;
      } catch (err) {
        console.error('[persistence] save failed:', err?.name, err?.message, err?.stack?.split('\n')[1] ?? '');
        if (++warned < 3) ctx.emit('ui:toast', { message: `autosave failed: ${String(err.message ?? err).slice(0, 60)}` });
        return false;
      }
    };

    // -- restore ----------------------------------------------------------------
    // cr2 P2-9: the drop speaks. every refusal names its reason — a silent
    // false read identical to no-save-at-left made corrupt/legacy saves
    // indistinguishable from none (the user's 💾 ritual gaslighted).
    const drop = (msg) => ctx.emit('ui:toast', { message: `↺ ${msg}` });
    const restore = () => {
      let data;
      if (!hasLS) { drop('no storage (private mode?) — the world cannot remember'); return false; }
      let raw = null;
      try { raw = localStorage.getItem(KEY) ?? localStorage.getItem('emojai.run.v3'); } catch { /* private */ }
      if (raw) {
        try { data = JSON.parse(raw); } catch { drop('the save is corrupted — unreadable, refusing it'); return false; }
        if (data.v !== 3) { drop(`the save is v${data.v} — this world reads v3, refusing`); return false; }
        if (!Array.isArray(data.creatures)) { drop('the save is malformed — no creature list'); return false; }
        // r116-cr2: ZERO creatures is a legitimate save (the post-extinction
        // autosave) — the old refusal bricked the slot the gameover screen
        // points at. an empty world restores; reimmigration refills it.
      } else if (!data) return false; // plain no-save: the load btn is disabled-gated, so this is a stale-race — the menu's own toast covers it

      // the SoA slots release BEFORE the index clear — otherwise the tick
      // phases iterate the old population as ghosts (error-paths IMP2)
      ctx.kernel.get('creature')?.releaseAll?.();
      world.clear('creature'); world.clear('plant'); world.clear('corpse');
      eco.hydrate?.({ species: data.species ?? [], stats: data.counters ?? null, genealogy: data.genealogy ?? [] });

          const live = new Map(eco.species.map((s) => [s.id, s]));
          let maxId = 0;
          const pairs = []; // [savedRow, freshCreature] — the rejoin is structural, not an id lottery
          for (const s of data.creatures) {
            try {
              const c = creatureApi.spawn({
                genes: s.genes, x: s.x, y: s.y, energy: s.energy,
                mindId: s.mindId, generation: s.generation ?? 1, via: 'restored',
              });
              Object.assign(c, {
                heading: s.heading ?? c.heading, vel: s.vel ?? 0, age: s.age ?? 0,
                sex: s.sex ?? c.sex, kills: s.kills ?? 0, children: s.children ?? 0, meals: s.meals ?? 0,
                dist: s.dist ?? 0, mateCool: s.mateCool ?? 60, attackCool: s.attackCool ?? 0,
                bornTick: s.bornTick ?? 0, name: s.name ?? null, publishedId: s.publishedId ?? null,
                parents: s.parents ?? null,
              });
              const sp = live.get(s.speciesId);
              if (sp) c.species = sp; // else the fa:born classify already matched the hydrated pool
              if (s.brain && c.brain && hydrateBrain(s.brain, c.brain)) {
                c.brainComplexity = complexity(c.brain);
                if (c.mindInstance) c.mindInstance.brain = c.brain; // the mind sees its restored self
              }
              maxId = Math.max(maxId, Number(String(c.id).slice(1)) || 0);
              pairs.push([s, c]);
            } catch { /* a broken row must not kill the load */ }
          }
      world.clear('tree'); world.clear('shrub'); world.clear('item'); // the orchard & goods restore wholesale (CR P0); r36 shrubs ride
      for (const p of data.plants ?? []) {
        world.add({ kind: 'plant', x: p.x, y: p.y, energy: p.energy, maxEnergy: p.maxEnergy ?? 20, r: 2.5, wob: simRandom() * 6.28 /* r10dr */ });
      }
      for (const [x, y, stage, growth, fruit, fruitT, wob, cap] of data.trees ?? []) {
        // r10h: cap/_acc defaulted — a restored orchard had cap undefined
        // (fruit<undefined false) and _acc NaN: saved trees never fruited again
        world.add({ kind: 'tree', x, y, stage, growth, fruit, fruitT, r: 3, wob, plantedBy: 0, born: 0, cap: cap ?? 3 + ((simRandom() * 3) | 0) /* r10dr */, _acc: 0 });
      }
      for (const [type, x, y] of data.items ?? []) {
        world.add({ kind: 'item', type, x, y, r: 2 });
      }
      for (const [x, y, fruit, cap] of data.shrubs ?? []) {
        world.add({ kind: 'shrub', x, y, r: 3.4, fruit: fruit ?? 0, cap: cap ?? 3, born: 0, _acc: 0 }); // r36: the understory rides
      }
      world.setNextId?.(data.nextId ?? maxId + 1);
      // v3: bodies, hands and nurture ride along — paired at spawn, NOT keyed
      // by id: the fresh counter never equals the saved one (world ids interleave
      // plants/corpses/items), so the old byId join fired 0 times in any real
      // world. P1 round-trip find.
      for (const [s, c] of pairs) {
        c.carry = s.carry ?? null;
        c.nurtured = s.nurtured ?? 0;
        if (Array.isArray(s.body)) c.body = s.body;
      }
      ctx.kernel.get('terrain')?.hydrate?.(data.terrain ?? null);
      // re-push the brain flag (the restore's new facades) — the ledger row is
      // the consumer of record since the worker bridge died (r10j; r116-cr3 nit)
      for (const c of world.all('creature')) if (!c.dead && c.mindId === 'neural' && c.brain) ctx.emit('fa:brain', { creature: c });
      ctx.kernel.get('resources')?.hydrate?.(data.resources ?? null);
      time.hydrate?.(data.tick ?? 0);
      // r116-cr2: the unborn ride back — AFTER time.hydrate (due is tick-
      // absolute) and AFTER the spawn (parents rebind by id; the hall's
      // species rebind by name). a missing parent flags gone: the birth
      // sweep miscarries it, the self-heal the death path already owns.
      const byIdx = new Map(pairs.map(([s, c], i) => [i, c])); // positional — the mint-id law
      eco.repregnate?.(data.pregnancies ?? [], byIdx, new Map(eco.species.map((x) => [x.id, x])));
      eco.hydrateHall?.(data.hall ?? null);
      restored = true;
      const nC = data.creatures.length ?? 0;
      ctx.emit('ui:toast', { message: `↺ world resumed — tick ${time.tick}, ${nC} creatures, ${data.plants?.length ?? 0} plants` });
      ctx.log('info', `run restored: tick ${time.tick}, ${nC} creatures`, 'persistence');
      return true;
    };

    // Chunked idle serialize (audit #6): the monolithic stringify measured
    // 177-185ms at 2k — one long task even idle-scheduled. Slice the creatures
    // array into ~ms-budgeted chunks across idle slices, join, then put.
    const saveIdle = async () => {
      if (devMode() || !S.get('persistence.enabled') || !hasLS) return; // same gate as sync path (r9)
      const idleWait = () => new Promise((r) => (globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 16)))(r, { timeout: 200 }));
      try {
        const snap = snapshot();
        const parts = [];
        const creatures = snap.creatures ?? [];
        delete snap.creatures;
        const head = JSON.stringify(snap).replace(/\}$/, ',"creatures":[');
        parts.push(head);
        const CH = 300, budget = 12; // ms of stringify per slice
        for (let i = 0; i < creatures.length; i += CH) {
          const t0 = performance.now();
          const slice = creatures.slice(i, i + CH).map((c) => JSON.stringify(c)).join(',') + (i + CH < creatures.length ? ',' : '');
          parts.push(slice);
          if (performance.now() - t0 > budget && i + CH < creatures.length) await idleWait();
        }
        parts.push(']}');
        const data = put(parts.join(''));
        stats.saves++; stats.lastTick = time.tick; stats.lastAt = Date.now(); stats.bytes = data.length;
      } catch (err) {
        if (++warned < 3) ctx.emit('ui:toast', { message: `autosave failed: ${String(err.message ?? err).slice(0, 60)}` });
        save(true); // fall back to the synchronous path
      }
    };

    // -- wiring -------------------------------------------------------------------
    const idle = (fn) => (globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 600)))(fn, { timeout: 2000 });
    ctx.every('frame', () => {
      if (devMode() || !S.get('persistence.enabled')) return; // dev mode: the lab never writes (r9)
      const every = +S.get('persistence.every') || 60;
      const now = performance.now();
      // idle-scheduled + chunked (audit #6): the save spreads across idle
      // slices instead of one long task; pagehide keeps the sync path.
      if (now - lastSave > every * 1000) { lastSave = now; if (time.tick > 30) idle(() => { void saveIdle(); }); }
    });
    if (hasDOM) {
      // a reset must not be immediately un-done by the unload save (CR on myself)
      ctx.listen(globalThis, 'pagehide', () => { if (!resetting && !devMode()) save(true); });
      ctx.listen(document, 'visibilitychange', () => { if (document.hidden && !resetting && !devMode()) save(true); });
    }

    // -- r49 the epitaph ring ---------------------------------------------------
    // run HISTORIES: ~200-byte summaries, never full snapshots (the r5
    // 900KB quota lesson x12). written at genesis-over-a-lived world and
    // at the last breath (population zero on an eco:extinct). the museum
    // of past runs — read-only; only the latest save restores.
    const HIST_MAX = 12;
    const readHist = () => { try { return JSON.parse(localStorage.getItem(HIST_KEY) ?? localStorage.getItem('emojai.runhist.v1')) ?? []; } catch { return []; } }; // ?? legacy
    const epitaph = (how) => ({
      at: Date.now(), tick: time.tick, how,
      pop: world.count('creature'),
      speciesEver: eco.species?.length ?? 0,
      births: eco.stats?.births ?? 0, deaths: eco.stats?.deaths ?? 0,
      seed: S.get('terrain.seed') || new URLSearchParams(location.search).get('seed') || 0,
    });
    const remember = (how) => {
      if (!hasLS || (time.tick === 0 && !world.count('creature'))) return; // nothing lived, nothing wrote
      try {
        const h = readHist();
        const last = h[0];
        // the ecology re-broadcasts the death per species within one census
        // pass — milliseconds. the SAME-tick rerun (a deterministic seed
        // replayed) is a DIFFERENT life: the window, not the tick, separates
        // the burst from the reboot (the r64 two-deaths regression).
        if (last && last.tick === time.tick && last.how === how && Date.now() - last.at < 5000) return;
        h.unshift({ ...epitaph(how), lived: true });
        localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(0, HIST_MAX)));
      } catch { /* private mode */ }
    };
    // the death certificate rides eco:wiped — the FULL extinction (ecology
    // r-era + cataclysm guard). eco:extinct is per-SPECIES and census-time:
    // the gameover pauses the sim and the census never marks the last
    // species, so the epitaph never wrote (the r60 ?nomenu empty-library).
    // the dedupe keeps a double-emit honest — one epitaph per tick.
    ctx.on('eco:wiped', () => { if (world.count('creature') === 0) remember('extinct'); });

    // resume once everything else has seeded — last plugin to boot wins the world.
    // dev mode (r9): the lab never resumes — every boot is genesis.
    if (!devMode() && S.get('persistence.resume') && !restored) restore();

    const api = {
      saveNow: (force = false) => save(force, true), // r35: force bypasses dev-mode; loud
      reset: () => {
        if (!hasLS) return;
        const doReset = () => { resetting = true; localStorage.removeItem(KEY); ctx.emit('ui:toast', { message: '⟲ saved run erased — reseeding…' }); setTimeout(() => location.reload(), 450); };
        // a saved run is hours of evolution — one misclick on the palette
        // shouldn't clear it. the confirm overlay; nothing saved = nothing
        // to lose (and no ui in headless boots: straight reset).
        let saved = null; try { saved = localStorage.getItem(KEY); } catch { /* private */ }
        const ui = ctx.kernel.get('ui');
        if (!saved || !ui?.overlay) return doReset();
        ui.overlay({
          title: '⟲ erase the saved world?',
          mount: (body, ov) => {
            body.innerHTML = `<div style="padding:18px 22px;color:var(--muted);font:13px/1.5 ui-sans-serif,system-ui">the saved run is erased and the world reseeds on next boot. <b style="color:var(--text)">this cannot be undone.</b></div><div style="display:flex;gap:8px;justify-content:flex-end;padding:0 22px 18px"><button class="mini" data-c="keep">keep it</button><button class="mini" data-c="erase" style="border-color:var(--accent);color:var(--accent)">⟲ erase</button></div>`;
            body.querySelector('[data-c=keep]').onclick = () => ov.close();
            body.querySelector('[data-c=erase]').onclick = () => { ov.close(); doReset(); };
          },
        });
      },
      restoreNow: () => restore(),
      remember, // r49: the menu's genesis-over-life epitaph
      history: readHist,
      get stats() { return { ...stats }; },
    };
    // discoverable reset: the settings action alone hid it (user request, r5)
    ctx.addCommand({ id: 'act.reset', label: 'reset run', icon: '⟲', tip: 'erase the saved world — next boot is genesis', run: () => api.reset() });
    ctx.provide(api);

    ctx.log('info', 'persistence ready — the run survives the tab', 'persistence');
  },
};
