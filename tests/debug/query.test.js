// tests/debug/query.test.js — the debug read-side contract: snapshot shape,
// detail roundtrip, ledger slices, brains-on-demand, relay HTTP lifecycle.
// Boots the REAL headless ecosystem and the REAL server. No mocks.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { bootHeadless } from '../../src/debug/headless.js';
import { snapshot, detail, eventsOf, findCreature } from '../../src/debug/query.js';
import { N_OUT } from '../../src/core/neural.js';
import { N_GENES } from '../../src/core/genome.js';
import { createApp } from '../../server.js';

let k;

before(async () => { k = await bootHeadless({ seed: 42 }); });
after(() => { try { k.get('time')?.pause?.(); } catch { /* node exit race */ } });

test('headless boot: the world is alive', () => {
  const world = k.get('world'), time = k.get('time');
  assert.ok(world.width > 0);
  time.advance(120);
  const cs = [...world.all('creature')];
  assert.ok(cs.length > 0, 'no creatures after genesis+120t');
  assert.ok(k.tick === 120);
});

test('snapshot: the contract shape', () => {
  const s = snapshot(k);
  assert.equal(s.pop, s.creatures.length);
  assert.ok(s.pop > 0);
  assert.equal(typeof s.tick, 'number');
  assert.ok(s.day !== null && s.daylight !== null);
  assert.ok(Array.isArray(s.species));
  assert.ok(s.fruit >= 0 && s.trees >= 0, 'fruit items + trees counted (NOT kind:plant — persistence-only)');
  for (const c of s.creatures) {
    assert.equal(typeof c.seq, 'number');
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y), 'position finite');
    assert.ok(Number.isFinite(c.en) && c.enMax > 0);
    assert.ok(['h', 'c'].includes(c.diet));
    assert.ok(c.st !== undefined && c.mind !== null);
  }
  assert.equal(s.events, undefined, 'no events key unless asked');
  assert.equal(s.brains, undefined, 'no brains key unless asked');
});

test('snapshot: events and brains ride on demand', () => {
  const seq = [...k.get('world').all('creature')][0].seq;
  const s = snapshot(k, { events: 10, brains: [seq] });
  assert.ok(Array.isArray(s.events) && s.events.length > 0 && s.events.length <= 10);
  for (const e of s.events) assert.ok(e.evt && typeof e.tick === 'number');
  const bv = s.brains?.[seq];
  assert.ok(bv, 'brain for requested seq');
  assert.ok(Array.isArray(bv.h) && Array.isArray(bv.W));
  assert.equal(typeof bv.cx, 'number');
  if (bv.last) assert.equal(bv.last.out.length, N_OUT);
  // and the serialized brain hydrates (S2: core serialize is the shape-owner)
});

test('detail: roundtrips the row and goes deeper', () => {
  const c = [...k.get('world').all('creature')][0];
  const rowSnap = snapshot(k).creatures[0];
  const d = detail(k, c.seq);
  assert.ok(d, 'found by seq');
  assert.equal(d.seq, rowSnap.seq);
  assert.equal(d.x, rowSnap.x);
  assert.ok(Array.isArray(d.genes) && d.genes.length === N_GENES, 'labelled genome (the carrier, N_GENES — r43 skin block included)');
  assert.ok(d.lineage !== null, 'lineage via ecology');
  assert.equal(detail(k, 'no-such-creature'), null);
  assert.equal(findCreature(k, 'nope'), null);
});

test('eventsOf: match filter and bound', () => {
  const all = eventsOf(k, { last: 5 });
    assert.ok(all.length <= 5);
  const eco = eventsOf(k, { match: 'eco:', last: 100 });
  for (const e of eco) assert.ok(String(e.evt).startsWith('eco:'));
});

test('headless opts: tiny genesis respects the cap', async () => {
  const tiny = await bootHeadless({ tiny: true });
  const t = tiny.get('time');
    t.advance(30);
  const pop = [...tiny.get('world').all('creature')].length;
  assert.ok(pop > 0 && pop <= 30, `tiny genesis bounded, got ${pop}`);
});

// -- the relay, over real HTTP --------------------------------------------------
let server, base;
before(async () => {
  server = createApp({ dbPath: ':memory:' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });

test('relay: push → read → config → history', async () => {
  let r = await post('/api/debug/snapshot', { tick: 5, creatures: [] });
  assert.equal(r.status, 200);
  let j = await r.json();
  assert.equal(j.ok, 1);
  assert.equal(j.cfg.events, 12, 'default cfg rides the ack');

  r = await fetch(`${base}/api/debug/snapshot`);
  j = await r.json();
  assert.equal(j.snapshot.tick, 5);
  assert.ok(j.ageMs < 2000);

  r = await post('/api/debug/config', { brains: true, ids: ['7', 3, 'x'], events: 999 });
  j = await r.json();
  assert.deepEqual(j.cfg, { brains: true, ids: [7, 3], events: 200 }, 'config whitelisted + clamped');

  for (const t of [6, 7, 8]) await post('/api/debug/snapshot', { tick: t, creatures: [] });
  j = await (await fetch(`${base}/api/debug/history?n=2`)).json();
  assert.equal(j.history.length, 2);
  assert.equal(j.history[1].tick, 8);
});

test('relay: rejects malformed pushes', async () => {
  const r = await post('/api/debug/snapshot', { nope: 1 });
  assert.equal(r.status, 400);
});
