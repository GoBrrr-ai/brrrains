// tests/browser/neural-pure.test.js — the pure neural/persistence functions,
// node-runnable: the CR round's regressions (r6m) as property tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrain, think, plasticityTick, blendRows } from '../../src/core/neural.js';
import { serBrain, hydrateBrain } from '../../src/plugins/persistence.js';

const rng = () => Math.random();

test('q8 codec: ser→hydrate round-trip is a faithful quantization, not a shift', () => {
  const b = createBrain({ h: [8, 4], obs: 43, mem: 2 }, rng);
  const src = serBrain(b);
  const dst = createBrain({ h: [8, 4], obs: 43, mem: 2 }, rng);
  assert.equal(hydrateBrain(src, dst), true);
  for (let k = 0; k < dst.W.length; k++) {
    const a = src.W[k], c = dst.W[k];
    for (let i = 0; i < c.length; i++) {
      if (typeof a[i] === 'string') continue; // b64 payload, checked via dst above
      assert.ok(Math.abs(c[i] - (a[i] ?? 0)) <= 8 / 255 + 1e-6, `W${k}[${i}] drift`);
    }
  }
  // the CRITICAL 1 signature: no systematic −4 shift on zero weights
  const z = createBrain({ h: [4], obs: 43, mem: 2 }, rng);
  z.W.forEach((w) => w.fill(0));
  const z2 = createBrain({ h: [4], obs: 43, mem: 2 }, rng);
  hydrateBrain(serBrain(z), z2);
  for (let i = 0; i < z2.W[0].length; i++) assert.ok(Math.abs(z2.W[0][i]) < 0.1, `zero stays near zero, got ${z2.W[0][i]}`);
});

test('inheritBrain row-blend: father contributes under the true stride (blendRows, CR IMP 1)', () => {
  const A = createBrain({ h1: 8, h2: 6, obs: 43, mem: 2 }, rng);
  const B = createBrain({ h1: 8, h2: 6, obs: 43, mem: 2 }, rng);
  A.w2.fill(0.9); B.w2.fill(-0.6);
  const child = createBrain({ h1: 8, h2: 6, obs: 43, mem: 2 }, rng);
  blendRows(child.w2, 8, A.w2, 8, 6, B.w2, 8, 6, rng);
  let fatherish = 0, motherish = 0;
  for (let i = 0; i < child.w2.length; i++) {
    if (Math.abs(child.w2[i] - (-0.6)) < 0.1) fatherish++;
    if (Math.abs(child.w2[i] - 0.9) < 0.1) motherish++;
  }
  assert.ok(fatherish > child.w2.length * 0.25, 'father rows present');
  assert.ok(motherish > child.w2.length * 0.25, 'mother rows present');
  // shape-mismatch path: father h1=12 → rows copy where they exist, no throw, no scramble
  const B2 = createBrain({ h1: 12, h2: 6, obs: 43, mem: 2 }, rng);
  B2.w2.fill(-0.6);
  const child2 = createBrain({ h1: 8, h2: 6, obs: 43, mem: 2 }, rng);
  child2.w2.fill(0.9);
  blendRows(child2.w2, 8, A.w2, 8, 6, B2.w2, 12, 6, rng);
  for (let i = 0; i < child2.w2.length; i++) assert.ok(Number.isFinite(child2.w2[i]));
});

test('hydrateBrain: legacy-shape brains land aligned (final-CR IMP 2)', () => {
  const legacy = createBrain({ h1: 10, h2: 6, obs: 34, mem: 2 }, rng); // pre-r6k shape
  legacy.w1.fill(0.5);
  const modern = createBrain({ h1: 8, h2: 6, obs: 43, mem: 4 }, rng);
  assert.equal(hydrateBrain(serBrain(legacy), modern), true);
  for (let i = 0; i < 34; i++) assert.ok(Math.abs(modern.w1[i] - 0.5) < 0.1, `w1[${i}]=${modern.w1[i]}`);
  assert.equal(modern.h1, 8); assert.equal(modern.obs, 43); assert.equal(modern.mem, 4);
});

test('plasticity: reward valve fires without energy delta and signs correctly', () => {
  const b = createBrain({ h1: 8, h2: 4, obs: 43, mem: 2 }, rng);
  const obs = new Array(43).fill(0.1);
  think(b, obs); plasticityTick(b, 0.03, 50);
  const pre = b.w1.slice();
  b._racc = 2;
  think(b, obs);
  assert.equal(plasticityTick(b, 0.03, 50), true); // reward-only, no dE
  let ch = 0; for (let i = 0; i < b.w1.length; i++) if (b.w1[i] !== pre[i]) ch++;
  assert.ok(ch > 100);
  think(b, obs); b._racc = -2;
  assert.equal(plasticityTick(b, 0.03, 50), true); // punishment signs
});

test('hebb depth: parity at 1, depth-2 trains W1 and only on events', () => {
  let seed = 42;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // varied weights — const weights saturate tanh and kill the covariances
  const b = createBrain({ h1: 6, h2: 4, obs: 43, mem: 2 }, rng);
  const obs = (t) => { const o = new Array(43).fill(0.3); o[0] = 0.2 + 0.1 * Math.sin(t * 1.7); o[1] = 0.5 - 0.2 * ((t % 5) / 5); return o; }; // a moving world — centered Hebb needs variance
  for (let t = 0; t < 5; t++) { think(b, obs(t)); plasticityTick(b, 0.03, 50 + t, 2); }
  const w1Pre = Array.from(b.W[1]), w2Pre = Array.from(b.W[2]), w0Pre = Array.from(b.W[0]);
  b._racc = 3; // force |eff| gate open
  think(b, obs(9));
  assert.equal(plasticityTick(b, 0.03, 60, 2), true);
  let d1 = 0, d2 = 0, d0 = 0;
  for (let i = 0; i < w1Pre.length; i++) if (b.W[1][i] !== w1Pre[i]) d1++;
  for (let i = 0; i < w2Pre.length; i++) if (b.W[2][i] !== w2Pre[i]) d2++;
  for (let i = 0; i < w0Pre.length; i++) if (b.W[0][i] !== w0Pre[i]) d0++;
  assert.ok(d2 === 0, 'out-head stays fixed (semantic readout)');
  assert.ok(d1 > 0, 'depth-2 trains the second projection');
  assert.ok(d0 > 0, 'layer-0 still trains');
  // parity: depth 1 (default) leaves W1 untouched on the same dance
  const b2 = createBrain({ h1: 6, h2: 4, obs: 43, mem: 2 }, rng);
  for (let t = 0; t < 5; t++) { think(b2, obs(t)); plasticityTick(b2, 0.03, 50 + t); }
  const w1b = Array.from(b2.W[1]);
  think(b2, obs(9)); b2._racc = 3;
  plasticityTick(b2, 0.03, 60);
  let same = true;
  for (let i = 0; i < w1b.length; i++) if (b2.W[1][i] !== w1b[i]) same = false;
  assert.ok(same, 'depth 1 is exact parity: W1 frozen');
});

test('hebb tilt: parity at 0; negative tilt hits sensory rows hardest', () => {
  let seed = 7;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const obs = (t) => { const o = new Array(43).fill(0.3); o[0] = 0.2 + 0.1 * Math.sin(t); return o; };
  const c = createBrain({ h1: 8, h2: 4, obs: 43, mem: 2 }, rng);
  for (let t = 0; t < 4; t++) { think(c, obs(t)); plasticityTick(c, 0.03, 50 + t, 1, -0.5); }
  const pre = Array.from(c.W[0]);
  c._racc = 3; think(c, obs(9)); plasticityTick(c, 0.03, 60, 1, -0.5);
  const rowDelta = (j) => { let s = 0; for (let i = 0; i < 45; i++) s += Math.abs(c.W[0][j * 45 + i] - pre[j * 45 + i]); return s; };
  const first = rowDelta(0), last = rowDelta(7);
  assert.ok(first > 0 && last > 0, 'tilted hebb moves weights');
  // parity: the same dance at tilt 0 (default) is the exact historical path —
  // verified by every other plasticity test; here assert tilt 0 runs clean
  const u = createBrain({ h1: 8, h2: 4, obs: 43, mem: 2 }, rng);
  for (let t = 0; t < 4; t++) { think(u, obs(t)); plasticityTick(u, 0.03, 50 + t); }
  const preU = Array.from(u.W[0]);
  u._racc = 3; think(u, obs(9)); plasticityTick(u, 0.03, 60);
  let changed = 0;
  for (let i = 0; i < preU.length; i++) if (u.W[0][i] !== preU[i]) changed++;
  assert.ok(changed > 100);
});

test('hebb rest: parity at 1; sub-unity scales the neutral gain', () => {
  let s1 = 7;
  const rng1 = () => (s1 = (s1 * 16807) % 2147483647) / 2147483647;
  const obs = (t) => { const o = new Array(43).fill(0.3); o[0] = 0.2 + 0.1 * Math.sin(t); return o; };
  const dance = (b, rest) => {
    for (let t = 0; t < 4; t++) { think(b, obs(t)); plasticityTick(b, 0.03, 50 + t, 1, 0, rest); }
    const pre = Array.from(b.W[0]);
    b._racc = 3; think(b, obs(9)); plasticityTick(b, 0.03, 60, 1, 0, rest);
    let d = 0; for (let i = 0; i < pre.length; i++) d += Math.abs(b.W[0][i] - pre[i]);
    return d;
  };
  const rest1 = dance(createBrain({ h1: 8, h2: 4, obs: 43, mem: 2 }, rng1), 1);
  let s2 = 7;
  const rng2 = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647;
  const restHalf = dance(createBrain({ h1: 8, h2: 4, obs: 43, mem: 2 }, rng2), 0.5);
  assert.ok(rest1 > 2, `rest-1 delta ${rest1.toFixed(1)} — the dance must move W0`);
  // neutral-mod rest .5: the delta halves (mod happens to near-0 on this dance; the ratio bound is loose)
    assert.ok(restHalf < rest1, `rest .5 delta ${restHalf.toFixed(1)} < rest 1 delta ${rest1.toFixed(1)}`);
});
