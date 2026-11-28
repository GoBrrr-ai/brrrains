// eco probe — the oracle's boot, instrumented. NOT a test: run directly.
import { settingsPlugin } from '../../src/plugins/settings.js';
import { defaultsPlugin } from '../../src/plugins/defaults.js';
import { timePlugin } from '../../src/plugins/time.js';
import { worldPlugin } from '../../src/plugins/world.js';
import { mindsPlugin } from '../../src/plugins/minds.js';
import { floraPlugin } from '../../src/plugins/flora.js';
import { creaturePlugin } from '../../src/plugins/creature.js';
import { ecologyPlugin } from '../../src/plugins/ecology.js';
import { terrainPlugin } from '../../src/plugins/terrain.js';
import { neuralMind } from '../../src/plugins/mind.neural.js';
import { instinctMind } from '../../src/plugins/mind.instinct.js';
import { Kernel } from '../../src/kernel.js';
import { DIET_HERBIVORE } from '../../src/core/genome.js';

const k = new Kernel();
for (const p of [settingsPlugin, defaultsPlugin, timePlugin, worldPlugin, terrainPlugin, mindsPlugin, floraPlugin, creaturePlugin, ecologyPlugin, neuralMind, instinctMind]) k.use(p);
await k.boot();
k.runPhase('boot:populate');
const time = k.get('time'), world = k.get('world'), S = k.get('settings');
S.set('eco.immigration', true);
const yr = k.get('climate')?.yearTicks ?? 10800;
const horizon = Math.round(1.5 * yr);
const rows = ['tick phase herb carn fruit berries canopy pop'];
const cens = () => {
  const cs = [...world.all('creature')];
  const items = [...world.all('item')];
  let canopy = 0; for (const t of world.all('tree')) canopy += t.fruit ?? 0;
  rows.push([
    time.tick, (time.tick % yr / yr).toFixed(2),
    cs.filter((c) => c.pheno.diet < DIET_HERBIVORE).length,
    cs.filter((c) => c.pheno.diet >= DIET_HERBIVORE).length,
    items.filter((i) => i.type === 'fruit').length,
    items.filter((i) => i.type === 'berry').length,
    canopy, cs.length,
  ].join(' '));
};
cens();
for (let w = 200; w <= horizon; w += 200) { time.advance(w - time.tick); cens(); }
console.log(rows.join('\n'));
