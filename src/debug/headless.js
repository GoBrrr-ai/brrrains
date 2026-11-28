// src/debug/headless.js — the sim, no browser.
//
// Boots the same plugin graph the browser game runs (the DOM-free core of
// src/main.js's MANIFEST) inside node. This is NOT a second brain: identical
// plugins, identical kernel, identical settings path — the localStorage shim
// exists so `?seed=N` / `?tiny` overrides flow through settings exactly as
// main.js does them, pre-boot.
//
// Consumers: dbg.mjs sim mode; tests/debug/*.test.js.

import { Kernel } from '../kernel.js';
import { seedSim } from '../core/util.js';
import { prewrite } from '../plugins/settings.js'; // the key's owner writes (audit)

/** node has no localStorage; settings/climate plugins guard but read it. */
function shimStorage() {
  if (globalThis.localStorage?.getItem) return;
  const m = new Map();
  globalThis.localStorage = {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

/** Boot the DOM-free ecosystem. opts: {seed, herbivores, predators, softCap,
 *  tiny, settings:{id:value}} — `settings` merges last (experiment arms). */
export async function bootHeadless({ seed = 0, herbivores = 0, predators = 0, softCap = 0, tiny = false, settings: arms = null } = {}) {
  shimStorage();
  const over = {};
  if (tiny) Object.assign(over, { 'fauna.population': { herbivores: 14, predators: 4 }, 'ecology.softCap': 60 });
    if (herbivores || predators) {
    over['fauna.population'] = {
      ...(over['fauna.population'] ?? {}),
      ...(herbivores ? { herbivores } : {}), ...(predators ? { predators } : {}),
    };
  }
  if (softCap) over['ecology.softCap'] = softCap;
  if (arms) Object.assign(over, arms); // experiment dials — after everything
  if (seed > 0) { over['terrain.seed'] = Math.min(999999, seed | 0); seedSim(over['terrain.seed']); } // r10ac: structural lottery follows
  if (Object.keys(over).length) prewrite(over); // the owner writes its own key (audit)

    const { settingsPlugin } = await import('../plugins/settings.js');
  const { defaultsPlugin } = await import('../plugins/defaults.js');
  const { timePlugin } = await import('../plugins/time.js');
  const { worldPlugin } = await import('../plugins/world.js');
  const { mindsPlugin } = await import('../plugins/minds.js');
  const { climatePlugin } = await import('../plugins/climate.js');
  const { floraPlugin } = await import('../plugins/flora.js');
  const { creaturePlugin } = await import('../plugins/creature.js');
  const { ecologyPlugin } = await import('../plugins/ecology.js');
  const { resourcesPlugin } = await import('../plugins/resources.js'); // r11h: the env-audit -- the hands were never mounted headless; every res:* event was impossible
  const { voicesPlugin } = await import('../plugins/voices.js'); // r11h: the call field -- the hear obs read zeros without it
  const { terrainPlugin } = await import('../plugins/terrain.js');
  const { neuralMind } = await import('../plugins/mind.neural.js');
  const { instinctMind } = await import('../plugins/mind.instinct.js');

  const k = new Kernel({ ledgerSize: 1200 });
  for (const p of [settingsPlugin, defaultsPlugin, timePlugin, worldPlugin, climatePlugin, terrainPlugin, mindsPlugin, floraPlugin, creaturePlugin, ecologyPlugin, resourcesPlugin, neuralMind, instinctMind, voicesPlugin]) k.use(p); // r11h: +resources/+voices -- the game's sim-bearing set, the env audit
  await k.boot();
  k.runPhase('boot:populate');
  return k;
}
