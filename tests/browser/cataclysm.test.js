// tests/browser/cataclysm.test.js — r56: the two big tools, headless.
// The TIMELINES are the contract: 10s builds (600t @ the pinned 1x), physical
// aftermath, speed restored. The renderer is someone else's job.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Kernel } from '../../src/kernel.js';

const boot = async () => {
  const { settingsPlugin } = await import('../../src/plugins/settings.js');
  const { defaultsPlugin } = await import('../../src/plugins/defaults.js');
  const { timePlugin } = await import('../../src/plugins/time.js');
  const { worldPlugin } = await import('../../src/plugins/world.js');
  const { terrainPlugin } = await import('../../src/plugins/terrain.js');
  const { mindsPlugin } = await import('../../src/plugins/minds.js');
  const { floraPlugin } = await import('../../src/plugins/flora.js');
  const { creaturePlugin } = await import('../../src/plugins/creature.js');
  const { ecologyPlugin } = await import('../../src/plugins/ecology.js');
  const { neuralMind } = await import('../../src/plugins/mind.neural.js');
  const { instinctMind } = await import('../../src/plugins/mind.instinct.js');
  const { cataclysmPlugin } = await import('../../src/plugins/cataclysm.js');

  const k = new Kernel();
  for (const p of [settingsPlugin, defaultsPlugin, timePlugin, worldPlugin, terrainPlugin, mindsPlugin, floraPlugin, creaturePlugin, ecologyPlugin, neuralMind, instinctMind, cataclysmPlugin]) k.use(p);
  await k.boot();
  return k;
};

test('nuke: 10s build is silent, then the shockwave displaces & burns, the crater dents, the pin releases', async () => {
  const k = await boot();
  const time = k.get('time'), world = k.get('world'), cat = k.get('cataclysm');
  const terrain = k.get('terrain');
  const x0 = world.width / 2, y0 = world.height / 2;
  let x = x0, y = y0; // find LAND — the crater skips water tiles
  outer: for (let dy2 = -120; dy2 <= 120; dy2 += 6) for (let dx2 = -120; dx2 <= 120; dx2 += 6) {
    const s = k.get('terrain').sample(x0 + dx2, y0 + dy2);
    if (s.type > 2 && s.elev > 0.42) { x = x0 + dx2; y = y0 + dy2; break outer; } // r58: high ground — the burn-clamp keeps land above sea+.045
  }
  if (x === x0 && y === y0) { // the center region drowned — sweep the whole map
    outer2: for (let dy2 = 10; dy2 < world.height - 10; dy2 += 24) for (let dx2 = 10; dx2 < world.width - 10; dx2 += 24) {
      const s = k.get('terrain').sample(dx2, dy2);
      if (s.type > 2 && s.elev > 0.42) { x = dx2; y = dy2; break outer2; }
    }
  }
  for (let i = 0; i < 10; i++) k.get('creature').spawn({ x: x + (i % 4) * 7 - 10, y: y + ((i / 4) | 0) * 7, mindId: 'instinct' });
  const preElev = terrain.sample(x, y).elev;
  const prePos = [...world.all('creature')].map((c) => [c.x, c.y, c.energy]);

  time.setSpeed(4); // the pin must override, then restore
  cat.nuke(x, y);
  assert.equal(time.speed, 1, 'the 1x pin did not engage');
  assert.equal(cat.fx()[0]?.kind, 'nuke');

  time.advance(599); // the last build tick — the TOOL has done nothing yet
  assert.equal(cat.fx()[0].phase, 'build', 'the fuse blew early');
  const preE2 = [...world.all('creature')].map((c) => c.energy);
  const deaths0 = k.ledger.filter((e) => e.evt === 'fa:death').length;

  time.advance(175); // the FULL sweep — the front crosses every ring to 1500
  assert.notEqual(cat.fx()[0].phase, 'build', 'the blast never fired');
  const cratered = terrain.sample(x, y).elev; // r61: sampled BEFORE the volcano heals the wound
  assert.ok(cratered < preElev - 0.02, 'the crater is a lie — no dent');
  const mid = [...world.all('creature')];
  const burnedHard = mid.filter((c, i) => c.energy < preE2[i] - 25 || c.energy < 5).length; // blasted hard OR to the floor — the 0.5 clamp hides big hits on the hungry
  const blastDead = k.ledger.filter((e) => e.evt === 'fa:death').length - deaths0; // the floored ones starve out INSIDE the window — the corpses are removed
  assert.ok(burnedHard + blastDead >= 6, `the blast touched only ${burnedHard}+${blastDead} — physics missed`);

  time.advance(4600); // the whole aftermath — column, scar, coda (10x timelines)
  assert.equal(cat.fx().length, 0, 'the effect never retired');
  assert.equal(time.speed, 4, 'the pin never released');
  // r61.1 the RIM: the lip stands proud of the floor — sample the annulus crest
  const R = 150;
  let rimHi = 0;
  for (let a = 0; a < 6.28; a += 0.4) rimHi = Math.max(rimHi, terrain.sample(x + Math.cos(a) * R * 0.93, y + Math.sin(a) * R * 0.93).elev);
  assert.ok(rimHi > cratered + 0.04, `the rim never rose (${rimHi.toFixed(3)} vs floor ${cratered.toFixed(3)})`);
  const parts = cat.parts();
  assert.ok(parts.n >= 0, 'pool sane');
});

test('black hole: builds 10s, feeds on fauna/flora growing r, collapses, releases the pin', async () => {
  const k = await boot();
  const time = k.get('time'), world = k.get('world'), cat = k.get('cataclysm');
  const flora = k.get('flora'), creature = k.get('creature'), terrain = k.get('terrain');
  const x = world.width / 2, y = world.height / 2;
  for (let i = 0; i < 8; i++) creature.spawn({ x: x + (i % 4) * 6 - 9, y: y + ((i / 4) | 0) * 6, mindId: 'instinct' });
  for (let i = 0; i < 5; i++) flora.seedAt(x + (i % 3) * 7, y + ((i / 3) | 0) * 7, 10);

  time.setSpeed(2);
  cat.hole(x, y);
  const f = cat.fx()[0];
  assert.equal(f?.kind, 'hole');
  time.advance(599);
  assert.equal(f.phase, 'build', 'still teasing');
  time.advance(900); // mid-feed
  assert.equal(f.phase, 'feed');
  assert.ok(f.r > 10, `the horizon stalled at r=${f.r}`);

  time.advance(1200); // the feed out — the WORLDEAT begins
  assert.equal(f.phase, 'worldeat', 'the hunger never sleeps — it must reach the world');
  assert.ok(f.reserve instanceof Set, 'the reserve roster missing (even if empty — the apocalypse is staged)');
  time.advance(300); // the horizon sweeps
  const midVoid = terrain.sample(x + 30, y).type;
  assert.equal(midVoid, 8, 'the ground CEASED — the hole is not water, it is absence');

  time.advance(900); // the worldeat swallows the screen
  assert.equal(f.phase, 'uidevour', 'the chrome was never challenged');
  // the frame finale is wall-clock — pump it honestly
  const pump = async (ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { k.runPhase('frame', {}); await new Promise((r) => setTimeout(r, 33)); } };
  await pump(2900);
  assert.equal(cat.fin().phase, 'orbit', 'the chrome phase never handed to the orbit'); // r126 the camera circles first
  await pump(4400);
  assert.equal(cat.fin().phase, 'ego', 'the orbit never handed to the dive');
  await pump(1900);
  assert.equal(cat.fin().phase, 'black', 'the camera never dove');
  assert.ok(cat.fin().blackA > 0.4, 'the world never darkened');
  await pump(5600); // r126: the hold — the player waits in the full dark before any end screen
  assert.ok(k.ledger.some((e) => e.evt === 'eco:wiped'), 'the game-over never landed on the black');
  assert.ok(f.finBlack ?? true, 'sanity');
  assert.ok([...world.all('creature')].every((c) => c.dead), 'the reserves survived the apocalypse');
});

test('meteor: the descent is silent, the impact THROWS, the crater dents, the pin restores', async () => {
  const k = await boot();
  const time = k.get('time'), world = k.get('world'), cat = k.get('cataclysm');
  const terrain = k.get('terrain'), creature = k.get('creature');
  const x0 = 600, y0 = 420;
  let x = x0, y = y0; // r60: high ground only — the burn-clamp keeps craters dry
  outer3: for (let dy2 = -120; dy2 <= 120; dy2 += 6) for (let dx2 = -120; dx2 <= 120; dx2 += 6) {
    const s = terrain.sample(x0 + dx2, y0 + dy2);
    if (s.type > 2 && s.elev > 0.42) { x = x0 + dx2; y = y0 + dy2; break outer3; }
  }
  for (let i = 0; i < 10; i++) creature.spawn({ x: x + (i % 4) * 7 - 10, y: y + ((i / 4) | 0) * 7, mindId: 'instinct' });
  const preElev = terrain.sample(x, y).elev;

  time.setSpeed(3);
  cat.meteor(x, y);
  const f = cat.fx()[0];
  assert.equal(f?.kind, 'meteor');
  time.advance(60); // mid-approach — the shadow grows, the sky waits
  assert.equal(f.phase, 'approach', 'the impact came early');

  time.advance(760); // the entry + the impact + the shockwave — the THROW
  assert.equal(f.phase, 'boom', 'never landed');
  const thrown = [...world.all('creature')].filter((c) => Math.hypot(c.x - x, c.y - y) > 30).length;
  const blastDead = k.ledger.filter((e) => e.evt === 'fa:death').length;
  assert.ok(thrown >= 3 || blastDead >= 3, `the impact threw only ${thrown} (+${blastDead} dead) — the meteor must HURL`);

  time.advance(4200); // the whole aftermath
  assert.equal(cat.fx().length, 0, 'the meteor never retired');
  assert.equal(time.speed, 3, 'the pin stuck');
  assert.ok(terrain.sample(x, y).elev < preElev - 0.02, 'no crater — the impact never dented');
});

test('cr2 P2-8: the meteor crater floods NOW — raw dent reclassifies + seeds the CA; the nuke stays dry', async () => {
  const k = await boot();
  const terrain = k.get('terrain'), world = k.get('world');
  const T = (await import('../../src/core/biomes.js')).T;
  // a solidly-land cell: scan for grass/forest away from the rim
  const s = { type: 9, drag: 1, solid: false };
  let lx = null, ly = null;
  for (let y = 100; y < world.height - 100 && lx === null; y += 37) {
    for (let x = 100; x < world.width - 100; x += 41) {
      terrain.sampleInto(x, y, s);
      if (s.type === T.GRASS || s.type === T.FOREST) { lx = x; ly = y; break; }
    }
  }
  assert.ok(lx !== null, 'the world has land');
  terrain.sampleInto(lx, ly, s);
  const before = s.type;
  // the meteor's cut: raw dent — keepLand FALSE, the flood promised
  terrain.dent(lx, ly, 120, 1.2, false);
  const g = terrain.grid;
  const idx = (x, y) => ((y / g.cell) | 0) * g.cols + ((x / g.cell) | 0);
  terrain.sampleInto(lx, ly, s);
  assert.ok(s.type <= T.WATER, `the crater floor reads water the same tick (${before} -> ${s.type})`);
  assert.equal(g.waterNet[idx(lx, ly)], 8, 'the CA has a source — the flood has legs');
  // the nuke's contrast: keepLand TRUE never crosses sea — dry by decree
  terrain.sampleInto(lx + 300, ly + 300, s);
  const lx2 = s.type >= T.GRASS ? lx + 300 : lx - 300, ly2 = ly + 300;
  terrain.dent(lx2, ly2, 90, 0.5, true);
  terrain.sampleInto(lx2, ly2, s);
  assert.notEqual(s.type, T.VOID, 'the burn leaves ground');
  await k.get('time')?.pause?.();
});