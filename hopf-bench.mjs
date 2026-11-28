// hopf-bench.mjs — r11h: the attentive-memory screen (lab-emergence §7), the
// r10dl arch-bench protocol: tiny 12kt, 6 seeds, 1rep screen grade. Arms:
//   PARITY (memAttn 0, bit-exact legacy) / A25 / A50
// The falsifier: parity == the Elman overwrite IS the attractor for this data.
// Run FROM THE WORKTREE: node hopf-bench.mjs

import { bootHeadless } from './src/debug/headless.js';
import { appendFileSync } from 'node:fs';

const SEEDS = [7, 42, 123, 55, 91, 202], TICKS = 12000, EVERY = 100;
const ARMS = { PARITY: {}, A25: { 'brain.memAttn': 0.25 }, A50: { 'brain.memAttn': 0.5 } };

const runCell = async (arm, seed) => {
  const k = await bootHeadless({ seed, tiny: true, settings: ARMS[arm] });
  const time = k.get('time'), world = k.get('world');
  let min = 1e9, auc = 0, n = 0;
  for (let t = EVERY; t <= TICKS; t += EVERY) {
    time.advance(EVERY);
    const pop = [...world.all('creature')].filter((x) => !x.dead).length;
    min = Math.min(min, pop); auc += pop; n++;
  }
  const cs = [...world.all('creature')].filter((x) => !x.dead);
  return {
    arm, seed, fin: cs.length, auc: +(auc / Math.max(1, n)).toFixed(1), min,
    meals: cs.reduce((a, x) => a + x.meals, 0),
    births: k.ledger.filter((e) => e.evt === 'eco:birth').length,
  };
};

console.log(`r11h mem-attn screen — tiny, ${TICKS}t, ${SEEDS.length} seeds x1rep`);
const rows = [];
for (const seed of SEEDS) for (const arm of Object.keys(ARMS)) {
  const r = await runCell(arm, seed);
  rows.push(r); console.log(JSON.stringify(r));
  appendFileSync(new URL('./hopf-bench.jsonl', import.meta.url), JSON.stringify(r) + '\n');
}
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const arm of ['A25', 'A50']) {
  console.log(`${arm} xPARITY: ` + ['fin', 'auc', 'min', 'meals'].map((key) => {
    const rs = SEEDS.map((s) => {
      const c = rows.find((r) => r.arm === 'PARITY' && r.seed === s), a = rows.find((r) => r.arm === arm && r.seed === s);
      return a[key] / Math.max(1e-9, c[key]);
    });
    return `${key} x${med(rs).toFixed(2)} [${rs.map((v) => v.toFixed(2)).join(' ')}]`;
  }).join('  '));
}
