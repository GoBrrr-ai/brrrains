// src/plugins/debug.js — the debug bridge.
//
// Pushes query.snapshot() to the sanctuary relay (`POST /api/debug/snapshot`)
// about once a second while the game renders, and reads back a tiny config
// object in the response — that round-trip is the command channel dbg.mjs
// uses ("send me brains for seq 7 on the next push").
//
// On by default: a 1Hz localhost POST is noise. Opt out per-load with ?dbg=0
// or persistently with localStorage['brrrains.debug']='0'.
// The service it provides is also the in-console API: brrrains.get('debug').

import { snapshot, detail, eventsOf } from '../debug/query.js';

const PUSH_MS = 900;

export const debugBridge = {
  id: 'debug',
  version: '1.0.0',
  requires: ['time', 'world'],
  setup(ctx) {
    const k = ctx.kernel;

    let enabled = true;
    try {
      const q = new URLSearchParams(location.search).get('dbg');
      const ls = localStorage.getItem('brrrains.debug') ?? localStorage.getItem('emojai.debug'); // ?? legacy
      if (q === '0' || (!q && ls === '0')) enabled = false;
    } catch { /* non-browser? then nothing to push to anyway */ }

    // the relay's knobs, mirrored — the POST response is authoritative
    const cfg = { brains: false, ids: null, events: 12 };
    let last = -1e9;
    let inFlight = false;
    // the r25 backoff: a relay-less (static) serve answered 501 at 1Hz —
    // a console error a second, forever. failures double the cadence to a
    // 30s cap; the first success snaps back to PUSH_MS. the bridge stays
    // live (dbg.mjs reattach is instant) and the console goes quiet.
    let pushEvery = PUSH_MS;
    let failRun = 0;

    async function push() {
      const wantBrains = cfg.brains ? (cfg.ids?.length ? cfg.ids : null) : null;
      const body = JSON.stringify(snapshot(k, { events: cfg.events, brains: wantBrains }));
      try {
        const r = await fetch('/api/debug/snapshot', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json().catch(() => null);
        if (j?.cfg) Object.assign(cfg, j.cfg);
        pushEvery = PUSH_MS; failRun = 0; // healthy relay: full rate (r25)
      } catch {
        pushEvery = Math.min(30_000, PUSH_MS * 2 ** ++failRun); // 0.9->1.8->..30s (r25)
      }
    }

    ctx.every('frame', () => {
      if (!enabled || inFlight) return;
      const now = performance.now();
      if (now - last < pushEvery) return;
      last = now; inFlight = true;
      push().catch(() => {}).finally(() => { inFlight = false; }); // relay down ≠ sim down
    });

    ctx.provide({
      snapshot: (opts = {}) => snapshot(k, opts),
      creature: (ref) => detail(k, ref),
      events: (opts = {}) => eventsOf(k, opts),
      get cfg() { return { ...cfg }; },
      /** One-shot manual push (tests, console poking). */
      push: () => push(),
    });
  },
};
