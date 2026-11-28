// tests/browser/iso.test.js — the isometric projection contract. The painter
// is DOM-bound; the MATH is not. These pin the invariants the renderer leans
// on: lossless ground-plane round-trip, monotone depth, culling sanity.

import test from 'node:test';
import assert from 'node:assert/strict';

import { isoProject, isoUnproject, isoDepth, isoVisibleBounds, ISO_DEFAULTS } from '../../src/core/iso.js';

test('iso: ground-plane round-trip is lossless', () => {
  for (let i = 0; i < 500; i++) {
    const x = (Math.random() - 0.5) * 2000, y = (Math.random() - 0.5) * 2000;
    const { sx, sy } = isoProject(x, y);
    const back = isoUnproject(sx, sy);
    assert.ok(Math.abs(back.x - x) < 1e-9, `x round-trip @${x}`);
    assert.ok(Math.abs(back.y - y) < 1e-9, `y round-trip @${y}`);
  }
});

test('iso: elevation lifts straight up, unproject ignores it (2D inverse)', () => {
  const a = isoProject(10, 4, 0), b = isoProject(10, 4, 3);
    assert.equal(a.sx, b.sx, 'z never moves x');
  assert.ok(b.sy < a.sy, 'z lifts the sprite');
  const back = isoUnproject(b.sx, b.sy + 3 * ISO_DEFAULTS.zScale);
  assert.ok(Math.abs(back.x - 10) < 1e-6 && Math.abs(back.y - 4) < 1e-6);
});

test('iso: depth is monotone in the world diagonal; entities tie within a cell', () => {
  const e = isoDepth(3.2, 1.7); // an entity between tiles
  assert.ok(e >= isoDepth(3, 1), 'never before its floor-tile diagonal');
  assert.ok(e < isoDepth(3, 1) + 1, 'never a full diagonal past it');
  assert.ok(isoDepth(0.9, 0.9) < isoDepth(1.1, 1.1), 'monotone');
  const keys = [[2.4, 1.7], [2, 2], [1, 3], [3, 1]].map(([x, y]) => isoDepth(x, y));
  for (let i = 1; i < keys.length; i++) assert.ok(keys[i] >= keys[i - 1] - 1e-9, 'same-diagonal ties sort stable-adjacent');
});

test('iso: visible bounds contain the world pos of every screen point they serve', () => {
  const k = ISO_DEFAULTS.k;
  const sx0 = -300, sy0 = -200, sx1 = 300, sy1 = 200;
  const box = isoVisibleBounds(sx0, sy0, sx1, sy1, k);
  for (let i = 0; i < 300; i++) {
    const px = sx0 + Math.random() * (sx1 - sx0), py = sy0 + Math.random() * (sy1 - sy0);
    const w = isoUnproject(px, py, { k });
    assert.ok(w.x >= box.x0 - 1e-6 && w.x <= box.x1 + 1e-6, `x ${w.x} in [${box.x0},${box.x1}]`);
    assert.ok(w.y >= box.y0 - 1e-6 && w.y <= box.y1 + 1e-6, `y ${w.y} in [${box.y0},${box.y1}]`);
  }
  assert.ok(box.x1 > box.x0 && box.y1 > box.y0, 'sane box');
});
