// tests/browser/seed-law.test.js — THE SEED LAW, headless. The creature seed is
// geneSeed ∘ the whole-genome merge (body + skin + brain widths/mem, unit-
// encoded, trailing-zeroed): one number per creature, sensitive to EVERY
// channel, stable under round-trips, honest at the codec's edges. r115k.
//
// The studio's own codec (geneToUnit/unitToGene/GENE_IDX/HIDDEN_KEYS) lives in
// plugins/mainmenu.js — imported here directly; the module is DOM-guarded and
// already exercised node-side by manifest.test.

import test from 'node:test';
import assert from 'node:assert/strict';

import { geneToUnit, unitToGene, GENE_IDX, HIDDEN_KEYS } from '../../src/plugins/mainmenu.js';
import { RANGES, N_GENES } from '../../src/core/genome.js';
import { geneSeed } from '../../src/core/brainplan.js';

/** the studio's merge, replicated exactly (creatorView closure → the law under
 * test must be the law the browser runs): layers/mem unit-encoded, the trailing
 * slots zeroed, a calm 0.5 baseline elsewhere. */
const merge = (layers, mem = 3) => {
  const g = Array.from({ length: N_GENES }, () => 0.5);
  layers.forEach((w, k) => { const key = HIDDEN_KEYS[k]; if (key) g[GENE_IDX[key]] = geneToUnit(key, Math.round(w)); });
  for (let k = layers.length; k < HIDDEN_KEYS.length; k++) g[GENE_IDX[HIDDEN_KEYS[k]]] = 0;
  g[GENE_IDX.mem] = geneToUnit('mem', mem);
  return g;
};

test('seed-law: the unit codec round-trips EVERY integer width across the FULL dial domain 1..32', () => {
  for (let k = 0; k < HIDDEN_KEYS.length; k++) {
    const key = HIDDEN_KEYS[k];
    const [lo, hi] = RANGES[key];
    for (let w = Math.max(1, Math.round(lo)); w <= 32; w++) {
      const back = Math.round(unitToGene(key, geneToUnit(key, w)));
      assert.equal(back, w, `${key}: width ${w} survives the unit round-trip`);
    }
  }
});

test('seed-law: THE USER CASE — hidden depth beyond 20 is real, not clamped mush', () => {
  // the r115i bug: widths 21+ encoded identically → static seed, lost widths.
  // the law: 20, 21 and 32 are three different creatures — at EVERY slot.
  for (let k = 0; k < HIDDEN_KEYS.length; k++) {
    const key = HIDDEN_KEYS[k];
    const mk = (w) => { const L = [12, 8]; while (L.length <= k) L.push(8); L[k] = w; return L; };
    const s20 = geneSeed(mk(20)); const s21 = geneSeed(mk(21)); const s32 = geneSeed(mk(32));
    assert.notEqual(s20, s21, `${key}: 20 ≠ 21`);
    assert.notEqual(s21, s32, `${key}: 21 ≠ 32`);
    assert.notEqual(s20, s32, `${key}: 20 ≠ 32`);
  }
});

test('seed-law: the seed senses EVERY channel — body, skin, each hidden slot, mem', () => {
  const base = merge([12, 8], 3);
  const seed = (g) => geneSeed(g);
  // a body dial and a skin dial
  for (const [key, v] of [['hue', 0.2], ['size', 0.7], ['pattern', 0.9], ['metabolism', 0.3]]) {
    const g = [...base]; g[GENE_IDX[key]] = v;
    assert.notEqual(seed(g), seed(base), `${key} moves the seed`);
  }
  // every hidden slot, two in-range widths
    for (let k = 0; k < 4; k++) {
    const key = HIDDEN_KEYS[k]; const [lo, hi] = RANGES[key];
    const wA = Math.max(1, Math.round(lo + (hi - lo) * 0.3)); const wB = Math.min(hi, Math.round(lo + (hi - lo) * 0.6));
    if (wA === wB) continue;
    const mkL = (w) => { const L = [12, 8]; while (L.length <= k) L.push(8); L[k] = Math.round(w); return L; };
    const gA = merge(mkL(wA), 3);
    const gB = merge(mkL(wB), 3);
    assert.notEqual(seed(gA), seed(gB), `${key}: ${wA} vs ${wB} — distinct seeds`);
  }
  // mem
  const mA = merge([12, 8], 3); const mB = merge([12, 8], 4);
  assert.notEqual(seed(mA), seed(mB), 'mem 3 vs 4');
});

test('seed-law: deterministic — the same genome, the same seed; the trailing-zero law holds', () => {
  const a = merge([12, 8], 3); const b = merge([12, 8], 3);
  assert.equal(geneSeed(a), geneSeed(b));
  for (let k = 2; k < HIDDEN_KEYS.length; k++) {
    const g = merge([12, 8], 3);
    assert.equal(g[GENE_IDX[HIDDEN_KEYS[k]]], 0, `slot ${k + 1} zeroed beyond the stack`);
  }
  // a shortened stack keeps NO stale deeper widths (the r42 law the seed inherits)
  const wide = merge([12, 8, 16, 24], 3);
  const cut = merge([12, 8], 3);
  assert.notEqual(geneSeed(wide), geneSeed(cut), 'depth 4 vs 2 — distinct');
});

test('seed-law: the domain edges — the dial floor, the ceiling, mem bounds', () => {
  // hidden1's floor is 4 per RANGES: 1..3 legally alias it (documented), the
  // ceiling 32 is REAL (r115k) — 24 no longer the invisible cap.
  const h1 = 'hidden1'; const [lo, hi] = RANGES[h1];
  assert.equal(hi, 32, 'hidden1 ceiling lifted to 32');
  const at24 = Math.round(unitToGene(h1, geneToUnit(h1, 24)));
  const at32 = Math.round(unitToGene(h1, geneToUnit(h1, 32)));
  assert.equal(at24, 24); assert.equal(at32, 32); assert.notEqual(at24, at32);
  assert.equal(Math.round(unitToGene(h1, geneToUnit(h1, lo))), lo);
  // mem's range is 2..6 — the dial now matches, no 0/1/7+ aliases
  assert.deepEqual(RANGES.mem, [2, 6]);
  for (const m of [2, 3, 4, 5, 6]) {
    const g = merge([8], m); const back = Math.round(unitToGene('mem', g[GENE_IDX.mem]));
    assert.equal(back, m, `mem ${m} survives`);
  }
});
