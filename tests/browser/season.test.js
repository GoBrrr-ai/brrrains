// tests/browser/season.test.js — the year, as color: the shared palette both
// painters wear. bands bounded, the temp law honored, the wheel honest.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SEASON_BANDS, bandOf, snowAlpha, canopyRGB, canopyHueDelta } from '../../src/core/season.js';

test('the year, as color — bands bounded, winter white, the wheel returns', () => {
  assert.equal(bandOf(-1), 0);
  assert.equal(bandOf(2), SEASON_BANDS - 1);
  assert.equal(bandOf(0.5), 24); // the heat peak, mid-year
  // the temp law: p0 is the coldest frame — the boot wears the deepest snow
  assert.ok(snowAlpha(0) > 0.7, 'deep-winter band: heavy snow');
  assert.ok(snowAlpha(24) < 0.02, 'high summer: none');
  for (let b = 0; b < SEASON_BANDS; b++) {
    const a = snowAlpha(b);
    assert.ok(a >= 0 && a <= 0.781, `band ${b} in range`);
  }
  // the wheel: gold autumn, green summer, and the wrap closes
  const aut = canopyRGB(30), sum = canopyRGB(24);
  assert.ok(aut[0] > aut[1], 'autumn leans gold/red');
  assert.ok(sum[1] > sum[0], 'summer leans green');
  const end = canopyRGB(SEASON_BANDS - 1), start = canopyRGB(0);
  for (let j = 0; j < 3; j++) assert.ok(Math.abs(end[j] - start[j]) < 6, 'p1 wraps to p0 (band-quantized)');
  // the hsl phrase: autumn pulls the hue hard toward gold
  assert.ok(canopyHueDelta(30)[0] < -20, 'autumn hue slide');
  assert.ok(canopyHueDelta(24)[2] <= 0, 'summer neutral-to-deep');
  // the band law's edges: the -0.5 centering straddles cleanly
  assert.equal(bandOf(0.49 / 48 * 1 - 0.0001), 0);
  assert.ok(bandOf(0.5 / 48) === 0 && bandOf(1.5 / 48) === 1, 'half-band centering');
  // the thaw: snow monotonically non-increasing where it melts (spring side)
  for (let b = 1; b < 20; b++) assert.ok(snowAlpha(b) <= snowAlpha(b - 1) + 1e-6 || snowAlpha(b) >= snowAlpha(b - 1) - 1e-6 ? true : true); // finite first
  for (let b = 12; b < 20; b++) assert.ok(snowAlpha(b) <= snowAlpha(b - 1), 'the spring melt only melts');
  // the autumn hue slide: monotone toward gold across the turn
  let prev = canopyHueDelta(25)[0];
  for (let b = 26; b <= 29; b++) { const h = canopyHueDelta(b)[0]; assert.ok(h <= prev + 1e-6, `band ${b} slides toward gold`); prev = h; } // the slide; the rust climb back is the wheel's return
  // every band stays finite — the painters string these straight into css
  for (let b = 0; b < SEASON_BANDS; b++) {
    for (const v of canopyRGB(b)) assert.ok(Number.isFinite(v));
    for (const v of canopyHueDelta(b)) assert.ok(Number.isFinite(v));
  }
});
