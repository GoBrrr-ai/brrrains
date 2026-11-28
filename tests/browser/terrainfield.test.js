// tests/browser/terrainfield.test.js — the shared terrain engine's law. The
// New-Game preview and the world boot sample the SAME closure (r57): these
// pins are the 1:1 contract's numeric half — determinism, the seed split, the
// band thresholds, the albedo's range. The visual half lives in the driver.

import test from 'node:test';
import assert from 'node:assert/strict';

import { makeFieldSampler, bandOf, bandRGB, T2BAND } from '../../src/plugins/terrain.js';

test('terrain field: deterministic per seed — the preview IS the boot', () => {
  const a = makeFieldSampler(424242), b = makeFieldSampler(424242);
  for (const [u, v] of [[0, 0], [0.5, 0.5], [0.13, 0.77], [1, 1]]) {
    assert.equal(a.elev(u, v), b.elev(u, v));
    assert.equal(a.moist(u, v), b.moist(u, v));
  }
});

test('terrain field: the seed splits the world — distinct lattices, distinct fields', () => {
  const a = makeFieldSampler(1), b = makeFieldSampler(2), c = makeFieldSampler(1 + 101); // the offset family boundary
  const pts = [[0.2, 0.3], [0.7, 0.6], [0.4, 0.9]];
  const diff = (s1, s2) => pts.reduce((s, [u, v]) => s + Math.abs(s1.elev(u, v) - s2.elev(u, v)), 0);
  assert.ok(diff(a, b) > 0.01, 'neighbouring seeds must diverge');
  assert.ok(diff(a, c) > 0.01, 'the +101 lattice offset must not alias');
});

test('terrain field: values in the unit band — the classify/remap inputs', () => {
  const s = makeFieldSampler(777);
  for (let i = 0; i < 200; i++) {
    const u = Math.random(), v = Math.random();
    for (const f of [s.elev, s.moist]) {
      const x = f(u, v);
      assert.ok(x >= 0 && x <= 1, `fbm ${x} outside 0..1`);
    }
  }
});

test('terrain field: the shape law — the mtn ridge steers the peaks', () => {
  const plain = makeFieldSampler(9), mtn = makeFieldSampler(9, 0.3);
  let dm = 0;
  for (let i = 0; i < 20; i++) dm += Math.abs(plain.elev(i / 20, 0.5) - mtn.elev(i / 20, 0.5));
  assert.ok(dm / 20 > 0.01, 'the mountains dial must reshape the field (the ridge steer)');
  const zero = makeFieldSampler(9, 0);
  assert.equal(zero.elev(0.4, 0.4), plain.elev(0.4, 0.4), 'the mtn 0 = the legacy fbm');
});

test('bandOf: the classify law verbatim — sea-relative water, high-shifted rock', () => {
  // deep < sea−0.10 ≤ water < sea+0.04 ≤ shore < sea+0.09
  assert.equal(bandOf(0.10, 0.5, 0.29, 0.12), 0); // 0.10 < 0.19 deep
  assert.equal(bandOf(0.20, 0.5, 0.29, 0.12), 1); // water band
  assert.equal(bandOf(0.34, 0.5, 0.29, 0.12), 2); // shore band 0.33..0.38
  // snow/rock ride the high dial: > 0.88−hi·0.3 / > 0.74−hi·0.3
  assert.equal(bandOf(0.90, 0.5, 0.29, 0.12), 3); // snow
  assert.equal(bandOf(0.80, 0.5, 0.29, 0.12), 4); // rock
  assert.equal(bandOf(0.80, 0.5, 0.29, 0.30), 3); // higher mountains → snow sooner (0.79)
  // the dry/wet land split
  assert.equal(bandOf(0.5, 0.2, 0.29, 0.12), 5); // sand m<0.3
  assert.equal(bandOf(0.5, 0.7, 0.29, 0.12), 6); // forest m>0.62
  assert.equal(bandOf(0.5, 0.45, 0.29, 0.12), 7); // grass between
});

test('T2BAND: the type→band crossover mirrors BAND_T exactly', () => {
  // T:      DEEP WATER SHORE SAND GRASS FOREST ROCK SNOW
  assert.deepEqual(T2BAND, [0, 1, 2, 5, 7, 6, 4, 3]);
});

test('bandRGB: integer triples in range — the painters pack and mul them', () => {
  for (let b = 0; b <= 7; b++) {
    const [r, g, bl] = bandRGB(b, 0.5, 0.5, 0.5, 0.29, 0.12);
    for (const c of [r, g, bl]) assert.ok(Number.isInteger(c) && c >= 0 && c <= 255);
  }
  // deep water darkens with depth: sea−e growing → bluer/darker
  const [r1, g1, b1] = bandRGB(0, 0.05, 0.5, 0.5, 0.29, 0.12);
  const [r2, g2, b2] = bandRGB(0, 0.25, 0.5, 0.5, 0.29, 0.12);
  assert.ok(b2 > b1 || r2 < r1, 'depth must grade the hue');
});

test('flatness: the hill variance fades, the identity holds', () => {
  const rough = (flat) => { // the bumpiness = the mean |Δe| between neighbouring samples — the fine structure the dial fades
    const s = makeFieldSampler(7, 0, flat);
    let g = 0;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) g += Math.abs(s.elev(i / 39, j / 39) - s.elev((i + 1) / 39, j / 39));
    return g / 1600;
  };
  const raw = rough(0), flat = rough(1);
  assert.ok(flat < raw * 0.85, `the flat field must calm: ${raw.toFixed(4)} -> ${flat.toFixed(4)}`);
  assert.equal(makeFieldSampler(7).elev(0.4, 0.4), makeFieldSampler(7, 0, 0).elev(0.4, 0.4), 'the flat 0 = the legacy field');
});
