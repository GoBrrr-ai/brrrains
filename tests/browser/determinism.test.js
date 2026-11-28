// tests/browser/determinism.test.js — r10dj: the same seed, the same world.
// The pre-r10dr benches drowned in run-level noise (same-config fins 8 vs 84);
// the cure: every stochastic path rides the seeded simRandom stream. This test
// pins the law — two boots, one seed, ONE trajectory, bit for bit.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { bootHeadless } from '../../src/debug/headless.js';

const trajectory = async (seed, ticks = 600) => {
  const k = await bootHeadless({ seed });
  const world = k.get('world'), time = k.get('time');
  const marks = [];
  for (let T = 100; T <= ticks; T += 100) {
    time.advance(100);
    const cs = [...world.all('creature')].filter((c) => !c.dead);
    let h = cs.length * 7 + Math.round(cs.reduce((a, c) => a + c.energy, 0) * 977);
    for (const c of cs) h = (h * 31 + Math.round(c.x * 13) + Math.round(c.y * 7)) | 0;
    marks.push(h);
  }
  return marks.join(',');
};

test('r10dr determinism: the same seed replays identical (in-process)', async () => {
  const a = await trajectory(7);
  const b = await trajectory(7);
  assert.equal(a, b);
});

test('r10dr determinism: seeds differ (the hash is not a constant)', async () => {
  const a = await trajectory(7, 300);
  const b = await trajectory(42, 300);
  assert.notEqual(a, b);
});
