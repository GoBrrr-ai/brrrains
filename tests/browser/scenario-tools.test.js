// tests/browser/scenario-tools.test.js — the god-tools' click paths, headless.
// cr2 P1-1 regression: the menagerie click-spawn died on a `=== 30` relic
// while every record carries N_GENES=37 — the creator's journey ended in a
// silent no-op. The law: a record spawns if 0 < length <= N_GENES, padded
// exactly like mainmenu.importJson; over-length refuses.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Kernel } from '../../src/kernel.js';
import { N_GENES } from '../../src/core/genome.js';

const boot = async () => {
  const { settingsPlugin } = await import('../../src/plugins/settings.js');
  const { defaultsPlugin } = await import('../../src/plugins/defaults.js');
  const { timePlugin } = await import('../../src/plugins/time.js');
  const { worldPlugin } = await import('../../src/plugins/world.js');
  const { terrainPlugin } = await import('../../src/plugins/terrain.js');
  const { mindsPlugin } = await import('../../src/plugins/minds.js');
  const { floraPlugin } = await import('../../src/plugins/flora.js');
  const { creaturePlugin } = await import('../../src/plugins/creature.js');
  const { ecologyPlugin } = await import('../../src/plugins/ecology.js');
  const { neuralMind } = await import('../../src/plugins/mind.neural.js');
  const { scenarioPlugin } = await import('../../src/plugins/scenario.js');

    // headless stands-in for the two dom-aware deps: the mouse tool slot and
    // the doom arm — scenario reads .mouse.toolData and calls cataclysm lazily
    const stubInput = {
      id: 'input', version: '1.0.0', requires: [],
      setup(ctx) { ctx.provide({ mouse: { tool: 'inspect', toolData: null } }); },
    };
    const stubCataclysm = {
      id: 'cataclysm', version: '1.0.0', requires: [],
      setup(ctx) { ctx.provide({ ask: () => {} }); },
    };

  const k = new Kernel();
  for (const p of [stubInput, stubCataclysm, settingsPlugin, defaultsPlugin, timePlugin, worldPlugin, terrainPlugin, mindsPlugin, floraPlugin, creaturePlugin, ecologyPlugin, neuralMind, scenarioPlugin]) k.use(p);
  await k.boot();
  return k;
};

const armCustom = (k, genes, name = 'tested') => {
  const input = k.get('input');
  input.mouse.tool = 'custom';
  input.mouse.toolData = { name, genes };
};

const count = (k) => [...k.get('world').all('creature')].length;

test('cr2 P1-1: a menagerie record (N_GENES) spawns from the custom tool', async () => {
  const k = await boot();
  const before = count(k);
  const genes = Array.from({ length: N_GENES }, () => 0.5);
  armCustom(k, genes);
  k._emit('ui:toolUse', { tool: 'custom', x: 500, y: 500 });
  assert.equal(count(k), before + 1, 'the 37-gene record spawns — the journey lives');
  const c = [...k.get('world').all('creature')].at(-1);
  assert.equal(c?.name, 'tested', 'the record name rides');
  await k.get('time')?.pause?.();
});

test('cr2 P1-1: a legacy 30-gene record pads and spawns; garbage refuses silently', async () => {
  const k = await boot();
  const before = count(k);
  armCustom(k, Array.from({ length: 30 }, () => 0.5), 'legacy');
  k._emit('ui:toolUse', { tool: 'custom', x: 500, y: 500 });
  assert.equal(count(k), before + 1, 'the pre-r42 width pads through the tool');
  const c = [...k.get('world').all('creature')].at(-1);
  assert.equal(c?.genes?.length, N_GENES, 'padded to the carrier width');
  // over-length: refused, no spawn, no throw
    armCustom(k, Array.from({ length: N_GENES + 3 }, () => 0.5), 'junk');
  k._emit('ui:toolUse', { tool: 'custom', x: 500, y: 500 });
  assert.equal(count(k), before + 1, 'over-length refuses');
  // no toolData at all: the inspector's click — nothing, no throw
  const input = k.get('input');
  input.mouse.toolData = null;
  k._emit('ui:toolUse', { tool: 'custom', x: 500, y: 500 });
  assert.equal(count(k), before + 1, 'null toolData is a no-op');
  await k.get('time')?.pause?.();
});

test('cr2 P2-5/6: a water-click spawns ashore and SPEAKS; the bloom counts truth', async () => {
  const k = await boot();
  const world = k.get('world');
  const terrain = k.get('terrain');
  // a deep-water point: scan the grid
  const s0 = { type: 9, drag: 1, solid: false };
  let wx = null, wy = null;
  outer: for (let cy = 2; cy < world.height / 40; cy++) for (let cx = 2; cx < world.width / 40; cx++) {
    terrain.sampleInto(cx * 40, cy * 40, s0);
    if (s0.type <= 1) { wx = cx * 40; wy = cy * 40; break outer; }
  }
  assert.ok(wx !== null, 'the test world has water');
  const before = [...world.all('creature')].length;
  const ledgerMark = k.ledger.length;
  const toastsSince = () => k.ledger.slice(ledgerMark).filter((e) => e.evt === 'ui:toast');
  k._emit('ui:toolUse', { tool: 'herb', x: wx, y: wy });
  const cs = [...world.all('creature')];
  const c = cs[cs.length - 1];
  assert.equal(cs.length, before + 1, 'the click spawns exactly one');
  terrain.sampleInto(c.x, c.y, s0);
  assert.ok(s0.type > 1 && s0.type < 6, `the founder stands on walkable ground (type ${s0.type}) — the spiral walked it ashore`);
  const toasts = toastsSince();
  assert.ok(toasts.some((e) => /📍 herbivore at \(\d+, \d+\)/.test(String(e.data?.message ?? e.message ?? ''))), `the placement speaks: ${toasts.map((t) => JSON.stringify(t.data)).join('|')}`);
  // the bloom: the toast number == the real delta
  const tb = [...world.all('tree')].length;
  k.registry('commands').get('act.plants').run();
  const delta = [...world.all('tree')].length - tb;
  const bloom = toastsSince().pop();
  assert.ok(new RegExp(`🌸 a bloom — ${delta} seeds? take root`).test(String(bloom?.data?.message ?? '')), `the bloom counts truth: ${bloom?.data?.message} (delta ${delta})`);
  await k.get('time')?.pause?.();
});
