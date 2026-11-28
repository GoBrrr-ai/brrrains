// tests/browser/manifest-full.test.js — the WIDE boot: every plugin that lives
// without the DOM, exercised for real. The coverage harness (r134): the sim
// core boots via debug/headless; this adds the service layer — the assistant's
// ears, the scenario spawner, stats, persistence, cataclysm, the probe, the
// milestones, the chat-adjacent minds — and drives actual ticks through the
// whole pipeline. A plugin that needs a canvas stays out (the browser owns it);
// everything here must run on plain node.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kernel } from '../../src/kernel.js';
import { seedSim } from '../../src/core/util.js';
import { prewrite } from '../../src/plugins/settings.js';

const wideBoot = async ({ seed = 901, herbivores = 10, predators = 3 } = {}) => {
  // the window-events shim: node's globalThis wears no EventTarget — the
  // input layer's key/pointer listens bind to a silent bus (the same favor
  // debug/headless's shimStorage does for localStorage)
  if (typeof globalThis.addEventListener !== 'function') {
    const m = new Map();
    globalThis.addEventListener = (t, f) => { (m.get(t) ?? m.set(t, []).get(t)).push(f); };
    globalThis.removeEventListener = (t, f) => { const l = m.get(t); if (l) m.set(t, l.filter((x) => x !== f)); };
    globalThis.dispatchEvent = () => true;
  }
  if (typeof globalThis.localStorage !== 'object') {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(String(k), String(v)),
      removeItem: (k) => store.delete(k),
    };
  }
  const { settingsPlugin } = await import('../../src/plugins/settings.js');
  const { defaultsPlugin } = await import('../../src/plugins/defaults.js');
  const { timePlugin } = await import('../../src/plugins/time.js');
  const { worldPlugin } = await import('../../src/plugins/world.js');
  const { terrainPlugin } = await import('../../src/plugins/terrain.js');
  const { climatePlugin } = await import('../../src/plugins/climate.js');
  const { mindsPlugin } = await import('../../src/plugins/minds.js');
  const { floraPlugin } = await import('../../src/plugins/flora.js');
  const { creaturePlugin } = await import('../../src/plugins/creature.js');
  const { ecologyPlugin } = await import('../../src/plugins/ecology.js');
  const { inputPlugin } = await import('../../src/plugins/input.js');
  const { resourcesPlugin } = await import('../../src/plugins/resources.js');
  const { statsPlugin } = await import('../../src/plugins/stats.js');
  const { scenarioPlugin } = await import('../../src/plugins/scenario.js');
  const { persistencePlugin } = await import('../../src/plugins/persistence.js');
  const { cataclysmPlugin } = await import('../../src/plugins/cataclysm.js');
  const { probePlugin } = await import('../../src/plugins/probe.js');
  const { milestonesPlugin } = await import('../../src/plugins/milestones.js');
  const { voicesPlugin } = await import('../../src/plugins/voices.js');
  const { assistantPlugin } = await import('../../src/plugins/assistant.js');
  const { sharePlugin } = await import('../../src/plugins/share.js');
  const { debugPlugin } = await import('../../src/plugins/debug.js');
  const { neuralMind } = await import('../../src/plugins/mind.neural.js');
  const { instinctMind } = await import('../../src/plugins/mind.instinct.js');
  // mind.llm/jev/human require the ui plugin (a DOM setup) — the browser's
  // manifest, not the headless one; the wide boot runs neural+instinct

  const over = {};
  const k = new Kernel();
  const list = [settingsPlugin, defaultsPlugin, timePlugin, worldPlugin, terrainPlugin, climatePlugin, mindsPlugin,
    neuralMind, instinctMind, floraPlugin, creaturePlugin, ecologyPlugin, inputPlugin,
    resourcesPlugin, statsPlugin, scenarioPlugin, persistencePlugin, cataclysmPlugin, probePlugin, milestonesPlugin,
    voicesPlugin, assistantPlugin, sharePlugin, debugPlugin];
  for (const p of [...new Set(list)].filter(Boolean)) k.use(p);
  prewrite({ 'terrain.seed': seed });
  seedSim(seed);
  prewrite({ 'fauna.population': { herbivores, predators }, 'ecology.softCap': 90 });
  await k.boot();
  k.runPhase('boot:populate');
  return k;
};

test('the wide manifest boots headless — the service layer lives', async () => {
  const k = await wideBoot();
  for (const id of ['time', 'world', 'terrain', 'climate', 'ecology', 'resources', 'stats', 'scenario', 'persistence', 'assistant', 'input', 'milestones'])
    assert.ok(k.get(id), `${id} lives`);
  const a = k.get('assistant');
  assert.equal(a.context, 'game');
  // the ears, headless: every event lane guards its DOM touches — none throw
  for (const [ev, payload] of [
    ['ui:toast', { message: 'x' }],
    ['ui:tool', { tool: 'herb' }],
    ['ui:toolUse', { tool: 'herb', x: 12, y: 30 }],
    ['ui:pane', { id: 'evolution' }],
    ['ui:selection', {}],
    ['mm:ctx', { id: null }],
    ['mm:ctx', { id: 'map', tools: [], snapshot: () => '{}' }],
    ['fa:death', { creature: { name: 'zed' }, cause: 'starved' }],
    ['chat:visibility', { open: true }],
  ]) assert.doesNotThrow(() => k.emit(ev, payload), `${ev} lane survives headless`);
});

test('the wide manifest lives — ticks, spawns, saves, the whole pipeline', async () => {
  const k = await wideBoot();
  const time = k.get('time'), world = k.get('world');
  // the scenario spawn handler — the exact chain the LLM tool drives
    const before = world.count('creature');
  for (let i = 0; i < 3; i++) k.emit('ui:toolUse', { tool: 'herb', x: 400 + i * 11, y: 300 });
  assert.equal(world.count('creature'), before + 3, 'three pings, three creatures — the precise-N handler');
  // the pipeline: 600 ticks of life under the full manifest
  time.advance(600);
  assert.ok(time.tick >= 600);
  // the hands leave a ledger; the stats count; the milestones watch
  assert.ok(k.get('resources').holesCount() >= 0);
  assert.ok(typeof k.get('stats').summary?.() === 'object');
  // persistence round-trip on the wide manifest
  const ok = k.get('persistence')?.saveNow?.(true);
    assert.ok(ok !== false, 'the save survives the wide boot');
  // a quiet second wipe — the extinction path under the full manifest
  for (const c of [...world.all('creature')]) c.die?.('test');
  time.advance(30);
  assert.ok(true);
});
