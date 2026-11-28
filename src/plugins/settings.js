// src/plugins/settings.js — typed settings with localStorage persistence.
// Any plugin can declare a setting (ctx.addSetting) and read it here; the UI
// renders a control panel from the registry automatically.

const KEY = 'brrrains.settings.v2';
export const SETTINGS_KEY = KEY; // the single source of the key (audit: it was hardcoded in main.js AND headless.js too)

/** Pre-boot storage write — the ?tiny/?seed path. Goes through the key's
 * owner, not raw localStorage from the composition root. replace=true mirrors
 * ?tiny's fresh-lab wipe; the default merges like ?seed. Clamps/echoes are
 * moot before any listener exists. */
export function prewrite(over, replace = false) {
  let cur = {};
  if (!replace) { try { cur = JSON.parse(globalThis.localStorage?.getItem(SETTINGS_KEY) ?? '{}'); } catch { /* fresh */ } }
  globalThis.localStorage?.setItem(SETTINGS_KEY, JSON.stringify({ ...cur, ...over }));
}

export const settingsPlugin = {
  id: 'settings',
  version: '1.0.0',
  setup(ctx) {
    let saved = {};
    try { saved = JSON.parse((globalThis.localStorage?.getItem(KEY) ?? globalThis.localStorage?.getItem('emojai.settings.v2')) ?? '{}'); } catch { /* fresh */ } // ?? legacy: pre-rebrand settings survive

    const values = new Map();    // id -> value
    const specs = new Map();     // id -> spec (from registry)
    const subs = new Set();

    const api = {
      get(id) {
        if (values.has(id)) return values.get(id);
        const spec = ctx.kernel.registry('settings').get(id);
        const v = saved[id] ?? spec?.default;
        if (v !== undefined) values.set(id, v); // r10o: never cache a miss —
        // a get-before-declare used to pin undefined forever (audit B12)
        return v;
      },
      set(id, v) {
        const spec = ctx.kernel.registry('settings').get(id);
        if (spec?.type === 'range') v = Math.min(spec.max, Math.max(spec.min, +v));
        values.set(id, v);
        _persist();
        ctx.emit('settings:changed', { id, value: v });
        subs.forEach((f) => f(id, v));
      },
      onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
      spec(id) { return ctx.kernel.registry('settings').get(id) ?? null; },
      all() { return [...ctx.kernel.registry('settings').values()].map((s) => ({ ...s, value: api.get(s.id) })); },
      reset() {
        // cr2 P2-12: the FACTORY truth, loudly. reset() used to clear the live
        // map only — `saved` (the boot snapshot) re-served mid-session dials as
        // pseudo-defaults, and the '*' event matched no rebuild filter (the
        // world kept painting pre-reset while the seed value lied). now: every
        // registered id walks the front door — real clamps, real persists, the
        // per-key cascade the listeners already understand; stale ids (removed
        // plugins) drop silently with the LS wipe.
        values.clear();
        globalThis.localStorage?.removeItem(KEY);
        saved = {}; // the boot snapshot too — factory means factory
        for (const spec of ctx.kernel.registry('settings').values()) {
          if (spec.default === undefined) continue;
          this.set(spec.id, spec.default);
        }
        ctx.emit('settings:changed', { id: '*' }); // the pane-level ping (ui rerenders; legacy listeners no-op gracefully)
      },
    };

    const _persist = () => {
      const obj = Object.fromEntries(values);
      try { globalThis.localStorage?.setItem(KEY, JSON.stringify(obj)); } catch { /* private mode */ }
    };

    // also expose settings declared later by other plugins
    ctx.provide(api);
    ctx.log('info', 'settings ready (persisted)', 'settings');
  },
};
