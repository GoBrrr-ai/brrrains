// tests/browser/kernel.test.js — the kernel's core promises:
// temporal composability (removal reverses effects) and spatial composability
// (dependents fall with their dependencies, in topological order).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kernel } from '../../src/kernel.js';

test('plugins install in dependency order and expose services', async () => {
  const k = new Kernel();
  const order = [];
  k.use({ id: 'a', setup(ctx) { ctx.provide({ n: 1 }); order.push('a'); } });
  k.use({ id: 'b', requires: ['a'], setup(ctx) { assert.equal(ctx.deps.a.n, 1); order.push('b'); } });
  await k.boot();
  assert.deepEqual(order, ['a', 'b']);
  assert.equal(k.get('a').n, 1);
  assert.equal(k.listPlugins().filter((p) => p.status === 'live').length, 2);
});

test('unresolvable requires fail the boot with a clear error', async () => {
  const k = new Kernel();
  k.use({ id: 'x', requires: ['ghost'], setup() {} });
  await assert.rejects(() => k.boot(), /ghost/);
});

test('removal disposes in reverse order (temporal composability)', async () => {
  const k = new Kernel();
  const events = [];
  k.use({
    id: 'r',
    setup(ctx) {
      ctx.every('tick:phase', () => events.push('hook'));
      ctx.on('evt', () => events.push('on'));
      ctx.provide({ api: true });
      events.push('setup');
    },
    teardown() { events.push('teardown'); },
  });
  await k.boot();
  k.runPhase('tick:phase');
  k._emit('evt', {});
  assert.deepEqual(events, ['setup', 'hook', 'on']);

    events.length = 0;
  await k.remove('r');
  assert.deepEqual(events, ['teardown']); // hooks & listeners & service all gone silently
  k.runPhase('tick:phase');
  k._emit('evt', {});
  assert.equal(k.get('r'), null);
  assert.deepEqual(events, ['teardown']);
});

test('removing a dependency cascades to dependents (spatial composability)', async () => {
    const k = new Kernel();
  const gone = [];
  k.use({ id: 'base', setup(ctx) { ctx.provide({}); }, teardown() { gone.push('base'); } });
  k.use({ id: 'mid', requires: ['base'], setup() {}, teardown() { gone.push('mid'); } });
  k.use({ id: 'top', requires: ['mid'], setup() {}, teardown() { gone.push('top'); } });
  await k.boot();
  await k.remove('base');
  assert.deepEqual(gone, ['top', 'mid', 'base']); // dependents first
  assert.equal(k.listPlugins().filter((p) => p.status === 'live').length, 0);
});

test('a failing plugin is isolated, partially registered effects rolled back', async () => {
  const k = new Kernel();
  k.use({ id: 'boom', setup(ctx) { ctx.provide({}); throw new Error('no'); } });
  k.use({ id: 'ok', setup(ctx) { ctx.provide({ fine: 1 }); } });
  await k.boot(); // must not throw
  assert.equal(k.listPlugins().find((p) => p.id === 'boom').status, 'failed');
  assert.equal(k.get('ok').fine, 1);
  assert.equal(k.get('boom'), null); // partial provide rolled back
});

test('every event lands in the ledger (visible = logged)', async () => {
  const k = new Kernel();
  await k.boot();
  k._emit('test:evt', { a: 1 }, 'tester');
  const entry = k.ledger.find((e) => e.evt === 'test:evt');
  assert.ok(entry);
  assert.equal(entry.data.a, 1);
  assert.equal(entry.src, 'tester');
});

test('domain registries clean up when their plugin is removed', async () => {
  const k = new Kernel();
  k.use({ id: 'm', requires: ['minds'], setup(ctx) { ctx.addMind({ id: 'zen', label: 'zen', create: () => ({}) }); } });
  k.use({ id: 'minds', setup(ctx) { ctx.provide({}); } });
  await k.boot();
  assert.ok(k.registry('minds').has('zen'));
  await k.remove('m');
  assert.ok(!k.registry('minds').has('zen'));
});

test('ctx.listen removes DOM listeners on plugin removal (no zombies)', async () => {
    const k = new Kernel();
  const target = new EventTarget();
  let calls = 0;
  k.use({ id: 'l', setup(ctx) { ctx.listen(target, 'ping', () => calls++); } });
  await k.boot();
  target.dispatchEvent(new Event('ping'));
  assert.equal(calls, 1);
  await k.remove('l');
  target.dispatchEvent(new Event('ping'));
  assert.equal(calls, 1); // listener gone with the plugin
});

test('removal is idempotent and cascades safely on repeats', async () => {
  const k = new Kernel();
  let torn = 0;
  k.use({ id: 'a', setup(ctx) { ctx.provide({}); }, teardown() { torn++; } });
  k.use({ id: 'b', requires: ['a'], setup() {}, teardown() { torn++; } });
  await k.boot();
  await k.remove('a');
  await k.remove('a'); // again
  await k.remove('b');
  assert.equal(torn, 2);
});

test('onPhase: the dev instrument sees every dispatch, empty phases too, and disposes', () => {
  const k = new Kernel();
  const seen = [];
  const off = k.onPhase((name) => seen.push(name));
  k.use({ id: 'p', setup(ctx) { ctx.every('tick:begin', () => {}); } });
  return k.boot().then(() => {
    k.runPhase('tick:begin'); // hooked
    k.runPhase('tick:end'); // empty — still delivered (the old probe saw empty phases too)
    assert.ok(seen.includes('tick:begin') && seen.includes('tick:end'), 'both phases delivered');
    off();
    k.runPhase('tick:begin');
    assert.equal(seen.filter((n) => n === 'tick:begin').length, 1, 'the disposer silences');
  });
});
