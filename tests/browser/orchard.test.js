// tests/browser/orchard.test.js — r8: the trees. Phenology is climate-bound
// (winter rests, growth fills), pools are finite, saplings wait, and the
// planter's biome is audited. No creatures needed — the orchard is botany.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kernel } from '../../src/kernel.js';
import { settingsPlugin } from '../../src/plugins/settings.js';
import { defaultsPlugin } from '../../src/plugins/defaults.js';
import { timePlugin } from '../../src/plugins/time.js';
import { worldPlugin } from '../../src/plugins/world.js';
import { terrainPlugin } from '../../src/plugins/terrain.js';
import { climatePlugin } from '../../src/plugins/climate.js';
import { floraPlugin } from '../../src/plugins/flora.js';

const boot = async () => {
  const k = new Kernel();
  for (const p of [settingsPlugin, defaultsPlugin, timePlugin, worldPlugin, terrainPlugin, climatePlugin, floraPlugin]) k.use(p);
  await k.boot();
  return k;
};

test('orchard: saplings mature, winter rests, summer fills the pool', async () => {
  const k = await boot();
  const flora = k.get('flora'), time = k.get('time'), world = k.get('world'), c = k.get('climate');
  // a known-plantable spot: the v3.1 gate is grass/forest + moist 0.35 —
  // search with the SAME predicate plantTree applies, then demand success
  let x = 0, y = 0;
  const tz = k.get('terrain');
  for (let i = 0; i < 8000; i++) {
    x = 20 + Math.random() * (world.width - 40); y = 20 + Math.random() * (world.height - 40);
    const t = tz.sample(x, y);
    if (t && (t.type === 4 || t.type === 5) && (t.moist ?? 0) >= 0.35) break;
  }
  assert.ok(flora.plantTree(x, y), 'plantable ground takes a tree');
  const tr = [...world.all('tree')][0];
  assert.equal(tr.fruit, 0, 'saplings bear nothing');

  // rush maturity, then summer: the pool fills, never past cap
  tr.born = time.tick - 100000;
  time.advance(Math.floor(c.yearTicks * 0.30)); // deep in summer
  assert.ok(tr.fruit > 0, `summer fills the pool (got ${tr.fruit})`);
  assert.ok(tr.fruit <= tr.cap, 'the pool has a lid');

  // winter: dormancy — force-advance to the cold quarter
    while (c.seasonName !== 'winter') time.advance(30);
  const atWinter = tr.fruit;
  time.advance(Math.floor(c.yearTicks / 4) - 60);
    assert.ok(tr.fruit <= atWinter + 1, `winter rests the tree (${atWinter} -> ${tr.fruit})`);
});

test('orchard: biome gate, tree cap, plantTree honesty', async () => {
  const k = await boot();
  const flora = k.get('flora'), world = k.get('world');
    // water grows nothing — find a real lake cell and demand refusal
    const tz2 = k.get('terrain');
    let wet = null;
    for (let i = 0; i < 4000 && !wet; i++) {
      const x = 20 + Math.random() * (world.width - 40), y = 20 + Math.random() * (world.height - 40);
      if (tz2.sample(x, y).type <= 1) wet = { x, y };
    }
    if (wet) assert.equal(flora.plantTree(wet.x, wet.y), false, 'water grows no orchards');
  // r57.12 the ratio law (the CR P1#1): the cap is a SHARE of the plantable land —
  // one plantable cell's worth of ratio ⇒ at most ONE tree survives the cap gate
  let plantableN = 0;
  const g = k.get('terrain')?.grid;
  if (g) for (let i = 0; i < g.cols * g.rows; i++) { const t = g.type[i]; if (t === 4 || t === 5) plantableN++; } // GRASS/FOREST
  k.get('settings').set('grove.treeRatio', 1 / Math.max(1, plantableN));
  let ok = 0;
  for (let i = 0; i < 4000 && ok < 2; i++) {
    const x = 20 + Math.random() * (world.width - 40), y = 20 + Math.random() * (world.height - 40);
    if (flora.plantTree(x, y)) ok++;
  }
  assert.ok(ok <= 1, `the ratio cap is a cap (${ok} trees on ${plantableN} plantable)`);
  assert.equal(world.count('tree'), ok);
});
