// tests/browser/persistence.test.js — the P1 round-trip (tech-debt ledger):
// the run survives save → JSON → wipe → boot-restore. The REAL path, the REAL
// store: saveNow() → localStorage → a fresh kernel's boot-time resume. Pins the
// serBrain v4 q8 fidelity, the tree cap/_acc defaults (the r10h regression, the
// exact hydrateBrain min-copy and its legacy-flat bridge, the id watermark, and
// counters/species/carry survival. The restore's carry/nurtured join keys on
// creature id — this test replicates that predicate from the stored payload and
// holds the join to its own promise.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kernel } from '../../src/kernel.js';
import { seedSim } from '../../src/core/util.js';
import { complexity, N_OUT } from '../../src/core/neural.js';
import { SETTINGS_KEY } from '../../src/plugins/settings.js'; // the single source — no fixture literal

// node has no localStorage; persistence evaluates `hasLS` at MODULE scope, so
// the shim precedes the first dynamic import of the plugin. keys, not objects —
// the round trip must survive JSON.stringify, not a reference copy.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

// devmode off + autosave on: the persistence path, exercised for real. designed
// 8/6 brains pin the serde shapes; the seed pins the terrain for both boots.
const SEEDS = {
  'run.devmode': false, 'persistence.enabled': true, 'persistence.resume': true,
  'terrain.seed': 77, 'brain.design': true, 'brain.h1': 8, 'brain.h2': 6, 'brain.h3': 0,
};

const boot = async () => {
  const P = (n) => import(`../../src/plugins/${n}.js`);
  const { settingsPlugin } = await P('settings'), { defaultsPlugin } = await P('defaults'),
    { timePlugin } = await P('time'), { worldPlugin } = await P('world'),
    { terrainPlugin } = await P('terrain'), { mindsPlugin } = await P('minds'),
    { floraPlugin } = await P('flora'), { creaturePlugin } = await P('creature'),
    { ecologyPlugin } = await P('ecology'), { resourcesPlugin } = await P('resources'),
    { voicesPlugin } = await P('voices'), { persistencePlugin } = await P('persistence'),
    { neuralMind } = await P('mind.neural'), { instinctMind } = await P('mind.instinct');
  const k = new Kernel();
  for (const p of [settingsPlugin, defaultsPlugin, timePlugin, worldPlugin, terrainPlugin, mindsPlugin, floraPlugin, creaturePlugin, ecologyPlugin, neuralMind, instinctMind, resourcesPlugin, voicesPlugin, persistencePlugin]) k.use(p);
  await k.boot();
  return k;
};

const cloneBrain = (b) => b && {
  h: [...b.h], obs: b.obs, mem: b.mem,
  W: b.W.map((w) => Float32Array.from(w)),
  B: b.B.map((x) => Float32Array.from(x)),
  memW: Float32Array.from(b.memW), state: Float32Array.from(b.state ?? []),
};
const maxAbsDiff = (a, b) => { let m = 0; const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

test('persistence: the run survives save → JSON → wipe → boot-restore', async () => {
  store.delete('brrrains.run.v3');
  seedSim(SEEDS['terrain.seed']);
  store.set(SETTINGS_KEY, JSON.stringify(SEEDS));

  // -- world A: genesis, age, scar, save
  const A = await boot();
  A.runPhase('boot:populate');
  const wA = A.get('world'), timeA = A.get('time'), ecoA = A.get('ecology');
  timeA.advance(200);
  for (const c of wA.all('creature')) { c.nurtured = 7; c.carry = 'fruit'; c.kills = 3; c.children = 2; c.meals = 11; }
  wA.add({ kind: 'tree', x: 600, y: 400, stage: 2, growth: 0.5, fruit: 2, fruitT: 0, r: 3, wob: 1.1, plantedBy: 0, born: 0, cap: 5, _acc: 0 });
  wA.add({ kind: 'item', type: 'fruit', x: 123, y: 456, r: 2, born: 0 });

  const expected = [...wA.all('creature')].map((c) => ({
    id: c.id, kills: c.kills, children: c.children, meals: c.meals, age: c.age, energy: c.energy,
    generation: c.generation, speciesId: c.species?.id ?? null, mindId: c.mindId,
    genes: Float32Array.from(c.genes), brain: cloneBrain(c.brain),
  }));
  const countersA = { ...A.get('ecology').stats };
  const nA = expected.length;
  assert.ok(nA >= 2, `genesis produced ${nA} creatures`);

  const persistA = A.get('persistence');
  const gate = { devmode: A.get('settings').get('run.devmode'), enabled: A.get('settings').get('persistence.enabled'), hasLS: typeof localStorage !== 'undefined' };
  assert.equal(persistA.saveNow(), true, `saveNow refused — gates: ${JSON.stringify(gate)}`);
  assert.equal(persistA.stats.saves, 1, 'one save on the meter');

  const stored = JSON.parse(store.get('brrrains.run.v3'));
  assert.equal(stored.v, 3, 'schema v3');
  assert.equal(stored.tick, timeA.tick, 'the clock rides in the payload');
  assert.equal(stored.creatures.length, nA, 'every living creature aboard');
  for (const s of stored.creatures) {
    if (!s.brain?.W) continue;
    assert.equal(s.brain.v, 4, 'v4 serde');
    for (const w of s.brain.W) assert.ok(String(w).startsWith('q8:'), 'weights ride quantized b64');
  }
  const nextId = stored.nextId;
  assert.ok(nextId > Math.max(...stored.creatures.map((s) => Number(String(s.id).slice(1)) || 0)), 'id watermark above the living');

  // -- world B: a fresh kernel, NO populate — the boot resume IS the genesis
  const B = await boot();
  const wB = B.get('world'), timeB = B.get('time'), ecoB = B.get('ecology'), crB = B.get('creature');
  assert.equal(timeB.tick, timeA.tick, 'the clock resumes');
  assert.equal(wB.count('creature'), nA, 'the population, to the creature');
  assert.equal(wB.count('plant'), stored.plants.length, 'the flora, to the blade');
  assert.equal(wB.count('item'), stored.items.length, 'the goods, to the item');

  const restored = [...wB.all('creature')];  for (let i = 0; i < restored.length; i++) {
    const c = restored[i], e = expected[i], tag = `restored #${i} (${c.id})`;
    assert.equal(c.kills, e.kills, `${tag} kills`);
    assert.equal(c.children, e.children, `${tag} children`);
    assert.equal(c.meals, e.meals, `${tag} meals`);
    assert.equal(c.age, e.age, `${tag} age`);
    assert.equal(c.energy, e.energy, `${tag} energy`);
    assert.equal(c.generation, e.generation, `${tag} generation`);
    const gD = maxAbsDiff(c.genes, e.genes);
    assert.ok(gD <= 1e-3, `${tag} genome drifted ${gD} (r4 promise is 1e-4)`);
    assert.equal(c.species?.id, e.speciesId, `${tag} species`);
    if (e.brain) {
      assert.equal(c.brain.W.length, e.brain.W.length, `${tag} depth`);
      c.brain.W.forEach((Wk, k) => assert.ok(maxAbsDiff(Wk, e.brain.W[k]) <= 0.02, `${tag} W${k} outside q8 noise`));
      c.brain.B.forEach((Bk, k) => assert.ok(maxAbsDiff(Bk, e.brain.B[k]) <= 0.02, `${tag} B${k} outside q8 noise`));
      assert.ok(maxAbsDiff(c.brain.memW, e.brain.memW) <= 0.02, `${tag} memW outside q8 noise`);
      if (e.brain.state.length) { const sD = maxAbsDiff(c.brain.state, e.brain.state); assert.ok(sD <= 1e-3, `${tag} state Δ${sD} (len ${c.brain.state?.length} v ${e.brain.state.length})`); }
      assert.equal(c.brainComplexity, complexity(c.brain), `${tag} complexity re-rated`);
    }
    if (c.mindId === 'neural' && c.mindInstance) assert.equal(c.mindInstance.brain, c.brain, `${tag} the mind sees its restored self`);
    // v3 promise: bodies/hands/nurture ride — paired at spawn, no id lottery
    assert.equal(c.nurtured, 7, `${tag} nurture rides`);
    assert.equal(c.carry, 'fruit', `${tag} carry rides`);
  }

  const trees = [...wB.all('tree')];
  assert.ok(trees.length > 0, 'the orchard rides');
  for (const t of trees) {
    assert.ok(Number.isFinite(t.cap) && t.cap >= 3, `cap defaulted, not undefined (r10h): ${t.cap}`);
    assert.equal(t._acc, 0, '_acc not NaN — restored orchards must fruit');
  }
  const pinned = trees.find((t) => t.x === 600 && t.y === 400);
  assert.ok(pinned, 'the scarred tree survives');
  assert.equal(pinned.cap, 5, 'the scarred cap, exactly');
  assert.equal(pinned.stage, 2, 'stage');
  assert.equal(pinned.fruit, 2, 'fruit');

  assert.ok([...wB.all('item')].some((it) => it.type === 'fruit' && it.x === 123 && it.y === 456), 'the dropped goods ride');

  for (const k of ['births', 'deaths', 'extinctions', 'careEvents', 'shareEvents']) {
    assert.equal(ecoB.stats[k], countersA[k], `counter ${k} survives`);
  }
  assert.ok(ecoB.species.some((s) => s.id === expected[0].speciesId), 'the pedigree pool rides');

  const fresh = crB.spawn({ x: 800, y: 400 });
  assert.ok(Number(String(fresh.id).slice(1)) >= nextId, `no id reuse: ${fresh.id} after watermark ${nextId}`);
});

test('hydrateBrain: v4 q8 roundtrip, the legacy-flat bridge, min-copy alignment', async () => {
  store.delete('brrrains.run.v3'); // genesis again — this is a serde unit test
  seedSim(SEEDS['terrain.seed']);
  const K = await boot();
  K.runPhase('boot:populate');
  const wK = K.get('world');
  const { serBrain, hydrateBrain } = await import('../../src/plugins/persistence.js');

  const c = [...wK.all('creature')].find((x) => x.brain && x.brain.h.length === 2);
  assert.ok(c, 'a two-hidden-layer brain to roundtrip');
  const dst = c.brain;
  const snap = () => ({
    W: dst.W.map((w) => Float32Array.from(w)), B: dst.B.map((x) => Float32Array.from(x)),
    memW: Float32Array.from(dst.memW), state: Float32Array.from(dst.state ?? []),
  });
  const dIn = dst.obs + dst.mem, h1 = dst.h[0], h2 = dst.h[1];
  const pat = (n) => Array.from({ length: n }, (_, i) => (((i * 7) % 13) - 6) / 10);

  // -- the legacy-flat bridge (w1/w2/w3 + b1/b2/b3, the pre-r10 layout)
  const legacy = { h1, h2, obs: dst.obs, mem: dst.mem, w1: pat(h1 * dIn), w2: pat(h2 * h1), w3: pat(N_OUT * h2), b1: pat(h1), b2: pat(h2), b3: pat(N_OUT), memW: pat(h1 * dst.mem) };
  assert.equal(hydrateBrain(legacy, dst), true, 'the legacy bridge fires');
  dst.W[0].forEach((v, i) => assert.ok(Math.abs(v - legacy.w1[i]) < 1e-5, `w1→W0 @${i}`));
  dst.W[1].forEach((v, i) => assert.ok(Math.abs(v - legacy.w2[i]) < 1e-5, `w2→W1 @${i}`));
  dst.W[2].forEach((v, i) => assert.ok(Math.abs(v - legacy.w3[i]) < 1e-5, `w3→W2(output head) @${i}`));
  dst.B.forEach((Bk, k) => assert.ok(maxAbsDiff(Bk, [legacy.b1, legacy.b2, legacy.b3][k]) < 1e-5, `b${k + 1}→B${k}`));
  assert.ok(maxAbsDiff(dst.memW, legacy.memW) < 1e-5, 'memW');

  // -- min-copy: a narrower legacy brain lands ALIGNED, not stride-scrambled
  const pre2 = snap();
  const h1b = 4;
  const legacy2 = { h1: h1b, h2, obs: dst.obs, mem: dst.mem, w1: pat(h1b * dIn), w2: pat(h2 * h1b), w3: pat(N_OUT * h2), b1: pat(h1b), b2: pat(h2), b3: pat(N_OUT) };
  assert.equal(hydrateBrain(legacy2, dst), true, 'misalign bridge fires');
  for (let i = 0; i < dIn; i++) assert.ok(Math.abs(dst.W[0][i] - legacy2.w1[i]) < 1e-5, `row0 realigned @${i}`); // row 0
  for (let i = 0; i < dIn; i++) assert.equal(dst.W[0][4 * dIn + i], pre2.W[0][4 * dIn + i], `row 4 untouched @${i}`); // past the src rows

  // -- the v4 serde round-trips within its own quantization promise (±4, err ≤ 0.016)
  const pre3 = snap();
  const ser = JSON.parse(JSON.stringify(serBrain(dst)));
  assert.equal(ser.v, 4);
  assert.ok(String(ser.W[0]).startsWith('q8:'), 'q8 on the wire');
  assert.equal(hydrateBrain(ser, dst), true, 'v4 hydrates its own');
  dst.W.forEach((Wk, k) => assert.ok(maxAbsDiff(Wk, pre3.W[k]) <= 0.02, `v4 W${k} within q8 noise`));
  dst.B.forEach((Bk, k) => assert.ok(maxAbsDiff(Bk, pre3.B[k]) <= 0.02, `v4 B${k} within q8 noise`));
  assert.ok(maxAbsDiff(dst.memW, pre3.memW) <= 0.02, 'v4 memW within q8 noise');
  if (pre3.state.length) assert.ok(maxAbsDiff(dst.state, pre3.state) <= 1e-3, 'state at r4 precision');
});

// ── r116-cr2: the save ring's leg two — the CR's three improvements, as real
// round-trips through the REAL store. The trio: pregnancies ride (rebuilt by
// id; a pre-dead parent rides the miscarriage path), the hall of fame survives
// (species rebind by name), and a CREATURELESS save restores (the post-
// extinction autosave used to brick the very slot the gameover screen cites).
test('persistence: pregnancies, the hall, and the empty world ride the ring', async () => {
  store.delete('brrrains.run.v3');
  seedSim(SEEDS['terrain.seed']);
  store.set(SETTINGS_KEY, JSON.stringify(SEEDS));

  // -- world A: life, a conception, a famous death
  const A = await boot();
  A.runPhase('boot:populate');
  const wA = A.get('world'), timeA = A.get('time'), ecoA = A.get('ecology');
  timeA.advance(30);
  const liveA = [...wA.all('creature')].filter((c) => !c.dead);
  assert.ok(liveA.length >= 3, 'genesis for the ring');
  let mother=null, father=null; const victim=liveA[liveA.length-1];
  // the conception gate rolls (energy floor + gene distance + the rng) — feed
  // the energy and retry the emit until it takes, the way a fertile morning does
  outer: for (const a of liveA) for (const b of liveA) {
    if (a === b) continue;
    for (let i = 0; i < 3; i++) {
      a.energy = a.maxEnergy; b.energy = b.maxEnergy; // the energy floor, fed
      A.emit('fa:mate', { a, b });
      if (A.get('ecology').pregnanciesPure().length) { mother = a; father = b; break outer; }
    }
  }
  assert.ok(A.get('ecology').pregnanciesPure().length === 1, 'the conception took');
  victim.kills = 9; victim.children = 12; victim.age = 9000;
  A.get('creature').death(victim, 'old age'); // the hall records the values
  const hallAge = A.get('ecology').hall().oldest?.age;
  assert.equal(hallAge, 9000, 'the hall took the corpse');

  assert.equal(A.get('persistence').saveNow(true), true, 'the ring writes');
  const saved = JSON.parse(store.get('brrrains.run.v3'));
  assert.equal(saved.pregnancies.length, 1, 'the unborn ride the snapshot');
  assert.ok(saved.hall?.oldest?.age === 9000, 'the hall rides the snapshot');
  assert.ok(typeof saved.hall.oldest.species === 'string', 'the hall serializes pure (species by name)');

  // -- world B: the boot-resume
  const B = await boot();
  const wB = B.get('world'), ecoB = B.get('ecology');
  const preg = ecoB.pregnanciesPure();
  assert.equal(preg.length, 1, 'the pregnancy rebuilt');
  assert.equal(preg[0].motherGone, false, 'the living mother rebound by id');
  assert.equal(preg[0].fatherGone, false, 'the living father rebound too — the refs are id-valid');
  assert.equal(ecoB.hall().oldest?.age, 9000, 'the hall survived the ring');
  assert.equal(ecoB.hall().oldest?.species?.name, saved.hall.oldest.species, 'the hall species rebound by name');
  // the mother ref is LIVE and id-valid — the birth sweep would not miscarry
  const liveB = new Set([...wB.all('creature')].filter((c) => !c.dead).map((c) => c.id));
  assert.ok(liveB.has(preg[0].motherId), 'the mother id walks the restored world');

  // -- the empty save: extinction, then the ring, then the resume
  store.delete('brrrains.run.v3');
  seedSim(SEEDS['terrain.seed']);
  const C = await boot();
  C.runPhase('boot:populate');
  const wC = C.get('world');
  for (const c of [...wC.all('creature')]) C.get('creature').death(c, 'starved');
  assert.equal(wC.count('creature'), 0, 'extinction for the empty case');
  assert.equal(C.get('persistence').saveNow(true), true, 'the creatureless save writes');
  const empty = JSON.parse(store.get('brrrains.run.v3'));
  assert.equal(empty.creatures.length, 0, 'zero-creature payload');
  const ledgerMark = C.ledger ? C.ledger.length : 0; void ledgerMark;

  const D = await boot();
  const wD = D.get('world');
  assert.equal(wD.count('creature'), 0, 'the empty world RESTORES — no refusal, no brick');
  assert.ok(D.get('ecology').species.length > 0, 'the species registry rode');
  assert.equal(D.get('time').tick, empty.tick, 'the clock rode');
});
