// src/main.js — composition root. Its ONLY job: declare the plugin manifest
// (the src *is* this list) and boot the kernel. Swap anything here and the
// src reshapes; that is the entire point. Even the boot chrome and the ?probe
// instrument are plugins now (the audit: the root reaches into nothing); the
// ?tiny/?seed handlers write saved prefs through settings.js, the key's owner.

import { Kernel } from './kernel.js';
import { seedSim } from './core/util.js';
import { prewrite } from './plugins/settings.js';
import { RUN_KEY } from './plugins/persistence.js';

// the boot overlay's rows — FIRST in the manifest: its listeners must predate
// every other plugin:loaded, the list stays complete (own row included)
import { bootChromePlugin } from './plugins/boot-chrome.js';

// subsystems
import { settingsPlugin } from './plugins/settings.js';
import { timePlugin } from './plugins/time.js';
import { climatePlugin } from './plugins/climate.js';
import { worldPlugin } from './plugins/world.js';
import { mindsPlugin } from './plugins/minds.js';

// life
import { floraPlugin } from './plugins/flora.js';
import { creaturePlugin } from './plugins/creature.js';
import { ecologyPlugin } from './plugins/ecology.js';
import { resourcesPlugin } from './plugins/resources.js';

// minds (all pluggable — pick your favorites)
import { neuralMind } from './plugins/mind.neural.js';
import { instinctMind } from './plugins/mind.instinct.js';
import { randomMind } from './plugins/mind.random.js';
import { humanMind } from './plugins/mind.human.js';
import { llmMind } from './plugins/mind.llm.js';
import { jevMind } from './plugins/mind.jev.js';

// presentation & interaction
import { inputPlugin } from './plugins/input.js';
import { renderPlugin } from './plugins/render.js';
import { renderIsoPlugin } from './plugins/render-iso.js';
import { uiPlugin } from './plugins/ui.js';
import { inspectorPlugin } from './plugins/inspector.js';
import { chartsPlugin } from './plugins/charts.js';
import { statsPlugin } from './plugins/stats.js';
import { cataclysmPlugin } from './plugins/cataclysm.js'; // r56: nuke + black hole
import { debugBridge } from './plugins/debug.js';
import { scenarioPlugin } from './plugins/scenario.js';
import { sharePlugin } from './plugins/share.js';
import { sanctuaryPlugin } from './plugins/sanctuary.js';
import { persistencePlugin } from './plugins/persistence.js';
import { terrainPlugin } from './plugins/terrain.js';
import { audioPlugin } from './plugins/audio.js';

// world shape & ecology defaults — a plugin like everything else
import { defaultsPlugin } from './plugins/defaults.js';
// the hands: items, walls, holes, canals
// voices: the sound field
import { voicesPlugin } from './plugins/voices.js';
// dev: the ?probe=SECONDS instrument — a subscriber, not a kernel patch
import { probePlugin } from './plugins/probe.js';
// r35: the front door (menu + creature creator/menagerie), the trophy shelf
import { mainMenuPlugin } from './plugins/mainmenu.js';
import { milestonesPlugin } from './plugins/milestones.js';
// r36 the buddy + its console — the creature-aide and the llm chat
import { assistantPlugin } from './plugins/assistant.js';
import { chatPlugin } from './plugins/chat.js';

export const MANIFEST = [
  // the boot rows — before everyone, hearing everyone
  bootChromePlugin,
  // foundation
  settingsPlugin,
  defaultsPlugin,
  timePlugin,
  worldPlugin,
  mindsPlugin,
  climatePlugin, // the year — before life; flora and bodies read it (r8)
  // life
  floraPlugin,
  creaturePlugin,
  ecologyPlugin,
  resourcesPlugin, // the hands, re-instated (r8c) — husbandry is learnable again
  // minds
  neuralMind,
  instinctMind,
  randomMind,
  humanMind,
  llmMind,
  jevMind,
  // the stage under everything — before any body that samples it
  terrainPlugin,
  // hands & voice — after the bodies they serve
  voicesPlugin,
  // body & soul of the UX
  inputPlugin,
  renderPlugin,
  renderIsoPlugin, // the ?iso=1 experimental eye — paints above the classic
  statsPlugin,
  cataclysmPlugin, // r56: nuke + black hole — before its dependents (scenario)
  debugBridge, // the dbg.mjs relay — live-state over plain HTTP (src/debug/query.js)
  uiPlugin,
  inspectorPlugin,
  chartsPlugin,
  scenarioPlugin,
  sharePlugin,
  sanctuaryPlugin,
  persistencePlugin,
  audioPlugin,
  // dev: fps/phase histogram — silent unless ?probe=SECONDS
  // r35: the front door (menu + menagerie) and the trophy shelf
  mainMenuPlugin,
  milestonesPlugin,
  assistantPlugin, // the buddy — before its console (chat requires it)
  chatPlugin,
  probePlugin,
];
window.__BOOT_TOTAL = MANIFEST.length; // r115 the splash meter's denominator — the manifest itself (boot-chrome reads)

async function boot() {
  const kernel = new Kernel({ ledgerSize: 600 });
  window.brrrains = kernel; // debugging doorway; the app never uses it

  // ?tiny — unbiased experiment mode (r7g): no save restore, small genesis,
  // tight softCap. Debug sessions and A/B probes never fight a boom.
  const params = new URLSearchParams(location.search);
  if (params.has('tiny')) {
    localStorage.removeItem(RUN_KEY);
    prewrite({ 'fauna.population': { herbivores: 14, predators: 4 }, 'ecology.softCap': 60 }, true);
  }

  // ?seed=N — reproduce a world (r9): pins terrain.seed; ?seed=rand rolls one.
  // Written pre-boot through the settings owner, like any saved preference.
  const seedParam = params.get('seed');
  if (seedParam) {
    const n = Number(seedParam);
    const seed = Number.isFinite(n) && n > 0 ? Math.min(999999, n | 0) : (Math.random() * 1e6) | 0;
    seedSim(seed); // r10ac: the structural lottery follows the world seed
    prewrite({ 'terrain.seed': seed });
  }

  for (const p of MANIFEST) kernel.use(p);

  await kernel.boot();
  // r37 the front door owns genesis: the clock does NOT run and no population
  // spawns until the user starts/loads a game — the menu backdrop is
  // terrain-only (the renderer frames regardless; the sim phases wait for
  // time.resume). ?nomenu (probes/tests) keeps the old straight-in boot.
  if (params.has('nomenu')) {
    kernel.runPhase('boot:populate');
  } else {
    kernel.get('time')?.pause?.();
  }
  kernel.log('info', `world ${params.has('nomenu') ? 'alive' : 'staged'} — ${kernel.listPlugins().filter((p) => p.status === 'live').length} plugins`, 'boot');
}

boot().catch((err) => {
  console.error(err);
  const el = document.getElementById('boot');
  if (el) el.innerHTML = `<h1>boot failed</h1><pre>${err.stack ?? err}</pre>`;
});
