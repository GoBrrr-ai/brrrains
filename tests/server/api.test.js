// tests/server/api.test.js — the Sanctuary contract: auth, publishing, rankings,
// comparisons, profiles. Boots the real server on an ephemeral port.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../server.js';

let server, base, cookie;

const api = async (path, opts = {}, useCookie = true) => {
  if (useCookie && cookie) opts.headers = { ...opts.headers, cookie, 'Content-Type': 'application/json' };
  else if (opts.body) opts.headers = { 'Content-Type': 'application/json', ...opts.headers };
  const r = await fetch(base + path, opts);
  return { status: r.status, headers: r.headers, body: await r.json().catch(() => ({})) };
};

const GENES = Array.from({ length: 16 }, (_, i) => +(i / 17).toFixed(4));
const creature = (over = {}) => ({
  name: 'Testa', mindId: 'neural', speciesName: 'Rumon', hue: 123, generation: 4,
  genes: GENES,
  brain: { h1: 4, h2: 0, obs: 21, mem: 2, w1: Array(4 * 23).fill(0.1), b1: Array(4).fill(0), w2: [], b2: [], w3: Array(5 * 4).fill(.3), b3: Array(5).fill(0), memW: Array(2 * 4).fill(.1) },
  brainComplexity: 137,
  stats: { age: 3300, kills: 2, children: 5, meals: 80, dist: 1200 },
  tick: 9000, ...over,
});

before(async () => {
  server = createApp({ dbPath: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  base = `http://localhost:${port}`;
});

after(() => server.close());

test('register → me → duplicate rejected → login', async () => {
  let r = await api('/api/register', { method: 'POST', body: JSON.stringify({ name: 'keeper', pass: 'secret1' }) }, false);
  assert.equal(r.status, 201);
  cookie = r.headers.get('set-cookie').split(';')[0];

  r = await api('/api/me');
  assert.equal(r.body.user.name, 'keeper');

  r = await api('/api/register', { method: 'POST', body: JSON.stringify({ name: 'keeper', pass: 'xxxxxx' }) }, false);
  assert.equal(r.status, 409);

  r = await api('/api/login', { method: 'POST', body: JSON.stringify({ name: 'keeper', pass: 'wrong!' }) }, false);
  assert.equal(r.status, 401);
  r = await api('/api/login', { method: 'POST', body: JSON.stringify({ name: 'keeper', pass: 'secret1' }) }, false);
  assert.equal(r.status, 200);
});

test('validation: bad genes / short pass / bad name', async () => {
  let r = await api('/api/creatures', { method: 'POST', body: JSON.stringify({ genes: [1] }) });
  assert.equal(r.status, 400);
  r = await api('/api/register', { method: 'POST', body: JSON.stringify({ name: 'x!', pass: 'secret1' }) }, false);
  assert.equal(r.status, 400);
  r = await api('/api/register', { method: 'POST', body: JSON.stringify({ name: 'okname', pass: 'x' }) }, false);
  assert.equal(r.status, 400);
});

test('publish binds to the session user; fitness follows the formula', async () => {
  const r = await api('/api/creatures', { method: 'POST', body: JSON.stringify(creature()) });
  assert.equal(r.status, 201);
  const c = r.body.creature;
  assert.equal(c.user, 'keeper');
  // 5*3 + 2*2 + 80/10 + 3300/100 + min(20, 137/50)
  assert.equal(c.fitness, +(15 + 4 + 8 + 33 + 2.74).toFixed(2));
  assert.equal(c.genes.length, 16);
  assert.ok(c.brain.w1.length > 0);
});

test('anonymous publish has null keeper', async () => {
  const r = await api('/api/creatures', { method: 'POST', body: JSON.stringify(creature({ name: 'Wild' })) }, false);
  assert.equal(r.status, 201);
  assert.equal(r.body.creature.user, null);
});

test('rankings: sort by fitness desc, filter by species & mind', async () => {
  await api('/api/creatures', { method: 'POST', body: JSON.stringify(creature({ name: 'Low', stats: { age: 100, kills: 0, children: 0, meals: 0 } })) });
  let r = await api('/api/creatures?sort=fitness&limit=10');
  const list = r.body.creatures;
  assert.ok(list.length >= 3);
    for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].fitness >= list[i].fitness);
  r = await api('/api/creatures?species=Rumon');
  assert.ok(r.body.creatures.every((c) => c.species === 'Rumon'));
  r = await api('/api/creatures?mind=neural');
  assert.ok(r.body.creatures.every((c) => c.mindId === 'neural'));
  r = await api('/api/creatures?user=keeper');
  assert.ok(r.body.creatures.every((c) => c.user === 'keeper'));
});

test('creature page data, compare, user profile, species census', async () => {
  const list = await api('/api/creatures?sort=fitness&limit=2');
  const a = list.body.creatures[0];
  const one = await api(`/api/creatures/${a.id}`);
  assert.equal(one.body.creature.id, a.id);

  const b = list.body.creatures[1];
  const cmp = await api(`/api/creatures/compare?a=${a.id}&b=${b.id}`);
  assert.equal(cmp.body.a.id, a.id);
  assert.equal(cmp.body.b.id, b.id);
  const missing = await api('/api/creatures/compare?a=99999&b=1');
  assert.equal(missing.status, 404);

  const prof = await api('/api/users/keeper');
  assert.ok(prof.body.user.creatures >= 2);
  assert.ok(prof.body.top.length >= 1);

  const species = await api('/api/species');
  assert.ok(species.body.species.some((s) => s.name === 'Rumon'));

  const noUser = await api('/api/users/nobody');
  assert.equal(noUser.status, 404);
});

test('deep-link pages are served (spa rewrites)', async () => {
  for (const p of ['/', '/studio', '/explore', '/account', '/c/1', '/user/keeper', '/compare/1/2', '/src/kernel.js', '/pages/dist/index.html']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
  }
  const missing = await fetch(base + '/no/such/file.zzz');
  assert.equal(missing.status, 404);
});
