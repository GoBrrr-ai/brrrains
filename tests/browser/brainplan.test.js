// tests/browser/brainplan.test.js — the genome → brain-skin contract. Pure
// node (core/brainplan.js has no DOM): the mapping's ranges, the plan0 founder
// round-trip, seed stability, legacy pads. The sprite painter itself is
// DOM-bound and covered by the driver page; the LAW is here.

import test from 'node:test';
import assert from 'node:assert/strict';

import { planFromGenes, FOUNDER_VISUAL, geneSeed } from '../../src/core/brainplan.js';
import { randomGenome, N_GENES } from '../../src/core/genome.js';

test('brainplan: founder bias round-trips to the plan0 look', () => {
  const g = randomGenome(() => 0.5, FOUNDER_VISUAL); // neutral body, plan0 visual channels
  const p = planFromGenes(g, { complexity: 9, segments: 3, mass: 1 });
  assert.equal(p.hue, 350);            // the pink
  assert.equal(p.sat, 78);             // pattern .7733 → the plan0 saturation
  assert.equal(p.size, 1);             // pheno 5.67 → plan 1
  assert.equal(p.legs, 2);             // 1 pair
  assert.equal(p.legLen, 1);
  assert.equal(p.eyeSize, 1);
  assert.equal(p.arms, 2);             // limbed bodies carry the pair
});

test('brainplan: every plan field stays in painter range, legs even, for 500 random genomes', () => {
  for (let i = 0; i < 500; i++) {
    const p = planFromGenes(randomGenome(Math.random), {
      complexity: 1 + Math.random() * 120, segments: 2 + ((Math.random() * 11) | 0), mass: 1 + Math.random(),
    });
    assert.ok(p.hue >= 0 && p.hue < 360, 'hue');
    assert.ok(p.sat >= 20 && p.sat <= 95, 'sat');
    assert.ok(p.size >= 0.6 && p.size <= 1.5, 'size');
    assert.ok(p.legs % 2 === 0 && p.legs >= 2 && p.legs <= 8, 'legs even 2..8 — the pair FLOOR (user)');
    assert.ok(p.arms % 2 === 0 && p.arms >= 2 && p.arms <= 6, 'arms even 2..6 — 1..3 pairs (the decoupling + the floor, user)');
    assert.ok(p.eyes >= 1 && p.eyes <= 6, 'eyes 1..6 — the count dial (user, r44); no blank faces');
    assert.ok(p.eyeGap >= 0.7 && p.eyeGap <= 1.3, 'eyeGap tracks visionSpan');
    assert.ok(p.legThick >= 0.75 && p.legThick <= 1.3, 'legThick robustness band');
    assert.ok(p.teeth >= 0 && p.teeth <= 1, 'teeth index 0..1');
    assert.ok(p.lobes >= 5 && p.lobes <= 12, 'lobes');
    assert.ok(p.folds >= 0 && p.folds <= 8, 'folds');
    assert.ok(p.seed >= 1 && p.seed <= 999999, 'seed range'); // r115i: the whole-genome hash, wide
  }
});

test('brainplan: seed is deterministic and gene-sensitive; legacy pads never throw', () => {
  const g = randomGenome(Math.random);
  assert.equal(geneSeed(g), geneSeed(Float32Array.from(g)));
  const g2 = Float32Array.from(g); g2[9] = (g2[9] + 0.2) % 1;
  assert.notEqual(geneSeed(g), geneSeed(g2));
  assert.equal(typeof planFromGenes([0.5, 0.5], {}).legs, 'number'); // 2-float legacy dna
  assert.equal(typeof planFromGenes(null, {}).hue, 'number');       // nothing at all
});

test('brainplan: species hue override wins; folds track complexity', () => {
  const g = randomGenome(Math.random);
  assert.equal(planFromGenes(g, { hue: 123 }).hue, 123);
  const lo = planFromGenes(g, { complexity: 1 }).folds;
  const hi = planFromGenes(g, { complexity: 100 }).folds;
  assert.ok(hi >= lo, 'folds monotone in complexity');
});

test('brainplan: N_GENES unmoved — the vector contract holds (43, the r44 eyes gene)', () => {
  assert.equal(N_GENES, 43);
});
