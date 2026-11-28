// src/plugins/cataclysm.js — the big world-tools: Nuke, Black Hole, Meteor.
// r56→r60. TEENED dramas: tension builds, THEN the payoff. Timelines run on
// 'tick:begin' so a forced-1x second IS a sim-second; the speed is pinned to
// 1x for the duration and restored after. All render data is exposed for
// render-iso via the service; this plugin never touches a canvas. The meteor
// (r60) is the nuke machine's cousin: a per-fx dial table, a descent instead
// of the 10s build, and a bigger THROW.

// -- timelines (ticks; 60/s at the pinned 1x) --------------------------------
// r56.1: the 10x decree — map-scale drama. radius 1500 crosses the world.
const NUK = { build: 600, shock: 260, radius: 1500, craterR: 150, column: 900, scar: 4200, dmg: 110, push: 22 }; // r61.1: the scar is LOCAL (150) — the shock owns the map (1500 > half-diag 1346)
// r60: the meteor — the descent is the tension; the throw is the point.
const MET = { approach: 520, entry: 150, blink: 46, shock: 200, radius: 700, craterR: 300, scar: 3200, dmg: 100, push: 40 }; // r62: the entry dives from OFF-SCREEN — 150t, accelerating, 33deg
const HOLE = { build: 600, feed: 1900, collapse: 300, scar: 1400, r0: 7, rMax: 460 };

import { clamp, simRandom } from '../core/util.js'; // CR M4; r116-cr3 the orbit stream
const TAU = Math.PI * 2;

export const cataclysmPlugin = {
  id: 'cataclysm',
  version: '1.0.0',
  requires: ['time', 'world', 'creature', 'flora', 'terrain'], // input optional — the finale's cam-dive guards
  setup(ctx) {
    const time = ctx.deps.time;
    const world = ctx.deps.world;
    const creature = ctx.deps.creature;
    const flora = ctx.deps.flora;
    const terrain = ctx.deps.terrain;

    let speedWas = null; // the 1x pin — restored when the last effect ends
    const pin = () => { if (speedWas === null) { speedWas = time.speed; if (time.speed !== 1) time.setSpeed(1); } };
    const unpin = () => { if (speedWas !== null) { time.setSpeed(speedWas); speedWas = null; } };

    // -- the particle pool: world-space, blocky, capped ------------------------
    const PMAX = 900;
    const P = { n: 0, x: new Float32Array(PMAX), y: new Float32Array(PMAX), z: new Float32Array(PMAX), vx: new Float32Array(PMAX), vy: new Float32Array(PMAX), vz: new Float32Array(PMAX), til: new Int32Array(PMAX), kind: new Uint8Array(PMAX), sz: new Float32Array(PMAX) };
    // kinds: 0 smoke 1 smoke2 2 fire 3 dust 4 leaf 5 spark 6 debris 7 flash
    const PKIND = ['smoke', 'smoke2', 'fire', 'dust', 'leaf', 'spark', 'debris', 'flash', 'chunk'];
    const spawn = (x, y, z, vx, vy, vz, life, kind, sz) => {
      if (P.n >= PMAX) return;
      const i = P.n++;
      P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
      P.til[i] = time.tick + life; P.kind[i] = kind; P.sz[i] = sz;
    };

    const fx = []; // active effects; the renderer reads, we cull
    // r129 the CONCURRENCY law (the user's): one doom AT A TIME — the limit is
    // never a per-map lifetime. the finale's black tail and the restore-pending
    // husk are NOT busy: the show's over, the stage is free. only a live cine
    // (the fin pre-black) or a mid-flight meteor/nuke blocks the next arm —
    // UNLESS the black hole concluded (r129b): the absolute end, forever after.
    const busy = () => {
      if (theEnd) return true; // the world has spoken; nothing arms again
      if (fin.phase && fin.phase !== 'black') return true;
      return fin.phase ? false : fx.some((f) => !f.dead);
    };
    const armBlocked = () => ctx.emit('ui:toast', { message: '⏳ a cataclysm is already in progress' });

    // -- r61 the DOOM CONFIRMATION: every arm asks. The game pauses; a small
    // card offers yes/no; the clock resumes whichever way. One doom at a time.
    let pending = null;
    const ASKMETA = { nuke: ['💥', 'the atomic bomb'], meteor: ['☄', 'the meteor'], hole: ['🕳', 'the black hole'] };
    const ask = (kind, x, y) => {
      if (busy() || pending) return armBlocked();
      if (!globalThis.document) return launch(kind, x, y); // headless: the tests arm directly
      time.pause?.();
      pending = { kind, x, y };
      const el = document.createElement('div');
      el.id = 'doom-ask';
      const [icon, name] = ASKMETA[kind] ?? ['⁂', kind];
      el.innerHTML = `<div class="doom-card"><b>${icon} unleash ${name}?</b><span class="doom-sub">the world will not be the same</span><div class="doom-row"><button data-a="yes">yes — do it</button><button data-a="no" title="never mind — the world resumes, esc works too">no</button></div></div>`;
      document.body.appendChild(el);
      const resolve = (yes) => {
        el.remove(); pending = null;
        time.resume?.();
        if (yes) launch(kind, x, y);
      };
      el.querySelector('[data-a=yes]').onclick = () => resolve(true);
      el.querySelector('[data-a=no]').onclick = () => resolve(false);
    };
    const launch = (kind, x, y) => {
      // r73: the water-click cast into the silence — the meteor's crater is
      // land-logic (the dent/carve on a water tile reads as nothing) and the
      // user clicked the sea with not a word back. the deep-water guard: the
      // meteor asks for land; the nuke/hole keep their omni rights.
      if (kind === 'meteor') {
        const t = terrain?.sample?.(x, y);
        if (t && t.type < 2) {
          ctx.emit('ui:toast', { message: '🌊 open water swallows the impact — aim for land' });
          return;
        }
      }
      (kind === 'nuke' ? nuke : kind === 'meteor' ? meteor : hole)(x, y);
    };

    // -- the shockwave pass: once per creature, physical, honest ---------------
    const shockPass = (x, y, r0, r1, damage, push, hitOnce = null, R = r1) => {
      for (const c of world.all('creature')) {
        if (c.dead) continue;
        const d = Math.hypot(c.x - x, c.y - y);
        if (d > r0 && d <= r1 && !(hitOnce && hitOnce.has(c.id))) {
          if (hitOnce) hitOnce.add(c.id);
          const f = 1 - d / R; // the wave's energy density ∝ 1/R, not the crossing front
          const ang = Math.atan2(c.y - y, c.x - x);
          c.x = clamp(c.x + Math.cos(ang) * push * (0.35 + f), 1, world.width - 1);
          c.y = clamp(c.y + Math.sin(ang) * push * (0.35 + f), 1, world.height - 1);
          // r11m: the blast-shield -- a wall absorbs, h3 eats 90 percent of the
          // wave. building finally pays; the husbandry blast-shield, pre-registered.
          const shield = 1 - 0.3 * (ctx.kernel.get('resources')?.wallAt?.(c.x, c.y) ?? 0);
          if (damage) c.energy = Math.max(0.5, c.energy - damage * (0.25 + f) * shield);
        }
      }
      // trees: blown flat, tops AWAY from the epicenter
      for (const t of world.all('tree')) {
        if (t.fallen != null) continue;
        const d = Math.hypot(t.x - x, t.y - y);
        if (d <= r1 && d > r0 * 0.4) { t.fallen = Math.atan2(t.y - y, t.x - x); t.fallenT = time.tick; }
      }
      // ground flora: confetti
      for (const p of [...world.all('plant')]) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d > r0 * 0.5 && d <= r1) {
          world.remove(p);
          const ang = Math.atan2(p.y - y, p.x - x);
          for (let k = 0; k < 2; k++) spawn(p.x, p.y, 2, Math.cos(ang) * (0.5 + Math.random() * 1.4), Math.sin(ang) * (0.5 + Math.random() * 1.4), 0.8 + Math.random(), 90 + Math.random() * 80, 4, 1.6 + Math.random());
        }
      }
    };

    // -- the crater: real terrain, burned not flooded (r58) --------------------
    let terrainDirty = false, dirtyBox = null; // r62: WHERE the land changed — the renderer repairs locally
    const dirty = (x, y, r) => {
      const b = [x - r, y - r, x + r, y + r];
      dirtyBox = dirtyBox ? [Math.min(dirtyBox[0], b[0]), Math.min(dirtyBox[1], b[1]), Math.max(dirtyBox[2], b[2]), Math.max(dirtyBox[3], b[3])] : b;
      terrainDirty = true;
    };
    const dent = (x, y, r, depth, raw = false) => { terrain.dent?.(x, y, r, depth, raw); dirty(x, y, r * 1.2); };
    const rim = (x, y, ra, rb, h) => { terrain.rim?.(x, y, ra, rb, h); dirty(x, y, rb * 1.2); };
    const carve = (x, y, r) => { terrain.carve?.(x, y, r); dirty(x, y, r); };

    // ===================================================== NUKE & METEOR ======
    // one machine, two dial tables. The meteor's build IS its descent.
    const armBlockedNuke = () => armBlocked();
    const nuke = (x, y) => {
      if (busy()) return armBlockedNuke();
      pin();
      fx.push({ kind: 'nuke', x, y, t0: time.tick, phase: 'build' });
      ctx.emit('sfx:nuke-arm', { x, y });
      ctx.emit('ui:toast', { message: '💥 detonation armed — 10 seconds' });
    };
    const meteor = (x, y) => {
      if (busy()) return armBlockedNuke();
      pin();
      fx.push({ kind: 'meteor', x, y, t0: time.tick, phase: 'approach' });
      ctx.emit('sfx:meteor-fall', { x, y });
      ctx.emit('ui:toast', { message: '☄ something enormous approaches — watch the sky' });
    };
    // r61 THE METEOR: a standalone drama. A slow approach (the shadow grows on
    // the ground, the ball descends), the air-entry WHITE BLINK, then the 15x
    // fireball — the impact floods/burns a huge crater and THROWS THE TERRAIN
    // into the sky; every landing is a secondary explosion.
    const meteorStep = (f, t) => {
      const M = MET;
      const T = t - f.t0;
      if (T < M.approach) { // the approach: FAR and HIGH (offscreen at rest zoom) — the shadow does the talking
        const u = T / M.approach;
        const hx = f.x - 700 + 270 * u, hy = f.y - 540 + 210 * u, hz = 380 - 80 * u;
        if (t % 3 === 0) spawn(hx + (Math.random() - 0.5) * 10, hy + (Math.random() - 0.5) * 10, hz + Math.random() * 4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, -0.06, 90, Math.random() < 0.5 ? 1 : 2, 3 + Math.random() * 3);
        return;
      }
      if (f.phase === 'approach') { // THE ENTRY: the air flashes; the beast shows its size
        f.phase = 'entry'; f.entryT = t;
        ctx.emit('sfx:nuke-arm-hot', {});
      }
      const TE = T - M.approach;
      if (TE < M.entry) { // r62 THE DIVE: u^2 — hanging back, then shrieking in at 33deg
        const u = TE / M.entry, uu = u * u;
        const hx = f.x - 430 * (1 - uu), hy = f.y - 330 * (1 - uu), hz = 300 * (1 - uu);
        for (let k = 0; k < 4; k++) spawn(hx + (Math.random() - 0.5) * 30, hy + (Math.random() - 0.5) * 30, hz + Math.random() * 12, (Math.random() - 0.5) * 1.4 + 2.2 * (1 - uu), (Math.random() - 0.5) * 1.4 + 1.7 * (1 - uu), 0.4, 70, Math.random() < 0.5 ? 2 : 1, 6 + Math.random() * 6);
        return;
      }
      if (f.phase === 'entry') { // THE IMPACT
        f.phase = 'boom'; f.boomT = t;
        ctx.emit('sfx:nuke-boom', { x: f.x, y: f.y });
        dent(f.x, f.y, M.craterR, 1.2, false); // the raw dent — the flood is welcome here
        dent(f.x, f.y, M.craterR * 1.5, 0.4, false);
        for (let i = 0; i < 80; i++) { // the flash blocks
          const a = Math.random() * TAU, r = Math.random() * 240;
          spawn(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, 2 + Math.random() * 30, 0, 0, 0.5, 20, 7, 9 + Math.random() * 14);
        }
        for (let i = 0; i < 42; i) { // THE TERRAIN, THROWN: high arcs, landing as secondary blasts
          const a = Math.random() * TAU, r = 20 + Math.random() * 200;
          spawn(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, 4, Math.cos(a) * (1.4 + Math.random() * 1.6), Math.sin(a) * (1.4 + Math.random() * 1.6), 3.4 + Math.random() * 2.2, 220 + Math.random() * 120, 8, 5 + Math.random() * 5);
          i++;
        }
      }
      const TB = T - M.approach - M.entry;
      if (TB >= 0 && TB < M.shock) {
        f.hit ??= new Set();
        const r1 = (TB / M.shock) * M.radius;
        const r0 = Math.max(0, ((TB - 1) / M.shock) * M.radius);
        shockPass(f.x, f.y, r0, r1, M.dmg, M.push, f.hit, M.radius);
        for (let a = 0; a < TAU; a += 0.26) { // the fire+smoke storm
          const roll = Math.random();
          if (roll < 0.35) continue;
          const ca = Math.cos(a), sa = Math.sin(a), rr = r1 + Math.random() * 6;
          if (roll < 0.6) spawn(f.x + ca * rr, f.y + sa * rr, 1, ca * 1.1, sa * 1.1, 0.7 + Math.random(), 90, 2, 3 + Math.random() * 2.6);
          else spawn(f.x + ca * rr, f.y + sa * rr, 1, ca * 1.3, sa * 1.3, 1.2 + Math.random(), 110, 1, 4 + Math.random() * 3);
        }
      }
      if (TB > 100 && TB < 700 && Math.random() < 0.8) { // the smoke column, dark and heavy
        const u = Math.min(1, TB / 700);
        const jx = (Math.random() - 0.5) * 30;
        spawn(f.x + jx, f.y + (Math.random() - 0.5) * 30, Math.random() * 60 * u, jx * 0.02, 0, 2.6 + Math.random() * 1.6, 160, 1, 8 + Math.random() * 6);
      }
      if (TB > M.shock && !f.boomDone) { f.boomDone = true; ctx.emit('sfx:nuke-after', {}); }
      if (TB > M.shock + 200) f.phase = 'scar';
      if (TB > M.scar) f.dead = true;
    };
    const nukeStep = (f, t) => {
      const NK = f.nuk ?? NUK; // the per-fx dial table (r60)
      const T = t - f.t0;
      if (T < NK.build) {
        // (r116-cr3: the meteor branch here was unreachable — the driver routes
        // kind==='meteor' to meteorStep; deleted)
        // the build: ground omens — dust motes trembling at the site
        if (T % 9 === 0) spawn(f.x + (Math.random() - 0.5) * 26, f.y + (Math.random() - 0.5) * 26, 0, 0, 0, 0.25 + Math.random() * 0.3, 50, 3, 1.2);
        if (T === NK.build - 90) ctx.emit('sfx:nuke-arm-hot', {}); // the last-1.5s hiss
        return;
      }
      if (f.phase === 'build') { // the impact — once
        f.phase = 'boom';
        ctx.emit('sfx:nuke-boom', { x: f.x, y: f.y });
        dent(f.x, f.y, NK.craterR, 2.0, true); // r61 the crater floor — 4x deeper, a real basin
        dent(f.x, f.y, NK.craterR * 1.35, 0.5, true); // the steep outer wall
        rim(f.x, f.y, NK.craterR * 0.78, NK.craterR * 1.06, 0.22); // r61.1 the EJECTED RIM: a sharp proud crest
        for (let i = 0; i < 60; i++) { // the flash blocks
          const a = Math.random() * TAU, r = Math.random() * 220;
          spawn(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, 2 + Math.random() * 30, 0, 0, 0.4, 18, 7, 8 + Math.random() * 14);
        }
      }
      const TB = T - NK.build;
      // the shockwave front: the map hears it
      if (TB < NK.shock) {
        f.hit ??= new Set();
        const r1 = (TB / NK.shock) * NK.radius;
        const r0 = Math.max(0, ((TB - 1) / NK.shock) * NK.radius);
        shockPass(f.x, f.y, r0, r1, NK.dmg, NK.push, f.hit, NK.radius);
        // the front's freight (r59): dust, tumbling debris, the BURNING GROUND TRAIL
        for (let a = 0; a < TAU; a += 0.22) {
          const roll = Math.random();
          if (roll < 0.3) continue;
          const ca = Math.cos(a), sa = Math.sin(a), rr = r1 + Math.random() * 5;
          if (roll < 0.55) spawn(f.x + ca * rr, f.y + sa * rr, 1, ca * 1.2, sa * 1.2, 0.5 + Math.random() * 0.7, 80 + Math.random() * 60, 3, 2.4 + Math.random() * 2.4);
          else if (roll < 0.8) spawn(f.x + ca * rr, f.y + sa * rr, 1, ca * 1.6, sa * 1.6, 1.4 + Math.random() * 1.4, 90 + Math.random() * 50, 6, 2.6 + Math.random() * 2.6);
          else spawn(f.x + ca * rr, f.y + sa * rr, 0.5, ca * 0.4, sa * 0.4, 0.16, 46 + Math.random() * 30, 2, 2.6 + Math.random() * 2);
        }
      }
      // the fireball spray: the first 150t are ABLAZE at the base (r59)
      if (TB < 150 && Math.random() < 0.85) {
        const a = Math.random() * TAU, rr = Math.random() * (8 + TB * 0.5);
        spawn(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, 1 + Math.random() * 10, Math.cos(a) * 0.9, Math.sin(a) * 0.9, 1.6 + Math.random() * 1.6, 40 + Math.random() * 40, 2, 4 + Math.random() * 4);
      }
      // the collar: a bright vapor ring riding the rising column (r59)
      if (TB > 200 && TB < 480 && Math.random() < 0.5) {
        const u = TB / NK.column;
        const stemH = 60 + 380 * Math.min(1, u * 1.6);
        const a = Math.random() * TAU, rr = 40 + u * 90;
        spawn(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, stemH * 0.62, Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.1, 110, 0, 5 + Math.random() * 3);
      }
      // the column: the iconic silhouette (r59 density bands)
      if (TB < NK.column) {
        const u = TB / NK.column;
        const stemH = 60 + 380 * Math.min(1, u * 1.6);
        const capR = 20 + u * 200;
        for (let k = 0; k < 4; k++) { // the stem wisps
          const jx = (Math.random() - 0.5) * 22;
          spawn(f.x + jx, f.y + (Math.random() - 0.5) * 22, Math.random() * stemH * 0.55, jx * 0.02, 0, 3.2 + Math.random() * 1.6, 170, 1, 8 + Math.random() * 6);
        }
        for (let k = 0; k < 3; k++) { // the cap wisps
          const a = Math.random() * TAU, rr = capR * (0.7 + Math.random() * 0.4);
          spawn(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, stemH + 6 + Math.random() * 10, Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0.2, 110, 0, 10 + Math.random() * 8);
        }
        if (Math.random() < 0.6) { // the cap's dark underside
          const a = Math.random() * TAU, rr = capR * 0.8;
          spawn(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, stemH - 4, Math.cos(a) * 1.2, Math.sin(a) * 1.2, -0.2, 130, 1, 9);
        }
        if (Math.random() < 0.6) { // the skirt
          const a = Math.random() * TAU, rr = capR * (0.9 + Math.random() * 0.3);
          const z0 = stemH - Math.random() * 24;
          spawn(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, Math.max(2, z0), Math.cos(a) * 0.8, Math.sin(a) * 0.8, -0.3, 130, 1, 8.5);
        }
        if (TB < 130 && Math.random() < 0.8) spawn(f.x + (Math.random() - 0.5) * 40, f.y + (Math.random() - 0.5) * 40, Math.random() * 30, 0, 0, 3.2, 50, 2, 9 + Math.random() * 7); // the fireball core
        if (Math.random() < 0.75) { // the embers (r58) — the light source
          const a = Math.random() * TAU, rr = Math.random() * 26;
          spawn(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, 1 + Math.random() * 6, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 2.4 + Math.random() * 2.4, 130 + Math.random() * 120, 5, 2.6 + Math.random() * 2.4);
        }
      }
      // r61 the LETHAL RING: the close blast is an execution — burned or dead
      if (TB < 40) {
        for (const c of world.all('creature')) {
          if (c.dead) continue;
          if (Math.hypot(c.x - f.x, c.y - f.y) < NK.radius * 0.16) creature.death(c, 'incinerated');
        }
      }
      if (TB > NK.shock && !f.boomDone) { f.boomDone = true; ctx.emit('sfx:nuke-after', {}); } // the rumble tail
      if (T > NK.build + NK.column + 40) f.phase = 'scar';
      if (T > NK.scar) f.dead = true;
    };

    // ======================================================= THE BLACK HOLE ===
    const hole = (x, y) => {
      if (busy()) return armBlockedNuke();
      pin();
      fx.push({ kind: 'hole', x, y, t0: time.tick, phase: 'build', mass: 0, r: HOLE.r0, spin: 0 });
      ctx.emit('sfx:hole-wake', { x, y });
      ctx.emit('ui:toast', { message: '🕳 a singularity stirs — keep clear' });
    };
    const holeStep = (f, t) => {
      const T = t - f.t0;
      f.spin += 0.11 + f.r * 0.002;
      if (f.phase === 'build' && T >= HOLE.build) f.phase = 'feed'; // the wake becomes the hunger
      if (T < HOLE.build) { // the build: a shimmering seed, infalling dust
        f.r = 2.5 + (T / HOLE.build) * 3;
        if (T % 4 === 0) {
          const a = Math.random() * TAU, rr = 26 + Math.random() * 26;
          spawn(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, 1 + Math.random() * 3, -Math.sin(a) * 0.9, Math.cos(a) * 0.9, -0.06, 80, 5, 1.4);
        }
        if (T % 100 === 0) ctx.emit('sfx:hole-hum', { intensity: T / HOLE.build });
        return;
      }
      if (f.phase === 'feed') {
        const u = (T - HOLE.build) / HOLE.feed;
        f.r = HOLE.r0 + (HOLE.rMax - HOLE.r0) * u * u * (0.4 + 0.6 * u) + Math.min(60, f.mass * 0.28);
        const R = f.r;
        // r58 THE CAPTURE: orbit first, infall later — random laps, random dir
        f.orbit ??= new Map();
        for (const c of world.all('creature')) {
          if (c.dead) continue;
          const dx = f.x - c.x, dy = f.y - c.y, d = Math.hypot(dx, dy) || 1;
          const reach = R + 220;
          if (d >= reach) continue;
          let o = f.orbit.get(c.id);
          if (!o) { o = { t0: t, laps: 140 + simRandom() * 320, dir: simRandom() < 0.5 ? -1 : 1 }; f.orbit.set(c.id, o); } // r116-cr3: simRandom — these drive c.x/c.y (the determinism law; was Math.random)
          const age = (t - o.t0) / o.laps;
          const near = 1 - d / reach;
          const ux = dx / d, uy = dy / d;
          const tang = near * 14 * o.dir * (1 - 0.3 * Math.min(1, age)); // r61: the swirl, harder
          const rad = near * 21 * Math.min(1.2, Math.max(0.12, age)); // r61: the infall, hungrier
          c.x += ux * rad - uy * tang;
          c.y += uy * rad + ux * tang;
          if (d < R * 0.8) c.energy = Math.max(0.5, c.energy - 3 * (1 - 0.3 * (ctx.kernel.get('resources')?.wallAt?.(c.x, c.y) ?? 0))); // r11m shield
          if (d < R * 0.5) { // the mouth takes it
            creature.death(c, 'consumed');
            f.mass++;
            f.orbit.delete(c.id);
            for (let k = 0; k < 5; k++) spawn(c.x, c.y, 2 + Math.random() * 4, -uy * 2.4 + (Math.random() - 0.5), ux * 2.4 + (Math.random() - 0.5), 1.2, 40, 5, 3); // the debris inherits the spin
          }
        }
        // trees: ripped in — the debris spins
        for (const tr of [...world.all('tree')]) {
          const d = Math.hypot(tr.x - f.x, tr.y - f.y);
          if (d < R * 0.9) {
            const ux = (f.x - tr.x) / (d || 1), uy = (f.y - tr.y) / (d || 1);
            world.remove(tr); f.mass += 0.5;
            for (let k = 0; k < 6; k++) spawn(tr.x, tr.y, 3 + Math.random() * 8, -uy * 2.6 + (Math.random() - 0.5), ux * 2.6 + (Math.random() - 0.5), 0.9 + Math.random() * 0.5, 70, 6, 3.4);
          } else if (d < R * 1.3 && tr.fallen == null) { tr.fallen = Math.atan2(f.y - tr.y, f.x - tr.x); tr.fallenT = time.tick; }
        }
        for (const p of [...world.all('plant')]) {
          if (Math.hypot(p.x - f.x, p.y - f.y) < R) {
            world.remove(p); f.mass += 0.1;
            spawn(p.x, p.y, 1, 0, 0, 0.6, 30, 4, 1.6);
          }
        }
        if ((t & 63) === 0) {
          // r127 the hole's terrain contract (the user's law): it REMOVES, it
          // does not sculpt. the old per-tick dent terraced a ring wider than
          // the carve — the read: a square mesa rising around the pit (the
          // repaint's rect making it literal). the carve alone; the rim
          // keeps its honest cliff, nothing else moves.
          carve(f.x, f.y, R * 0.45); // r61: the ground CEASES — a hole in the world, not water
        }
        // the accretion VORTEX: infall from above the plane (r58)
        if (t % 2 === 0) {
          const a = Math.random() * TAU, rr = R * (1.1 + Math.random() * 0.5);
          spawn(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, 6 + Math.random() * 14, -Math.sin(a) * 3.4, Math.cos(a) * 3.4, -0.22 - Math.random() * 0.1, 90, 5, 3.4 + Math.random() * 2.6);
        }
        if (t % 140 === 0) ctx.emit('sfx:hole-hum', { intensity: 0.4 + u * 0.6 });
        if (u >= 1) { // r61: the hunger never sleeps — the WORLDEAT begins
          f.phase = 'worldeat';
          f.reserve ??= new Set([...world.all('creature')].filter(c => !c.dead).slice(-8).map(c => c.id)); // 8 for the black-screen send-off
          ctx.emit('sfx:hole-collapse', { x: f.x, y: f.y });
          ctx.emit('ui:toast', { message: '🕳 the singularity hungers for the WORLD itself' });
        }
        return;
      }
      if (f.phase === 'worldeat') { // the horizon swells past the screen; the world is devoured
        const TW = T - HOLE.build - HOLE.feed;
        f.r += 2.2;
        const reach = f.r + 60;
        carve(f.x, f.y, Math.min(f.r * 0.96, reach));
        for (const c of [...world.all('creature')]) {
          if (c.dead || f.reserve?.has(c.id)) continue;
          if (Math.hypot(c.x - f.x, c.y - f.y) < reach) {
            creature.death(c, 'consumed'); f.mass++;
            for (let k = 0; k < 4; k++) spawn(c.x, c.y, 2 + Math.random() * 3, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, 0.6, 40, 5, 2);
          }
        }
        for (const tr of [...world.all('tree')]) if (Math.hypot(tr.x - f.x, tr.y - f.y) < reach) { world.remove(tr); f.mass += 0.5; }
        for (const p of [...world.all('plant')]) if (Math.hypot(p.x - f.x, p.y - f.y) < reach) world.remove(p);
        if (t % 2 === 0) { // the terrain itself, torn into the sky
          const a = Math.random() * TAU, rr = f.r * (0.9 + Math.random() * 0.3);
          spawn(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, 2, -Math.sin(a) * 3, Math.cos(a) * 3, 2.6 + Math.random() * 2, 90, 6, 4 + Math.random() * 3);
        }
        if (f.r >= 940) { // the world inside the screen is gone — the chrome is next
          f.phase = 'uidevour';
          orbClear();
          fin.phase = 'uidevour'; fin.t0 = performance.now(); fin.hole = f;
        }
        return;
      }
      if (f.phase === 'uidevour' || f.phase === 'ego' || f.phase === 'black') return; // the frame finale drives these
    };

    // -- r61 THE FINALE: the frame-driven apocalypse. The chrome is ripped into
    // the horizon, the camera dives, the world blacks out, the game-over lands.
    // r129b the ABSOLUTE END: the black hole is not a cataclysm — it is the
    // world's conclusion. once its curtain falls, nothing arms again (the
    // busy's first law) and the map itself goes: the render reads `ended`
    // and holds the void; only a reset or a load restores a living world.
    let theEnd = false;
    const fin = { phase: null, t0: 0, blackA: 0, hole: null };
    // r126 the devour census: EVERY body-level chrome root — the top-right strip
    // (#hud-right) is a sibling of #hud, not a child; the retina dock, the chat
    // console and the toast live outside both. #panel is legacy-null-safe. the
    // minimap is CANVAS-drawn — the iso eye spirals it itself (r126); #mini-hit
    // is transparent and #overlay arrives AFTER the dark, naught to suck.
    const DEVOUR_ELS = ['#hud', '#hud-right', '#toolbar', '#tabs', '#panel', '#layer-legend', '#retina-dock', '#llm-chat', '#game-toast'];
    const orb = new Map(); // sel → the polar seed captured on first sight
    const orbClear = () => orb.clear();
    ctx.every('frame', () => {
      if (!fin.phase || !fin.hole) return;
      const dt = performance.now() - fin.t0;
      const f = fin.hole;
      const hasDOM = typeof document !== 'undefined'; // headless: the clock still runs, the chrome is already absent
      const holeScreen = () => { // the hole's LIVE screen pos — the orbit's center of mass
        try { return ctx.kernel.get('render-iso')?.worldToScreen?.(f.x, f.y) ?? null; } catch { return null; }
      };
      const suck = (sel, delay, dur) => { // r62: not a tumble — an ORBIT. each piece spirals
        if (!hasDOM) return;             // around the hole's epicenter, shrinking to it
        const el = document.querySelector(sel);
        if (!el || dt < delay) return;
        const hp = holeScreen();
        if (!hp) return;
        if (!orb.has(sel)) {
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          // r126: the event of horizon — each piece spins its OWN random number
          // of revolutions on the way in (1.25–4), the user's law
          orb.set(sel, { cx, cy, r0: Math.max(80, Math.hypot(cx - hp[0], cy - hp[1])), a0: Math.atan2(cy - hp[1], cx - hp[0]), turns: 1.25 + Math.random() * 2.75 });
        }
        const o = orb.get(sel);
        const u = Math.min(1, (dt - delay) / dur);
        const e = u * u * (3 - 2 * u); // smoothstep: the pull eases in, never out
        const dist = o.r0 * Math.pow(1 - e, 1.35); // the radius dies with the pull
        const ang = o.a0 + e * o.turns * Math.PI * 2; // the full random spiral — hole-center-aware (live hp), no matter where it spawned
        const wob = Math.sin(dt * 0.02 + o.a0 * 7) * 9 * (1 - e); // the structural groan
        const x = hp[0] + Math.cos(ang) * dist - o.cx + wob * 0.4;
        const y = hp[1] + Math.sin(ang) * dist * 0.62 - o.cy; // the iso squash
        el.style.transformOrigin = 'center';
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(e * o.turns * 360).toFixed(1)}deg) scale(${(1 - 0.94 * e).toFixed(3)})`;
        el.style.opacity = e > 0.7 ? String(1 - ((e - 0.7) / 0.3) * 0.92) : '1';
      };
      if (fin.phase === 'uidevour') {
        DEVOUR_ELS.forEach((sel, i) => suck(sel, i * 260, 1500));
        if (dt > 2500) {
          const pre = (() => { try { return ctx.kernel.get('input'); } catch { return null; } })(); // the cam0 capture — the dive is one-way unless remembered (cr2 P3)
          if (hasDOM) for (const s2 of DEVOUR_ELS) { const el2 = document.querySelector(s2); if (el2) el2.style.opacity = '0'; } // devoured: gone for the orbit's dance
          if (pre?.cam) {
            fin.cam0 = { x: pre.cam.x, y: pre.cam.y, zoom: pre.cam.zoom };
            // r126 the ORBIT's seeds — the spiral starts where the camera stands,
            // whichever world-corner that is; the hole is the center of mass
            fin.orbitR0 = Math.max(140, Math.hypot(pre.cam.x - f.x, pre.cam.y - f.y));
            fin.orbitA0 = Math.atan2(pre.cam.y - f.y, pre.cam.x - f.x);
            fin.orbitZ0 = pre.cam.zoom;
            pre.cam.follow = null; // the orbit owns the camera; a followed creature would fight it per-frame
          }
          fin.phase = 'orbit'; // cam-less too: the phase holds, the penumbra gathers, the chain is sacred
          fin.t0 = performance.now();
        }
      } else if (fin.phase === 'orbit') { // r126 THE ORBIT: the camera circles the horizon —
        // 2.75 turns, the spiral tightening, the push-in riding it. the dive takes the last inch.
        const u = Math.min(1, dt / 4200);
        const e2 = u * u * (3 - 2 * u);
        fin.blackA = Math.min(0.5, e2 * 0.5); // dusk gathers with the spin — cam-less too, the penumbra is the law
        let inp = null;
        try { const c = ctx.kernel.get('input'); if (c?.cam) inp = c; } catch { /* headless */ }
        if (inp) {
          const R = fin.orbitR0 * (1 - 0.86 * e2); // the gap dies slowly, then all at once
          const ang = fin.orbitA0 + e2 * 2.75 * Math.PI * 2;
          inp.cam.x = f.x + Math.cos(ang) * R;
          inp.cam.y = f.y + Math.sin(ang) * R * 0.62; // the iso squash — the circle reads elliptical, as it must
          inp.cam.zoom = (fin.orbitZ0 ?? 1) * (1 + 1.1 * e2); // the horizon swells as it circles
        }
        if (dt > 4200) {
          const inp2 = (() => { try { return ctx.kernel.get('input'); } catch { return null; } })();
          fin.egoZ0 = inp2?.cam?.zoom ?? 1.2; // the dive continues the orbit's push — no snap
          fin.phase = 'ego'; fin.t0 = performance.now();
        }
      } else if (fin.phase === 'ego') { // r62 THE DIVE: lock the hole center, zoom exponential — slow, then hungry
        const u = Math.min(1, dt / 1600);
        let inp = null;
        try { const c = ctx.kernel.get('input'); if (c?.cam) inp = c; } catch { /* headless: no eye, no cam */ }
        if (inp) {
          inp.cam.x += (f.x - inp.cam.x) * 0.16; inp.cam.y += (f.y - inp.cam.y) * 0.16; // the centering snap — wherever the orbit left it, the center drinks it
          inp.cam.zoom = Math.min(44, (fin.egoZ0 ?? 1.2) * Math.exp(3.6 * u * u)); // relative now: the orbit's push carries through, e^3.6 to the clamp
        }
        fin.blackA = Math.min(0.85, 0.5 + Math.max(0, u - 0.25) * 0.45); // the orbit's penumbra deepens — no brightness pop at the handoff
        if (dt > 1600) { fin.phase = 'black'; fin.t0 = performance.now(); }
      } else if (fin.phase === 'black') {
        fin.blackA = Math.min(1, 0.85 + (dt / 800) * 0.15); // full black inside a second; then the hold
        if (dt > 5800 && !fin.dark) { // r126: the reserves die unseen, deep in the hold —
          fin.dark = true;             // the ecology latch carries the game-over from here
          for (const c of world.all('creature')) if (!c.dead && f.reserve?.has(c.id)) creature.death(c, 'consumed');
        }
        if (dt > 6000 && !fin.wiped) { // r126: ≥5s of the FULL dark before any end screen —
          fin.wiped = true;            // the user's law; the latch fires ~5.8s, this is the guarded backup
          theEnd = true;              // r129b: the black hole CONCLUDED — the world's epilogue, locked
          if (![...(ctx.kernel.ledger ?? [])].some((e) => e.evt === 'eco:wiped')) ctx.emit('eco:wiped', { since: time.tick });
        }
      }
    });

    // -- the driver + cull -----------------------------------------------------
    ctx.every('tick:begin', () => {
      const t = time.tick;
      for (const f of fx) (f.kind === 'hole' ? holeStep : f.kind === 'meteor' ? meteorStep : nukeStep)(f, t);
      for (let i = fx.length - 1; i >= 0; i--) if (fx[i].dead) fx.splice(i, 1);
      for (let i = P.n - 1; i >= 0; i--) {
        if (P.til[i] <= t) { const l = --P.n; P.x[i] = P.x[l]; P.y[i] = P.y[l]; P.z[i] = P.z[l]; P.vx[i] = P.vx[l]; P.vy[i] = P.vy[l]; P.vz[i] = P.vz[l]; P.til[i] = P.til[l]; P.kind[i] = P.kind[l]; P.sz[i] = P.sz[l]; continue; }
        // r58 the hole's curl: debris bends into the orbit
        for (const f of fx) {
          if (f.kind !== 'hole' || f.phase === 'build') continue;
          const dx = f.x - P.x[i], dy = f.y - P.y[i], d = Math.hypot(dx, dy) || 1;
          if (d < f.r * 1.25) {
            const ux = dx / d, uy = dy / d, curl = 0.16 * (1 - d / (f.r * 1.25));
            P.vx[i] += (-uy * 1.4 + ux * 0.5) * curl * 3;
            P.vy[i] += (ux * 1.4 + uy * 0.5) * curl * 3;
          }
        }
        P.x[i] += P.vx[i]; P.y[i] += P.vy[i]; P.z[i] = Math.max(0, P.z[i] + P.vz[i]);
        P.vx[i] *= 0.985; P.vy[i] *= 0.985;
        if (P.z[i] <= 0.01 && P.vz[i] < 0) P.vz[i] = 0; // landed debris rests
        else if (P.kind[i] === 8) { // r61 the chunk lands — a SECONDARY EXPLOSION
          if (P.vz[i] < -1.1 && P.z[i] <= 0.011 && (t & 15) === 0) {
            for (let k = 0; k < 3; k++) spawn(P.x[i] + (Math.random() - 0.5) * 6, P.y[i] + (Math.random() - 0.5) * 6, 1, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 1.4, 26, 2, 3);
            dent(P.x[i], P.y[i], 9, 0.05, true);
          }
          if (P.z[i] <= 0.011 && P.vz[i] < 0) P.vz[i] = 0;
          else P.vz[i] -= 0.05;
        }
        else if (P.kind[i] === 6 || P.kind[i] === 4) P.vz[i] -= 0.045; // debris/leaf gravity
        else if (P.kind[i] === 0 || P.kind[i] === 1) P.vz[i] *= 0.995; // smoke buoyancy decays
      }
      if (terrainDirty) { ctx.emit('terrain:changed', dirtyBox ? { x0: dirtyBox[0], y0: dirtyBox[1], x1: dirtyBox[2], y1: dirtyBox[3] } : null); dirtyBox = null; terrainDirty = false; }
      if (!fx.length && P.n === 0) unpin();
    });

    /** Manual release (world reset etc) — the reset path calls it. */
    const clear = () => { fx.length = 0; P.n = 0; theEnd = false; unpin(); }; // r129b: a fresh world may be judged again

    // cr2 P3 the DEVOUR leak: the finale sucked the chrome into the void and
    // nobody gave it back — 'wander the empty world' / 'load last save' ran on
    // a hud-less, transformed, dive-zoomed world forever (only the ⟲reload
    // path healed). the unwrap: styles to stylesheet truth, the pre-dive cam
    // restored, the finale state emptied.
    const restoreFinale = () => {
      if (typeof document !== 'undefined') {
        for (const sel of DEVOUR_ELS) {
          const el = document.querySelector(sel);
          if (!el) continue;
          el.style.transform = ''; el.style.opacity = ''; el.style.transformOrigin = '';
        }
      }
      const inp = (() => { try { return ctx.kernel.get('input'); } catch { return null; } })();
      if (inp?.cam && fin.cam0) { inp.cam.x = fin.cam0.x; inp.cam.y = fin.cam0.y; inp.cam.zoom = fin.cam0.zoom; }
      if (fin.hole) fin.hole.dead = true; // r116-cr3: the entry rides the cull — busy() held 'in progress' forever and the unpin gate never fired (speed pinned 1x)
      fin.phase = null; fin.hole = null; fin.wiped = false; fin.blackA = 0; fin.cam0 = null;
      fin.dark = false; fin.orbitR0 = 0; fin.orbitA0 = 0; fin.orbitZ0 = 0; fin.egoZ0 = 0; // r126 the orbit's seeds, undone
      orbClear();
    };

    // -- the player & renderer faces -------------------------------------------
    ctx.provide({
      nuke,
      meteor,
      hole,
      fx: () => fx,
      NUK, MET, HOLE, // the tables — the renderer reads, never re-declares
      ask, // r61: the doom confirmation — the ui arms through this
      fin: () => fin,
      parts: () => P,
      PKIND,
      busy,
      ended: () => theEnd, // r129b: the black hole concluded — the render holds the void, the map is gone
      clear,
      restoreFinale, // cr2 P3: the game-over's continue paths call this
    });
    ctx.on('time:reset', clear); // the world-reset contract rides the clock

    ctx.log('info', 'cataclysm ready — nuke + black hole + meteor armed', 'cataclysm');
  },
  teardown() { // the mid-confirm unload: no orphan ask card — its one-shot handlers die with it (CR); the clock's fate stays with the confirm path
    const el = globalThis.document?.getElementById('doom-ask');
    if (!el) return;
    el.querySelectorAll('[data-a]').forEach((b) => { b.onclick = null; });
    el.remove();
  },
};
