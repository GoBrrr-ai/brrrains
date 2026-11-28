// src/plugins/world.js — continuous toroidal space + spatial index + queries.
// Owns the entity arrays. Data-oriented: entities are plain objects tagged
// with `kind` ('creature' | 'plant' | 'corpse' | 'item' | 'tree' | 'decoy').
// Behavior lives in other plugins; the world only stores, indexes, queries.
//
// r2b broad-phase: the hash-of-arrays is gone. Entities are counting-sorted
// per tick into a flat grid — positions & kinds in typed arrays, so hot
// queries (sense × N × tick) reject on registers and touch the object only
// for survivors. Removal is O(1) swap-remove: death storms no longer splice
// 5000-long arrays.

import { TAU, clamp, wrap, simRandom } from '../core/util.js';

export const worldPlugin = {
  id: 'world',
  version: '2.0.0',
  requires: ['settings'],
  setup(ctx) {
    const S = ctx.deps.settings;
    const w = S.get('world.width'), h = S.get('world.height');
    const CELL = 128;

    const state = {
      width: w, height: h, cell: CELL,
      cols: Math.ceil(w / CELL), rows: Math.ceil(h / CELL),
      entities: [],          // everything alive
      byKind: new Map(),     // kind -> Set
      nextId: 1,
      seqN: 1,               // stable handles for cross-thread sight refs (r5)
      seqMap: new Map(),
    };
    for (const k of ['creature', 'plant', 'corpse', 'item', 'tree']) state.byKind.set(k, new Set());
    let NC = state.cols * state.rows; // r116-cr3: mutable — setDims re-derives

    // -- the grid (rebuilt per tick; no incremental maintenance) --------------
    // r10j: plain arrays — the sim worker bridge is gone; no cross-thread reader
    const ab = (ctor, n) => new ctor(n);
    let cap = 8192;
    let gpx = ab(Float64Array, cap), gpy = ab(Float64Array, cap);
    let gref = new Array(cap), gkind = ab(Uint8Array, cap);
    let eCell = ab(Int32Array, cap); // entity -> cell, pass-1 scratch
    let scatter = ab(Int32Array, NC); // (r116-cr3: ditto)
    let cellOff = ab(Int32Array, NC + 1); // r116-cr3: realloc'd on resize
    const KB = { creature: 1, plant: 2, corpse: 3, item: 4, tree: 5, decoy: 0 };
    const ensureCap = (n) => {
      if (n <= cap) return;
      while (cap < n) cap *= 2;
      const px = ab(Float64Array, cap); px.set(gpx); gpx = px;
      const py = ab(Float64Array, cap); py.set(gpy); gpy = py;
      gref.length = cap;
      const k2 = ab(Uint8Array, cap); k2.set(gkind); gkind = k2;
      const ec = ab(Int32Array, cap); ec.set(eCell); eCell = ec;
    };
    const ensureCells = () => { if (scatter.length < NC) scatter = ab(Int32Array, NC); }; // grow-only belt; setDims reallocs exact

    const clampCx = (x) => { const c = (x / CELL) | 0; return c < 0 ? 0 : c >= state.cols ? state.cols - 1 : c; };
    const clampCy = (y) => { const c = (y / CELL) | 0; return c < 0 ? 0 : c >= state.rows ? state.rows - 1 : c; };

    // -- shared hit buffers for closure-free hot loops (r2b) ----------------
    // eachInto walks the grid into these; the consumer reads hits.* and
    // MUST finish before the next eachInto (single consumer per phase).
    const hits = { e: new Array(2048), d2: new Float64Array(2048), dx: new Float64Array(2048), dy: new Float64Array(2048), n: 0 };
    const EMPTY = new Set(); // r116-cr1 nit: absent kinds shared one empty — all() allocated a Set per miss (~7/frame from the render loops)

    const api = {
      get width() { return state.width; },
      get height() { return state.height; },
      get cell() { return CELL; },
      get cols() { return state.cols; },
      get rows() { return state.rows; },
      get entities() { return state.entities; },
      // (r116-cr3 note: input's cam.target vestige deleted with its never-built lerp)
      count(kind) { return state.byKind.get(kind)?.size ?? 0; },
      all(kind) { return state.byKind.get(kind) ?? EMPTY; },

      add(e) {
        e.id ??= 'e' + state.nextId++;
        e.seq = state.seqN++; // stable handle: worker sight refs → main resolution
        state.seqMap.set(e.seq, e);
        e.kind ??= 'decoy';
        if (!state.byKind.has(e.kind)) state.byKind.set(e.kind, new Set());
        state.byKind.get(e.kind).add(e);
        state.entities.push(e);
        return e;
      },

      /** Swap-remove (the indexOf scan is O(n) — fine at death-storm scale; the grid fres next tick; `dead` flags bridge). r116-cr3: the old comment oversold O(1). */
      remove(e) {
        state.byKind.get(e.kind)?.delete(e);
        if (e.seq != null) state.seqMap.delete(e.seq);
        const i = state.entities.indexOf(e);
        if (i >= 0) {
          const last = state.entities.pop();
          if (i < state.entities.length) state.entities[i] = last;
        }
      },

      clear(kind) { for (const e of [...api.all(kind)]) api.remove(e); },

      /** Rebuild the broad-phase — tick:begin, once per tick. */
      reindex() {
        const ents = state.entities, n = ents.length;
        ensureCap(n); ensureCells();
        cellOff.fill(0, 0, NC + 1);
        for (let i = 0; i < n; i++) {
          const e = ents[i];
          const c = clampCy(e.y) * state.cols + clampCx(e.x);
          eCell[i] = c;
          cellOff[c + 1]++;
        }
        for (let c = 0; c < NC; c++) cellOff[c + 1] += cellOff[c];
        scatter.set(cellOff.subarray(0, NC)); // running write cursors
        for (let i = 0; i < n; i++) {
          const e = ents[i], p = scatter[eCell[i]]++;
          gpx[p] = e.x; gpy[p] = e.y; gref[p] = e; gkind[p] = KB[e.kind] ?? 0;
        }
      },

      /**
       * Allocation-free radius query. kind null = any. fn(e, d2, dx, dy);
       * truthy return stops. Torus-aware. Rejects on typed columns — the
       * entity object is touched only after the distance test passes.
       */
      each(x, y, r, kind, fn) {
        const kb = kind ? KB[kind] ?? -1 : 0;
        const r2 = r * r;
        const cr = Math.ceil(r / CELL);
        const pcx = clampCx(x), pcy = clampCy(y);
        const wrapE = state.wrapEdges;
        for (let cy = pcy - cr; cy <= pcy + cr; cy++) {
          const wcy = wrapE ? wrap(cy, state.rows) : cy;
          if (wcy < 0 || wcy >= state.rows) continue;
          for (let cx = pcx - cr; cx <= pcx + cr; cx++) {
            const wcx = wrapE ? wrap(cx, state.cols) : cx;
            if (wcx < 0 || wcx >= state.cols) continue;
            const c = wcy * state.cols + wcx;
            for (let p = cellOff[c], end = cellOff[c + 1]; p < end; p++) {
              const px = gpx[p], py = gpy[p];
              let ddx = px - x, ddy = py - y;
              if (wrapE) { ddx -= Math.round(ddx / state.width) * state.width; ddy -= Math.round(ddy / state.height) * state.height; } // r116-cr3: live dims
              const d2 = ddx * ddx + ddy * ddy;
              if (d2 > r2) continue;
              if (kb && gkind[p] !== kb) continue;
              if (fn(gref[p], d2, ddx, ddy)) return;
            }
          }
        }
      },

      /** Closure-free variant of `each` for the retinal hot path: fills
       * `hits` (module scratch above) with every in-radius entity, returns
       * the count. The ~44 callback invocations per sense were measurable at
       * herd density; this walks straight into typed scratch instead. */
      eachInto(x, y, r, kind) {
        const kb = kind ? KB[kind] ?? -1 : 0;
        const r2 = r * r;
        const cr = Math.ceil(r / CELL);
        const pcx = clampCx(x), pcy = clampCy(y);
        const wrapE = state.wrapEdges;
        let n = 0;
        const he = hits.e, hd = hits.d2, hx = hits.dx, hy = hits.dy;
        for (let cy = pcy - cr; cy <= pcy + cr; cy++) {
          const wcy = wrapE ? wrap(cy, state.rows) : cy;
          if (wcy < 0 || wcy >= state.rows) continue;
          for (let cx = pcx - cr; cx <= pcx + cr; cx++) {
            const wcx = wrapE ? wrap(cx, state.cols) : cx;
            if (wcx < 0 || wcx >= state.cols) continue;
            const c = wcy * state.cols + wcx;
            for (let p = cellOff[c], end = cellOff[c + 1]; p < end; p++) {
              const px = gpx[p], py = gpy[p];
              let ddx = px - x, ddy = py - y;
              if (wrapE) { ddx -= Math.round(ddx / state.width) * state.width; ddy -= Math.round(ddy / state.height) * state.height; } // r116-cr3: live dims
              const d2 = ddx * ddx + ddy * ddy;
              if (d2 > r2) continue;
              if (kb && gkind[p] !== kb) continue;
              he[n] = gref[p]; hd[n] = d2; hx[n] = ddx; hy[n] = ddy;
              if (++n >= 2048) { hits.n = n; return n; }
            }
          }
        }
        hits.n = n;
        return n;
      },

      /** Nearest entity of kind (optionally filtered). Returns {e,d,dx,dy}|null */
      nearest(x, y, r, kind, filter) {
        let best = null, bestD2 = r * r;
        api.each(x, y, r, kind, (e, d2, dx, dy) => {
          if (filter && !filter(e, Math.sqrt(d2))) return;
          if (d2 < bestD2) { bestD2 = d2; best = { e, d: Math.sqrt(d2), dx, dy }; }
        });
        return best;
      },

      /**
       * Pure count, zero object contact: walks the grid counting in-radius
       * kind members. `speciesOf` (optional) filters creatures by identity —
       * the object is read only after the distance test. The attack-path
       * crowd census ran a closure PER EVENT at herd density (profiled 12%).
       */
      countNear(x, y, r, kind, speciesOf) {
        const kb = kind ? KB[kind] ?? -1 : 0;
        const r2 = r * r;
        const cr = Math.ceil(r / CELL);
        const pcx = clampCx(x), pcy = clampCy(y);
        const wrapE = state.wrapEdges;
        let n = 0;
        for (let cy = pcy - cr; cy <= pcy + cr; cy++) {
          const wcy = wrapE ? wrap(cy, state.rows) : cy;
          if (wcy < 0 || wcy >= state.rows) continue;
          for (let cx = pcx - cr; cx <= pcx + cr; cx++) {
            const wcx = wrapE ? wrap(cx, state.cols) : cx;
            if (wcx < 0 || wcx >= state.cols) continue;
            const c = wcy * state.cols + wcx;
            for (let p = cellOff[c], end = cellOff[c + 1]; p < end; p++) {
              const px = gpx[p], py = gpy[p];
              let ddx = px - x, ddy = py - y;
              if (wrapE) { ddx -= Math.round(ddx / state.width) * state.width; ddy -= Math.round(ddy / state.height) * state.height; } // r116-cr3: live dims
              const d2 = ddx * ddx + ddy * ddy;
              if (d2 > r2) continue;
              if (kb && gkind[p] !== kb) continue;
              if (speciesOf && gref[p].species !== speciesOf) continue;
              n++;
            }
          }
        }
        return n;
      },


      /** walls | wrap — movement & senses read this. */
      get edgeMode() { return state.wrapEdges ? 'wrap' : 'walls'; },

      /** Torus delta from a to b, each axis in [-half, half]. */
      delta(ax, ay, bx, by) {
        return { dx: torusD(bx - ax, state.width), dy: torusD(by - ay, state.height) }; // r116-cr3: live dims
      },

      randomPos(rng = simRandom) { // r10ac: seeded — full-world repro
        return { x: rng() * state.width, y: rng() * state.height }; // r116-cr3: live dims
      },

      /** Persistence: keep future ids beyond the restored ones. */
      setNextId(n) { state.nextId = Math.max(state.nextId, n | 0); },
    };
    api.hits = hits; // the eachInto scratch — read-only for consumers
    api.bySeq = (q) => state.seqMap.get(q) ?? null;
    const torusD = (d, m) => state.wrapEdges ? wrap(d + m / 2, m) - m / 2 : d;

    state.wrapEdges = S.get('world.wrap') ?? false;
    // r57 the map-size dials — the world re-plates in place: the entities are
    // the menu's to clear (startNew), the plates the terrain's to re-pour.
    const setDims = (w, h) => {
      state.width = w; state.height = h;
      state.cols = Math.ceil(w / CELL); state.rows = Math.ceil(h / CELL);
      NC = state.cols * state.rows; // r116-cr3: the broad-phase follows — the old code left cellOff/scatter at boot size: OOB cells read undefined, every query blind beyond the old grid
      cellOff = ab(Int32Array, NC + 1);
      scatter = ab(Int32Array, NC);
    };
    ctx.on('settings:changed', (e) => {
      if (e.id === 'world.wrap') state.wrapEdges = !!S.get('world.wrap');
      if (e.id === 'world.width' || e.id === 'world.height') setDims(S.get('world.width'), S.get('world.height'));
    });
    ctx.provide(api);
    ctx.every('tick:begin', () => api.reindex());
    ctx.log('info', `world ${w}×${h} — typed-grid broad phase`, 'world');
  },
};
