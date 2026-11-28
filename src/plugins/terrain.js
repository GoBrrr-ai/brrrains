// src/plugins/terrain.js — the living ground (r4: blocky contract). Two seeded
// fBm fields (elevation, moisture) classified PER CELL into biomes — the cell
// table is the single truth: the renderer draws it, `sampleInto` collides with
// it. Rock walls are exactly the drawn rock. Three slow economies ride on top:
// seasonal drift, a wetness field, and a water CA for dug canals.

import { clamp, lerp, makeRng, simRandom } from '../core/util.js';
import { BIOME_PHYS, T } from '../core/biomes.js'; // the biome contract — core, not a sibling plugin (audit)

const CELL = 20; // the tile — creatures cap below its diameter (r4 grid harmony)
export const CELL_SIZE = CELL; // the preview's grid density = the game's own (r57.5)

// ── the shared field engine — the octaves and the smoothing live HERE, once.
//    the world boot and the New-Game preview sample the same shape: the seed
//    ↔ terrain contract, 1:1 by construction (r57 the map designer's law). ──
const E_OCT = [[5, .55], [9, .25], [17, .13], [31, .07]]; // the elevation octaves [latticeN, weight]
const M_OCT = [[4, .55], [9, .30], [17, .15]]; // the moisture — ditto
const mkLattice = (seed, n) => { const r = makeRng(seed); return Float32Array.from({ length: n * n }, () => r()); };
const smooth = (L, n, u, v) => {
  const x = clamp(u, 0, 1) * (n - 1), y = clamp(v, 0, 1) * (n - 1);
  const x0 = x | 0, y0 = y | 0, x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1);
  const fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (L[y0 * n + x0] * (1 - sx) + L[y0 * n + x1] * sx) * (1 - sy) + (L[y1 * n + x0] * (1 - sx) + L[y1 * n + x1] * sx) * sy;
};
const fbm = (octs, u, v) => {
  let s = 0, w = 0;
  for (const [L, n, wt] of octs) { s += smooth(L, n, u, v) * wt; w += wt; }
  return s / w;
};
/** the pure field sampler — the game's own terrain math at any resolution.
 *  the New-Game preview and the world boot sample THE SAME closure: whatever
 *  the user pins is the world that boots, 1:1 (the e2e law). */
// the field shape law (r57.4): the MOUNTAINS dial drives the ridge mix — the
// user's find: the ridged morph steers peaks far better than the threshold
// paint ever did (the old dial never touched the geometry). the dunes look
// is the richness dial's to give: low moisture = the sand seas.
const shapeField = (e, mtn) => {
  const md = Math.min(1, mtn * 2.2);
  return md > 0 ? e * (1 - md) + (1 - Math.abs(2 * e - 1)) * md : e;
};

// the flatness law (r57.9): the hill-variance dial — the high octaves fade
// toward the low-pass field. the fine structure IS the bumpiness (and the
// highlands' snow-cage rings): the fade keeps the continents, loses the
// noise. the base octave never fades — the world's identity holds.
const FLAT_FADE = [0, 0.45, 0.75, 0.9]; // per-octave fade at flat=1
export const flatOcts = (flat) => E_OCT.map(([n, w], i) => [n, w * (1 - (FLAT_FADE[i] ?? 1) * flat)]);

export function makeFieldSampler(seed, mtn = 0, flat = 0) {
  const base = seed | 0;
  const E = [mkLattice(base + 101, 5), mkLattice(base + 202, 9), mkLattice(base + 303, 17), mkLattice(base + 404, 31)];
  const M = [mkLattice(base + 505, 4), mkLattice(base + 606, 9), mkLattice(base + 707, 17)];
  const EO = flat > 0 ? flatOcts(flat) : E_OCT;
  return {
    elev: (u, v) => shapeField(fbm(E.map((L, i) => [L, EO[i][0], EO[i][1]]), u, v), mtn),
    moist: (u, v) => fbm(M.map((L, i) => [L, M_OCT[i][0], M_OCT[i][1]]), u, v),
  };
}

// ── the band law, single-sourced — the New-Game preview classifies with the
//    very thresholds the world's cells do. 0..7 = deep..water..shore..snow..
//    rock..sand..forest..grass; terrain maps bands→T, the painter bands→prettier.
export const bandOf = (e, m, sea, high) =>
  e < sea - 0.10 ? 0 : e < sea + 0.04 ? 1 : e < sea + 0.09 ? 2 :
  e > 0.88 - high * 0.3 ? 3 : e > 0.74 - high * 0.3 ? 4 :
  m < 0.3 ? 5 : m > 0.62 ? 6 : 7;
const BAND_T = [T.DEEP, T.WATER, T.SHORE, T.SNOW, T.ROCK, T.SAND, T.FOREST, T.GRASS];
/** T enum → band index (BAND_T's inverse) — renderers holding `type` cross over. */
export const T2BAND = [0, 1, 2, 5, 7, 6, 4, 3];

// the albedo law — the band's fill as [r,g,b], from the SAME hsl dress the
// preview wears (the hues are the look). both eyes consume: the New-Game
// miniature and the world's ground paint the field, not the class.
const hsl2rgb = (h, s, l) => {
  const a = s * Math.min(l, 1 - l);
  const f = (k) => { const x = (k + h / 30) % 12; return l - a * Math.max(-1, Math.min(x - 3, Math.min(9 - x, 1))); };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
};
export const bandRGB = (b, e, m, rich, sea, hi) => {
  switch (b) {
    case 0: { const d = (sea - e) / Math.max(.05, sea); return hsl2rgb(208 - d * 14, clamp(.44 - d * .10, 0, 1), clamp(.26 + (1 - d) * .14, 0, 1)); }
    case 1: return hsl2rgb(198, .46, .42);
    case 2: return hsl2rgb(42, .34, .62); // the fringe
    case 3: return hsl2rgb(220, .08, .88);
    case 4: { const t = clamp((e - (0.74 - hi * .3)) / .14, 0, 1); return hsl2rgb(220, .06, .44 + t * .26); }
    case 5: return hsl2rgb(45, .30 + m * .10, clamp(.58 + (e - sea) * .44, 0, 1));
    case 6: return hsl2rgb(112 + m * 10, clamp(.30 + rich * .12, 0, 1), clamp(.25 + m * .12, 0, 1));
    default: return hsl2rgb(96 + m * 14, clamp(.26 + rich * .14, 0, 1), clamp(.34 + rich * .12 + (m - .5) * .08 + (e - sea) * .26, 0, 1));
  }
};

// biome enum — render palette and flora read these
let rebuildTimer = null; // plugin-scope — teardown clears what setup armed (the ui r10h pattern)

export const terrainPlugin = {
  teardown() { clearTimeout(rebuildTimer); }, // the 120ms coalesce dies with the plugin (audit)
  id: 'terrain',
  version: '3.0.0',
  requires: ['world', 'settings', 'time'],
  setup(ctx) {
    const world = ctx.deps.world;
    const S = ctx.deps.settings;
    const time = ctx.deps.time;
    const dayPhase = () => (time.day ?? 0) / Math.max(1, S.get('terrain.seasonDays'));

    for (const spec of [
      { id: 'terrain.enabled', label: 'Living terrain — requires reseed', type: 'bool', default: true, tab: 'world' },
      { id: 'terrain.seed', label: 'World seed (0 = random each boot)', hint: 'same seed + same terrain settings reproduce the exact map; restores reseed to the saved value', type: 'range', min: 0, max: 999999, step: 1, default: 0, tab: 'world' },
      // r57 the creation dials live in the New-Game creator — hidden from the
      // settings menus (the registry owns the defaults, the creator the choice)
      { id: 'terrain.sea', label: 'Sea level', type: 'range', hidden: true, min: 0.1, max: 0.55, step: 0.01, default: 0.29, tab: 'world' },
      { id: 'terrain.mountains', label: 'Highlands', type: 'range', hidden: true, min: 0, max: 0.3, step: 0.01, default: 0.12, tab: 'world' },
      { id: 'terrain.richness', label: 'Global moisture', type: 'range', hidden: true, min: 0.05, max: 0.8, step: 0.01, default: 0.5, tab: 'world' },
      { id: 'terrain.flatness', label: 'Flatness — the hill variance', type: 'range', hidden: true, min: 0, max: 1, step: 0.01, default: 0, tab: 'world' }, // 0 = the legacy relief on restores; the creator always sets it (the CR P1#2)
      { id: 'terrain.drift', label: 'Seasonal drift (climate migrates)', type: 'bool', default: true, tab: 'world' },
      { id: 'terrain.seasonDays', label: 'Season length (days)', type: 'range', min: 2, max: 20, step: 1, default: 6, tab: 'world' },
    ]) ctx.addSetting(spec);

    let cols = Math.ceil(world.width / CELL) + 1;
    let rows = Math.ceil(world.height / CELL) + 1;
    let plateCols = cols, plateRows = rows; // the plated dims — the realloc latch
    // the slider-range capacity — the world dims may resize in place (r57 the
    // map-size dials); the plates alloc once at the max, the build re-plates.
    const NMAX = (Math.ceil(6000 / CELL) + 2) * (Math.ceil(4000 / CELL) + 2);
    let N = cols * rows;
    // worker-shared fields (r5): SAB-backed when isolated — the sim worker
    // samples ground truth with zero copies; plain arrays headless/tests.
    const SH = typeof SharedArrayBuffer === 'function'
      && typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
    const SA = (c, n) => new c(SH ? new SharedArrayBuffer(c.BYTES_PER_ELEMENT * n) : n);
    let elev = new Float32Array(NMAX);    // 0..1, pow-remapped
    let moist = new Float32Array(NMAX);   // 0..1
    let wet = SA(Float32Array, NMAX);     // 0..1 soil wetness — rain/canal/flood
    let waterNet = SA(Uint8Array, NMAX);  // 0 none, 8 source, 1..7 flowing levels
    let digs = SA(Uint8Array, NMAX);      // cultivation count — the twice-dug soil drinks (r2g)
    const pheromone = { food: SA(Float32Array, NMAX), alarm: SA(Float32Array, NMAX) };
    let typeU8 = SA(Uint8Array, NMAX);   // per-cell biome — the render AND physics truth (r4 blocky)
    let meff = SA(Float32Array, NMAX);   // effective moisture (incl. seasonal drift) at last classify
    let wear = SA(Float32Array, NMAX);   // trampling 0..1 — herds wear the sward (r7e)
    let eSm = SA(Float32Array, NMAX);    // blurred elevation — classify & shade read this (smooth iso-lines)
    let scratch = new Float32Array(NMAX); // blur workspace
    let dirty = true; // painter repaint latch — set by rebuild/rain/canals/season (CR P1)

    // r57: the pure engine hoisted to the module (mkLattice/smooth/fbm + the
    // E/M octave tables) — makeFieldSampler(seed) above is the same math, the
    // New-Game preview's twin. the closure keeps only the seeded instances.
    let E1, E2, E3, E4, M1, M2, M3;
    const seedLattices = (base) => {
      E1 = mkLattice(base + 101, 5); E2 = mkLattice(base + 202, 9); E3 = mkLattice(base + 303, 17); E4 = mkLattice(base + 404, 31);
      M1 = mkLattice(base + 505, 4); M2 = mkLattice(base + 606, 9); M3 = mkLattice(base + 707, 17);
    };
    let bootSeed = (Math.random() * 1e6) | 0;
    const effSeed = () => { const s = S.get('terrain.seed') | 0; return s > 0 ? s : bootSeed; };
    seedLattices(effSeed());

    const build = () => {
      // the live dims — the map-size dials re-plate the fields in place (r57)
      const nCols = Math.ceil(world.width / CELL) + 1, nRows = Math.ceil(world.height / CELL) + 1;
      if (nCols !== plateCols || nRows !== plateRows) { // the capacity grew with a slider — re-plate
        cols = nCols; rows = nRows;
        const n = cols * rows;
        elev = new Float32Array(n); moist = new Float32Array(n);
        wet = SA(Float32Array, n); waterNet = SA(Uint8Array, n);
        digs = SA(Uint8Array, n); pheromone.food = SA(Float32Array, n); pheromone.alarm = SA(Float32Array, n);
        typeU8 = SA(Uint8Array, n); meff = SA(Float32Array, n); wear = SA(Float32Array, n);
        eSm = SA(Float32Array, n); scratch = new Float32Array(n);
        plateCols = nCols; plateRows = nRows;
      }
      const sea = S.get('terrain.enabled') ? S.get('terrain.sea') : 0;
      const high = S.get('terrain.enabled') ? S.get('terrain.mountains') : 0;
      const rich = S.get('terrain.richness');
      const flat = S.get('terrain.flatness') ?? 0;
      const EO = flat > 0 ? flatOcts(flat) : E_OCT; // the hill variance (r57.9)
      const Es = [E1, E2, E3, E4], Ms = [M1, M2, M3];
      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          const u = cx / (cols - 1), v = cy / (rows - 1);
          const e = shapeField(fbm(EO.map((o, i) => [Es[i], o[0], o[1]]), u, v), high);
          const m = clamp(fbm(M_OCT.map((o, i) => [Ms[i], o[0], o[1]]), u, v) * 0.7 + rich * 0.5 - 0.1, 0, 1);
          const i = cy * cols + cx;
          elev[i] = e; moist[i] = m; // RAW scale — classify reads sea-relative bands
          waterNet[i] = e < sea - 0.06 ? 8 : 0; // open water is the source network
        }
      }
      dirty = true; // the painter must re-project (CR P1)
      reclassify(); // cell truth follows the fields (r4)
      ctx.emit('terrain:rebuilt', {});
    };
    build();
    ctx.on('settings:changed', (e) => {
      if (!String(e.id).startsWith('terrain.') && e.id !== 'world.width' && e.id !== 'world.height') return;
      // r57 the derivation scar: the seed re-roll must land OUTSIDE the coalesce —
      // the start fires seed THEN dims, and the dims event cleared the seeded
      // timer: every new world built from the PREVIOUS seed's lattices.
      if (e.id === 'terrain.seed') seedLattices(effSeed());
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => build(), 120); // sliders spam; coalesce
    });
    // r57.13 the genesis scar: startNew resets the clock AFTER the rebuild ran,
    // so the boot classify carried the PREVIOUS session's drift phase (the
    // preview's ph=0 world booted waved wrong, ~37% of cells on a lived save).
    // the reset reclassifies at the birth phase — the previewed map is the
    // booted map — and tells the painter (bare terrain:changed = full rebake;
    // flora hears only terrain:rebuilt, no double-plant).
    ctx.on('time:reset', () => { reclassify(); dirty = true; ctx.emit('terrain:changed'); });

    const idx = (x, y) => {
      const cx = Math.min(cols - 1, Math.max(0, Math.floor(x / CELL)));
      const cy = Math.min(rows - 1, Math.max(0, Math.floor(y / CELL)));
      return cy * cols + cx;
    };
    /** Bilinear field sample — the smoothness the painterly look needs. */
    const fieldAt = (F, x, y) => {
      const gx = Math.min(cols - 1.001, Math.max(0, x / CELL));
      const gy = Math.min(rows - 1.001, Math.max(0, y / CELL));
      const x0 = gx | 0, y0 = gy | 0, fx = gx - x0, fy = gy - y0;
      const i00 = y0 * cols + x0, i10 = i00 + 1, i01 = i00 + cols, i11 = i01 + 1;
      return (F[i00] * (1 - fx) + F[i10] * fx) * (1 - fy) + (F[i01] * (1 - fx) + F[i11] * fx) * fy;
    };

    // seasonal moisture lives in `meff` (see reclassify) — sampled per cell, not per query

    function classify(e, m, sea, high) {
      return BAND_T[bandOf(e, m, sea, high)]; // the shared band law (r57)
    };

    /** Per-cell truth: biome + effective moisture. Runs on build, season turn
     * and any terrain setting — the renderer and `sampleInto` both read it, so
     * a wall of rock is exactly where rock is drawn (r4: blocky contract). */
    function reclassify() {
      const sea = S.get('terrain.sea'), high = S.get('terrain.mountains');
      const drift = S.get('terrain.drift');
      const ph = dayPhase();
      // [1,2,1]⊗[1,2,1]/16 blur of the decision fields — biome borders become
      // smooth curves instead of threshold noise wiggles (the mottle killer)
      const blurOnce = (src) => { // horizontal → scratch, vertical → eSm
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          const l = x > 0 ? src[i - 1] : src[i], r = x < cols - 1 ? src[i + 1] : src[i];
          scratch[i] = (l + 2 * src[i] + r) / 4;
        }
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          const u = y > 0 ? scratch[i - cols] : scratch[i], d = y < rows - 1 ? scratch[i + cols] : scratch[i];
          eSm[i] = (u + 2 * scratch[i] + d) / 4;
        }
      };
      const blurN = (src, k) => { blurOnce(src); for (let j = 1; j < k; j++) blurOnce(eSm); }; // in-place chain ok
      blurN(elev, 2);
      const eB = Float32Array.from(eSm); // keep a copy before blurring moisture into eSm
      blurN(moist, 2);
      const mB = Float32Array.from(eSm);
      for (let i = 0; i < N; i++) {
        const m = drift
          ? clamp(mB[i] + Math.sin((ph + (i % cols) * CELL / 900) * Math.PI * 2) * 0.13, 0, 1)
          : mB[i];
        meff[i] = m;
        eSm[i] = eB[i];
        // trampled ground classifies drier (r7e): herd-worn cells slide
        // grass→sand→bare at the season turn — the visible succession
        typeU8[i] = classify(eB[i], Math.max(0, m - wear[i] * 0.12), sea, high);
        if (typeU8[i] <= 1 && waterNet[i] === 0) waterNet[i] = 8; // r11k: the source net follows the CLASSIFIER's deep band -- the raw-e seed (sea-.06) sat below the elevation floor (min .297 vs cut .23): lakes rendered, the CA had no sources, canals were unbootstrappable. promote-only: canals survive reclassify
      }
      // coherence pass — 3×3 majority: single-cell confetti joins the local
      // mode, regions read as regions (the noise octaves otherwise salt-and-
      // pepper the map; r4)
      const snap = Uint8Array.from(typeU8);
      const counts = new Uint16Array(8);
      for (let iy = 0; iy < rows; iy++) {
        const y0 = iy > 0 ? iy - 1 : 0, y1 = iy < rows - 1 ? iy + 1 : rows - 1;
        for (let ix = 0; ix < cols; ix++) {
          const x0 = ix > 0 ? ix - 1 : 0, x1 = ix < cols - 1 ? ix + 1 : cols - 1;
          counts.fill(0);
          let best = 0, bestN = 0;
          for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
            const t2 = snap[yy * cols + xx];
            const n2 = ++counts[t2];
            if (n2 > bestN || (n2 === bestN && t2 === snap[iy * cols + ix])) { best = t2; bestN = n2; }
          }
          typeU8[iy * cols + ix] = best;
        }
      }
    }

    let active = [];
    let evap = [];

    const flowTick = () => {
      let budget = 260;
      const next = [];
      while (active.length && budget-- > 0) {
        const i = active.shift();
        const lvl = waterNet[i];
        if (!lvl || lvl >= 8) continue;
        const ix = i % cols, iy = (i / cols) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const jx = ix + dx, jy = iy + dy;
          if (jx < 0 || jy < 0 || jx >= cols || jy >= rows) continue;
          const j = jy * cols + jx;
          const downhill = elev[j] <= elev[i] + 0.005; // GRAVITY (user): the fill goes to the same floor or lower — no staircases up the bank
          if (waterNet[j] === 0 && downhill && lvl > 1) {
            waterNet[j] = lvl - 1;
            wet[j] = 1;
            next.push(j);
          } else if (waterNet[j] > 0 && waterNet[j] < 8) {
            wet[j] = Math.min(1, wet[j] + 0.05);
          }
        }
      }
      // evaporation: flowing water with no feeder starves (level decays away)
      for (let k2 = evap.length - 1; k2 >= 0; k2--) {
        const i = evap[k2];
        if (waterNet[i] > 0 && waterNet[i] < 8) {
          const fed = [i - 1, i + 1, i - cols, i + cols].some((j) => j >= 0 && j < N && waterNet[j] > waterNet[i]);
          if (!fed && simRandom() < 0.05) waterNet[i] = 0; // r10dr seeded
        }
      }
      active.push(...next);
      evap = next.length ? next : evap.filter((i) => waterNet[i] > 0 && waterNet[i] < 8);
      if (active.length > 4000) active.length = 4000;
    };

    const api = {
      CELL,
      get cols() { return cols; }, get rows() { return rows; }, // live — the re-plate reassigns them (CR; caches size from these)
      T,
      cellAt: (x, y) => idx(x, y), // single truth for wall/canal keying too
      elevAt: (x, y) => fieldAt(elev, x, y),
      wetAt: (x, y) => wet[idx(x, y)],
      wetSmooth: (x, y) => fieldAt(wet, x, y), // painter-grade: no cell edges
      /** Read-only view on the cell tables — the renderer colors from these. */
      get grid() { return { cols, rows, cell: CELL, elev: eSm, elevRaw: elev, moist: meff, wet, waterNet, type: typeU8 }; },
      sample(x, y) {
        return api.sampleInto(x, y, {});
      },
      /** Allocation-free variant — hot paths pass a reused scratch (perf round).
       * Type/drag/solid come from the cell table — the same tiles the renderer
       * draws, so barriers are exactly the drawn rock/water (r4 blocky). */
      sampleInto(x, y, out) {
        // pure table lookups (r2-lite SoA-spirit): no bilinear in the hot path —
        // cell-resolution fields, the blur² already made them gentle
        const i = idx(x, y);
        const t = typeU8[i];
        const phys = BIOME_PHYS[t];
        const w = wet[i];
        out.type = t;
        out.drag = phys.drag * (1 + w * 0.25);
        out.solid = phys.solid;
        // the meadow gate (r2g, user-directed): water wets, but only CULTIVATED
        // soil (dug twice) turns lush — wild damp earth stays lean. The canal
        // CA wets everything it touches; the dig counter is the work ledger.
        out.fertile = phys.fertile * (0.6 + 0.8 * meff[i]) * (1 + (digs[i] >= 2 ? 1.3 : 0.35) * w) * (1 - 0.55 * wear[i]);
        out.food = pheromone.food[i];
        out.alarm = pheromone.alarm[i];
        out.elev = eSm[i]; out.moist = meff[i];
        return out;
      },
      /** r61 the cataclysm's void: tiles CEASE — not water, not land; the
       * world's missing tiles. The render bakes them as the abyss; the
       * physics treats them as solid ground-less ground. */
      carve(x, y, r) {
        const c0 = (x / CELL) | 0, r0 = (y / CELL) | 0, cr = Math.ceil(r / CELL);
        for (let cy = r0 - cr; cy <= r0 + cr; cy++) {
          if (cy < 0 || cy >= rows) continue;
          for (let cx = c0 - cr; cx <= c0 + cr; cx++) {
            if (cx < 0 || cx >= cols) continue;
            const d = Math.hypot(cx - x / CELL, cy - y / CELL) * CELL;
            if (d > r) continue;
            typeU8[cy * cols + cx] = T.VOID;
          }
        }
      },
      /** r61.1 the crater's elevated lip: RAISE an annulus — the blast packs
       * the ejected material against the rim. Smooth sin^2 profile, land only,
       * capped at 1; mirrors into the smoothed field like dent. */
      rim(x, y, ra, rb, h) {
        const c0 = (x / CELL) | 0, r0 = (y / CELL) | 0, cr = Math.ceil(rb / CELL);
        for (let cy = r0 - cr; cy <= r0 + cr; cy++) {
          if (cy < 0 || cy >= rows) continue;
          for (let cx = c0 - cr; cx <= c0 + cr; cx++) {
            if (cx < 0 || cx >= cols) continue;
            const t = typeU8[cy * cols + cx];
            if (t <= T.SHORE || t === T.VOID) continue;
            const d = Math.hypot(cx - x / CELL, cy - y / CELL) * CELL;
            if (d < ra || d > rb) continue;
            const i = cy * cols + cx;
            const u = (d - ra) / (rb - ra);
            const hh = h * Math.sin(u * Math.PI) ** 2;
            elev[i] = Math.min(1, elev[i] + hh);
            eSm[i] = Math.min(1, eSm[i] + hh);
          }
        }
      },
      /** Trampling — herds wear the sward; fertility fades under crowding (r7e). */
      trample(x, y, amt) {
        const i = idx(x, y), t = typeU8[i];
        if (t < T.SHORE || t > T.FOREST) return; // water & rock don't wear
        const w = wear[i] + amt;
        wear[i] = w > 1 ? 1 : w;
      },
      /** r56 cataclysm: dent the relief — a crater floor/rim. Cos-falloff
       * over the SMOOTHED field (the renderer's elev and the physics' both
       * read eSm) so the terraced render shows a real bowl; land only.
       * r58: the floor clamps to sea+0.045 — a crater is BURNED earth, not
       * a new pond; water only enters where the coast genuinely breaches. */
      dent(x, y, r, depth, keepLand = true) {
        const sea = (S.get('terrain.sea') ?? 0.29) + 0.045;
        const c0 = (x / CELL) | 0, r0 = (y / CELL) | 0, cr = Math.ceil(r / CELL);
        for (let cy = r0 - cr; cy <= r0 + cr; cy++) {
          if (cy < 0 || cy >= rows) continue;
          for (let cx = c0 - cr; cx <= c0 + cr; cx++) {
            if (cx < 0 || cx >= cols) continue;
            const t = typeU8[cy * cols + cx];
            if (t <= T.SHORE || t === T.VOID) continue; // no craters in water; the abyss is already gone
            const d = Math.hypot(cx - x / CELL, cy - y / CELL) * CELL;
            if (d > r) continue;
            const i = cy * cols + cx;
            const dd = depth * (0.35 + 0.65 * Math.cos((d / r) * Math.PI / 2));
            const floor = keepLand ? Math.min(sea, elev[i]) : 0.008; // r61: the meteor floods; the nuke burns dry
            elev[i] = Math.max(Math.min(elev[i], 1) - dd, Math.min(floor, elev[i]));
            eSm[i] = Math.max(eSm[i] - dd, Math.min(keepLand ? sea : 0.008, eSm[i]));
          }
        }
        if (!keepLand) {
          // cr2 P2-8: the flood is the meteor's PROMISE — but the raw dent used
          // to leave typeU8 dry and the water CA sourceless: the crater waited
          // for the 1800t season turn, painted land the whole while. the box
          // now carries the whole truth locally — reclassified cells (the
          // painter's diet) and seeded CA sources (the flood's legs), pushed
          // into the active frontier so flowTick takes it from there.
          const seaC = S.get('terrain.sea') ?? 0.29, highC = S.get('terrain.mountains');
          for (let cy = Math.max(0, r0 - cr); cy <= Math.min(rows - 1, r0 + cr); cy++) {
            for (let cx = Math.max(0, c0 - cr); cx <= Math.min(cols - 1, c0 + cr); cx++) {
              const i = cy * cols + cx;
              typeU8[i] = classify(eSm[i], Math.max(0, meff[i] - wear[i] * 0.12), seaC, highC);
              if (eSm[i] < seaC - 0.06 && !waterNet[i]) { waterNet[i] = 8; active.push(i); }
            }
          }
        }
      },
      wearAt: (x, y) => wear[idx(x, y)],
      emit(x, y, channel, amount = 0.3) {
        const f = pheromone[channel];
        if (!f) return;
        const i = idx(x, y);
        f[i] = Math.min(1, f[i] + amount);
      },
      /** Rain — wets an area (god tool + weather). */
      rain(x, y, radius = 90, amount = 0.8) {
        const cx = x / CELL, cy = y / CELL, r = radius / CELL;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 > r * r) continue;
          const px = cx + dx, py = cy + dy;
          if (px < 0 || py < 0 || px >= cols || py >= rows) continue;
          wet[(py | 0) * cols + (px | 0)] = Math.min(1, wet[(py | 0) * cols + (px | 0)] + amount * (1 - Math.sqrt(d2) / r));
        }
        dirty = true;
        ctx.emit('terrain:wet', { x, y, radius });
      },
      /** Dig a canal tile: only bites adjacent to water — engineering has rules. */
      digCanal(x, y) {
        const i = idx(x, y);
        if (waterNet[i] > 0) return false; // already water
        if (digs[i] < 1 && meff[i] < 0.45) return false; // loosened OR damp: the water table pre-softens shorelands (r11k; r6c's dry-ground flood-barrier stands)
        // r11k: the two-stride tap -- shoreline is 0.9% of the map and the
        // 1-cell band 0.7% of land (probe v3): the 4-neighbor gate starved
        // canals by pure geography. ditches within two cells of the net tap it.
        const R = 2, neighbors = [];
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (dx || dy) neighbors.push(i + dy * cols + dx);
        if (!neighbors.some((j) => j >= 0 && j < N && waterNet[j] > 0 && elev[j] >= elev[i] - 0.005)) return false; // the tap sits at/above the ditch floor — gravity (user)
        waterNet[i] = 5; // inflow — the CA takes it from here
        if (digs[i] < 255) digs[i]++;
        active.push(i);
        dirty = true;
        return true;
      },
      /** A successful excavation on this cell — the cultivation ledger. */
      noteDig(x, y) {
        const i = idx(x, y);
        if (digs[i] < 255) digs[i]++;
        dirty = true;
      },
      digsAt: (x, y) => digs[idx(x, y)],
      waterAt: (x, y) => waterNet[idx(x, y)] > 0,
      flowTick, // CA tick — budgeted, only the active frontier flows (r2-web §1)
      /** Persistence: seed + wetness + canal net + cultivation ride in the snapshot (v3/r9). */
      snapshot: () => ({ seed: effSeed(), wet: [...wet].map((v) => +v.toFixed(2)), net: [...waterNet], digs: [...digs] }),
      hydrate(snap) {
        if (!snap) return;
        // a restore resumes the SAVED world: reseed to the snapshot's seed and
        // rebuild the fields BEFORE overlaying wet/net/digs (build resets them)
        if (snap.seed && snap.seed !== effSeed()) { bootSeed = snap.seed; seedLattices(effSeed()); build(); }
        if (snap.wet?.length === N) wet.set(snap.wet);
        if (snap.digs?.length === N) digs.set(snap.digs);
        if (snap.net?.length === N) {
          waterNet.set(snap.net);
          active = []; evap = []; // resume the CA from the restored net (CR P2)
          for (let i = 0; i < N; i++) if (waterNet[i] > 0 && waterNet[i] < 8) evap.push(i);
        }
      },
    };

    // silt tuning — named, not magic (r6c'): full canvas sweep every
    // SILT_EVERY·N/SILT_PROBES ticks ≈ 122k; half-life of an abandoned channel
    // ≈ 4 visits. The cursor guarantees coverage; random probes starve cells
    // for hundreds of kt (coupon-collector) — measured plateau was partly that.
    const SILT_EVERY = 600, SILT_PROBES = 80, SILT_P = 0.25;
    let siltI = 0;
    ctx.every('tick:cleanup', () => {
      // pheromone evaporation + soil drying on a /4 cadence with compounded
      // factors — x0.988⁴ / x0.9985⁴ are the same integrals, quarter the cell
      // passes (audit #3). The threshold band shrinks by <1% of a step.
      if (time.tick % 4 === 0) {
        const kP = 0.988 ** 4, kW = 0.9985 ** 4, kWear = 0.9992; // trample recovery: half-life ≈ 1.4 days
        for (const ch of ['food', 'alarm']) {
          const f = pheromone[ch];
          for (let i = 0; i < f.length; i++) if (f[i] > 0.004) f[i] *= kP;
        }
        for (let i = 0; i < N; i++) {
          if (wet[i] > 0.003 && !waterNet[i]) wet[i] *= kW;
          if (wear[i] > 0.001) { wear[i] *= kWear; if (wear[i] < 0.001) wear[i] = 0; }
          // earthworks silt back (r7e): stride lottery aligned to the /4 gate —
          // each cell 1 stage/~1000 ticks; holes are maintenance, not scars
          if (digs[i] > 0 && (((i >> 2) + (time.tick >> 2)) & 255) === 0) digs[i]--;
        }
      }
      if (time.tick % 1800 === 0) { reclassify(); dirty = true; } // season turn — biomes migrate (CR P1)
      if (time.tick % SILT_EVERY === 0) {
        // silt (r6c, cursor r6c'): canal cells that flowed once kept water
        // FOREVER (dropped from the evaporation frontier — the flood ratchet,
        // 98.9% of the map at t252k). Rotating sweep: bounded staleness, no lottery.
        for (let p = 0; p < SILT_PROBES; p++) {
          const i2 = siltI;
          siltI = (siltI + 1) % N;
          const lvl = waterNet[i2];
          if (lvl > 0 && lvl < 8) {
            const fed = [i2 - 1, i2 + 1, i2 - cols, i2 + cols].some((j) => j >= 0 && j < N && waterNet[j] > lvl);
            if (!fed && simRandom() < SILT_P) { waterNet[i2] = 0; wet[i2] *= 0.5; dirty = true; }
          }
        }
      }
      if (time.tick % 3 === 0) api.flowTick();
    });
    // a slow global season: monsoon fronts sweep the map on a long period
    ctx.every('tick:cleanup:fx', () => {
      // stray weather, season-weighted: monsoon edges rain 3x harder than the dry
      const dp = dayPhase();
      const seasonPressure = 0.5 + 0.5 * Math.sin(dp * Math.PI * 2);
      if (S.get('terrain.drift') && simRandom() < 0.006 + 0.018 * seasonPressure) { // r10dr
        const x = simRandom() * world.width, y = simRandom() * world.height;
        api.rain(x, y, 60 + simRandom() * 120, 0.25);
      }
    });

    Object.assign(api, { get dirty() { return dirty; }, invalidate() { dirty = true; } });
    ctx.provide(api);
    ctx.log('info', `terrain v3 — ${cols}×${rows} cell truth (blocky contract), ${Object.keys(T).length} biomes, weather`, 'terrain');
  },
};
