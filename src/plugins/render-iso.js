// src/plugins/render-iso.js — the SECOND eye: a 2:1 dimetric PIXEL-art
// painter over the same simulation truth. ON by default (r35); ?iso=0 opts
// back into the classic 2D painter beneath (this canvas paints above it,
// pointer-events: none so input still lands on the stage).
//
// The contract: src/core/iso.js owns the projection; THIS file only decides
// what paints and in which order. Terrain is prerendered ONCE to an
// offscreen — and it is VOLUMETRIC: every land tile extrudes from the
// height field (SE wall lit, SW wall shade), water is a LEVEL SURFACE at
// sea height with the bed seen through it, depth-graded; the map edge
// cliffs to the base plane. Parity audit: task/review/iso-parity.md.
// Creatures: hue from the species gene, 1px ramp-dark outline, flat shadow,
// elevation as a pure vertical lift (Filmation) — anatomy parity lands in
// the body commit; this file's header tracks the ledger.
// Sim-neutrality: this plugin only READS (3 kernel .get calls, no setters).

import { isoProject, isoUnproject, isoDepth } from '../core/iso.js';
import { T } from '../core/biomes.js';
import { phenotype } from '../core/genome.js'; // r116-cr1: the ONE near-field law — the iso eye hand-copied it twice
import { T2BAND, bandRGB } from './terrain.js'; // the shared albedo law — the game paints the field (r57)
import { abgr } from '../core/color.js';
import { bandOf, snowAlpha, canopyHueDelta } from '../core/season.js'; // r133: the year, one table for both painters
import { brainsprite } from '../ui/brainsprite.js'; // the brain-skin: plan→sprite, cached (audited)

const hex = abgr; // the packer is core law (CR M4)
const mul = (u, m) => {
  const f = (v) => Math.min(255, (v * m) | 0).toString(16).padStart(2, '0');
  return `#${f(u & 255)}${f((u >> 8) & 255)}${f((u >> 16) & 255)}`;
};
const mix = (a, b, t) => {
  const ch = (sh) => Math.round(((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * t);
  return `rgb(${ch(0)},${ch(8)},${ch(16)})`;
};
// the int-packed blend — mul() needs ints; the string mix would NaN to black
const mixI = (a, b, t) => {
  const ch = (sh) => Math.round(((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * t);
  return ch(0) | (ch(8) << 8) | (ch(16) << 16);
};

// the pixel ramp: one base per biome; walls/mottle/depth derive
const BASE = [
  hex(28, 52, 92), hex(36, 84, 128), hex(64, 138, 148), hex(222, 202, 152),
  hex(116, 156, 88), hex(52, 96, 60), hex(128, 124, 130), hex(232, 236, 242),
  hex(10, 10, 16), // r61 the VOID — the abyss where the world used to be
];
const ABYSS = hex(14, 28, 52); // the deep-water limit the bed grades toward
const TAU = Math.PI * 2;

export const renderIsoPlugin = {
  id: 'render-iso',
  version: '0.2.0',
  requires: ['input', 'time', 'world', 'settings'], // r116: the density dial reads it at boot
  setup(ctx) {
    if (typeof document === 'undefined') return; // headless boots: no eye
    // r35: the iso eye is the DEFAULT — ?iso=0 opts back into the classic
    // 2D painter (the parameter flips from opt-in to opt-out)
    if (new URLSearchParams(location.search).get('iso') === '0') return;

    const input = ctx.deps.input;
    const time = ctx.deps.time;
    const world = ctx.deps.world;
    // the scenario's catastrophes, visible (r15): meteor/bolt were emitted to
    // the void — no listener anywhere, extinction struck silently
    ctx.on('fx:meteor', (e) => fxList.push({ kind: 'meteor', x: e.x, y: e.y, t0: performance.now() }));
    ctx.on('fx:bolt', (e) => fxList.push({ kind: 'bolt', x: e.x, y: e.y, t0: performance.now() }));
    const stage = document.getElementById('stage');
    const cv = document.createElement('canvas');
    cv.id = 'stage-iso';
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    stage.after(cv);
    const g = cv.getContext('2d');
    const dprOf = () => {
      const v = ctx.kernel.get('settings')?.get?.('render.dpr');
      return v === '1' ? 1 : v === '2' ? 2 : Math.min(2, devicePixelRatio || 1);
    };
    let dpr = dprOf(); // r116: the density dial — the self-healing pw/ph compare below re-plates on change
    const K = 1.35; // screen px per world-unit pair-step (the 2:1 squash)
    let HS = 150; // the relief: extrusion px per unit elevation — NO flat world (r22: alpine, not mesa); r57.10: the flatness dial scales it per frame
    let sea = 0.29; // refreshed per frame from settings; the water level (elev units)
    const lookBrains = true; // r113: the sprite-render is the only render; the dial removed (r116-cr1: const — the legacy path is deleted)
    let tzNow = null;
    let drawN = 0, lastSig = '', lastDraw = 0, terrainRev = 0; // r114b the idle-canvas census

    // the standing height of the ground at a world point, in lift px:
    // land stands on its TERRACED elevation (the same quantization the
    // painter extrudes — feet on plateaus, not floating between steps);
    // water bodies stand at the LEVEL surface. the terraces ARE the block
    // scale: continuous relief's 1px walls read as seams, not blocks (r57).
    const STEPS = 18; // finer terracing: many small cliffs ridge-read; few big ones mesa-read (r22)
    // the relief SHAPE, shared by painter and lift (one quantization, two
    // users — the r21 coupling): pow>1 towers the peaks, keeps the plains.
    const RELIEF_POW = 1.5; // r22b: 1.6 ate the beaches into the submersion band; 1.5 keeps them
    let eMax = 1; // the map's own peak — the painter publishes it, the lift consumes it (r22c)
    // NORMALIZED relief (r22c): the height range spans 0..emax of the LIVING
    // map — every seed gets the full drama; a gentle seed's hill reads as
    // the mountain it locally is. Set per paintGround, shared with the lift.
    const relief = (e) => Math.round(Math.pow(Math.min(1, e / eMax), RELIEF_POW) * STEPS) / STEPS;
    // the anti-bleed hash — the facet's ghost, FULL-diamond now: a per-tile
    // tone variation that keeps neighbours distinct where the terraces level
    const hash = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
    const SEA_INSET = 4; // the drawn water plane sits this far below its level — banks lip over it (r22)
    const groundLift = (wx, wy) => {
      if (!tzNow) return 0;
      const cx = Math.min(tzNow.cols - 1, Math.max(0, (wx / tzNow.cell) | 0));
      const cy = Math.min(tzNow.rows - 1, Math.max(0, (wy / tzNow.cell) | 0));
      const i = cy * tzNow.cols + cx;
      const e = Math.min(1, tzNow.elev[i] ?? 0);
      if (tzNow.type[i] <= T.WATER) return Math.max(0, sea * HS - SEA_INSET); // the plane the eye draws (r22)
      return relief(e) * HS;
    };

    // -- the prerendered relief: the whole map ONCE --------------------------
    let ground = null, groundOx = 0, groundOy = 0, groundKey = '';
    // ── r133 the seasons, iso edition: the shared core tables, the band latch
    // forcing a full rebake on the year's turn, snow into the tile base (the
    // walls inherit it through the shade muls), the hue wheel into the canopies.
    const SNOW_U = hex(250, 250, 248);
    const ZERO_D = [0, 0, 0]; // the seasons-off delta
    // r134 the dig is the CELL: the bake darkens the square (blocky grid), the
    // pit decal retired. flooded digs tint canal-blue. the set rides the 2Hz
    // goods cadence; a change rect-rebakes the ground.
    const HOLE_SOIL = hex(38, 30, 20), HOLE_WATER = hex(36, 84, 128);
    let holeCellSet = null, holeFlood = null, holeSig = '';
    let seasonBand = 24, snowA = 0, hueD = [0, 0, 0], bakeBand = -1, seasonsOn = true;
    let bakeCtx = null, pendingRect = null; // r62: LOCAL ground repairs — the far map never repaints
    let bakeFullN = 0, bakeRectN = 0; // the probe counters (the r62 evidence)
    let lastFullBake = 0; // r127b the honest-rebake throttle
    // r57.13 the rebuild lands ~100ms AFTER the first post-click frame — the
    // genesis bake latched the PREVIOUS world's fields under the new key and
    // nothing re-fired (only cataclysm emits terrain:changed). every rebuild
    // re-opens the latch; the next frame rebakes the truth. the preview=game
    // law holds from the first painted frame, not a world-generation late.
    ctx.on('terrain:rebuilt', () => { groundKey = ''; terrainRev++; });
    // r114b hoisted OUT of the frame hook — they registered there per-frame
    // (a listener-add every frame = kernel snapshot rebuild every frame).
    // Event-registered once; the rev bumps the idle-gate's signature.
    ctx.on('settings:changed', ({ id }) => {
      if (String(id).startsWith('terrain.')) { groundKey = ''; terrainRev++; }
    });
    ctx.on('terrain:changed', (b) => { if (b?.x0 != null) pendingRect = b; else groundKey = ''; terrainRev++; });
    function paintGround(tz, seed, seaLevel, rich = 0.5, hi = 0.12, rect = null) {
      const { cols, rows, cell, type, elev } = tz;
      const moistA = tz.moist; // the living tint — meff rides the grid (r57 the shared albedo)
      // the preview's own albedo law — the field painted, not the class (r57)
      const ramp = (t, e, m) => { const c = bandRGB(T2BAND[t] ?? 4, e, m, rich, seaLevel, hi); return c[0] | (c[1] << 8) | (c[2] << 16); };
      // r62/historic: the boxed partial repaint — SUPERSEDED by the r127b
      // honest-rebake throttle at the call site (the wall-shadow composite
      // could never reproduce the global paint-order occlusion). the rect
      // branch remains for a future local path; today every dirty lands as
      // a full bake, 2.5/s — eMax re-quantizes honestly, no stale ghost.
      let RX0 = 0, RY0 = 0, RX1 = cols - 1, RY1 = rows - 1;
      if (rect) {
        // r127 the WALL-SHADOW band (the debugger's verdict, task/wiki/debug/
        // hole-square-terrace.md): a repainted column's walls drop ~2·HS/hh px
        // DOWN-s — the shadow reaches 25+ s-diagonals past the box, and every
        // unpainted tile there keeps stale wall pixels; the ghost terraces
        // compose from exactly that (209k wrong px on ONE carve, all beyond
        // the box, SE). the box extends s-ward (the southeast corner) by the
        // shadow; the north/west lips stay tight — nothing above the box can
        // be overdrawn by walls that only fall.
        const sh = Math.ceil((2 * HS) / (cell * K / 2)) + 6;
        RX0 = Math.max(0, ((rect.x0 / cell) | 0) - 4); RY0 = Math.max(0, ((rect.y0 / cell) | 0) - 4);
        RX1 = Math.min(cols - 1, Math.ceil(rect.x1 / cell) + sh);
        RY1 = Math.min(rows - 1, Math.ceil(rect.y1 / cell) + sh);
      }
      const inR = (cx2, cy2) => cx2 >= RX0 && cx2 <= RX1 && cy2 >= RY0 && cy2 <= RY1;
      if (!rect) {
        eMax = 0.0001;
        for (let i = 0; i < elev.length ?? 0; i++) if ((elev[i] ?? 0) > eMax) eMax = elev[i];
      }
      const hw = cell * K, hh = hw / 2; // the TRUE projected square (2:1)
      const zOf = (cx, cy) => (cx < 0 || cy < 0 || cx >= cols || cy >= rows ? 0 : relief(Math.min(1, elev[cy * cols + cx] ?? 0)) * HS);
      const c0 = isoProject(0, 0, 0, { k: K });
      const c1 = isoProject(cols * cell, 0, 0, { k: K });
      const c2 = isoProject(cols * cell, rows * cell, 0, { k: K });
      const c3 = isoProject(0, rows * cell, 0, { k: K });
      groundOx = Math.min(c0.sx, c1.sx, c2.sx, c3.sx) - 4;
      groundOy = Math.min(c0.sy, c1.sy, c2.sy, c3.sy) - HS - 4;
      if (!rect) {
        ground = document.createElement('canvas');
        ground.width = Math.ceil(Math.max(c0.sx, c1.sx, c2.sx, c3.sx) - groundOx) + 4;
        ground.height = Math.ceil(Math.max(c0.sy, c1.sy, c2.sy, c3.sy) - groundOy) + HS + 4;
        bakeCtx = ground.getContext('2d');
      }
      const q = bakeCtx;
      const X = (wx, wy) => isoProject(wx, wy, 0, { k: K });

      // THE COLUMN PASS — painter-ordered by the world diagonal s=x+y. Every
      // land tile extrudes its walls ALL THE WAY TO THE WORLD FLOOR: the
      // terrain is a solid mass standing on the plane, not plates with
      // shadowed lips. Later (nearer) tiles' tops occlude the deeper walls
      // behind them — the visible face is exactly the honest exposure.
      // The height is TERRACED (the blur2 field steps ~1px/cell otherwise);
      // the shape lives in relief() — the lift's very quantization (r21)
      const drawTile = (cx2, cy2) => {
        if (!inR(cx2, cy2)) return; // r62: the local repair's bounds
        const i = cy2 * cols + cx2, t = type[i];
        const zDep = relief(Math.min(1, elev[i] ?? 0)) * HS; // the TRUE height — the water's depth grade reads it
        // r57 the water plane: the bed renders FROM the shore's height, not
        // sunken terraces — the depth lives in the color grade, not geometry
        const z = t <= T.WATER ? Math.max(zDep, seaLevel * HS - SEA_INSET) : zDep;
        const { sx, sy } = X(cx2 * cell, cy2 * cell);
        const x = sx - groundOx, yTop = sy - groundOy - z;
        let base = BASE[t] ?? BASE[4];
        if (t === T.VOID) {
          // r61 the abyss: no walls, no lip — the tile CEASED; the pit floor
          // is the near-black, the faintest rim where it meets living ground
          q.fillStyle = base;
          q.beginPath();
          const hw2 = cell * K, hh2 = hw2 / 2;
          q.moveTo(x, yTop - hh2); q.lineTo(x + hw2, yTop); q.lineTo(x, yTop + hh2); q.lineTo(x - hw2, yTop);
          q.closePath(); q.fill();
          return;
        }
        const isWater = t <= T.WATER; // r57 the beach law: SHORE is SAND — the dry fringe ring (the veil for open water only)
        // r57 the shared albedo: land wears the FIELD — the very ramp the New-Game
        // preview sings, from the blurred elevation and the living moisture. the
        // class stays the gameplay truth; the color goes continuous.
          if (!isWater) {
            base = ramp(t, elev[i] ?? 0, moistA ? moistA[i] ?? 0.5 : 0.5);
            if (holeCellSet?.has(i)) base = mixI(base, holeFlood?.has(i) ? HOLE_WATER : HOLE_SOIL, holeFlood?.has(i) ? 0.85 : 0.88); // the dig IS the cell — the surface gone, bare pit (user); canal-blue when wet
            if (seasonsOn) { const sa = snowA * (t === T.SNOW ? 0.4 : 1); if (sa > 0.02) base = mixI(base, SNOW_U, sa); } // r133: the snow lie — land only; the faces whiten with it
          }
        const lit = isWater ? 1 - 0.55 * Math.min(1, Math.max(0, seaLevel - zDep / HS) / 0.22) // the grade from the TRUE depth
                            : (0.86 + 0.28 * (z / HS)) // r57 the height shade — the block's own tone by terraced height
                              * (0.94 + hash(cx2, cy2) * 0.12); // the anti-bleed whisper, full-diamond
        if (!isWater) {
          // the column: SE face lit, SW deep, BOTH to the floor (z drop).
          // high ground towers by geometry, not by a shadow multiplier.
          const drop = z;
          if (drop > 1) {
            // r57 the visualisation's wall law: CONSTANT contrast — the
            // preview's .84/.70 pair on every tile (the proudness fade read
            // as mush once the facet died; the block quilt IS the look)
            // r46 the shore clip: a wall whose across-face neighbour is water
            // dove to the WORLD FLOOR, painting dark mud far into the pool
            // under the 55%-alpha surface — the user's "black ring". the sea
            // plane ends the face: the cliff stops AT the waterline.
            // corners (cell-space): E=(cx+1,cy) S=(cx+1,cy+1) W=(cx,cy+1);
            // SE face E→S borders neighbour (1,0), SW face W→S borders (0,1)
            // — the rim table's own mapping, visually verified since r21.
            const seaYw = Math.max(1, seaLevel * HS - 2); // par with pass 3's seaY
            const wet = (dx5, dy5) => {
              const nx5 = cx2 + dx5, ny5 = cy2 + dy5;
              return nx5 >= 0 && ny5 >= 0 && nx5 < cols && ny5 < rows && type[ny5 * cols + nx5] <= T.WATER;
            };
            const wE = wet(1, 0), wW = wet(0, 1);
            const surfDrop = (wx3, wy3, topY) => Math.max(0, Math.min(drop, X(wx3, wy3).sy - groundOy - seaYw - topY));
            const dE = wE ? surfDrop((cx2 + 1) * cell, cy2 * cell, yTop + hh) : drop;
            const dS = (wE || wW) ? surfDrop((cx2 + 1) * cell, (cy2 + 1) * cell, yTop + hh * 2) : drop;
            const dW = wW ? surfDrop(cx2 * cell, (cy2 + 1) * cell, yTop + hh) : drop;
            q.fillStyle = mul(base, 0.84); // the preview's SE — constant, every tile (r57)
            q.beginPath();
            q.moveTo(x + hw, yTop + hh); q.lineTo(x, yTop + hh * 2);
            q.lineTo(x, yTop + hh * 2 + dS); q.lineTo(x + hw, yTop + hh + dE);
            q.closePath(); q.fill();
            q.fillStyle = mul(base, 0.70); // the SW — away from the light
            q.beginPath();
            q.moveTo(x - hw, yTop + hh); q.lineTo(x, yTop + hh * 2);
            q.lineTo(x, yTop + hh * 2 + dS); q.lineTo(x - hw, yTop + hh + dW);
            q.closePath(); q.fill();
          }
        }
        // r50 the water MASS: at the map rim the column shows its side —
        // surface to floor, the same grammar as the cliff walls (the user's
        // depth note: land read solid to the void, water a paper sheet). the
        // camera-facing rims only; the wall hangs below the surface line.
        if (isWater) {
          const seaZ2 = seaLevel * HS - SEA_INSET;
          const oob = (dx6, dy6) => { const nx6 = cx2 + dx6, ny6 = cy2 + dy6; return nx6 < 0 || ny6 < 0 || nx6 >= cols || ny6 >= rows; };
          if (oob(1, 0) || oob(0, 1)) {
            const sT = yTop + z + hh * 2 - seaZ2, sB = yTop + z + hh * 2; // shared S corner, surface→floor
            if (oob(1, 0)) { // the SE face — lit, parity with the land walls
              q.fillStyle = mul(hex(64, 118, 158), 0.8);
              q.beginPath();
              q.moveTo(x + hw, yTop + z + hh - seaZ2); q.lineTo(x, sT);
              q.lineTo(x, sB); q.lineTo(x + hw, yTop + z + hh);
              q.closePath(); q.fill();
            }
            if (oob(0, 1)) { // the SW face — shade
              q.fillStyle = mul(hex(64, 118, 158), 0.55);
              q.beginPath();
              q.moveTo(x - hw, yTop + z + hh - seaZ2); q.lineTo(x, sT);
              q.lineTo(x, sB); q.lineTo(x - hw, yTop + z + hh);
              q.closePath(); q.fill();
            }
          }
        }
        // the top face — height-lit albedo; the sea bed depth-graded.
        // biome seams: a border tile leans 35% toward the differing
        // neighbour's tone — the staircase edge becomes a ramp, not a wall
        let baseTop = base;
        if (!isWater) {
          // the two-tile falloff: border tiles lean hard (0.55) toward the
          // differing neighbour, the next ring out leans gently (0.25) —
          // the biome edge reads as a ramp, not a step (round-4 seed)
          let hit1 = null, hit2 = null; // [type, cell idx] — the lean reads the neighbour's own ramp
          for (const [dx3, dy3] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const nx3 = cx2 + dx3, ny3 = cy2 + dy3;
            if (nx3 < 0 || ny3 < 0 || nx3 >= cols || ny3 >= rows) continue;
            const nt = type[ny3 * cols + nx3];
            if (nt > T.WATER && nt !== t) { hit1 = [nt, ny3 * cols + nx3]; break; }
          }
          if (!hit1) {
            for (const [dx3, dy3] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
              const nx3 = cx2 + dx3, ny3 = cy2 + dy3;
              if (nx3 < 0 || ny3 < 0 || nx3 >= cols || ny3 >= rows) continue;
              const nt = type[ny3 * cols + nx3];
              if (nt > T.WATER && nt !== t) { hit2 = [nt, ny3 * cols + nx3]; break; }
            }
          }
          if (hit1) baseTop = mixI(base, ramp(hit1[0], elev[hit1[1]] ?? 0, moistA ? moistA[hit1[1]] ?? 0.5 : 0.5), 0.28); // hard isles (r21): the 2-ring wash blurred biomes into one slope
          else if (hit2) baseTop = mixI(base, ramp(hit2[0], elev[hit2[1]] ?? 0, moistA ? moistA[hit2[1]] ?? 0.5 : 0.5), 0.1);
        }
        const topFill = isWater ? mix(base, ABYSS, 1 - (lit - 0.45) / 0.55) : mul(baseTop, lit);
        q.fillStyle = topFill;
        q.beginPath();
        q.moveTo(x, yTop); q.lineTo(x + hw, yTop + hh); q.lineTo(x, yTop + hh * 2); q.lineTo(x - hw, yTop + hh);
        q.closePath(); q.fill();
        if (!isWater) {
          // r57 the visualisation law: the top face is ONE diamond, pure —
          // the facet half-tiles, rim keys, strata and sun-edges retired (the
          // user: 'triangle faces on top of blocks'). the ramp IS the texture;
          // the forest keeps the preview's canopy cap, full-diamond.
          if (t === T.FOREST) {
            q.fillStyle = 'rgba(20,40,16,.18)'; q.beginPath();
            q.moveTo(x, yTop); q.lineTo(x + hw, yTop + hh); q.lineTo(x, yTop + hh * 2); q.lineTo(x - hw, yTop + hh);
            q.closePath(); q.fill();
          }
        }
      };
      for (let sD = 0; sD <= cols + rows - 2; sD++) {
        const x0 = Math.max(0, sD - (rows - 1)), x1 = Math.min(cols - 1, sD);
        for (let cx2 = x0; cx2 <= x1; cx2++) drawTile(cx2, sD - cx2);
      }
      // PASS 3 — the water SURFACE: one level plane over the bed; depth reads
      // through the alpha, the foam marks the shore
      const seaY = Math.max(1, seaLevel * HS - SEA_INSET); // sunken: the shore reads as a bank, not a coplanar lip (r22)
      q.fillStyle = 'rgba(64,118,158,0.55)';
      for (let cy2 = 0; cy2 < rows; cy2++)
        for (let cx2 = 0; cx2 < cols; cx2++) {
          if (!inR(cx2, cy2)) continue; // r62
          if (type[cy2 * cols + cx2] > T.WATER) continue; // r57: the beach is dry — the veil washes open water only
          const { sx, sy } = X(cx2 * cell, cy2 * cell);
          const x = sx - groundOx, y = sy - groundOy - seaY;
          q.beginPath(); q.moveTo(x, y); q.lineTo(x + hw, y + hh); q.lineTo(x, y + hh * 2); q.lineTo(x - hw, y + hh);
          q.closePath(); q.fill();
        }
      // the foam: a light rim where the surface meets land — the whole
      // contact ring, not just west-adjacent tiles; the shimmer rides it
      shoreCells.length = 0;
      const landAt = (x2, y2) => x2 >= 0 && y2 >= 0 && x2 < cols && y2 < rows && type[y2 * cols + x2] > T.WATER; // r57: the beach counts as land
      q.fillStyle = 'rgba(240,236,210,0.45)'; // r46: the surf dot whispers, half-alpha read as dirt
      if (rect) shoreCells = shoreCells.filter(([wx, wy]) => !(wx / cell >= RX0 && wx / cell <= RX1 && wy / cell >= RY0 && wy / cell <= RY1));
      for (let cy2 = 0; cy2 < rows; cy2++)
        for (let cx2 = 1; cx2 < cols; cx2++) {
          if (!inR(cx2, cy2)) continue; // r62
          const i = cy2 * cols + cx2;
          if (type[i] <= T.WATER && (landAt(cx2 - 1, cy2) || landAt(cx2 + 1, cy2) || landAt(cx2, cy2 - 1) || landAt(cx2, cy2 + 1))) {
            const { sx, sy } = X(cx2 * cell, cy2 * cell);
            q.fillRect(sx - groundOx - 1, sy - groundOy - seaY - 1, 2, 2);
            shoreCells.push([cx2 * cell, cy2 * cell]);
          }
        }
      // the MINIMAP plate: the plain type map, 1px/cell — the same colors as
      // the main view (the r4 contract), rebuilt with the relief
      const mini = document.createElement('canvas');
      mini.width = cols; mini.height = rows;
      const mq = mini.getContext('2d');
      for (let cy2 = 0; cy2 < rows; cy2++)
        for (let cx2 = 0; cx2 < cols; cx2++) {
          const t2 = type[cy2 * cols + cx2];
          // r57 the beach law: the shore chip is the fringe sand (band 2 is
          // constant — no e/m dependence — so one rgb serves the whole ring)
          let mc = BASE[t2] ?? BASE[4];
          if (seasonsOn && t2 > T.WATER && t2 !== T.VOID) { const sa = snowA * (t2 === T.SNOW ? 0.4 : 1); if (sa > 0.02) mc = mixI(mc, SNOW_U, sa); } // r133-cr M1: the nav map wears the year — the eyes agree
          mq.fillStyle = t2 === T.SHORE && !seasonsOn ? `rgb(${bandRGB(2, 0, 0, 0, 0, 0).join(',')})` : mul(mc, 1);
          mq.fillRect(cx2, cy2, 1, 1);
        }
      miniTerrain = mini;
    }

    // -- the living layer: depth-keyed, diagonal-sorted, layer-tie-broken ---
    const drawables = [];
    const put = (x, y, layer, fn) => drawables.push({ d: isoDepth(x, y), layer, fn });
    let fogCv = null; // the vision-fog scratch, grown on demand
    let miniTerrain = null; // the 1px/cell plate, rebuilt with the ground
    let mmOrb = null; // r126 the finale's map-spiral seed — keyed by the hole ref, captured once
    let shoreCells = []; // the foam line, world coords — the shimmer's stage
    let fxList = []; // transient event fx — the world speaks when struck (r15)
    let holeCache = [], wallCache = [], goodsAt = 0; // the hands' tiles, 2Hz (the 2D cadence)

    function drawCreature(c, day, tick, zoom) {
      const lift = groundLift(c.x, c.y);
      const { sx, sy } = isoProject(c.x, c.y, 0, { k: K });
      const P = c.pheno;
      const baby = Math.max(0.55, Math.min(1, c.age / 400));
      const size = Math.max(1.6, (P?.size ?? 1) * baby * 2.2);
      const hue = c.species?.hue ?? P?.hue ?? 0;
      const sat = 55 + (P?.pattern ?? 0) * 25;
      const lum = 46 * (0.55 + day * 0.45) + 10;
      const tier = zoom >= 1.8 ? 3 : zoom >= 1.1 ? 2 : 0; // the 2D LOD ladder
      const y = sy - lift;
      if (zoom < 0.6) {
        // the dot tier: life at diorama range — herds read as colored
        // constellations (the iso answer to the 2D's GL dots); screen-px sized
        // (h∝1/zoom), 2.1 constant ≈ 7.1 screen px — herd dots read at full
        // zoom-out (the user's far-LOD bump; was 1.4/2.5px, dust at world view)
        const h = 2.1 / zoom;
        g.fillStyle = 'rgba(12,16,10,0.8)'; // the rim: contrast on any ground
        g.fillRect(sx - h * 1.7, y - h * 1.7, 3.4 * h, 3.4 * h);
        g.fillStyle = `hsl(${hue},${Math.min(70, sat + 10)}%,${Math.min(72, lum + 18)}%)`;
        g.fillRect(sx - h, y - h, 2 * h, 2 * h);
        return;
      }
      const col = {
        leg: `hsla(${hue},${sat}%,${lum - 14}%,0.92)`, legFar: `hsla(${hue},${sat}%,${lum - 22}%,0.8)`,
        foot: `hsla(${hue},${sat}%,${lum - 20}%,0.9)`, footFar: `hsla(${hue},${sat}%,${lum - 28}%,0.8)`,
        tail: `hsla(${hue},${sat}%,${lum}%,0.75)`, fin: `hsla(${hue},${sat}%,${lum - 6}%,0.6)`,
        spike: `hsla(${hue},${sat}%,${lum + 14}%,0.85)`, stalk: `hsla(${hue},${sat}%,${lum - 10}%,0.8)`,
        eye: `hsla(${hue},30%,${lum + 25}%,0.95)`, jaw: `hsla(${hue},40%,${lum + 10}%,0.9)`,
        body: `hsl(${hue},${sat}%,${lum}%)`, belly: `hsla(${hue},${sat}%,${lum + 14}%,0.5)`,
        stripe: `hsla(${(hue + 40) % 360},${sat}%,${lum + 12}%,0.5)`,
      };
      const planS = c._bplan?.size ?? 1; // (r116-cr1: the ternary with the dead 1 arm) cr2 P3: the shadow rides the BRAINPLAN silhouette — the sprite's corpus carries the size gene (0.6..1.5); the legacy ellipse alone left big-brain creatures on small shadows
      g.fillStyle = 'rgba(8,10,14,0.30)'; // the shadow: flat, on the ground
      g.beginPath(); g.ellipse(sx, y, size * 1.15 * planS, size * 0.42 * planS, 0, 0, TAU); g.fill();

      // -- THE BRAIN SKIN (look.brains): cached 4-view sprite, world-unit dest.
      // Feet anchor (85,140) design · box 170×160 · K scales silhouette to the
      // old 2·size ellipse. Flash here; every other overlay below, shared.
      { // r116-cr1: the skin path, unwrapped — lookBrains is const-true
        const K = size * 0.029; // world px per design unit — −20% (user: creatures dwarfed the trees; was .036)
        const movingB = (c.vel ?? 0) > 0.05;
        // WALL-clock cadence, effort-scaled ~1.1..3.2 poses/s — the old stridePhase
        // flip ran at tick-rate+dist (12Hz for runners) and the 4 poses read as
        // double limbs (user). 6 eased frames + slow clock + per-id phase offset
        // (herds don't stamp in unison). Fatigue shuffles: stance frames only.
        const enF = Math.min(1, Math.max(0, (c.energy ?? 1) / (c.maxEnergy ?? 1)));
        const vn = Math.min(1, (c.vel ?? 0) / Math.max(0.2, P?.speed ?? 1));
        const gaitN = ((c.pheno?.gait ?? 1.45) - 0.5) / 1.9; // the gene's norm — the stride blend the audit owed (user): neutral .85× at the founder's pace
        const phS = (performance.now() / 1000) * (1.1 + 2.1 * vn) * (0.7 + 0.6 * gaitN) + ((c.id?.charCodeAt(0) ?? 3) * 0.37);
        let frameB = movingB ? Math.floor(phS) % brainsprite.FRAMES : 0;
        if (movingB && enF < 0.35) frameB = [0, 3][Math.floor(phS * 0.6) % 2];
        const spr = brainsprite.entitySprite(c, frameB, brainsprite.tierFor(zoom));
        // dest = the 170×160 DESIGN box × K — never the bitmap size (that carries
        // tier-res AND plan-size; multiplying it here levitated far-tier bodies
        // and shifted every creature on the 1.8 tier crossover)
        g.drawImage(spr, sx - 85 * K, y - 140 * K, 170 * K, 160 * K);
        if ((c.damageFlash ?? 0) > 0) {
          g.fillStyle = `rgba(255,255,255,${Math.min(0.45, c.damageFlash / 30)})`;
          g.beginPath(); g.ellipse(sx, y - 58 * K, 30 * K, 21 * K, 0, 0, TAU); g.fill();
        }
        // ── the LIVE layer — vector marks over the cached skin; bodies that emote.
        // mood mouth · sleep lids · the carried goods, all via
        // the anchor sheet (rest-pose geometry, mirror-matched). Mid tier up; the
        // far tiers stay clean silhouettes. The marks draw in DESIGN space —
        // one implementation with the driver harness (task/brains-creature-driver.html).
        if (zoom >= 1.1 && c._bplan) {
          const viewB = brainsprite.viewOf(c.heading ?? 0);
          const A2 = brainsprite.anchors(c._bplan, viewB, (c.age ?? 0) / (c.pheno?.longevity ?? 9000), frameB);
          const bt = (performance.now() / 1000 + (c.id ?? 0) * 0.37) % 3.9; // THE BLINK, the studio's law verbatim: ~3.9s period, 160ms close-reopen, the phase hashed per creature — one painter, two clocks
          const blink = bt < 0.16 ? Math.sin((bt / 0.16) * Math.PI) : 0;
          g.save(); g.translate(sx, y); g.scale(K, K); // feet origin, 1 unit = 1 design px
          brainsprite.live(g, c._bplan, A2, { mood: c.mood, sleeping: c.sleeping, carry: c.carry, blink }, K);
          g.restore();
        }
      } // the skin path — the ONLY path (r113; the legacy vector anatomy deleted r116-cr1)

      // the health — a flat ground arc around the feet (iso halo, not a dial)
      if (input.selected === c) {
        const eFrac = Math.min(1, Math.max(0, c.energy / c.maxEnergy));
        if (eFrac < 0.999) {
          g.strokeStyle = `hsla(${120 * eFrac},80%,55%,0.9)`; g.lineWidth = 2 / zoom;
          g.beginPath();
          g.ellipse(sx, y + 1, size * 1.5, size * 0.66, 0, -Math.PI / 2, -Math.PI / 2 + eFrac * TAU);
          g.stroke();
        }
      }
    }

    // -- the pointer contract: the eye that draws the bodies does the picking.
    // screenToWorld/worldToScreen speak the ground plane; pick matches against
    // the PROJECTED body ellipse (+pad) — the click bbox now agrees with the
    // pixels. Camera/zoom read LIVE through the input dep.
    const bodyScale = (c) => Math.max(1.6, (c.pheno?.size ?? 1) * Math.max(0.55, Math.min(1, c.age / 400)) * 2.2);
    /** nametag height: above the SPRITE box when the skin is on (the box tops
     * ~140·K above the feet — the old 1.6·size buried the name in the head), the
     * legacy body height otherwise. */
    const tagLift = (c) => 140 * 0.029 * bodyScale(c) + 10; // r116-cr1: the skin arm only — the sprite box tops ~140·K above the feet
    ctx.provide({
      active: true,
      /** the ground lift in px at a world point — the ONE quantizer, published
       * for camera framing (input's follow bias); 0 before the first paint. */
      liftAt(x, y) { return tzNow ? groundLift(x, y) : 0; },
      bakes: () => ({ full: bakeFullN, rect: bakeRectN }), // r62 the bake census
      draws: () => drawN, // r114b the paint census — the idle-gate's proof
      screenToWorld(px, py) {
        const w = cv.clientWidth, h = cv.clientHeight, z = input.cam.zoom;
        const cp = isoProject(input.cam.x, input.cam.y, 0, { k: K });
        const sx = (px - w / 2) / z + cp.sx, sy = (py - h / 2) / z + cp.sy;
        // r35 LIFT-AWARE INVERSE: the ground RENDERS lift*z above its plane,
        // so the z0-inverse of a screen point lands lift/k too far up the
        // (1,1) diagonal — spawns appeared 2-3 tiles above the click on
        // hills. fixed-point the lift: 3 iterations < a tile of residual.
        let pt = isoUnproject(sx, sy, { k: K });
        for (let i = 0; i < 3; i++) {
          const L = tzNow ? groundLift(pt.x, pt.y) : 0;
          if (!L) break;
          pt = isoUnproject(sx, sy + L * z, { k: K });
        }
        return pt;
      },
      worldToScreen(x, y) {
        const w = cv.clientWidth, h = cv.clientHeight, z = input.cam.zoom;
        const p = isoProject(x, y, 0, { k: K });
        const cp = isoProject(input.cam.x, input.cam.y, 0, { k: K });
        return [(p.sx - cp.sx) * z + w / 2, (p.sy - cp.sy) * z + h / 2];
      },
      pick(px, py) {
        const w = cv.clientWidth, h = cv.clientHeight, z = input.cam.zoom;
        const cp = isoProject(input.cam.x, input.cam.y, 0, { k: K });
        let best = null, bd = 1e9;
        for (const c of world.all('creature')) {
          if (c.dead) continue;
          const p = isoProject(c.x, c.y, 0, { k: K });
          const s = bodyScale(c) * z; // the body lives in SCREEN px — the draw scales it
          const sx = (p.sx - cp.sx) * z + w / 2;
          const sy = (p.sy - cp.sy) * z + h / 2 - groundLift(c.x, c.y) * z - s * 0.55;
          const rx = s * 1.6 + 6, ry = s * 0.85 + 6; // the silhouette + a generous pad
          const dxn = (px - sx) / rx, dyn = (py - sy) / ry;
          const d = dxn * dxn + dyn * dyn;
          if (d <= 1 && d < bd) { bd = d; best = c; }
        }
        return best;
      },
      // the grab: the cam lives in world coords, but the pan is an ISO-space
      // shift (camIso −= screenΔ/z) — the map follows the hand 1:1 in pixels,
      // whichever way the diamond is turned. done in the eye, not inferred.
      panScreen(dx, dy) {
        const z = input.cam.zoom;
        const cp = isoProject(input.cam.x, input.cam.y, 0, { k: K });
        const nX = cp.sx - dx / z, nY = cp.sy - dy / z;
        const A = nX / K, B = (2 * nY) / K; // x−y=A, x+y=B
        input.cam.x = (A + B) / 2;
        input.cam.y = (B - A) / 2;
      },
    });

    ctx.on('settings:changed', (e) => { if (e?.id === 'render.dpr') dpr = dprOf(); }); // r116: live re-density
    // -- CR1-11: the frame-hook organs, hoisted (r114b doctrine — the hook registers
    // nothing per-frame). Per-frame state rides the args; the rest closes over setup
    // scope. Bodies moved verbatim: pixel-identical by construction.
    // drawSky — the wash + night starfield (r19; r24 parallelogram occlusion).
    const drawSky = (day, w, h, zoom, camP) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      const mixC = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
      const night = [16, 18, 38], dusk = [70, 52, 70], noon = [116, 166, 178];
      const c1 = day > 0.5 ? mixC(night, noon, (day - 0.5) * 2) : mixC(night, dusk, day * 2);
      sky.addColorStop(0, `rgb(${c1[0]},${c1[1]},${c1[2]})`);
      sky.addColorStop(1, '#141820');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);

      // the night sky earns its keep (r19): a hash-placed starfield and the
      // moon fade in as day falls — the diorama sits under a living sky.
      // stars OCCLUDE behind the terrain (drawn here, under the world); the
      // night veil's multiply keeps their brightness honest
      if (day < 0.55) {
        const nf = 1 - day / 0.55; // 0 at daybreak, 1 deep night
        const tS = performance.now() * 0.001;
        // THE r24 LESSON: the early stars sat at FIXED screen spots —
        // the map diamond covers ~80% of the screen at any centered camera,
        // so the ground blit occluded the whole sky (pixel census: zero).
        // The footprint is a PARALLELOGRAM (affine world->screen): sky =
        // outside it. Stars cull to the true sky. occlusion honest,
        // camera-live, 3 ops. (the moon: retired r124 — 'strange', user)
        const corn = (wx, wy) => { const p = isoProject(wx, wy, 0, { k: K }); return [(p.sx - camP.sx) * zoom + w / 2, (p.sy - camP.sy) * zoom + h / 2]; };
        const W2 = tzNow.cols * tzNow.cell, H2 = tzNow.rows * tzNow.cell;
        const c00 = corn(0, 0), c10 = corn(W2, 0), c01 = corn(0, H2);
        const ex = c10[0] - c00[0], ey = c10[1] - c00[1], fx = c01[0] - c00[0], fy = c01[1] - c00[1];
        const det = ex * fy - ey * fx || 1e-6;
        const inMap = (px, py) => {
          const dx = px - c00[0], dy = py - c00[1];
          const u = (dx * fy - dy * fx) / det, v = (ex * dy - ey * dx) / det;
          return u > -0.02 && u < 1.02 && v > -0.02 && v < 1.02; // whisker: halos read on-tile
        };
        g.fillStyle = '#dfe6f2';
        for (let i = 0; i < 110; i++) {
          const sx = ((i * 137.508) % 100) / 100 * w;
          const sy = ((i * 61.803) % 100) / 100 * h * 0.8;
          if (inMap(sx, sy)) continue; // behind the world: the blit would eat it
          const tw = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(tS * (0.6 + (i % 5) * 0.35) + i * 2.1)); // glimmer, not blink
          const a = nf * tw * (0.55 + 0.45 * ((i * 29) % 17) / 17);
          g.globalAlpha = +a.toFixed(3);
          const s = (i % 7 === 0) ? 2.2 : 1.4;
          g.fillRect(sx, sy, s, s);
        }
        g.globalAlpha = 1;
      } // r124: the moon retired — the user's verdict, 'strange'; the stars carry the night alone
    };

    // drawSelectionKit — the c3 screen-space overlay. The w2s projections carry the
    // camera: post-restore, or the double transform paints it into invisibility.
    const drawSelectionKit = (w, h, zoom, camP, seen, w2s) => {
      // a world circle → screen polygon: the shear IS the projection.
      // pie: close through the apex — a partial-arc fill otherwise
      // chord-collapses into a lens (the r20 "shield", user)
      const circPath = (wx, wy, r, n = 40, a0 = 0, a1 = TAU, pie = false) => {
        const path = new Path2D();
        if (pie) path.moveTo(...w2s(wx, wy));
        for (let i = 0; i <= n; i++) {
          const a = a0 + ((a1 - a0) * i) / n;
          const [px, py] = w2s(wx + Math.cos(a) * r, wy + Math.sin(a) * r);
          i || pie ? path.lineTo(px, py) : path.moveTo(px, py);
        }
        if (pie) path.closePath();
        return path;
      };
      const sel = input.selected;
      if (sel && !sel.dead && seen(sel.x, sel.y, 24)) {
        const lift = groundLift(sel.x, sel.y);
        const half = (sel.pheno?.visionSpan ?? 1) / 2, vis = sel.pheno?.vision ?? 20;
        const nearR = phenotype.nearField(sel.pheno?.size ?? 1); // the genome law, imported (r116-cr1: was hand-copied)
        // every ground-plane ring rides the LIFTED tile — the body stands on
        // the column top, not the z0 plane; without this the cone/rings/fog
        // slide downhill on hills (the detached-overlay bug)
        // r35: the translate is SCREEN px — zoom scale it or the kit
        // under-lifts at z>1 and floats below the body (the user's
        // ring-vs-creature detachment shot)
        g.save(); g.translate(0, -lift * zoom);
        // the near field: felt in all directions, up close
        g.fillStyle = 'rgba(180,220,255,0.05)';
        g.fill(circPath(sel.x, sel.y, nearR, 32));
        // the retinal cone — the FOV gene made visible; past its edges the
        // creature is blind, so the ui must not draw sight there (r8k)
        const cone = circPath(sel.x, sel.y, vis, 40, sel.heading - half, sel.heading + half, true);
        g.fillStyle = 'rgba(180,220,255,0.10)';
        g.fill(cone);
        g.strokeStyle = 'rgba(180,220,255,0.45)'; g.lineWidth = 1.2 / zoom;
        g.stroke(cone);
        // the percept's grain: the 3x3 retinotopic lattice, body-framed —
        // the ring arcs at the three radii, the sector dividers at ±PATCH_HALF
        g.strokeStyle = 'rgba(180,220,255,0.10)'; g.lineWidth = 1 / zoom;
        for (const rr of [vis / 3, (2 * vis) / 3, vis]) g.stroke(circPath(sel.x, sel.y, rr, 24, sel.heading - 1.35, sel.heading + 1.35));
        // the pulse ring + possession halo
        const pr = (sel.pheno?.size ?? 1) * 2 + Math.sin(performance.now() * 0.004) * 3;
        g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.6 / zoom;
        g.stroke(circPath(sel.x, sel.y, pr, 32, 0, TAU, 0));
        if (input.human?.creature === sel) {
          g.strokeStyle = 'rgba(255,230,120,0.9)'; g.lineWidth = 2 / zoom;
          g.stroke(circPath(sel.x, sel.y, (sel.pheno?.size ?? 1) * 2.6, 32));
        }
        g.restore();
        // the sector dividers — screen-space endpoints, lift-aware via w2s
        g.strokeStyle = 'rgba(180,220,255,0.30)'; g.lineWidth = 1 / zoom; // pinned: inherited body colors read as artifacts (r20)
        for (const s of [-1, 1]) {
          const a = sel.heading + s * 0.475;
          g.beginPath();
          const [x1, y1] = w2s(sel.x + Math.cos(a) * (vis / 3), sel.y + Math.sin(a) * (vis / 3), lift);
          const [x2, y2] = w2s(sel.x + Math.cos(a) * vis, sel.y + Math.sin(a) * vis, lift);
          g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        }
      }

      // the nametag — screen-space, unsheared, fog or not (the 2D shows it
      // whenever the selection lives and zoom>0.5)
      if (sel && !sel.dead && sel.species) {
        const [nx, ny] = w2s(sel.x, sel.y, groundLift(sel.x, sel.y) + tagLift(sel));
        g.font = '11px ui-sans-serif, system-ui';
        g.textAlign = 'center';
        g.lineWidth = 2.5; g.lineJoin = 'round'; // the halo: canopy-proof (r26)
        g.strokeStyle = 'rgba(12,16,10,0.55)';
        g.strokeText(`${sel.name ?? sel.species.name} · g${sel.generation}`, nx, ny);
        g.fillStyle = 'rgba(230,240,255,0.85)';
        g.fillText(`${sel.name ?? sel.species.name} · g${sel.generation}`, nx, ny);
      }
    };

    // the cataclysm — nuke & black hole (r56): the state machines live in
    // cataclysm.js; this is their only face. Particles are world-space
    // blocky rects; the z lift is px-denominated (ZPX per unit at zoom 1).
    // Drawn in the fx stratum: over entities, dramatic, transient.
    const drawCataclysm = (w, h, tick, camP, zoom) => {
      const cat = ctx.kernel.get('cataclysm');
      if (cat?.parts?.().n > 0 || cat?.fx?.().length) {
        const ZPX = 1.4;
        const { NUK: NUKT, MET: METT, HOLE: HOLET } = cat;
        const projC = (wx, wy, z) => {
          const p = isoProject(wx, wy, 0, { k: K });
          return [(p.sx - camP.sx) * zoom + w / 2, (p.sy - camP.sy) * zoom + h / 2 - groundLift(wx, wy) * zoom - z * ZPX * zoom];
        };
        // -- particles: blocky rects, kind-palette, fade by remaining life --
        // r58: fire/flash/spark render ADDITIVE — they are light sources now
        const P = cat.parts();
        const PAL = { smoke: ['#b6ad9e', '#a79d8c'], smoke2: ['#5d564b', '#6d675c'], fire: ['#ff9c3a', '#ffce6b'], dust: ['#b59a71', '#a58a60'], leaf: ['#7da05e', '#8fb46e'], spark: ['#ffe9a8', '#fff6d8'], debris: ['#6a5138', '#7a5f42'], flash: ['#ffffff', '#fff3c2'] };
        const LUMINOUS = { 2: 1, 5: 1, 7: 1 }; // kind indexes that glow
        const PK = cat.PKIND;
        let luminous = false;
        for (let i = 0; i < P.n; i++) {
          const rem = P.til[i] - tick;
          if (rem <= 0) continue;
          const [px, py] = projC(P.x[i], P.y[i], P.z[i]);
          if (px < -20 || px > w + 20 || py < -20 || py > h + 20) continue;
          const a = Math.min(1, rem / 70);
          const pal = PAL[PK[P.kind[i]]] ?? PAL.smoke;
          const s = Math.max(1.5, Math.round(P.sz[i] * zoom * (0.7 + 0.3 * a)));
          const lum = LUMINOUS[P.kind[i]];
          if (lum && !luminous) { g.globalCompositeOperation = 'lighter'; luminous = true; }
          if (!lum && luminous) { g.globalCompositeOperation = 'source-over'; luminous = false; }
          g.globalAlpha = a * (P.kind[i] === 7 ? 0.9 : lum ? 0.75 : 0.85);
          if (P.kind[i] === 5) g.globalAlpha *= 0.75 + 0.25 * Math.sin(tick * 0.6 + i); // the ember flicker
          g.fillStyle = pal[(i ^ tick) & 1];
          g.fillRect(Math.round(px - s / 2), Math.round(py - s / 2), s, s);
        }
        if (luminous) g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
        // -- the overlays: rings, discs, the hole's horizon --
        for (const f of cat.fx()) {
          const [fx0, fy0] = projC(f.x, f.y, 0);
          const T = tick - f.t0;
          const NUK = NUKT;
          if (f.kind === 'meteor') { // r61 THE METEOR: a standalone majestic — see cataclysm.js for the machine
            const M = METT;
            const Timp = M.approach + M.entry;
            // the shadow: the darkness gathering on the ground — day AND night
            if (T < Timp) {
              const u = Math.min(1, T / Timp);
              g.fillStyle = `rgba(8,10,14,${(0.10 + 0.30 * u).toFixed(3)})`;
              g.beginPath(); g.ellipse(fx0, fy0, (30 + 130 * u) * zoom, (15 + 65 * u) * zoom, 0, 0, TAU); g.fill();
            }
            // the ball's sky position + the plume
            let hx, hy, hz, br, vu = 0;
            if (T < M.approach) { const u = T / M.approach; hx = f.x - 700 + 270 * u; hy = f.y - 540 + 210 * u; hz = 380 - 80 * u; br = 9 + 5 * u; }
            else if (T < Timp) { const u = (T - M.approach) / M.entry, uu = u * u; vu = u; hx = f.x - 430 * (1 - uu); hy = f.y - 330 * (1 - uu); hz = 300 * (1 - uu); br = 24 + 67 * u; }
            if (T < Timp && br) {
              const [bx, by] = projC(hx, hy, hz);
              if (vu > 0.08) { // r62 the velocity streaks — the sky screams past
                const uu2 = Math.max(0, vu - 0.06) ** 2;
                const [tx2, ty2] = projC(f.x - 430 * (1 - uu2), f.y - 330 * (1 - uu2), 300 * (1 - uu2));
                g.globalCompositeOperation = 'lighter';
                for (const [o1, o2, wdt, al] of [[3, -2, 3.2, 0.5], [-2, 3, 2.2, 0.4], [0, 0, 4.2, 0.65]]) {
                  g.strokeStyle = `rgba(255,190,110,${al})`; g.lineWidth = wdt;
                  g.beginPath(); g.moveTo(tx2 + o1, ty2 + o2); g.lineTo(bx, by); g.stroke();
                }
                g.globalCompositeOperation = 'source-over';
              }
              g.globalCompositeOperation = 'lighter';
              g.fillStyle = 'rgba(255,140,40,0.5)';
              g.beginPath(); g.ellipse(bx, by, br * 1.25 * zoom, br * 0.8 * zoom, 0, 0, TAU); g.fill();
              g.fillStyle = 'rgba(255,220,130,0.75)';
              g.beginPath(); g.ellipse(bx, by, br * 0.8 * zoom, br * 0.5 * zoom, 0, 0, TAU); g.fill();
              g.globalCompositeOperation = 'source-over';
              g.fillStyle = 'rgba(30,26,22,0.85)'; // the dark round body
              g.beginPath(); g.ellipse(bx, by, br * 0.55 * zoom, br * 0.35 * zoom, 0, 0, TAU); g.fill();
            }
            // THE WHITE BLINKS: the air-entry and the impact — full-screen, eased in/out
            for (const [t0e, dur, peak] of [[M.approach + 40, 46, 0.75], [Timp, 30, 0.95]]) {
              if (T >= t0e && T < t0e + dur) {
                const u = (T - t0e) / dur;
                const a = Math.sin(u * Math.PI) ** 1.5 * peak; // the ease in/out
                g.globalCompositeOperation = 'lighter';
                g.fillStyle = `rgba(255,250,240,${a.toFixed(3)})`;
                g.fillRect(0, 0, w, h);
                g.globalCompositeOperation = 'source-over';
              }
            }
            // the impact's fire heart + the crater glow
            const TBm = T - Timp;
            if (TBm >= 0 && TBm < 500) {
              g.globalCompositeOperation = 'lighter';
              g.fillStyle = `rgba(255,150,50,${(0.4 * (1 - TBm / 500)).toFixed(3)})`;
              g.beginPath(); g.ellipse(fx0, fy0, 46 * zoom, 24 * zoom, 0, 0, TAU); g.fill();
              g.globalCompositeOperation = 'source-over';
            }
            if (TBm >= 0) { // the ground remembers: the meteor's char
              const sA = 0.4 * Math.max(0, 1 - TBm / 2600);
              if (sA > 0.01) {
                g.fillStyle = `rgba(30,26,20,${sA.toFixed(3)})`;
                g.beginPath(); g.ellipse(fx0, fy0, M.craterR * 0.9 * zoom, M.craterR * 0.45 * zoom, 0, 0, TAU); g.fill();
              }
            }
          } else if (f.kind === 'nuke') {
            if (T < NUK.build) { // the build: converging target rings + center mark — 10x the telegraph
              const u = T / NUK.build;
              const rr = (1 - u) * 300 + 30;
              g.strokeStyle = `rgba(255,214,150,${(0.25 + 0.45 * u).toFixed(3)})`;
              g.lineWidth = 2.2;
              g.setLineDash([9, 13]);
              g.beginPath(); g.ellipse(fx0, fy0, rr * 2.2 * zoom, rr * 1.15 * zoom, 0, 0, TAU); g.stroke();
              g.beginPath(); g.ellipse(fx0, fy0, rr * 1.2 * zoom, rr * 0.62 * zoom, 0, 0, TAU); g.stroke();
              g.setLineDash([]);
              g.fillStyle = `rgba(255,240,200,${(0.4 + 0.5 * Math.sin(T * 0.2)).toFixed(3)})`;
              const ap = 5 * zoom;
              g.fillRect(fx0 - ap / 2, fy0 - ap / 2, ap, ap); // the arm point
            }
            const TB = T - NUK.build;
            if (TB >= 0 && TB < 26) { // r61 THE FULL WHITE: the atomic moment — the screen IS the bomb
              const u = TB / 26;
              const a = Math.min(1, 0.2 + 1.3 * Math.sin(u * Math.PI) ** 1.2) * (1 - u * 0.4);
              g.globalCompositeOperation = 'lighter';
              g.fillStyle = `rgba(255,250,242,${a.toFixed(3)})`;
              g.fillRect(0, 0, w, h);
              for (let k = 0; k < 14; k++) { // the light rays: the blast in every direction
                const a2 = (k / 14) * TAU + 0.2;
                const r1 = 60 + u * 500, r2 = r1 + 90;
                g.strokeStyle = `rgba(255,240,200,${(0.4 * (1 - u)).toFixed(3)})`;
                g.lineWidth = 2.4;
                g.beginPath();
                g.moveTo(fx0 + Math.cos(a2) * r1 * zoom, fy0 + Math.sin(a2) * r1 * 0.55 * zoom);
                g.lineTo(fx0 + Math.cos(a2) * r2 * zoom, fy0 + Math.sin(a2) * r2 * 0.55 * zoom);
                g.stroke();
              }
              g.globalCompositeOperation = 'source-over';
            }
            if (TB >= 0 && TB < 30) { // r60 THE WHITE BLAST: an expanding annulus of pure light — both arms
              const u = TB / 30;
              g.globalCompositeOperation = 'lighter';
              g.strokeStyle = `rgba(255,252,240,${(0.85 * (1 - u)).toFixed(3)})`;
              g.lineWidth = 10 - 6 * u;
              g.beginPath(); g.ellipse(fx0, fy0, (30 + 420 * u) * zoom, (15 + 210 * u) * zoom, 0, 0, TAU); g.stroke();
              g.fillStyle = `rgba(255,250,235,${(0.3 * (1 - u)).toFixed(3)})`;
              g.beginPath(); g.ellipse(fx0, fy0, (30 + 300 * u) * zoom, (15 + 150 * u) * zoom, 0, 0, TAU); g.fill();
              g.globalCompositeOperation = 'source-over';
            }
            if (TB >= 0 && TB < 160) { // THE FIREBALL: the growing incandescent ball at the base (r59)
              const u = TB / 160;
              const fr = (14 + 66 * u) * zoom;
              const fz = fy0 - (6 + 26 * u) * ZPX * zoom * 0.4;
              g.globalCompositeOperation = 'lighter';
              g.fillStyle = `rgba(255,236,180,${(0.5 * (1 - u * 0.4)).toFixed(3)})`;
              g.beginPath(); g.ellipse(fx0, fz, fr * 0.55, fr * 0.3, 0, 0, TAU); g.fill(); // the white core
              g.fillStyle = `rgba(255,180,70,${(0.4 * (1 - u * 0.3)).toFixed(3)})`;
              g.beginPath(); g.ellipse(fx0, fz, fr * 0.85, fr * 0.46, 0, 0, TAU); g.fill(); // the yellow body
              g.fillStyle = `rgba(255,120,40,${(0.3 * (1 - u * 0.2)).toFixed(3)})`;
              g.beginPath(); g.ellipse(fx0, fz, fr, fr * 0.55, 0, 0, TAU); g.fill(); // the red rim
              g.globalCompositeOperation = 'source-over';
            }
            if (TB >= 0 && TB < 600) { // the BURNING RING: the crater rim is a circle of fire (r59)
              g.globalCompositeOperation = 'lighter';
              const rr0 = NUK.craterR * 0.85;
              for (let k = 0; k < 26; k++) {
                const a = (k / 26) * TAU + Math.sin(TB * 0.05 + k) * 0.1;
                const jx = Math.sin(a * 13.7) * 7, jy = Math.cos(a * 7.3) * 7;
                const [px, py] = projC(f.x + Math.cos(a) * rr0 + jx, f.y + Math.sin(a) * rr0 + jy, 1 + (TB % 7) * 0.2);
                const fl = 0.35 + 0.3 * Math.sin(TB * 0.31 + k * 2.7);
                g.fillStyle = `rgba(255,${150 + 60 * Math.sin(TB * 0.2 + k) | 0},40,${(Math.max(0, fl * (1 - TB / 700))).toFixed(3)})`;
                const bs = Math.round((2.5 + 1.5 * Math.sin(TB * 0.2 + k * 1.3)) * zoom + 2);
                g.fillRect(Math.round(px), Math.round(py), bs, bs + 1);
              }
              g.globalCompositeOperation = 'source-over';
            }
            if (TB >= 0 && TB < NUK.shock) { // the shockwave: a FOUR-LAYER front + streak sparks (r59)
              const u = TB / NUK.shock, r = u * NUK.radius;
              g.globalCompositeOperation = 'lighter';
              g.fillStyle = `rgba(255,190,110,${(0.10 * (1 - u * 0.7)).toFixed(3)})`;
              g.beginPath(); g.ellipse(fx0, fy0, Math.max(1, r * 1.7 * zoom), Math.max(1, r * 0.85 * zoom), 0, 0, TAU); g.fill(); // the ground light-wash
              g.strokeStyle = `rgba(255,190,110,${(0.4 * (1 - u * 0.5)).toFixed(3)})`;
              g.lineWidth = 14; // the heated-air band hugging the front
              g.beginPath(); g.ellipse(fx0, fy0, r * 1.9 * zoom, r * 0.95 * zoom, 0, 0, TAU); g.stroke();
              g.strokeStyle = `rgba(255,248,224,${(0.9 * (1 - u * 0.55)).toFixed(3)})`;
              g.lineWidth = 3.2;
              g.setLineDash([14, 9]); // the white-hot front, blocky-dashed
              g.beginPath(); g.ellipse(fx0, fy0, r * 2.1 * zoom, r * 1.05 * zoom, 0, 0, TAU); g.stroke();
              g.setLineDash([]);
              for (let k = 0; k < 20; k++) { // the speed streaks: radial light lines at the front
                const a = (k / 20) * TAU + tick * 0.01;
                const rr1 = r * 1.5, rr2 = r * 1.5 + 26;
                const [x1, y1] = projC(f.x + Math.cos(a) * rr1, f.y + Math.sin(a) * rr1, 2);
                const [x2, y2] = projC(f.x + Math.cos(a) * rr2, f.y + Math.sin(a) * rr2, 2);
                g.strokeStyle = `rgba(255,230,180,${(0.5 * (1 - u)).toFixed(3)})`;
                g.lineWidth = 1.6;
                g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
              }
              g.globalCompositeOperation = 'source-over';
              g.strokeStyle = `rgba(180,150,110,${(0.5 * (1 - u)).toFixed(3)})`;
              g.lineWidth = 4; // the dust ring
              g.beginPath(); g.ellipse(fx0, fy0, r * 2.5 * zoom, r * 1.25 * zoom, 0, 0, TAU); g.stroke();
              g.strokeStyle = `rgba(230,225,210,${(0.22 * (1 - u)).toFixed(3)})`;
              g.lineWidth = 2; // the vapor ring trailing
              g.beginPath(); g.ellipse(fx0, fy0, r * 2.9 * zoom, r * 1.45 * zoom, 0, 0, TAU); g.stroke();
            }
            if (TB >= NUK.shock && T < NUK.scar) { // the char: the ground remembers (r33 law, blocky grade)
              const uT = (T - NUK.build - NUK.shock) / (NUK.scar - NUK.build - NUK.shock);
              const sA = 0.12 + 0.42 * (1 - uT); // r58: the burn FADES TO A FLOOR — radiated earth, not a cleanup
              const cr = NUK.craterR; // r56.1: the 300w char field — the scorched earth reads
              for (let a = 0; a < TAU; a += 0.35) {
                for (let rr = 10; rr < cr; rr += 16) {
                  const jx = (Math.sin(a * 12.9 + rr) * 0.5) * 4, jy = (Math.cos(a * 7.3 + rr * 1.7) * 0.5) * 4;
                  const [cx2, cy2] = projC(f.x + Math.cos(a) * rr + jx, f.y + Math.sin(a) * rr + jy, 0);
                  const smolder = uT < 0.45 ? 0.75 + 0.25 * Math.sin(tick * 0.11 + rr * 3.1 + a * 7) : 1; // the embers breathe, then ash rests
                  g.fillStyle = `rgba(40,36,26,${Math.min(0.85, sA * (rr > cr * 0.6 ? 0.5 : 0.9) * smolder).toFixed(3)})`;
                  const bs = Math.round((2 + (rr % 5)) * zoom);
                  g.fillRect(Math.round(cx2), Math.round(cy2), bs, bs - 1);
                }
              }
              // the hot core, early
              if (TB < 600) {
                g.globalCompositeOperation = 'lighter';
                g.fillStyle = `rgba(255,150,60,${(0.5 * (1 - TB / 600)).toFixed(3)})`;
                g.beginPath(); g.ellipse(fx0, fy0, 30 * zoom, 16 * zoom, 0, 0, TAU); g.fill();
                g.globalCompositeOperation = 'source-over';
              }
            }
            if (TB > 30 && TB < NUK.column) { // THE MUSHROOM: blocky geometry — the icon; the particles are its wisps
              const u = Math.min(1, TB / NUK.column);
              const rise = Math.min(1, TB / 420); // the quick rise, the slow spread — 10x tower
              const hPx = (70 + 430 * rise) * ZPX * zoom;
              const capR = (16 + 300 * u) * zoom; // r59: blooms FROM the fireball, not full-born
              const capY = fy0 - hPx;
              const wob = Math.sin(TB * 0.11) * 6;
              // the stem: a tapered dark column
              const sw = 16 * zoom;
              g.fillStyle = 'rgba(86,80,70,0.88)';
              g.beginPath();
              g.moveTo(fx0 - sw, fy0);
              g.lineTo(fx0 - sw * 0.7, capY + 4);
              g.lineTo(fx0 + sw * 0.7, capY + 4);
              g.lineTo(fx0 + sw, fy0);
              g.closePath(); g.fill();
              if (TB < 420) { // r59 the backlight: the fire still lives inside the column
                g.globalCompositeOperation = 'lighter';
                g.fillStyle = `rgba(255,150,60,${(0.28 * (1 - TB / 420)).toFixed(3)})`;
                g.fillRect(fx0 - sw * 0.45, capY + 6 * zoom, sw * 0.9, Math.max(0, fy0 - capY - 8 * zoom));
                g.globalCompositeOperation = 'source-over';
              }
              // the cap: the toadstool — a fat dome + the overhang ring, dark under, lit top
              g.fillStyle = 'rgba(196,188,172,0.94)';
              g.beginPath(); g.ellipse(fx0 + wob * zoom, capY - 2 * zoom, capR * 0.86, capR * 0.5, 0, Math.PI, TAU); g.fill(); // the dome (top half)
              g.fillStyle = 'rgba(160,152,138,0.92)';
              g.beginPath(); g.ellipse(fx0 + wob * zoom, capY, capR, capR * 0.34, 0, 0, TAU); g.fill(); // the full rim — the overhang
              if (TB < 420) { // r58 the incandescent rim: the cap glows while it is fire, cooling to smoke
                const heat = 1 - TB / 420;
                g.globalCompositeOperation = 'lighter';
                g.strokeStyle = `rgba(255,${140 + 80 * heat | 0},60,${(0.55 * heat).toFixed(3)})`;
                g.lineWidth = 2.5 + 2 * heat;
                g.beginPath(); g.ellipse(fx0 + wob * zoom, capY, capR * 1.02, capR * 0.38, 0, 0, TAU); g.stroke();
                g.globalCompositeOperation = 'source-over';
              }
              g.fillStyle = 'rgba(70,64,54,0.55)'; // the under-shadow
              g.beginPath(); g.ellipse(fx0, capY + 1.6 * zoom, capR * 0.82, capR * 0.2, 0, 0, Math.PI); g.fill();
              if (TB < 200) { // the fireball glow inside the cap, cooling
                g.fillStyle = `rgba(255,${150 + 60 * (1 - TB / 200) | 0},60,${(0.5 * (1 - TB / 200)).toFixed(3)})`;
                g.beginPath(); g.ellipse(fx0, capY + 2, capR * 0.5, capR * 0.24, 0, 0, TAU); g.fill();
              }
            }
            if (TB >= 0 && TB < 160) { // the mushroom's shadow-stem: a dark column under the particles
              const hC = 60 + 380 * Math.min(1, TB / 420);
              g.fillStyle = 'rgba(40,36,30,0.18)';
              g.fillRect(fx0 - 22 * zoom, fy0 - hC * ZPX * zoom, 44 * zoom, hC * ZPX * zoom);
            }
          } else if (f.kind === 'hole') {
            const HOLE = HOLET;
            const R = f.r * zoom;
            if (f.phase === 'build') { // r60 the ARM MARKER: the build is never invisible — violet converging rings
              const u = (tick - f.t0) / HOLE.build;
              g.strokeStyle = `rgba(190,190,255,${(0.3 + 0.4 * u).toFixed(3)})`;
              g.lineWidth = 1.8;
              g.setLineDash([6, 9]);
              const rr = (1 - u) * 60 + 10;
              g.beginPath(); g.ellipse(fx0, fy0, rr * 2 * zoom, rr * zoom, 0, 0, TAU); g.stroke();
              g.beginPath(); g.ellipse(fx0, fy0, rr * 1.1 * zoom, rr * 0.55 * zoom, 0, 0, TAU); g.stroke();
              g.setLineDash([]);
            }
            // the funnel: the world bends DOWN into the mouth — nested sinking rings (r58)
            for (let k = 3; k >= 1; k--) {
              g.strokeStyle = `rgba(8,8,14,${(0.16 - 0.03 * k).toFixed(3)})`;
              g.lineWidth = 2;
              g.beginPath(); g.ellipse(fx0, fy0 + k * 2.2, R * (1 + 0.3 * k), R * (1 + 0.3 * k) * 0.5, 0, 0, TAU); g.stroke();
            }
            // the ground dip: a darkened pool under everything
            g.fillStyle = 'rgba(12,12,18,0.30)';
            g.beginPath(); g.ellipse(fx0, fy0, R * 1.25, R * 0.62, 0, 0, TAU); g.fill();
            // the horizon: black disc, blocky rim steps
            for (let stp = 2; stp >= 0; stp--) {
              g.fillStyle = ['#0a0a10', '#131320', '#1d1d30'][stp];
              g.beginPath(); g.ellipse(fx0, fy0, R * (1 - stp * 0.18), R * (1 - stp * 0.18) * 0.52, 0, 0, TAU); g.fill();
            }
            // the photon ring + spin highlights
            g.strokeStyle = 'rgba(255,236,180,0.75)'; g.lineWidth = 1.4;
            g.beginPath(); g.ellipse(fx0, fy0, R * 1.06, R * 0.55, 0, 0, TAU); g.stroke();
            // r58 the lensing arc: light bent ABOVE the plane — the hole has a face
            g.globalCompositeOperation = 'lighter';
            g.strokeStyle = 'rgba(255,240,200,0.4)'; g.lineWidth = 2;
            g.beginPath(); g.ellipse(fx0, fy0 - R * 0.18, R * 0.72, R * 0.4, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
            g.globalCompositeOperation = 'source-over';
            g.strokeStyle = 'rgba(255,246,214,0.5)';
            for (let k = 0; k < 3; k++) {
              const a0 = f.spin + (k * TAU) / 3;
              g.beginPath(); g.ellipse(fx0, fy0, R * 1.14, R * 0.59, 0, a0, a0 + 0.9); g.stroke();
            }
            if (f.phase === 'collapse') { // the final pulse ring — the render radius, decoupled from the kill reach
              const TC = T - HOLE.build - HOLE.feed;
              if (TC >= 0 && TC < HOLE.collapse) {
                const u = TC / HOLE.collapse;
                const rr = (f.r * 1.3 + TC * 0.5) * zoom;
                g.strokeStyle = `rgba(255,250,230,${(0.8 * (1 - u)).toFixed(3)})`;
                g.lineWidth = 3;
                g.beginPath(); g.ellipse(fx0, fy0, rr * 2, rr, 0, 0, TAU); g.stroke();
              }
            }
          }
        }
      }
    }

    // the event fx — meteor shock-ring, bolt from the sky; screen-space
    // via the lift-honest projection, transient, above the veil (a night
    // strike should GLOW) (r15)
    const nowFx = performance.now();
    fxList = fxList.filter((f) => nowFx - f.t0 < (f.kind === 'bolt' ? 450 : f.kind === 'meteor' ? 2200 : 700));
    for (const f of fxList) {
      const life = f.kind === 'bolt' ? 450 : f.kind === 'meteor' ? 2200 : 700;
      const age = (nowFx - f.t0) / life;
      const pF = isoProject(f.x, f.y, 0, { k: K });
      const xF = (pF.sx - camP.sx) * zoom + w / 2;
      const yF = (pF.sy - camP.sy) * zoom + h / 2 - groundLift(f.x, f.y) * zoom;
      if (f.kind === 'bolt') {
        const aF = 1 - age;
        g.strokeStyle = `rgba(255,248,214,${(0.9 * aF).toFixed(3)})`;
        g.lineWidth = 2.2;
        g.beginPath();
        let jx = xF, jy = yF - 110 * zoom;
        g.moveTo(jx, jy);
        for (let seg = 0; seg < 5; seg++) {
          jx = xF + (Math.random() - 0.5) * 17 * (1 - seg / 5) * zoom;
          jy = yF - 110 * zoom + ((seg + 1) / 5) * 110 * zoom;
          g.lineTo(jx, jy);
        }
        g.stroke();
        g.fillStyle = `rgba(255,244,200,${(0.5 * aF).toFixed(3)})`;
        g.beginPath();
        g.ellipse(xF, yF, (15 + 22 * age) * zoom, (8 + 12 * age) * zoom, 0, 0, TAU);
        g.fill();
      } else {
        const ease = 1 - (1 - age) * (1 - age);
        if (age < 0.32) { // the shock-ring: the blast telegraph (r33)
          g.strokeStyle = `rgba(255,214,150,${(0.85 * (1 - age / 0.32)).toFixed(3)})`;
          g.lineWidth = 2.5;
          g.beginPath();
          const rAge = age / 0.32;
          g.ellipse(xF, yF, (7 + 46 * ease) * 2.4 * zoom, (4 + 26 * ease) * 2.4 * zoom, 0, 0, TAU);
          g.stroke();
          if (age < 0.25) { // the impact flash
            g.fillStyle = `rgba(255,236,190,${(0.7 * (1 - age * 4)).toFixed(3)})`;
            g.beginPath();
            g.ellipse(xF, yF, 20 * zoom, 11 * zoom, 0, 0, TAU);
            g.fill();
          }
        } else {
          // the scar: the ground remembers the strike (r33) — a charred
          // ellipse fading over the remainder. r34: the 0.24-peak fade
          // was a squint on grass; 0.55 peak, slow pow tail — readable
          // for the whole window, continuous with the ring's exit.
          const sA = 0.55 * Math.pow(1 - age, 1.1);
          g.fillStyle = `rgba(40,36,26,${sA.toFixed(3)})`;
          g.beginPath();
          g.ellipse(xF, yF, 34 * zoom, 15 * zoom, 0, 0, TAU);
          g.fill();
        }
      }
    };

    ctx.every('frame', () => {
      // self-healing size: layout may land after setup (the 300x150 default trap)
      const pw = (cv.clientWidth * dpr) | 0, ph = (cv.clientHeight * dpr) | 0;
      if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; groundKey = ''; }
      if (!pw || !ph) return;
      const gd = ctx.kernel.get('terrain')?.grid; // the read-only cell view
      if (!gd?.cols) return;
      tzNow = gd;
      const S = ctx.kernel.get('settings');
      seasonsOn = S ? S.get('render.seasons') !== false : true; // r133: the iso reads per-frame — no boot race, no listener
      const cl = ctx.kernel.get('climate');
      seasonBand = seasonsOn && cl?.yearPhase != null ? bandOf(cl.yearPhase) : 24;
      snowA = snowAlpha(seasonBand);
      hueD = seasonsOn ? canopyHueDelta(seasonBand) : ZERO_D;
      sea = S?.get?.('terrain.sea') ?? 0.29;
      HS = 150 * (1 - 0.65 * (S?.get?.('terrain.flatness') ?? 0)); // r57.10 the amplitude — the WHOLE-MAP flatness: the walls, the sea plane and the lift ride one let
      // r114b the idle canvas: a paused world repaints NOTHING. The frame
      // phase still walks (the 30Hz heartbeat) but the draw — bake included —
      // skips while the scene signature holds: cam/zoom/viewport/day-tick/
      // selection/layer-count/terrain-rev, or 450ms since the last paint
      // (star twinkle, probe pins: stale at most half a second). The glass
      // panes recomposite only when these pixels change — the pause-fan's
      // last multiplier, cut at the source.
      const tNow = performance.now(), run = time?.running ?? true;
      const sig = `${input.cam.x.toFixed(1)}|${input.cam.y.toFixed(1)}|${input.cam.zoom.toFixed(4)}|${pw}x${ph}|${Math.round(time.daylight * 200)}|${pendingRect ? 1 : 0}|${terrainRev}|${seasonBand}|${input.selected?.id ?? '-'} // r116-cr1: the id, not [object Object] — selection switches must invalidate; r133: the year turn redraws`
      if (!run && sig === lastSig && tNow - lastDraw < 450) return;
      lastSig = sig; lastDraw = tNow; drawN++;
      const seed = S?.get?.('terrain.seed') ?? 0;
      const key = `${gd.cols}x${gd.rows}@${seed}:${sea.toFixed(3)}`;
      if (!ground || key !== groundKey || bakeBand !== seasonBand) { bakeBand = seasonBand; groundKey = key; pendingRect = null; bakeFullN++; lastFullBake = performance.now(); paintGround(gd, seed, sea, S?.get?.('terrain.richness') ?? 0.5, S?.get?.('terrain.mountains') ?? 0.12); } // r133: the year's turn rebakes
      else if (pendingRect && ground) {
        // r127b THE HONEST REBAKE: the partial path's wall-shadow composite can
        // never reproduce the global paint-order occlusion — the ghost terrace
        // lived in exactly that gap (the debugger's 209k-px proof; two
        // geometric repairs only shrank it). the full bake, throttled to
        // 2.5/s: the truth, ~100ms, only while a cataclysm barrages. the
        // pending box survives the wait and the full pass supersedes it —
        // every tile, the painter-order intact, no stale pixel survives.
        if (performance.now() - lastFullBake > 400) {
          lastFullBake = performance.now();
          pendingRect = null; bakeFullN++; bakeRectN++; // both counters: a rect asked, a full answered
          paintGround(gd, seed, sea, S?.get?.('terrain.richness') ?? 0.5, S?.get?.('terrain.mountains') ?? 0.12);
        } // else: hold the pending; the next frame retries — the coalesce is the throttle
      } // r62 the local repair, retired to the throttle above
      // r62: a boxed payload repairs LOCALLY; bare truthiness = the full rebake (settings, regen).
      // (the terrain settings:changed / terrain:changed listeners live at setup now — the r114b hoist)
      const w = cv.width / dpr, h = cv.height / dpr;
      const day = time.daylight;
      const { zoom } = input.cam;
      const camP = isoProject(input.cam.x, input.cam.y, 0, { k: K });
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawSky(day, w, h, zoom, camP); // CR1-11 hoist

      // camera: the SAME input.cam the classic eye obeys, projected
      g.save();
      g.translate(w / 2, h / 2); g.scale(zoom, zoom); g.translate(-camP.sx, -camP.sy);

      g.imageSmoothingEnabled = false; // the pixels stay pixels
      if (ground.width > 0 && ground.height > 0) g.drawImage(ground, groundOx, groundOy);

      // the shore breathes: a slow shimmer riding the foam line — the water
      // is a living surface, not painted plywood (wiki: sine-row shore drift,
      // zero structural cost — one alpha'd rect per shore cell, culled)
      if (shoreCells.length && shoreCells.length < 4000) {
        const tS = performance.now() * 0.0016;
        for (let i2 = 0; i2 < shoreCells.length; i2++) {
          const wx3 = shoreCells[i2][0], wy3 = shoreCells[i2][1];
          const aS = 0.08 + 0.2 * (0.5 + 0.5 * Math.sin(tS + (wx3 + wy3) * 0.016));
          const pS = isoProject(wx3, wy3, 0, { k: K });
          const sxS = (pS.sx - camP.sx) * zoom + w / 2, syS = (pS.sy - camP.sy) * zoom + h / 2 - sea * HS * 1;
          if (sxS < -8 || syS < -8 || sxS > w + 8 || syS > h + 8) continue; // rect cull — seen() is defined below
          g.globalAlpha = aS;
          g.fillStyle = '#f0f4e1';
          g.fillRect(sxS - 1.2, syS - 1.2, 2.4, 2.4); // r46 fix: drew RAW world proj — the cam transform sat unused, dots scattered mid-pool
        }
        g.globalAlpha = 1;
      }

      // the hands' tiles, cached at the 2D's 2Hz cadence
      const res = ctx.kernel.get('resources');
      if (res?.snapshot && performance.now() - goodsAt > 480) {
        goodsAt = performance.now();
        const snap = res.snapshot();
        // r36: the flood state rides the cache — a hole beside water drinks
        // (4-neighbour scan: biome water OR canal waterNet — the CA fills
        // neighbours the type grid never rewrites)
        const cellN = gd.cell ?? 12;
        holeCache = snap.holes?.map(([, x, y]) => {
          const cx = (x / cellN) | 0, cy = (y / cellN) | 0;
          const eh = tzNow?.elev?.[cy * gd.cols + cx] ?? 0; // gravity's datum — the pit drinks from its own floor or above (user)
          const wet = (px, py) => { const j2 = py * gd.cols + px; return px >= 0 && py >= 0 && px < gd.cols && py < gd.rows &&
            ((tzNow?.type[j2] ?? 9) <= 1 || ((tzNow?.waterNet?.[j2] ?? 0) > 0 && (tzNow?.elev?.[j2] ?? 0) >= eh - 0.005)); };
          return { x, y, cx, cy, flooded: wet(cx + 1, cy) || wet(cx - 1, cy) || wet(cx, cy + 1) || wet(cx, cy - 1) };
        }) ?? [];
        // r134: the cell set for the bake — a change in the digs re-bakes the ground
        const cellCols = gd.cols ?? 1;
        const nextSet = new Set(), nextFlood = new Set();
        for (const h of holeCache) { const ci = h.cy * cellCols + h.cx; nextSet.add(ci); if (h.flooded) nextFlood.add(ci); }
        const holeSig2 = nextSet.size + '|' + nextFlood.size + '|' + [...nextFlood].sort((a, b) => a - b).join(','); // r134-cr M1: the flood rides the sig — a canal dug beside a dry hole re-tints it
        if (holeSig2 !== holeSig) {
          holeSig = holeSig2; holeCellSet = nextSet; holeFlood = nextFlood;
          pendingRect = { x0: 0, y0: 0, x1: gd.cols * cellN, y1: gd.rows * cellN }; // the honest full-rebake path
        }
        wallCache = snap.walls?.map(([i, hgt]) => {
          const cx3 = i % (gd.cols ?? 1), cy3 = (i / (gd.cols ?? 1)) | 0;
          return [cx3 * cellN + cellN / 2, cy3 * cellN + cellN / 2, hgt];
        }) ?? [];
      }

      drawables.length = 0;
      const tick = time.tick ?? 0;
      // screen-space cull: project, compare against the view rect
      const seen = (x, y, m = 8) => {
        const { sx, sy } = isoProject(x, y, 0, { k: K });
        return sx > camP.sx - w / 2 / zoom - m && sx < camP.sx + w / 2 / zoom + m &&
               sy > camP.sy - h / 2 / zoom - m && sy < camP.sy + h / 2 / zoom + m;
      };

      // r134: the pit decal retired — the dig lives IN the ground bake now
      // (the cell darkened, blocky; see drawTile). the flood reads as the
      // canal-blue square. nothing draws here anymore.

      for (const p of world.all('plant')) if (seen(p.x, p.y)) {
        put(p.x, p.y, 0, () => {
          const { sx, sy } = isoProject(p.x, p.y, 0, { k: K });
          g.fillStyle = '#7fae5a'; g.fillRect(sx - 1, sy - groundLift(p.x, p.y) - 2, 2, 2);
        });
      }
      for (const it of world.all('item')) if (seen(it.x, it.y)) {
        put(it.x, it.y, 0, () => {
          const { sx, sy } = isoProject(it.x, it.y, 0, { k: K });
          const yI = sy - groundLift(it.x, it.y) - 0.5;
          const col = it.type === 'fruit' ? '#d64e39' : it.type === 'berry' ? '#7a4fd1' : it.type === 'stone' ? '#9aa3ad' : '#d8c98a';
          g.fillStyle = 'rgba(20,24,16,0.20)'; // grounded, not floating (r26)
          g.beginPath(); g.ellipse(sx, yI + 1.7, 2.6, 1.1, 0, 0, TAU); g.fill();
          const wI = 2.3, hI = 1.15; // the 2:1 diamond: the world's own shape (r26)
          g.fillStyle = col;
          g.beginPath(); g.moveTo(sx, yI - hI); g.lineTo(sx + wI, yI); g.lineTo(sx, yI + hI); g.lineTo(sx - wI, yI); g.closePath(); g.fill();
        });
      }
      for (const c of world.all('corpse')) if (seen(c.x, c.y)) {
        put(c.x, c.y, 0, () => {
          const { sx, sy } = isoProject(c.x, c.y, 0, { k: K });
          const yC = sy - groundLift(c.x, c.y);
          const rr = Math.max(2.2, c.r ?? 3);
          // the ground remembers — the stain, then the fallen hide (2D parity)
          g.fillStyle = 'rgba(60,50,40,0.30)';
          g.beginPath(); g.ellipse(sx + rr * 0.3, yC + 0.8, rr * 1.5, rr * 0.7, 0, 0, TAU); g.fill();
          g.fillStyle = 'rgba(146,116,92,0.85)';
          g.beginPath(); g.ellipse(sx, yC - 0.5, rr * 1.25, rr * 0.55, 0, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(240,236,220,0.4)'; g.lineWidth = 0.8;
          g.beginPath(); g.moveTo(sx - rr, yC - 0.8); g.lineTo(sx + rr * 0.8, yC - 1.1); g.stroke();
        });
      }
      for (const tr of world.all('tree')) if (seen(tr.x, tr.y, 24)) {
        const s = Math.min(1, (tick - (tr.born ?? 0)) / 2400);
        if (tr.fallen != null) { // r56 cataclysm: blown flat — the top points along `fallen`, away from the blast
          put(tr.x, tr.y, 1, () => {
            const lift = groundLift(tr.x, tr.y);
            const { sx, sy } = isoProject(tr.x, tr.y, 0, { k: K });
            const yG = sy - lift;
            const th = 13 + s * 17;
            const fall = Math.min(1, (tick - (tr.fallenT ?? tick)) / 26); // the fall tween: up → laid
            const dx = Math.cos(tr.fallen), dy = Math.sin(tr.fallen) * 0.55; // iso squash on the axis
            const tipX = sx + dx * th * fall, tipY = yG - th * (1 - fall) * 0.92 + dy * th * fall;
            const cr = 8 + s * 9.5;
            // the root plate: a small uplifted disc at the base
            g.fillStyle = 'rgba(58,44,30,0.8)';
            g.beginPath(); g.ellipse(sx - dx * 2, yG + 0.5, 2.6, 1.3, 0, 0, TAU); g.fill();
            // the lying trunk, thickened
            g.strokeStyle = '#4a3826'; g.lineWidth = 1.6 + s * 1.8; g.lineCap = 'round';
            g.beginPath(); g.moveTo(sx, yG); g.lineTo(tipX, tipY); g.stroke();
            // the canopy dragged to the tip, darkened, squashed onto the ground
            g.fillStyle = 'hsl(96,30%,17%)';
            g.beginPath(); g.ellipse(tipX + dx * 2, tipY + 1, cr * 0.9, cr * 0.42, 0, 0, TAU); g.fill();
            g.fillStyle = 'hsl(96,32%,21%)';
            g.beginPath(); g.ellipse(tipX + dx * 1.2, tipY - 0.5, cr * 0.7, cr * 0.3, 0, 0, TAU); g.fill();
          });
          continue;
        }
        if (s === 0) { // the sprout: two green pixels
          put(tr.x, tr.y, 0, () => {
            const { sx, sy } = isoProject(tr.x, tr.y, 0, { k: K });
            g.fillStyle = '#8fbe66'; g.fillRect(sx - 1, sy - groundLift(tr.x, tr.y) - 3, 2, 2);
          });
          continue;
        }
        put(tr.x, tr.y, 1, () => {
          const lift = groundLift(tr.x, tr.y);
          const { sx, sy } = isoProject(tr.x, tr.y, 0, { k: K });
          const yG = sy - lift;
          // the growth: sapling → crown; the tree TOWERS at maturity —
          // canopy mass ~2x the creatures' barrels, roots visible
          const th = 13 + s * 17;              // trunk height
          const cr = 8 + s * 9.5;              // canopy radius
          const cy3 = yG - th;
          // the cast shadow — a soft pool SE, offset with the sun
          g.fillStyle = 'rgba(10,14,10,0.22)';
          g.beginPath(); g.ellipse(sx + 3 + s * 2, yG + 1, cr * 0.9, cr * 0.34, 0, 0, TAU); g.fill();
          // the trunk: tapered, two-tone, a root flare
          g.strokeStyle = '#4a3826'; g.lineWidth = 1.6 + s * 1.8; g.lineCap = 'round';
          g.beginPath(); g.moveTo(sx - 1.2, yG + 0.5); g.lineTo(sx, yG - th * 0.55); g.lineTo(sx, yG - th); g.stroke();
          g.strokeStyle = '#2f2418'; g.lineWidth = 0.7;
          g.beginPath(); g.moveTo(sx - 1.2, yG + 0.5); g.lineTo(sx - 0.4, yG - th * 0.4); g.stroke();
          // the canopy: three stacked lobes, dark under, lit NW — volume,
          // not a sticker; the crown wobbles per-tree (the 2D hash)
          const wob = Math.sin((tr.x * 13.7 + tr.y * 7.3) % 6.28) * 0.8;
          const hueL = 96 + s * 8 + hueD[0]; // r133: the year wheel rides the hue
          const satB = 36 + hueD[1], lightB = hueD[2];
          g.fillStyle = `hsl(${hueL - 6},${Math.max(8, satB)}%,${20 + day * 8 + lightB}%)`;
          g.beginPath(); g.ellipse(sx + 1.5, cy3 + 2.5, cr * 0.86, cr * 0.6, 0, 0, TAU); g.fill(); // under-shade
          g.fillStyle = `hsl(${hueL},${Math.max(10, 38 + hueD[1])}%,${26 + day * 10 + lightB}%)`;
          g.beginPath(); g.ellipse(sx + wob * 0.3, cy3, cr, cr * 0.78, 0, 0, TAU); g.fill();
          g.fillStyle = `hsl(${hueL + 6},${Math.max(12, 42 + hueD[1])}%,${36 + day * 12 + lightB}%)`;
          g.beginPath(); g.ellipse(sx - cr * 0.24, cy3 - cr * 0.3, cr * 0.62, cr * 0.44, 0, 0, TAU); g.fill(); // the lit lobe
          g.fillStyle = `hsla(${hueL + 10},${Math.max(14, 46 + hueD[1])}%,${46 + day * 12 + lightB}%,0.85)`; // the highlight cluster
          g.beginPath(); g.ellipse(sx - cr * 0.34, cy3 - cr * 0.42, cr * 0.3, cr * 0.18, -0.5, 0, TAU); g.fill();
          // the harvest — apples ON the crown (r141c): the 2D eye's ring law,
          // the same hash walk; the iso eye never showed the pool before
          for (let fi = 0; fi < Math.min(6, tr.fruit ?? 0); fi++) {
            const fa = wob + fi * 2.4;
            g.fillStyle = '#e5533d';
            g.beginPath(); g.arc(sx + Math.cos(fa) * cr * 0.62, cy3 - cr * 0.1 + Math.sin(fa) * cr * 0.4, 1.1 + s * 0.7, 0, TAU); g.fill();
          }
        });
      }
      // r36 the understory: berry shrubs — low dark lobes hugging the ground,
      // berries as amethyst dots when carrying; shade-tolerant, gap-grown
      for (const sh of world.all('shrub')) if (seen(sh.x, sh.y, 16)) {
        put(sh.x, sh.y, 1, () => {
          const { sx, sy } = isoProject(sh.x, sh.y, 0, { k: K });
          const yG = sy - groundLift(sh.x, sh.y);
          const wob = Math.sin((sh.x * 7.7 + sh.y * 3.1) % 6.28) * 0.7;
          g.fillStyle = 'rgba(10,14,10,0.20)';
          g.beginPath(); g.ellipse(sx + 1.5, yG + 0.8, 5.4, 1.8, 0, 0, TAU); g.fill();
          g.fillStyle = `hsl(112,30%,${17 + day * 7}%)`;
          g.beginPath(); g.ellipse(sx - 1.6, yG - 1.6, 3.4, 2.2, 0.3, 0, TAU); g.fill();
          g.fillStyle = `hsl(104,34%,${23 + day * 9}%)`;
          g.beginPath(); g.ellipse(sx + 1.4 + wob * 0.3, yG - 2.1, 3.8, 2.4, -0.2, 0, TAU); g.fill();
          g.fillStyle = `hsl(118,40%,${32 + day * 10}%)`;
          g.beginPath(); g.ellipse(sx + 0.4, yG - 3.1, 2.1, 1.2, 0, 0, TAU); g.fill();
          for (let bI = 0; bI < Math.min(3, sh.fruit ?? 0); bI++) {
            const aB = bI * 2.1 + 0.6;
            g.fillStyle = '#7a4fd1';
            g.beginPath(); g.arc(sx + Math.cos(aB) * 2.6, yG - 2 + Math.sin(aB) * 1.2, 1.1, 0, TAU); g.fill();
          }
        });
      }
      // walls: stone coursing — EXTRUDED blocks on the relief (the 2D masonry
      // contract: height in the bond, solid walls distinct), keyed into the
      // same painter so bodies walk behind and in front correctly
      const solidH = ctx.kernel.get('settings')?.get?.('walls.solidHeight') ?? 1;
      const WH = 9; // px of wall per unit height — the block's rise
      for (const [wx, wy, hgt] of wallCache) {
        if (!seen(wx, wy, 16)) continue;
        put(wx, wy, 1.5, () => {
          const lift = groundLift(wx, wy);
          const { sx, sy } = isoProject(wx, wx * 0 + wy, 0, { k: K });
          const yB = sy - lift; // the ground line
          const hh2 = 3, hw2 = 6; // half-tile block (cell 12 → 6px half-diamond)
          const yT = yB - Math.max(0.4, hgt) * WH;
          const solid = hgt >= solidH;
          // SE then SW faces, cap last
          g.fillStyle = solid ? '#7e858f' : 'rgba(126,133,143,0.5)';
          g.beginPath();
          g.moveTo(sx + hw2, yT); g.lineTo(sx, yT + hh2); g.lineTo(sx, yB + hh2); g.lineTo(sx + hw2, yB);
          g.closePath(); g.fill();
          g.fillStyle = solid ? '#6b727c' : 'rgba(107,114,124,0.45)';
          g.beginPath();
          g.moveTo(sx - hw2, yT); g.lineTo(sx, yT + hh2); g.lineTo(sx, yB + hh2); g.lineTo(sx - hw2, yB);
          g.closePath(); g.fill();
          g.fillStyle = solid ? '#9aa1ab' : 'rgba(154,161,171,0.6)';
          g.beginPath();
          g.moveTo(sx, yT - hh2); g.lineTo(sx + hw2, yT); g.lineTo(sx, yT + hh2); g.lineTo(sx - hw2, yT);
          g.closePath(); g.fill();
          if (solid) { // the courses — height readable in the bond
            g.strokeStyle = 'rgba(52,58,66,0.5)'; g.lineWidth = 0.6;
            const courses = Math.min(3, Math.ceil(hgt));
            for (let i2 = 1; i2 <= courses; i2++) {
              const jy = yT + ((yB - yT) * i2) / (courses + 1);
              g.beginPath(); g.moveTo(sx - hw2 + 1, jy); g.lineTo(sx + hw2 - 1, jy); g.stroke();
            }
            g.strokeStyle = 'rgba(34,38,44,0.65)'; g.lineWidth = 1;
            g.beginPath();
            g.moveTo(sx, yT - hh2); g.lineTo(sx + hw2, yT); g.lineTo(sx, yT + hh2); g.lineTo(sx - hw2, yT);
            g.closePath(); g.stroke();
          }
        });
      }
      for (const c of world.all('creature')) if (seen(c.x, c.y, 24)) {
        put(c.x, c.y, 2, () => drawCreature(c, day, tick, zoom));
      }

      drawables.sort((a, b) => a.d - b.d || a.layer - b.layer);
      for (const d of drawables) d.fn();
      g.restore();

      // -- the selection kit (c3): SCREEN space, post-restore — the w2s
      // projections already carry the camera; drawing them under it again
      // double-transformed everything into invisibility
      const w2s = (wx, wy, lift = 0) => {
        const p = isoProject(wx, wy, 0, { k: K });
        // lift is WORLD units — the same space the body's column-top lives
        // in; unscaled it left labels inside tall bodies at high zoom
        return [(p.sx - camP.sx) * zoom + w / 2, (p.sy - camP.sy) * zoom + h / 2 - lift * zoom];
      };
      drawSelectionKit(w, h, zoom, camP, seen, w2s); // CR1-11 hoist

      // the x-ray layers (r8h) — the 2D eye's overlays are world-space pure,
      // so the iso matrix projects them verbatim. UNDER the fog (r12): above,
      // they washed the outside bright-teal and the lit zone died — under,
      // the veil dims them with the world and the punched hole stays the
      // brightest ground in view (the r9 yield keeps them readable at 0.56)
      const rEye = ctx.kernel.get('render');
      if (rEye?.layers?.().length && rEye.drawOverlays) {
        g.save();
        g.setTransform(dpr * K * zoom, dpr * K * zoom / 2, -dpr * K * zoom, dpr * K * zoom / 2,
          dpr * (w / 2 - zoom * camP.sx), dpr * (h / 2 - zoom * camP.sy));
        rEye.drawOverlays(g);
        g.restore();
      }

      const sel = input.selected; // the hook's copy — fog + redraw-chosen read it; the kit derives its own

      // the fog of vision — the 2D mechanism verbatim, the iso matrix
      // substituted: fill dark, punch the seen-shape (cone + near disc) in
      // WORLD coords through the linear projection, blit. hard edge, no
      // feather — halos read as second cones (r10g-d).
      if (sel && !sel.dead && ctx.kernel.get('settings')?.get?.('ui.visionFog')) {
        fogCv ||= document.createElement('canvas');
        if (fogCv.width !== cv.width || fogCv.height !== cv.height) { fogCv.width = cv.width; fogCv.height = cv.height; }
        const f = fogCv.getContext('2d');
        f.setTransform(1, 0, 0, 1, 0, 0);
        f.clearRect(0, 0, fogCv.width, fogCv.height);
        // the veil YIELDS when the world is already dimmed — layer stacks
        // and the night multiply compound it into opaque mud otherwise
        // (the r9 fullstack lesson: fog+humidity+night painted the world out)
        const nLy = ctx.kernel.get('render')?.layers?.().length ?? 0;
        const veilA = 0.85 * (nLy ? 0.78 : 1) * (day < 0.55 ? 0.85 : 1);
        f.fillStyle = `rgba(4,6,10,${veilA.toFixed(3)})`;
        f.fillRect(0, 0, fogCv.width, fogCv.height);
        const zK = K * zoom;
        f.setTransform(dpr * zK, dpr * zK / 2, -dpr * zK, dpr * zK / 2,
          dpr * (w / 2 - zoom * camP.sx), dpr * (h / 2 - zoom * camP.sy));
        f.globalCompositeOperation = 'destination-out';
        const half = (sel.pheno?.visionSpan ?? 1) / 2;
        // the punch rides the LIFTED tile: sample each shape through the same
        // iso projection the world draws with, shifted to the column top —
        // a matrix-space circle would sit in the z0 plane and drift downhill
        const liftF = groundLift(sel.x, sel.y);
        const liftPt = (wx, wy) => {
          const p = isoProject(wx, wy, 0, { k: K });
          return [(p.sx - camP.sx) * zoom + w / 2, (p.sy - camP.sy) * zoom + h / 2 - liftF * zoom];
        };
        f.setTransform(dpr, 0, 0, dpr, 0, 0);
        f.fillStyle = '#000';
        f.globalCompositeOperation = 'destination-out';
        const nearR2 = phenotype.nearField(sel.pheno?.size ?? 1); // r116-cr1: ditto
        // the far-zoom floor: at z0.4 the near disc shrank to ~9px and the
        // inspect-dim drowned the diorama — the lit hole keeps a humane
        // screen presence (40px) however far the camera stands
        const nearEff = Math.max(nearR2, 40 / zoom);
        f.beginPath();
        const [ax, ay] = liftPt(sel.x, sel.y);
        f.moveTo(ax, ay);
        for (let i = 0; i <= 24; i++) {
          const a = sel.heading - half + (2 * half * i) / 24;
          const [px, py] = liftPt(sel.x + Math.cos(a) * (sel.pheno?.vision ?? 20), sel.y + Math.sin(a) * (sel.pheno?.vision ?? 20));
          f.lineTo(px, py);
        }
        f.closePath(); f.fill();
        f.beginPath();
        for (let i = 0; i <= 32; i++) {
          const a = (TAU * i) / 32;
          const [px, py] = liftPt(sel.x + Math.cos(a) * nearEff, sel.y + Math.sin(a) * nearEff);
          i ? f.lineTo(px, py) : f.moveTo(px, py);
        }
        f.closePath(); f.fill();
        // the half-tone ramp: one dithered step INSIDE the lit boundary —
        // the terrace stairs read through the transition without a halo
        // (r10g-d respected: nothing glows outside the shape)
        f.globalAlpha = 0.5;
        f.beginPath();
        f.moveTo(...liftPt(sel.x, sel.y));
        for (let i = 0; i <= 24; i++) {
          const a = sel.heading - half + (2 * half * i) / 24;
          const [px, py] = liftPt(sel.x + Math.cos(a) * (sel.pheno?.vision ?? 20) * 0.93, sel.y + Math.sin(a) * (sel.pheno?.vision ?? 20) * 0.93);
          f.lineTo(px, py);
        }
        f.closePath(); f.fill();
        f.beginPath();
        for (let i = 0; i <= 32; i++) {
          const a = (TAU * i) / 32;
          const [px, py] = liftPt(sel.x + Math.cos(a) * nearEff * 0.72, sel.y + Math.sin(a) * nearEff * 0.72);
          i ? f.lineTo(px, py) : f.moveTo(px, py);
        }
        f.closePath(); f.fill();
        f.globalAlpha = 1;
        f.globalCompositeOperation = 'source-over';
        g.drawImage(fogCv, 0, 0, w, h);
        // the chosen one stands IN the light: redraw above the fog — the dark
        // veil exists to frame the selection, not to bury it
        if (seen(sel.x, sel.y, 24)) drawCreature(sel, day, tick, zoom);
      }


      drawCataclysm(w, h, tick, camP, zoom); // CR1-11 hoist
      // the world border — the rectangle's projection IS the diamond
      const bPts = [w2s(0, 0), w2s(world.width, 0), w2s(world.width, world.height), w2s(0, world.height)];
      g.strokeStyle = 'rgba(140,220,180,0.25)'; g.lineWidth = 2 / zoom;
      g.beginPath();
      bPts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.closePath(); g.stroke();

      if (day < 0.55) { // the night veil — MULTIPLY, parity with the 2D eye:
        // the night tint keeps relative luminance instead of washing flat
        const m = (0.55 - day) / 0.55;
        const ch = (c) => Math.round(255 - (255 - c) * m);
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = `rgb(${ch(96)},${ch(104)},${ch(150)})`;
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'source-over';
      }

      // r61 the FINALE's curtain: the world blacks out as the hole takes the sky
      {
        const cat2 = ctx.kernel.get('cataclysm');
        const fin = cat2?.fin?.();
        const ended = cat2?.ended?.();
        if (ended) { // r129b the absolute end: the map is REMOVED — the void persists, no husk terrain
          g.fillStyle = 'rgba(4,5,9,1)';
          g.fillRect(0, 0, w, h);
        } else if (fin?.blackA > 0.01) {
          g.fillStyle = `rgba(4,5,9,${fin.blackA.toFixed(3)})`;
          g.fillRect(0, 0, w, h);
        }
      }

      // the minimap — bottom-left, the 2D's plate: terrain + creatures + the
      // visible diamond, screen-space, above everything. the front-door gate:
      // no dead chrome behind the pre-game menus (the home class, mainmenu).
      const finSt = ctx.kernel.get('cataclysm')?.fin?.();
      const finPh = finSt?.phase;
      const theEnded = ctx.kernel.get('cataclysm')?.ended?.(); // r129b: post-hole, the map is removed with the world
      let mmT = null; // r126 the finale's spiral pose — null = draw plain
      if (miniTerrain && !theEnded && !document.body.classList.contains('menu-home')) {
        const mw = 180, mh = Math.round((180 * world.height) / world.width);
        const mx = 14, my = h - mh - 78;
        // r126 the FINALE: the map is canvas-born — the DOM devour can't take
        // it, so it spirals into the horizon by its own hand: random revolu-
        // tions, the hole's LIVE screen pos (center-aware wherever the camera
        // stands), the same smoothstep death as the chrome. black skips it —
        // the veil owns the last word.
        if (finPh === 'uidevour' || finPh === 'orbit') {
          const holeF = finSt.hole;
          if ((!mmOrb || mmOrb.hole !== holeF) && finPh === 'uidevour') {
            const cx0 = mx + mw / 2, cy0 = my + mh / 2;
            const p0 = isoProject(holeF.x, holeF.y, 0, { k: K });
            const hx0 = (p0.sx - camP.sx) * zoom + w / 2, hy0 = (p0.sy - camP.sy) * zoom + h / 2;
            mmOrb = { hole: holeF, t0: finSt.t0, turns: 1.4 + Math.random() * 2.2, cx: cx0, cy: cy0, r0: Math.max(90, Math.hypot(cx0 - hx0, cy0 - hy0)), a0: Math.atan2(cy0 - hy0, cx0 - hx0) };
          }
          if (mmOrb && mmOrb.hole === holeF) {
            const dtM = performance.now() - mmOrb.t0;
            const uM = Math.min(1, Math.max(0, (dtM - 1300) / 2600)); // the map rides last: from 1.3s, gone by 3.9s — mid-orbit
            if (uM < 1) {
              const eM = uM * uM * (3 - 2 * uM);
              const pC = isoProject(holeF.x, holeF.y, 0, { k: K });
              const hpC = [(pC.sx - camP.sx) * zoom + w / 2, (pC.sy - camP.sy) * zoom + h / 2];
              const dM = mmOrb.r0 * Math.pow(1 - eM, 1.35);
              const aM = mmOrb.a0 + eM * mmOrb.turns * Math.PI * 2;
              mmT = {
                tx: hpC[0] + Math.cos(aM) * dM, ty: hpC[1] + Math.sin(aM) * dM * 0.62,
                rot: eM * mmOrb.turns * Math.PI * 2, s: 1 - 0.94 * eM,
                a: eM > 0.7 ? 1 - ((eM - 0.7) / 0.3) * 0.92 : 1,
                cx: mmOrb.cx, cy: mmOrb.cy,
              };
            }
          }
        }
        // r128 the CURTAIN-CALL: as the dive seats the camera on the center,
        // the map flashes back once — the last glance at the world, whole and
        // calm, held a second, then the black takes it. the user's law.
        let mmFade = 0;
        if (finPh === 'black') mmFade = Math.max(0, 1 - (performance.now() - finSt.t0) / 1100);
        const mmGone = (finPh === 'black' && mmFade <= 0.02) || (mmT === null && (finPh === 'uidevour' || finPh === 'orbit') && mmOrb?.hole === finSt?.hole && performance.now() - mmOrb.t0 > 3900);
        if (!mmGone) {
        if (mmT) {
          g.save();
          g.globalAlpha = mmT.a;
          g.translate(mmT.tx, mmT.ty); g.rotate(mmT.rot); g.scale(mmT.s, mmT.s); g.translate(-mmT.cx, -mmT.cy);
        } else if (mmFade > 0) {
          g.save(); g.globalAlpha = 0.92 * mmFade; // the reprise: plain, no spiral — a ghost of the whole
        }
        g.fillStyle = 'rgba(10,14,18,0.72)';
        g.fillRect(mx - 3, my - 3, mw + 6, mh + 6);
        g.imageSmoothingEnabled = false;
        g.drawImage(miniTerrain, mx, my, mw, mh);
        g.imageSmoothingEnabled = true;
        g.fillStyle = '#e8e8d8';
        for (const c of world.all('creature')) {
          if (c.dead) continue;
          g.fillRect(mx + (c.x / world.width) * mw - 1, my + (c.y / world.height) * mh - 1, 2, 2);
        }
        // the visible region: the screen rect's world corners, mapped —
        // wound TL→TR→BR→BL so the quad is a diamond, not a bowtie.
        // r130 the far-zoom law (TL-7): past ~z1.4 the footprint exceeds the
        // world and the raw corners mapped to ±1000px — the gold quad's
        // edges crossed the screen as a stray chevron (dense-farzoom3.png).
        // now: corners clamp to the world box, and a footprint that already
        // covers everything draws nothing (the truth, quietly).
        const sxHalf = w / 2 / zoom, syHalf = h / 2 / zoom, span = (world.width + world.height) * K;
        const covers = sxHalf * 2 >= span && syHalf * 2 >= span / 2;
        if (!covers) {
          const view = [];
          for (const sxs of [camP.sx - sxHalf, camP.sx + sxHalf])
            for (const sys of [camP.sy - syHalf, camP.sy + syHalf]) {
              const wpt = isoUnproject(sxs, sys, { k: K });
              const cx = Math.min(world.width, Math.max(0, wpt.x));
              const cy = Math.min(world.height, Math.max(0, wpt.y));
              view.push([mx + (cx / world.width) * mw, my + (cy / world.height) * mh]);
            }
          g.strokeStyle = 'rgba(240,230,160,0.8)'; g.lineWidth = 1;
          g.beginPath();
          [0, 2, 3, 1].forEach((idx, i) => (i ? g.lineTo(...view[idx]) : g.moveTo(...view[idx])));
          g.closePath(); g.stroke();
        }
        if (mmT || mmFade > 0) { g.globalAlpha = 1; g.restore(); }
        }
      }
    });
  },
  teardown() { document.getElementById('stage-iso')?.remove(); },
};
