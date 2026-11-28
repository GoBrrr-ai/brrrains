// src/plugins/render.js — the eye. Layered painter's algorithm on one canvas:
// sky → terrain → plants → corpses → creatures → overlays → particles, then
// screen-space: day tint, minimap. Creature appearance is 100% procedural from
// genome — evolution is visible without a single sprite asset.

import { TAU, clamp, lerp } from '../core/util.js';
import { phenotype } from '../core/genome.js';
import { PATCH_A, PATCH_HALF } from '../core/neural.js'; // the fovea contract — core (audit)
import { abgr } from '../core/color.js';
import { SEASON_BANDS, bandOf, snowAlpha, canopyRGB } from '../core/season.js'; // r133: the year, one table for both eyes

let raf = 0; // module-scope: teardown cancels the pump (ui.js lesson; CR M2)
export const renderPlugin = {
  id: 'render',
  version: '1.0.0',
  requires: ['input', 'time', 'world', 'settings'],
  setup(ctx) {
    const input = ctx.deps.input;
    const time = ctx.deps.time;
    const world = ctx.deps.world;
    const canvas = document.getElementById('stage');
    const g = canvas.getContext('2d');
    const dprOf = () => {
      const v = ctx.kernel.get('settings')?.get?.('render.dpr');
      return v === '1' ? 1 : v === '2' ? 2 : Math.min(2, devicePixelRatio || 1);
    };
    let dpr = dprOf(); // r116: the density dial — was pinned min(2,dpr)
    ctx.addSetting({ id: 'ui.visionFog', label: 'Fog of vision — dim what the selection cannot see (the Inspect veil)', type: 'bool', default: false, tab: 'run' });
    // r116: the density dial — hidpi screens render 2x the pixels per frame.
    // DEFAULT 1x (r116b): the A/B at ~1k creatures z0.6 measured 39 vs 27fps
    // (+44%) over auto, the chunky iso art hiding the difference; 2x stays for
    // the supersample purists via the dial.
    ctx.addSetting({ id: 'render.dpr', label: 'Render density', type: 'select', default: '1', tab: 'run',
      options: [{ value: '1', label: '1× — fastest (default)' }, { value: 'auto', label: 'auto — retina' }, { value: '2', label: '2× — supersample' }] });
    // the scenario's catastrophes, visible (r15): parity with the iso eye
    const fx2d = [];
    // r116-cr1: cap+trim AT PUSH — the trim loop lives in the 2D frame hook
    // behind the iso-active early return, so in the (default) iso eye this
    // array grew unbounded all session; the push now owns the bound.
    const fxPush = (f) => {
      const now = performance.now();
      for (let i = fx2d.length - 1; i >= 0 && fx2d.length > 24; i--) {
        const life = fx2d[i].kind === 'bolt' ? 450 : 700;
        if (now - fx2d[i].t0 >= life) fx2d.splice(i, 1);
      }
      if (fx2d.length >= 48) fx2d.shift(); // hard ceiling: meteors spam-safe
      fx2d.push(f);
    };
    ctx.on('fx:meteor', (e) => fxPush({ kind: 'meteor', x: e.x, y: e.y, t0: performance.now() }));
    ctx.on('fx:bolt', (e) => fxPush({ kind: 'bolt', x: e.x, y: e.y, t0: performance.now() }));
    // ?lod=0 — A/B / fallback: always the full anatomy (the pre-LOD path)
    const LOD_OFF = new URLSearchParams(location.search).get('lod') === '0';

    let terrainDirty = true; // declared first — resize touches it before the painter exists
    let view = { x0: 0, y0: 0, x1: 0, y1: 0 }; // visible world rect + margin, per frame
    const inView = (x, y, m = 8) => x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;

    const resize = () => {
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      terrainDirty = true; // geometry changed — repaint the fields onto new aspect
    };
    resize();
    ctx.listen(globalThis, 'resize', resize); // restored (CR P1): the blit must track the window
    ctx.addSetting({ id: 'render.seasons', label: 'Seasonal skin — snow, turning leaves', type: 'bool', default: true, tab: 'run' }); // r133: the year, painted; off = the flat eternal summer
    ctx.on('settings:changed', (e) => { if (e?.id === 'render.dpr') { dpr = dprOf(); resize(); } if (e?.id === 'render.seasons') { seasonsOn = !!e.value; terrainDirty = true; treePal.clear(); } }); // r116 live re-density; r133 the toggle repaints and rekeys the canopies

    // -- the living ground: the type map, painted (r4) --------------------------
    // Colour is a PURE function of the cell's biome type: neighbours of equal
    // type are identical, so interior mottle is impossible; only type borders
    // (smoothed, majority-filtered) show. The map IS the simulation truth —
    // grass is where grass is. Rock alone gets quantised relief shade.
    const hex = abgr; // the packer is core law (CR M4)
    const PAL = [ // by terrain.T: DEEP WATER SHORE SAND GRASS FOREST ROCK SNOW
      hex(12, 30, 54), hex(24, 64, 96), hex(38, 98, 110), hex(209, 190, 141),
      hex(106, 141, 82), hex(61, 100, 59), hex(96, 94, 100), hex(223, 227, 233),
    ];
    const ROCK_SHADE = [0.84, 0.92, 1.0, 1.08, 1.16].map((k) => {
      const f = (v) => Math.min(255, (v * k) | 0) & ~7;
      return hex(f(96), f(94), f(102));
    });
    const CANAL = (() => { // dug water over land — half toward water blue
      const mix = (a, b) => (a + b) >> 1;
      const r = (u) => [u & 255, (u >> 8) & 255, (u >> 16) & 255];
      const out = {};
      for (const t of [3, 4, 5, 7]) {
        const [r2, g2, b2] = r(PAL[t]), [wr, wg, wb] = r(PAL[1]);
        out[t] = hex(mix(r2, wr), mix(g2, wg), mix(b2, wb));
      }
      return out;
    })();
    // ── r133 the seasons, painted. the tables live in core/season.js (ONE year
    // for both painters); here only the band latch and the paint. a band turn
    // dirties the baked ground (~48 repaints/year, the pass we already pay);
    // snow lerps the land toward paper-white by temp. render.seasons kills it.
    const snowMix = (u, band, t2) => { // toward paper-white; ABGR in, the packer's law
      const a = snowAlpha(band) * (t2 === 7 ? 0.4 : 1); // the SNOW biome is already pale
      if (a <= 0.02) return u;
      const r = u & 255, g2 = (u >> 8) & 255, b2 = (u >> 16) & 255;
      return hex((r + (250 - r) * a) | 0, (g2 + (250 - g2) * a) | 0, (b2 + (248 - b2) * a) | 0);
    };
    // r134 the dig is the CELL: the ground bake darkens the square itself —
    // the blocky grid language, no decal. flooded cells tint canal-blue by the
    // r134-cr L2 shared law: the hole DRINKS from any wet neighbour (the r36
    // rule, both eyes). winter deliberately snows over the digs (r133-cr L3:
    // the field sleeps under the white; the spring melt re-reads the plots).
    const mixU = (a, b, t2m) => {
      const ch = (sh) => Math.round(((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * t2m);
      return hex(ch(0), ch(8), ch(16)); // r134-cr L1: through the packer — alpha ff, the law kept
    };
    const HOLE_SOIL = hex(38, 30, 20), HOLE_WATER = hex(36, 84, 128);
    const climate = () => ctx.kernel.get('climate');
    let seasonBand = -1; // -1 until the first frame bands it
    let seasonsBooted = false; // the one-shot settings read (r133)
    let seasonsOn = true;
    let cells = null;        // view onto terrain grid {cols,rows,cell,elev,elevRaw,moist,wet,waterNet,type}
    let colsU32 = null;      // per-cell ABGR colour, rebuilt on dirty
    let miniTerrain = null;  // 1px-per-cell blit for the minimap
    let lastPaint = -1e9;
    const cssCache = new Map();
    const cssOf = (u32) => {
      let s = cssCache.get(u32);
      if (!s) cssCache.set(u32, (s = `rgb(${u32 & 255},${(u32 >> 8) & 255},${(u32 >> 16) & 255})`));
      return s;
    };
    const paintCells = (force = false) => {
      const tz = ctx.kernel.get('terrain');
      if (tz?.dirty) terrainDirty = true; // the world latches its own repaints (CR P1)
      const now = performance.now();
      if (!force && (!terrainDirty || now - lastPaint < 900)) return;
      terrainDirty = false; lastPaint = now;
      const grid = tz?.grid;
      if (!grid) { cells = null; return; }
      const holeSet = (() => { const l = ctx.kernel.get('resources')?.holeCells?.(); return l?.length ? new Set(l) : null; })(); // r134: per-bake, the digs
      cells = typeof grid === 'function' ? grid() : grid;
      if (!cells || !cells.cols) { cells = null; return; }
      const { cols, rows } = cells;
      const n = cols * rows;
      if (!colsU32 || colsU32.length !== n) colsU32 = new Uint32Array(n);
      for (let iy = 0; iy < rows; iy++) {
        const up = iy > 0 ? -cols : 0, dn = iy < rows - 1 ? cols : 0;
        for (let ix = 0; ix < cols; ix++) {
          const i = iy * cols + ix;
          const t2 = cells.type[i];
          let u = PAL[t2];
          if (t2 === 6) { // cliff shade — the only relief cue, quantised
            const lx = ix > 0 ? i - 1 : i, rx = ix < cols - 1 ? i + 1 : i;
            const gy = cells.elev[i + dn] - cells.elev[i + up];
            const gx = cells.elev[rx] - cells.elev[lx];
            const sh = clamp(1 + (gx * 0.7 + gy) * 3.2, 0.82, 1.18);
            u = ROCK_SHADE[Math.min(4, Math.max(0, Math.round((sh - 0.84) / 0.085)))];
          } else if (cells.waterNet[i] > 0 && t2 > 2) u = CANAL[t2] ?? u;
          if (holeSet?.has(i)) { // r134-cr L2: the shared drinking law — any wet neighbour floods, as the iso's does
            const eh = cells.elev[i]; // gravity's datum — the pit fills only from its own floor or above (user)
            const wetN = (dx, dy) => { const x2 = ix + dx, y2 = iy + dy; const j2 = y2 * cols + x2; return x2 >= 0 && x2 < cols && y2 >= 0 && y2 < rows && (cells.type[j2] <= 1 || (cells.waterNet[j2] > 0 && cells.elev[j2] >= eh - 0.005)); };
            const wet = cells.waterNet[i] > 0 || t2 <= 1 || wetN(1, 0) || wetN(-1, 0) || wetN(0, 1) || wetN(0, -1);
            u = mixU(u, wet ? HOLE_WATER : HOLE_SOIL, wet ? 0.85 : 0.88); // the dig IS the cell — the surface GONE, bare earth pit (user); canal-blue when it drinks
          }
          if (seasonsOn && t2 > 1 && t2 !== 8) u = snowMix(u, seasonBand < 0 ? 24 : seasonBand, t2); // r133-cr L1: the iso land law — the beach wears it too; VOID is the pit, no season. the water stays wet
          colsU32[i] = u;
        }
      }
      // minimap layer: 1 cell = 1px, nearest-neighbour upscale (crisp like the world)
      if (!miniTerrain || miniTerrain.width !== cols || miniTerrain.height !== rows) {
        miniTerrain = document.createElement('canvas');
        miniTerrain.width = cols; miniTerrain.height = rows;
      }
      miniTerrain.getContext('2d').putImageData(
        new ImageData(new Uint8ClampedArray(colsU32.buffer, 0, n * 4), cols, rows), 0, 0);
      if (tz?.invalidate) tz.invalidate(); // latch consumed (CR P1)
    };
    /** Blit visible cells; horizontal same-colour runs merge to one rect. */
    const drawGround = () => {
      if (!cells || !colsU32) return;
      const CS = cells.cell, cols = cells.cols;
      const x0 = Math.max(0, Math.floor(view.x0 / CS)), x1 = Math.min(cols - 1, Math.ceil(view.x1 / CS));
      const y0 = Math.max(0, Math.floor(view.y0 / CS)), y1 = Math.min(cells.rows - 1, Math.ceil(view.y1 / CS));
      for (let iy = y0; iy <= y1; iy++) {
        const base = iy * cols;
        let run = x0, cur = colsU32[base + x0];
        for (let ix = x0 + 1; ix <= x1 + 1; ix++) {
          const v = ix <= x1 ? colsU32[base + ix] : -1; // sentinel flushes the tail
          if (v !== cur) {
            g.fillStyle = cssOf(cur);
            g.fillRect(run * CS, iy * CS, (ix - run) * CS, CS);
            run = ix; cur = v;
          }
        }
      }
    };
    // -- WebGL point-sprite tier (r7) ------------------------------------------
    // At dot tier with a teeming herd, bodies become GL points: ONE draw call
    // for thousands, zero path setup. Transparent overlay canvas above the 2d
    // stage; night tint applied in-shader so the layers darken together.
    // Any failure → null and the canvas path silently carries on.
    let gl = null, glCv = null, glProg = null, glBuf = null, glVerts = null, glN = 0, glOn = false, glMode = false, glUPoint = null;
    let glUScale = null, glUOff = null, glUDark = null;
    try {
      const q = new URLSearchParams(location.search).get('gl');
      if (q !== '0') {
        glCv = document.createElement('canvas');
        glCv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;'; // stretch: insets alone don't scale a canvas — retina painted 2x (r7c)
        canvas.after(glCv);
        gl = glCv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true });
      }
    } catch { gl = null; }
    if (gl) {
      const sh = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
      };
      const vs = sh(gl.VERTEX_SHADER, `
        attribute vec2 aPos; attribute float aSize; attribute vec3 aCol;
        uniform vec2 uScale; uniform vec2 uOff; uniform float uPoint;
        varying vec3 vCol;
        void main() {
          gl_PointSize = max(2.0, aSize * uPoint); // aSize = world diameter; uPoint = zoom·dpr (r7c)
          gl_Position = vec4(aPos * uScale + uOff, 0.0, 1.0);
          vCol = aCol;
        }`);
      const fs = sh(gl.FRAGMENT_SHADER, `
        precision mediump float; varying vec3 vCol; uniform float uDark;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          if (dot(p, p) > 1.0) discard;
          gl_FragColor = vec4(vCol * (1.0 - uDark), 1.0);
        }`);
      if (vs && fs) {
        glProg = gl.createProgram();
        gl.attachShader(glProg, vs); gl.attachShader(glProg, fs); gl.linkProgram(glProg);
        if (!gl.getProgramParameter(glProg, gl.LINK_STATUS)) { gl = null; }
        else {
        gl.useProgram(glProg);
        glBuf = gl.createBuffer();
        glVerts = new Float32Array(6000 * 2 * 6); // 3000 creatures × body+nose
        gl.bindBuffer(gl.ARRAY_BUFFER, glBuf);
        gl.bufferData(gl.ARRAY_BUFFER, glVerts.byteLength, gl.DYNAMIC_DRAW);
        const stride = 24;
        const aPos = gl.getAttribLocation(glProg, 'aPos');
        const aSize = gl.getAttribLocation(glProg, 'aSize');
        const aCol = gl.getAttribLocation(glProg, 'aCol');
        gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(aSize); gl.vertexAttribPointer(aSize, 1, gl.FLOAT, false, stride, 8);
        gl.enableVertexAttribArray(aCol); gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, stride, 12);
        glUScale = gl.getUniformLocation(glProg, 'uScale');
        glUOff = gl.getUniformLocation(glProg, 'uOff');
        glUDark = gl.getUniformLocation(glProg, 'uDark');
        glUPoint = gl.getUniformLocation(glProg, 'uPoint');
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
      } else gl = null;
      ctx.listen(glCv, 'webglcontextlost', () => { gl = null; });
    }
    const glPal = new Map(); // r116-cr1: hue -> rgb, memoized — the dot tier was allocating 2 arrays per creature per frame; species hues are stable ints, the cache is bounded by 360
    const hsl2gl = (hue) => { // tiny hsl→rgb for the dot palette (sat/lum fixed — N10)
      let c = glPal.get(hue);
      if (!c) {
        const cc = (1 - Math.abs(2 * 0.5 - 1)) * 0.55, x = cc * (1 - Math.abs(((hue / 60) % 2) - 1)), m = 0.5 - cc / 2;
        const rgb = hue < 60 ? [cc, x, 0] : hue < 120 ? [x, cc, 0] : hue < 180 ? [0, cc, x] : hue < 240 ? [0, x, cc] : hue < 300 ? [x, 0, cc] : [cc, 0, x];
        c = [rgb[0] + m, rgb[1] + m, rgb[2] + m];
        glPal.set(hue, c);
      }
      return c;
    };
    const glDot = (x, y, diam, hue, nose) => {
      if (glN >= glVerts.length / 6) return;
      const o = glN * 6;
      const [rr, gg, bb] = hsl2gl(hue);
      glVerts[o] = x; glVerts[o + 1] = y; glVerts[o + 2] = diam; // world diameter; uPoint scales (r7c)
      glVerts[o + 3] = nose ? rr * 0.55 : rr; glVerts[o + 4] = nose ? gg * 0.55 : gg; glVerts[o + 5] = nose ? bb * 0.55 : bb;
      glN++;
    };
    const glFrame = (active, dark) => {
      if (!gl) return;
      if (!active) {
        if (glOn) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); glN = 0; glOn = false; }
        return;
      }
      glOn = true;
      const w = canvas.width / dpr, h = canvas.height / dpr;
      if (glCv.width !== canvas.width || glCv.height !== canvas.height) {
        glCv.width = canvas.width; glCv.height = canvas.height;
        gl.viewport(0, 0, glCv.width, glCv.height);
      }
      const { zoom } = input.cam;
      gl.useProgram(glProg); // bind BEFORE uniforms — never rely on program persistence (r7c)
      gl.uniform2f(glUScale, (2 * zoom) / w, (-2 * zoom) / h);
      gl.uniform2f(glUOff, (-input.cam.x * zoom * 2) / w, (input.cam.y * zoom * 2) / h);
      gl.uniform1f(glUDark, dark);
      gl.uniform1f(glUPoint, zoom * dpr); // point sprites scale with the view (r7c) — was unset: 2px constants
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (glN > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, glBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, glVerts, 0, glN * 6);
        gl.drawArrays(gl.POINTS, 0, glN);
      }
      glN = 0;
    };


    paintCells(true);

    // -- the ----------------------------------------------------------------
    ctx.every('frame', () => {
      // the iso eye owns the display when present — painting the 2D scene
        // too would render a fully occluded world every frame (double draw).
      if (ctx.kernel.get('render-iso')?.active) return;
      const { zoom } = input.cam;
      const w = canvas.width / dpr, h = canvas.height / dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // visible-world rect (+margin for stride) — culling basis
      view.x0 = input.cam.x - w / (2 * zoom) - 48;
      view.x1 = input.cam.x + w / (2 * zoom) + 48;
      view.y0 = input.cam.y - h / (2 * zoom) - 48;
      view.y1 = input.cam.y + h / (2 * zoom) + 48;
      // GL dot tier: wide view over a teeming herd → point sprites (r7)
      glMode = !!gl && !LOD_OFF && zoom < 1.1 && world.count('creature') > 900;
      // sky
      const day = time.daylight;
      const skyG = g.createLinearGradient(0, 0, 0, h);
      const mix = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
      const night = [10, 12, 24], dusk = [24, 22, 44], noon = [38, 52, 58];
      const c1 = day > 0.5 ? mix(night, noon, (day - 0.5) * 2) : mix(night, dusk, day * 2);
      skyG.addColorStop(0, `rgb(${c1[0]},${c1[1]},${c1[2]})`);
      skyG.addColorStop(1, '#0b0d12');
      g.fillStyle = skyG; g.fillRect(0, 0, w, h);

      // world space
      g.save();
      g.translate(w / 2, h / 2); g.scale(zoom, zoom); g.translate(-input.cam.x, -input.cam.y);

      // the living ground — re-colored at most ~1Hz, only when dirty; drawn per frame from the run merger
      if (!seasonsBooted) { seasonsBooted = true; const S2 = ctx.kernel.get('settings'); seasonsOn = S2 ? S2.get('render.seasons') !== false : true; } // r133; r133-cr N3: the !==false shape, the iso's twin
      const cl = climate(); // r133: the year turns the ground — a new band dirties the bake
      const band = seasonsOn && cl?.yearPhase != null ? bandOf(cl.yearPhase) : 24; // r133-cr C1: the GETTER, not a call; bandOf — one law, both eyes. no climate: high summer
      if (band !== seasonBand) { seasonBand = band; if (cells) terrainDirty = true; }
      paintCells();
      drawGround();
      // world border
      g.strokeStyle = 'rgba(140,220,180,0.25)'; g.lineWidth = 2 / zoom;
      g.strokeRect(0, 0, world.width, world.height);

      drawOverlays();
      drawPlants(day);
      drawTrees(day);
      drawWorldGoods();
      drawCorpses();
      drawCreatures(day);
      drawSelection();

      g.restore();

      // the event fx — world space, above creatures, under the night veil
      const nowFx = performance.now();
      for (let i = fx2d.length - 1; i >= 0; i--) {
        const f = fx2d[i];
        const life = f.kind === 'bolt' ? 450 : 700;
        const age = (nowFx - f.t0) / life;
        if (age >= 1) { fx2d.splice(i, 1); continue; }
        if (f.x < view.x0 || f.x > view.x1 || f.y < view.y0 || f.y > view.y1) continue;
        if (f.kind === 'bolt') {
          const aF = 1 - age;
          g.strokeStyle = `rgba(255,248,214,${(0.9 * aF).toFixed(3)})`;
          g.lineWidth = 2 / zoom;
          g.beginPath();
          let jx = f.x, jy = f.y - 78;
          g.moveTo(jx, jy);
          for (let seg = 0; seg < 5; seg++) {
            jx = f.x + (Math.random() - 0.5) * 13 * (1 - seg / 5);
            jy = f.y - 78 + ((seg + 1) / 5) * 78;
            g.lineTo(jx, jy);
          }
          g.stroke();
          g.fillStyle = `rgba(255,244,200,${(0.5 * aF).toFixed(3)})`;
          g.beginPath(); g.arc(f.x, f.y, 13 + 18 * age, 0, TAU); g.fill();
        } else {
          const ease = 1 - (1 - age) * (1 - age);
          g.strokeStyle = `rgba(255,214,150,${(0.85 * (1 - age)).toFixed(3)})`;
          g.lineWidth = 2.4 / zoom;
          g.beginPath(); g.arc(f.x, f.y, 6 + 44 * ease, 0, TAU); g.stroke();
          if (age < 0.25) {
            g.fillStyle = `rgba(255,236,190,${(0.7 * (1 - age * 4)).toFixed(3)})`;
            g.beginPath(); g.arc(f.x, f.y, 17, 0, TAU); g.fill();
          }
        }
      }

      // night tint over everything (screen space, before UI) —
      // MULTIPLY, not a flat wash: the night tint keeps relative luminance
      // (lights and the emissive floor stay bright); identical to the iso
      // eye's veil, one night across eyes
      if (day < 0.55) {
        const m = (0.55 - day) / 0.55;
        const ch = (c) => Math.round(255 - (255 - c) * m);
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = `rgb(${ch(96)},${ch(104)},${ch(150)})`;
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'source-over';
      }
      drawVisionFog(w, h);
      drawMinimap(w, h);
      // GL dots composite above everything — tint-matched via vDark uniform
      glFrame(glMode, day < 0.55 ? (0.55 - day) * 0.5 : 0);

    });

    // the retinotopic lattice (r10g): the percept's TRUE grain — 3 sectors x
    // 3 rings. The creature sees these nine cells, not a continuum; the fan
    // (+80°) is also the ground channel's reach, wider than any gene cone.
    const PATCH_EDGE_ALL = [...new Set(PATCH_A.flatMap((a) => [a - PATCH_HALF, a + PATCH_HALF]))].sort((x, y) => x - y);
    const PATCH_FAN = [PATCH_EDGE_ALL[0], PATCH_EDGE_ALL[PATCH_EDGE_ALL.length - 1]]; // the full +/-80 deg span (r10h: was [0]..[3] of six — asymmetric arcs)
    const PATCH_INNER = [PATCH_A[0] + PATCH_HALF, PATCH_A[2] - PATCH_HALF]; // sector dividers only —
    // NO silhouette radials: they read as a second cone. dashed => grid, not outline.
    function pathPatchLattice(k, c) {
      // BODY-FRAME: the cells live at heading-relative bearings (the sense bins
      // by rel) — every angle here rides c.heading, or the lattice stares east
      // while the creature turns (the r10g drift, your screenshot caught it)
      const h = c.heading || 0, vis = c.pheno.vision;
      for (const r of [vis / 3, (2 * vis) / 3, vis]) {
        k.moveTo(c.x + Math.cos(h + PATCH_FAN[0]) * r, c.y + Math.sin(h + PATCH_FAN[0]) * r);
        k.arc(c.x, c.y, r, h + PATCH_FAN[0], h + PATCH_FAN[1]);
      }
      for (const a of PATCH_INNER) {
        k.moveTo(c.x, c.y);
        k.lineTo(c.x + Math.cos(h + a) * vis, c.y + Math.sin(h + a) * vis);
      }
    }

    // -- the fog of vision (r10f): a screen-space mask dimming everything the
    // selection cannot see. The punched shape is the SAME geometry drawSelection
    // shows — the FOV-gene cone + the near-field disc — so the overlay cannot
    // drift from the sensor: if it lights it, the creature senses it.
    let fogCv = null;
    function drawVisionFog(w, h) {
      const c = input.selected;
      if (!c || c.dead) return;
      if (!ctx.kernel.get('settings')?.get?.('ui.visionFog')) return;
      const { zoom } = input.cam;
      fogCv ||= document.createElement('canvas');
      if (fogCv.width !== canvas.width || fogCv.height !== canvas.height) { fogCv.width = canvas.width; fogCv.height = canvas.height; }
      const f = fogCv.getContext('2d');
      f.setTransform(1, 0, 0, 1, 0, 0);
      f.clearRect(0, 0, fogCv.width, fogCv.height);
      f.fillStyle = 'rgba(4,6,10,0.85)';
      f.fillRect(0, 0, fogCv.width, fogCv.height);
      // punch the seen-shape in world space, transform-mirrored, device-exact
      f.setTransform(dpr, 0, 0, dpr, 0, 0);
      f.translate(w / 2, h / 2); f.scale(zoom, zoom); f.translate(-input.cam.x, -input.cam.y);
      f.globalCompositeOperation = 'destination-out';
      const half = c.pheno.visionSpan / 2, nearR = phenotype.nearField(c.pheno.size);
      f.fillStyle = '#000';
      f.beginPath(); f.moveTo(c.x, c.y);
      f.arc(c.x, c.y, c.pheno.vision, c.heading - half, c.heading + half);
      f.closePath(); f.fill();
      f.beginPath(); f.arc(c.x, c.y, nearR, 0, TAU); f.fill();
      // r10g-d: NO feather, NO ghost — halos read as second cones and radar
      // rings. hard edge, one light region, nothing else. the lattice lives
      // in the selection layer only, inside the lit cone where it means
      // cell-boundaries and not floating arcs.
      f.globalCompositeOperation = 'source-over';
      g.drawImage(fogCv, 0, 0, w, h);
    }

    // -- layers ---------------------------------------------------------------------
    // r116-cr1: the flora palettes — the tuft/canopy/trunk colors were hsl/rgba
    // strings rebuilt per plant per frame (the densest layer; the same GC-wave
    // math r5 killed for creatures). band-keyed Maps, bounded hundreds.
    const plantPal = new Map(); // energy band -> tuft color
    const treePal = new Map(); // stage/day/season band -> {trunk,canopy,sprout} — r133 added the season axis: ~155k keys reachable, tens of k realized (MBs, bounded — the year repeats)
    const floraCol = (energy, maxEnergy) => {
      const q = Math.min(23, Math.max(0, (Math.min(1, energy / (maxEnergy || 1)) * 24) | 0));
      let c = plantPal.get(q);
      if (!c) {
        const hue = 88 + (q / 24) * 34, light = 30 + (q / 24) * 16;
        c = `hsl(${hue.toFixed(1)}, 52%, ${light.toFixed(1)}%)`;
        plantPal.set(q, c);
      }
      return c;
    };
    const treeCol = (s, day, band) => {
      const bl = band < 0 ? 24 : band; // r133: the season rides the key; no band yet = high summer
      const k = (((s * 24) | 0) * 128 + ((day * 128) | 0)) * SEASON_BANDS + bl;
      let c = treePal.get(k);
      if (!c) {
        const rest = (k - bl) / SEASON_BANDS;
        const ss = Math.floor(rest / 128) / 24, dd = (rest % 128) / 128, light = 0.5 + dd * 0.5;
        const [cr, cg, cb] = seasonsOn ? canopyRGB(bl) : [44, 106, 52]; // the core year wheel; off = the eternal summer
        c = {
          trunk: `rgba(74,56,38,${(0.75 + ss * 0.06).toFixed(3)})`,
          canopy: `rgba(${(cr - ss * 6) | 0},${(cg + ss * 8) | 0},${(cb + ss * 4) | 0},${(0.82 * light).toFixed(3)})`,
          sprout: `rgba(120,180,80,${(0.8 * light).toFixed(3)})`,
        };
        treePal.set(k, c);
      }
      return c;
    };
    function drawPlants(day) {
      for (const p of world.all('plant')) {
        if (!inView(p.x, p.y, 12)) continue; // cull — the zoomed view skips the rest
        const r = 1.6 + Math.sqrt(p.energy) * 0.55;
        const sway = Math.sin(time.tick * 0.03 + p.wob) * 0.06; // wind
        // grass tuft (r7h): the old glossy cyan circle read as a water droplet —
        // five blades, hue pinned 88..122 (yellow-green..green, never cyan),
        // energy still readable as height+lightness
        g.strokeStyle = floraCol(p.energy, p.maxEnergy); // r116-cr1: banded memo
        g.lineWidth = Math.max(0.5, r * 0.22);
        g.beginPath();
        const h = r * 2.4;
        for (let k = -2; k <= 2; k++) {
          const tipX = p.x + k * r * 0.42 + sway * h;
          const tipY = p.y - h * (1 - Math.abs(k) * 0.16);
          const midX = p.x + k * r * 0.2 + sway * h * 0.4;
          g.moveTo(p.x, p.y + 0.5);
          g.quadraticCurveTo(midX, p.y - h * 0.55, tipX, tipY);
        }
        g.stroke();
        // rooted shadow — grounds the tuft, replaces the gloss
        g.fillStyle = 'rgba(20,30,12,0.25)';
        g.beginPath(); g.ellipse(p.x, p.y + 0.4, r * 0.5, r * 0.18, 0, 0, TAU); g.fill();
      }
    }

    /** Trees: the orchard. Stage-readable silhouettes; apples when fruiting. */
    function drawTrees(day) {
      for (const tr of world.all('tree')) {
        if (!inView(tr.x, tr.y, 24)) continue;
        // r8 trees: stage from age (sapling -> crown in ~3 seasons), wob hashed
        const s = Math.min(1, (time.tick - (tr.born ?? 0)) / 2400);
        tr.wob ??= ((tr.x * 13.7 + tr.y * 7.3) % 6.28);
        // trunk
        const cols = treeCol(s, day, seasonBand); // r116-cr1: banded — one lookup, three users; r133: the season rides along
        g.strokeStyle = cols.trunk;
        g.lineWidth = 1 + s * 0.7;
        g.beginPath();
        g.moveTo(tr.x, tr.y + 1);
        g.quadraticCurveTo(tr.x + Math.sin(tr.wob) * 1.2, tr.y - 2 - s, tr.x, tr.y - 3.5 - s * 2.6);
        g.stroke();
        if (s === 0) { // sprout: two leaves
          g.fillStyle = cols.sprout; // r116-cr1
          g.beginPath(); g.ellipse(tr.x - 1.4, tr.y - 3.4, 1.6, 0.8, -0.6, 0, TAU); g.fill();
          g.beginPath(); g.ellipse(tr.x + 1.4, tr.y - 3.8, 1.6, 0.8, 0.6, 0, TAU); g.fill();
          continue;
        }
        // canopy — three lobes, deeper green with stage
        const cr = 2.5 + s * 1.7;
        const sway = Math.sin(time.tick * 0.01 + tr.wob) * 0.4;
        for (const [dx, dy, f] of [[-0.6, -0.2, 0.8], [0.6, -0.15, 0.85], [0, -0.7, 0.9]]) {
          g.fillStyle = cols.canopy; // r116-cr1: was rebuilt x3 inside the lobe loop
          g.beginPath(); g.arc(tr.x + dx * cr + sway, tr.y - 4 - s * 2.6 + dy * cr, cr * f, 0, TAU); g.fill();
        }
        // apples
        for (let i = 0; i < tr.fruit; i++) {
          const a = tr.wob + i * 2.4;
          g.fillStyle = '#e5533d';
          g.beginPath(); g.arc(tr.x + Math.cos(a) * cr * 0.7, tr.y - 4 - s * 2.6 + Math.sin(a) * cr * 0.5, 1.1, 0, TAU); g.fill();
        }
      }
    }

    function drawCorpses() {
      for (const c of world.all('corpse')) {
        if (!inView(c.x, c.y, 8)) continue;
        const rr = c.r ?? 3;
        // the ground remembers — a stain, then the fallen hide, ashened
        g.fillStyle = 'rgba(60,50,40,0.30)';
        g.beginPath(); g.arc(c.x + rr * 0.3, c.y + rr * 0.3, rr * 1.5, 0, TAU); g.fill();
        g.fillStyle = 'rgba(146,116,92,0.85)';
        g.beginPath(); g.ellipse(c.x, c.y, rr * 1.25, rr * 0.8, 0.5, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(240,236,220,0.4)'; g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(c.x - rr, c.y - rr * 0.2); g.lineTo(c.x + rr * 0.8, c.y - rr * 0.4); g.stroke();
      }
    }

    /** The built world: items, walls, holes. r7i: the FRUIT layer is the
     * food itself — it renders with or without the (optional) works plugin;
     * only holes/walls need it. */
    let wallCache = [], goodsAt = 0; // r134: the hole decal retired — the cell carries the dig
    function drawWorldGoods() {
      const res = ctx.kernel.get('resources');
      const tz = ctx.kernel.get('terrain');
      // items: the goods — ALWAYS (the grove feeds the world now)
      for (const it of world.all('item')) {
        if (!inView(it.x, it.y, 6)) continue;
        const pulse = 1 + Math.sin(time.tick * 0.11 + it.x * 0.3) * 0.1; // a gentle beckon — food is findable
        g.fillStyle = it.type === 'fruit' ? '#e5533d' : it.type === 'stone' ? '#9aa3ad' : '#d8c98a';
        g.beginPath(); g.arc(it.x, it.y, 2.4 * pulse, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.4)';
        g.beginPath(); g.arc(it.x - 0.7, it.y - 0.7, 0.8, 0, TAU); g.fill();
      }
      if (!res) return;
      const now = performance.now();
      if (now - goodsAt > 480) { // cache the tile maps at 2Hz — they change slowly
        goodsAt = now;
        const snap = res.snapshot();
        wallCache = snap.walls?.map(([i, h]) => {
          const cx = i % (tz?.cols ?? 1), cy = (i / (tz?.cols ?? 1)) | 0;
          return [cx * (tz?.CELL ?? 12) + (tz?.CELL ?? 12) / 2, cy * (tz?.CELL ?? 12) + (tz?.CELL ?? 12) / 2, h];
        }) ?? [];
      }
      // holes: the CELL is the excavation now (r134) — the ground bake darkens
      // the square (blocky, the grid language); no decal layer. flooded cells
      // tint toward water: the dug canal reads as a blocky channel.
      // walls: stone coursing — masonry that reads as part of the terrain
      // (objective 6: placed stones must BE map, not decoration). One cell,
      // height in the joint pattern; solid walls get a mortar outline.
      const solidH = ctx.kernel.get('settings')?.get?.('walls.solidHeight') ?? 1;
      const half = (tz?.CELL ?? 12) / 2;
      for (const [x, y, h] of wallCache) {
        if (!inView(x, y, 10)) continue;
        const solid = h >= solidH;
        g.fillStyle = solid ? '#8d949e' : 'rgba(141,148,158,0.55)';
        g.beginPath();
        g.roundRect?.(x - half + 0.5, y - half + 0.5, half * 2 - 1, half * 2 - 1, 2);
        if (!g.roundRect) g.rect(x - half + 0.5, y - half + 1, half * 2 - 1, half * 2 - 1);
        g.fill();
        // course joints — height readable in the bond pattern
        g.strokeStyle = 'rgba(60,66,74,0.5)'; g.lineWidth = 0.6;
        const courses = Math.min(3, Math.ceil(h));
        for (let i2 = 1; i2 <= courses; i2++) {
          const jy = y - half + (half * 2 - 1) * i2 / (courses + 1);
          g.beginPath(); g.moveTo(x - half + 1.5, jy); g.lineTo(x + half - 1.5, jy); g.stroke();
        }
        if (solid) { g.strokeStyle = 'rgba(34,38,44,0.65)'; g.lineWidth = 1; g.stroke(); }
      }

    }

    /** The hunger ring — status at a glance; screen-constant width. */
    const ringOf = (c, size) => {
      const eFrac = clamp(c.energy / c.maxEnergy, 0, 1);
      if (eFrac >= 0.999) return;
      g.strokeStyle = `hsla(${lerp(0, 120, eFrac)},80%,55%,0.8)`;
      g.lineWidth = 1.6 / input.cam.zoom + 0.4;
      g.beginPath();
      g.arc(c.x, c.y, size * 1.5, -Math.PI / 2, -Math.PI / 2 + eFrac * TAU);
      g.stroke();
    };

    function drawCreatures(day) {
      const t = time.tick;
      const day100 = (day * 100) | 0; // color-cache epoch — hue/sat frozen per creature, lum per ~1% day
      // LOD (perf round): the full anatomy is ~50 canvas ops; at 3 figures
      // visible that alone is the frame. Tiers by zoom — visible count is
      // bounded by screen area × density (softCap), so zoom IS the budget:
      //   2 full   z ≥ 2.5    ≤~100 visible — the close-up read
      //   1 slim   1.2–2.5    ≤~700 visible — silhouette, no garnish
      //   0 dot    z < 1.2    whole world — 2 ops, no transform
      const z = input.cam.zoom;
      // 4 tiers (r5: the slim→full gap read as two levels) —
      //   3 full  z ≥ 3      every garnish: far-layer legs, stripes, spikes…
      //   2 mid   1.8–3      the WALKING animal: legs+body+head+tail+eyes, ~20 ops
      //   1 slim  1.1–1.8    shadow+body+head, 4 ops
      //   0 dot   < 1.1      blob+nose, 2 ops
      const tier = LOD_OFF ? 3 : z >= 3 ? 3 : z >= 1.8 ? 2 : z >= 1.1 ? 1 : 0;
      if (tier > 0) g.lineCap = 'round';
      for (const c of world.all('creature')) {
        if (!inView(c.x, c.y, 64)) continue; // cull — offscreen bodies cost nothing
        const P = c.pheno;
        const baby = clamp(c.age / 400, 0.55, 1);
        const size = P.size * baby;
        const hue = c.species?.hue ?? P.hue;
        const sat = 55 + P.pattern * 25;
        const lum = 46 * (0.55 + day * 0.45) + 8 + (1 - day) * 5; // night emissive floor — anatomy stays readable (audit P2)
        // style cache: ~10 hsla strings per body per frame is pure GC churn at
        // population — rebuild only when the day-quantum or species hue moves,
        // and STAGGERED: the 1%-daylight step otherwise rebuilds every body in
        // the same tick (40k strings/s at 1k = GC waves = random fps dips, r5)
        if (c._ck !== day100 || c._ckHue !== hue || !c._cols) {
          const slot = (c._slot ??= ((c.id?.length ?? 0) + (c.id?.charCodeAt(0) ?? 0)) & 15);
          if (!c._cols || slot === (t & 15)) {
            c._ck = day100; c._ckHue = hue;
          c._cols = {
            leg: `hsla(${hue},${sat}%,${lum - 14}%,0.92)`,
            legFar: `hsla(${hue},${sat}%,${lum - 22}%,0.8)`,
            foot: `hsla(${hue},${sat}%,${lum - 20}%,0.9)`,
            footFar: `hsla(${hue},${sat}%,${lum - 28}%,0.8)`,
            tail: `hsla(${hue},${sat}%,${lum}%,0.75)`,
            fin: `hsla(${hue},${sat}%,${lum - 6}%,0.6)`,
            spike: `hsla(${hue},${sat}%,${lum + 14}%,0.85)`,
            stalk: `hsla(${hue},${sat}%,${lum - 10}%,0.8)`,
            eye: `hsla(${hue},30%,${lum + 25}%,0.95)`,
            jaw: `hsla(${hue},40%,${lum + 10}%,0.9)`,
            body: `hsl(${hue},${sat}%,${lum}%)`,
            stripe: `hsla(${(hue + 40) % 360},${sat}%,${lum + 12}%,0.5)`,
          };
          }
        }
        const col = c._cols;

        if (tier === 0) {
          // dot tier — zoomed out means silhouettes, not instrumentation.
 // GL path (r7): when the world teems, dots go to the point-sprite layer —
 // one draw call for the whole herd, the canvas never sees them.
          if (glMode) {
            const hue = c.species?.hue ?? 0;
            glDot(c.x, c.y, size * 2.1, hue, 0); // world DIAMETER — canvas ellipse width parity (r7c)
            glDot(c.x + Math.cos(c.heading) * size * 0.95, c.y + Math.sin(c.heading) * size * 0.95, Math.max(1.8, size * 0.6), hue, 1);
          } else {
            g.fillStyle = col.body;
            g.beginPath();
            g.ellipse(c.x, c.y, size * 1.05, size * 0.72, c.heading, 0, TAU);
            g.fill();
            g.fillStyle = col.leg; // nose — heading reads even at dot scale
            g.beginPath();
            g.arc(c.x + Math.cos(c.heading) * size * 0.95, c.y + Math.sin(c.heading) * size * 0.95, Math.max(0.9, size * 0.3), 0, TAU);
            g.fill();
          }
          continue;
        }

        g.save();
        g.translate(c.x, c.y);
        g.rotate(c.heading);

        if (tier === 1) {
          // slim tier — the silhouette contract: shadow, mass, head. no eyes,
          // no ring: mid-zoom is still the shape, not instrumentation
          g.fillStyle = 'rgba(12,16,10,0.26)';
          g.beginPath(); g.ellipse(size * 0.08, size * 0.42, size * 1.25, size * 0.5, 0, 0, TAU); g.fill();
          g.fillStyle = col.body;
          g.beginPath(); g.ellipse(0, 0, size * 1.02, size * 0.7, 0, 0, TAU); g.fill();
          g.beginPath(); g.arc(size * 0.95, 0, size * 0.4, 0, TAU); g.fill(); // head
          g.restore();
          continue;
        }

        // ── anatomy: a walking creature, not a tadpole (objective 4) ──────────
        // Top-down limb rules (gamedeveloper.com "Animating Four-Legged Beasts";
        // silhouette integrity per rmcad.edu): limbs attach at shoulders/hips and
        // read OUTSIDE the silhouette; the far-side pair renders behind the body
        // in a darker key, the near-side in front; diagonal pairs share a phase
        // (lateral-sequence walk); a contact shadow grounds the mass.
        const legN = P.legs ?? 0;
        const moving = c.vel > 0.05 ? 1 : 0.12; // planted feet when idle
        const stridePh = t * 0.35 * P.gait + c.dist * 0.8;
        const legLen = size * (0.5 + P.limbLen * 0.9);
        const legW = Math.max(0.8, size * 0.15 * (0.6 + P.limbLen * 0.6));
        const attachX = (i) => (legN > 1 ? size * (0.48 - (i / (legN - 1)) * 1.05) : size * 0.4);
        const drawLeg = (i, s, far) => {
          const ph = stridePh + i * 2.4 + (s > 0 ? Math.PI : 0) + (i % 2) * 0.7;
            const swing = Math.sin(ph) * moving;
          const lift = Math.max(0, Math.cos(ph)) * moving; // the swing foot rises
          const bx = attachX(i);
            const footX = bx + swing * size * 0.42;
          const footY = s * (size * 0.66 + legLen * 0.5) - lift * size * 0.2;
          g.strokeStyle = far ? col.legFar : col.leg;
          g.lineWidth = legW * (far ? 0.85 : 1);
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(bx, s * size * 0.08);
          g.quadraticCurveTo(bx + swing * size * 0.1, s * size * (0.4 + legLen * 0.22), footX, footY);
          g.stroke();
          g.fillStyle = far ? col.footFar : col.foot; // the pad — darker leather
          g.beginPath(); g.arc(footX, footY, Math.max(0.7, size * 0.11), 0, TAU); g.fill();
        };
        const drawLegPair = (i, pass) => { for (const s of [-1, 1]) drawLeg(i, s, pass === 0); };

        // contact shadow — mass reads through the shadow, not the outline
        g.fillStyle = 'rgba(12,16,10,0.26)';
        g.beginPath(); g.ellipse(size * 0.08, size * 0.42, size * 1.25, size * 0.5, 0, 0, TAU); g.fill();

        if (tier === 3 && legN > 0) for (let i = 0; i < legN; i++) drawLegPair(i, 0); // far layer — full only

        // tail — thin, counter-wagging
        const wag = Math.sin(t * 0.35 + c.id.length) * (0.25 + c.vel * 0.2);
        g.strokeStyle = col.tail;
        g.lineWidth = Math.max(0.6, size * 0.16); g.lineCap = 'round';
        g.beginPath();
        g.moveTo(-size * 0.75, 0);
        g.quadraticCurveTo(-size * 1.2, wag * size * 0.5, -size * (1.5 + P.limbLen * 0.3), wag * size * 0.9);
        g.stroke();

        // fins (legless anatomy) — swept, undulating
        if (P.finSize > 0.15) {
          const fl = size * (0.7 + P.finSize);
          const flap = Math.sin(t * 0.3 + 1) * 0.3;
          g.fillStyle = col.fin;
          for (const s of [-1, 1]) {
            g.beginPath();
            g.moveTo(-size * 0.1, s * size * 0.5);
            g.quadraticCurveTo(s * fl * 0.4 - size * 0.2, s * (size * 0.9 + flap * 2), -size * 0.5 + flap * 2, s * (size * 0.7 + fl * 0.5));
            g.quadraticCurveTo(-size * 0.4, s * size * 0.4, -size * 0.1, s * size * 0.5);
            g.fill();
          }
        } // D13 r10aa: the empty legged-else (promised 'vestigial ridges',
          // never drawn) deleted — legged bodies read via legs+tail alone

        // body — three-lobe quadruped silhouette: shoulders broad, hip taper, neck rise
        g.fillStyle = col.body;
        g.beginPath(); g.ellipse(-size * 0.32, 0, size * 0.68, size * 0.6, 0, 0, TAU); g.fill(); // hips
        g.beginPath(); g.ellipse(0, 0, size * 1.02, size * 0.7, 0, 0, TAU); g.fill();            // barrel
        g.beginPath(); g.ellipse(size * 0.34, 0, size * 0.6, size * 0.62, 0, 0, TAU); g.fill(); // shoulders
        // pattern stripe (full tier)
        if (tier === 3 && P.pattern > 0.5) {
          g.fillStyle = col.stripe;
          g.beginPath(); g.ellipse(-size * 0.05, 0, size * 0.52, size * 0.34, 0, 0, TAU); g.fill();
        }
        // dorsal ridge shading — a soft back line, cheap volume (full tier)
        g.strokeStyle = col.legFar ?? col.leg; g.lineWidth = Math.max(0.5, size * 0.08);
        if (tier === 3) {
          g.globalAlpha = 0.35;
          g.beginPath(); g.moveTo(size * 0.5, 0); g.quadraticCurveTo(0, -size * 0.1, -size * 0.7, 0); g.stroke();
          g.globalAlpha = 1;
        }
        // damage flash
        if (tier === 3 && c.damageFlash > 0) {
          g.fillStyle = `rgba(255,255,255,${c.damageFlash / 20})`;
          g.beginPath(); g.ellipse(0, 0, size * 1.02, size * 0.7, 0, 0, TAU); g.fill();
        }

        // head — distinct from the neck, snout forward, eyes front-facing
        const headX = size * 0.95, headR = size * 0.4;
        g.fillStyle = col.body;
        g.beginPath(); g.arc(headX, 0, headR, 0, TAU); g.fill(); // skull
        g.beginPath(); g.ellipse(headX + headR * 0.72, 0, headR * 0.55, headR * 0.42, 0, 0, TAU); g.fill(); // snout
        // ears — small, set back; mammals read through them (full tier)
        if (tier === 3 && P.spikes <= 0.3) {
          g.fillStyle = col.foot;
          for (const s of [-1, 1]) { g.beginPath(); g.arc(headX - headR * 0.5, s * headR * 0.72, headR * 0.28, 0, TAU); g.fill(); }
        }

        // dorsal spikes for the carnivorous — over the barrel line (full tier)
        if (tier === 3 && P.spikes > 0.3) {
          g.fillStyle = col.spike;
          const nSp = 3 + Math.round(P.spikes * 4);
          for (let i = 0; i < nSp; i++) {
            const px = size * (0.45 - i * 1.3 / nSp);
            const sh = size * (0.3 + P.spikes * 0.5) * (1 - Math.abs(px) / size);
            g.beginPath();
            g.moveTo(px - 1.4, -size * 0.5); g.lineTo(px, -size * 0.5 - sh); g.lineTo(px + 1.4, -size * 0.5);
            g.fill();
          }
        }

        // evolved anatomy — the segment chain (LIFE-2 #3): fins propel, spikes
        // arm, eye-stalks watch, jaws bite. Mass is priced. (full tier;
        // legless morphs keep their fins in mid — locomotor identity)
        if (tier === 3 && c.body?.length) {
          for (const seg of c.body) {
            const len = seg.len * baby * 1.6, a = seg.ang;
            g.save();
            g.rotate(a);
            if (seg.kind === 0) { // fin — swept back, undulates
              g.strokeStyle = `hsla(${hue},${sat}%,${lum - 8}%,0.55)`;
              g.lineWidth = seg.wid * 1.8;
              g.lineCap = 'round';
              g.beginPath(); g.moveTo(-size * 0.2, 0);
              g.quadraticCurveTo(-len * 0.5, Math.sin(t * 0.3 + a) * 2, -len, Math.sin(t * 0.2 + a) * 3);
              g.stroke();
            } else if (seg.kind === 1) { // spike — forward spear
              g.strokeStyle = `hsla(${hue},${sat}%,${lum + 16}%,0.9)`;
              g.lineWidth = seg.wid * 1.2;
              g.beginPath(); g.moveTo(size * 0.3, 0); g.lineTo(size * 0.3 + len, 0); g.stroke();
            } else if (seg.kind === 2) {
              // eye-stalk — the eyeSize gene pays into the bulb
              g.strokeStyle = col.stalk;
              g.lineWidth = 1.2;
              g.beginPath(); g.moveTo(size * 0.2, 0); g.lineTo(Math.cos(a) * len - size * 0.2, Math.sin(a) * len); g.stroke();
              g.fillStyle = col.eye;
              g.beginPath(); g.arc(Math.cos(a) * len, Math.sin(a) * len, 1.4 + P.eyeSize * 1.6 * baby, 0, TAU); g.fill();
            } else { // jaw — the mouth opens with hunger
              const open = 0.3 + 0.7 * (1 - clamp(c.energy / c.maxEnergy, 0, 1));
              g.strokeStyle = col.jaw;
              g.lineWidth = seg.wid * 1.4;
              g.beginPath(); g.moveTo(size * 0.5, -1); g.lineTo(size * 0.5 + len * 0.6, -1 - open * len * 0.4); g.stroke();
              g.beginPath(); g.moveTo(size * 0.5, 1); g.lineTo(size * 0.5 + len * 0.6, 1 + open * len * 0.4); g.stroke();
            }
            g.restore();
          }
        }

        // eyes — on the head now; open, or blissfully shut when sleeping
        const er = size * 0.13 * (0.7 + P.eyeSize);
        for (const s of [-1, 1]) {
          const ex = headX + headR * 0.18, ey = s * headR * 0.48;
          if (c.sleeping) {
            g.strokeStyle = '#0c0f14'; g.lineWidth = Math.max(0.6, er * 0.5);
            g.beginPath(); g.moveTo(ex - er, ey); g.lineTo(ex + er, ey); g.stroke();
          } else {
            g.fillStyle = '#0c0f14';
            g.beginPath(); g.arc(ex, ey, er, 0, TAU); g.fill();
            g.fillStyle = 'rgba(255,255,255,0.85)';
            g.beginPath(); g.arc(ex + er * 0.35, ey - er * 0.2, er * 0.42, 0, TAU); g.fill();
          }
        }

        if (legN > 0) for (let i = 0; i < legN; i++) drawLegPair(i, 1); // near layer — over the body

        // carried item — a load is visible, riding at the shoulder (r8c)
        if (c.carry) {
          const cx2 = size * 0.2, cy2 = -size * 0.78;
          g.fillStyle = c.carry === 'fruit' ? '#e5533d' : c.carry === 'stone' ? '#9aa3ad' : '#d8c98a';
          g.beginPath(); g.arc(cx2, cy2, size * 0.22, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.5; g.stroke();
        }

        g.restore(); // the body transform — its absence rotated the whole frame CCW per creature (visual round)

        if (tier === 3) ringOf(c, size); // the health arc is close-up instrumentation (r5)
      }
    }

    function drawSelection() {
      const c = input.selected;
      if (!c || c.dead) return;
      const z = input.cam.zoom;
      // the retinal cone — the FOV gene made visible. No 360 circle: the
      // wedge IS the truth of what is sensed; anything past its edges is
      // invisible to the creature, so the ui must not draw it (r8k, user)
      const half = c.pheno.visionSpan / 2;
      // the near field: felt in all directions, up close (r8k) — drawn as the
      // faint inner disc; the wedge stays the seen-far truth. the radius is
      // THE genome formula — the ui cannot drift from the sensor
      const nearR = phenotype.nearField(c.pheno.size);
      g.fillStyle = 'rgba(180,220,255,0.05)';
      g.beginPath(); g.arc(c.x, c.y, nearR, 0, TAU); g.fill();
      g.fillStyle = 'rgba(180,220,255,0.10)';
      g.strokeStyle = 'rgba(180,220,255,0.45)';
      g.lineWidth = 1.2 / z;
      g.beginPath();
      g.moveTo(c.x, c.y);
      g.arc(c.x, c.y, c.pheno.vision, c.heading - half, c.heading + half);
      g.closePath();
      g.fill();
      g.stroke();
      // the percept's grain, faint: the 3x3 retinotopic lattice — what the
      // brain actually receives is these nine cells, and the fan's reach
      // beyond the cone is the ground channel's honesty (r10g)
      g.strokeStyle = 'rgba(180,220,255,0.08)';
      g.lineWidth = 1 / z;
      g.beginPath(); pathPatchLattice(g, c); g.stroke();
      // mood, worn openly — the social channel is colour (LIFE-2 #22)
      if (Math.abs(c.mood ?? 0) > 0.1) {
        g.strokeStyle = c.mood > 0 ? `rgba(123,216,143,${0.3 + c.mood * 0.4})` : `rgba(229,180,109,${0.3 - c.mood * 0.4})`;
        g.lineWidth = 2.5 / z;
        g.beginPath(); g.arc(c.x, c.y, c.pheno.size * 1.8, 0, TAU); g.stroke();
      }
      // pulse ring
      const pr = c.pheno.size * 2 + Math.sin(performance.now() * 0.004) * 3;
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.6 / z;
      g.beginPath(); g.arc(c.x, c.y, pr, 0, TAU); g.stroke();
      // nametag
      if (c.species && z > 0.5) {
        const label = `${c.name ?? c.species.name} · g${c.generation}`;
        g.font = `${11 / z}px ui-sans-serif, system-ui`;
        g.fillStyle = 'rgba(230,240,255,0.85)';
        g.textAlign = 'center';
        g.fillText(label, c.x, c.y - c.pheno.size * 2 - 6 / z);
      }
      // possession halo
      if (input.human.creature === c) {
        g.strokeStyle = 'rgba(255,230,120,0.9)'; g.lineWidth = 2 / z;
        g.beginPath(); g.arc(c.x, c.y, c.pheno.size * 2.6, 0, TAU); g.stroke();
      }
    }

    // minimap, bottom-right, screen space
    const mini = document.createElement('canvas');
    mini.width = 180; mini.height = Math.round(180 * world.height / world.width);
    const miniPlants = document.createElement('canvas'); // flora layer — static between growth events
    miniPlants.width = mini.width; miniPlants.height = mini.height;
    let plantsLayerAt = -1e9, plantsLayerCount = -1;
    const hueBuckets = new Map();
    function drawMinimap(w, h) {
      const mw = mini.width, mh = mini.height;
      const mx = 14, my = h - mh - 14;
      const mg = mini.getContext('2d');
      mg.fillStyle = 'rgba(10,14,18,0.72)';
      mg.fillRect(0, 0, mw, mh);
      const sx = mw / world.width, sy = mh / world.height;
      // the world itself — same cell colours as the main view, 1px/cell
      if (miniTerrain) {
        mg.imageSmoothingEnabled = false;
        mg.drawImage(miniTerrain, 0, 0, mw, mh);
        mg.imageSmoothingEnabled = true;
      }
      // plants: blit the cached layer (900 fillRects/frame → 1 drawImage)
      const pc = world.count('plant'), nowMs = performance.now();
      if (pc !== plantsLayerCount || nowMs - plantsLayerAt > 1000) {
        plantsLayerCount = pc; plantsLayerAt = nowMs;
        const pg = miniPlants.getContext('2d');
        pg.clearRect(0, 0, mw, mh);
        pg.fillStyle = '#78d64b';
        for (const p of world.all('plant')) pg.fillRect(p.x * sx, p.y * sy, 1, 1);
      }
      mg.drawImage(miniPlants, 0, 0);
      // walls: the built world on the map too (objective 6). r134-cr C1: the
      // hole dots died with their cache — miniTerrain bakes the darkened
      // cells now, the map wears the dig honestly.
      mg.fillStyle = '#aeb6bf';
      for (const [x, y] of wallCache) mg.fillRect(x * sx - 1, y * sy - 1, 2, 2);
      // hue buckets, reused — one fillStyle per species instead of 1k strings
      // per frame (GC pauses read as random fps drops at population, perf r5)
      for (const arr of hueBuckets.values()) arr.length = 0;
      for (const c of world.all('creature')) {
        const hue = c.species?.hue ?? 0;
        let arr = hueBuckets.get(hue);
        if (!arr) hueBuckets.set(hue, (arr = []));
        arr.push(c);
      }
      for (const [hue, arr] of hueBuckets) {
        if (!arr.length) continue;
        mg.fillStyle = `hsl(${hue},70%,60%)`;
        for (const c of arr) mg.fillRect(c.x * sx - 0.5, c.y * sy - 0.5, 2, 2);
      }
      // viewport rect
      const vw = input.cam.w / input.cam.zoom, vh = input.cam.h / input.cam.zoom;
      mg.strokeStyle = 'rgba(255,255,255,0.5)';
      mg.strokeRect((input.cam.x - vw / 2) * sx, (input.cam.y - vh / 2) * sy, vw * sx, vh * sy);
      g.drawImage(mini, mx, my);
      g.strokeStyle = 'rgba(255,255,255,0.12)';
      g.strokeRect(mx - 0.5, my - 0.5, mw + 1, mh + 1);
    }

    // ── map layers (r8h): the google-maps x-ray. toggleable overlays —
    // humidity, fertility, food/alarm scent, temperature — rendered into
    // cell-resolution offscreen canvases at 2Hz; the world repaint never
    // pays for a checkbox. the debug telescope the balance work needed.
    const LAYER_DEFS = {
      humidity: { label: '💧 humidity', swatch: 'rgb(90,170,255)', cell: (t) => `rgba(90,170,255,${Math.min(0.95, (t.moist ?? 0) * 1.1).toFixed(3)})` },
      fertility: { label: '🌱 fertility', swatch: 'rgb(196,120,235)', cell: (t) => `rgba(196,120,235,${(Math.min(1, (t.fertile ?? 0) / 1.6) * 0.8).toFixed(3)})` }, // violet: green died into the grass (r13)
      food: { label: '🍯 food scent', swatch: 'rgb(240,200,60)', cell: (t) => (t.food ?? 0) > 0.02 ? `rgba(240,200,60,${(Math.min(1, t.food) * 0.95).toFixed(3)})` : null },
      alarm: { label: '🚨 alarm scent', swatch: 'rgb(235,90,60)', cell: (t) => (t.alarm ?? 0) > 0.02 ? `rgba(235,90,60,${(Math.min(1, t.alarm) * 0.95).toFixed(3)})` : null },
      temperature: { label: '🌡️ temperature', flat: true }, // global scalar — tint + menu readout
    };
    let activeLayers = new Set();
    try { activeLayers = new Set(JSON.parse((localStorage.getItem('brrrains.layers') ?? localStorage.getItem('emojai.layers')) ?? '[]')); } catch { /* fresh */ } // ?? legacy
    const layerCache = new Map(); // name -> { cv, at }
    const layerScratch = {};
    function drawOverlays(g2 = g) {
      if (!activeLayers.size) return;
      const tz = ctx.kernel.get('terrain');
      if (!tz) return;
      // the darken plane (r8i): filters read over a dimmed map, never against
      // it — and it yields when stacked: three washes layering at full
      // strength painted the world out entirely (round-3 sweep)
      const stackN = activeLayers.size;
      g2.fillStyle = `rgba(10,14,18,${stackN > 1 ? 0.28 : 0.45})`;
      g2.fillRect(0, 0, world.width, world.height);
      const now = performance.now();
      const temp = ctx.kernel.get('climate')?.temp;
      for (const name of activeLayers) {
        const def = LAYER_DEFS[name];
        if (!def) continue;
        if (def.flat) { // temperature: a mood tint — the number lives in the menu
          const hot = (temp ?? 0.5) > 0.5;
          const a = (0.05 + 0.3 * Math.abs((temp ?? 0.5) - 0.5) * 2).toFixed(3);
          g2.fillStyle = hot ? `rgba(235,140,60,${a})` : `rgba(80,130,235,${a})`;
          g2.fillRect(0, 0, world.width, world.height);
          continue;
        }
        let cache = layerCache.get(name);
        if (!cache || now - cache.at > 480) {
          const cell = tz.CELL ?? 12;
          if (!cache) { const cv = document.createElement('canvas'); cv.width = tz.cols; cv.height = tz.rows; cache = { cv, at: 0 }; layerCache.set(name, cache); }
          else if (cache.cv.width !== tz.cols || cache.cv.height !== tz.rows) { cache.cv.width = tz.cols; cache.cv.height = tz.rows; } // a re-plate resized the field — the cache follows (CR)
          const c2 = cache.cv.getContext('2d');
          c2.clearRect(0, 0, cache.cv.width, cache.cv.height);
          for (let cy = 0; cy < tz.rows; cy++) {
            for (let cx = 0; cx < tz.cols; cx++) {
              const t = tz.sampleInto(cx * cell + cell / 2, cy * cell + cell / 2, layerScratch);
              const color = def.cell(t);
              if (!color) continue;
              c2.fillStyle = color;
              c2.fillRect(cx, cy, 1, 1);
            }
          }
          cache.at = now;
        }
        g2.imageSmoothingEnabled = false;
        g2.globalAlpha = stackN > 1 ? 0.55 : 0.85; // stacked filters share the budget
        g2.drawImage(cache.cv, 0, 0, cache.cv.width, cache.cv.height, 0, 0, world.width, world.height);
        g2.globalAlpha = 1;
        g2.imageSmoothingEnabled = true;
      }
    }
    ctx.provide({
      layers: () => [...activeLayers],
      layerLabels: () => Object.fromEntries(Object.entries(LAYER_DEFS).map(([k2, d]) => [k2, d.label])),
      toggleLayer(name) {
        if (activeLayers.has(name)) activeLayers.delete(name); else activeLayers.add(name);
        try { localStorage.setItem('brrrains.layers', JSON.stringify([...activeLayers])); } catch { /* private mode */ }
        return [...activeLayers];
      },
      // the iso eye projects these itself — they are world-space pure
      drawOverlays,
      // the ui legend reads these — the map is the single truth (r11)
      layerSwatches: () => Object.fromEntries(Object.entries(LAYER_DEFS).map(([k2, d]) => [k2, d.swatch ?? null])),
    });

    // the rAF loop — the only one in the process. sim hooks run first (time
    // registered its 'frame' hook before us: topo order guarantees it).
    // r114 (the pause-fan): the loop spun the full frame-phase at the
    // display's rate — 119Hz on ProMotion — forever, paused included. Now
    // tiered: the idle regimes (paused, menu-home) heartbeat at 30Hz; the
    // running game caps at render.maxHz, default 60 — creature positions
    // update at the tick rate (≤60/s), so a 120Hz render is doubled GPU
    // for zero sim. The −1.5ms epsilon keeps a 60Hz display from skipping
    // every other frame against its own interval.
    let lastFrame = 0;
    const loop = (now) => {
      const t = now ?? performance.now();
      const running = ctx.kernel.get('time')?.running ?? true;
      const menuHome = typeof document !== 'undefined' && document.body?.classList?.contains('menu-home');
      const cap = (!running || menuHome) ? 30 : (+ctx.kernel.get('settings')?.get?.('render.maxHz') || 60);
      if (t - lastFrame < 1000 / cap - 1.5) { raf = requestAnimationFrame(loop); return; }
      lastFrame = t;
      ctx.kernel.runPhase('frame');
      raf = requestAnimationFrame(loop); // tracked — the heartbeat is render's BY DESIGN (CR M2)
    };
    raf = requestAnimationFrame(loop);

    ctx.log('info', 'renderer ready', 'render');
  },
  teardown() { cancelAnimationFrame(raf); glCv?.remove(); glCv = null; }, // no zombie pump (CR M2); r116-cr1: the overlay canvas too — kernel-composability leaves no debris
};
