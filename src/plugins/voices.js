// src/plugins/voices.js — the sound field. Creatures call (amplitude IS the
// message — PAM, per r2-biology §3: evolved repertoires converge to amplitude
// codes before anything fancier); the field attenuates ~1/(1+(d/d0)^2), the
// hearer's `loud` gene is the sender's power budget. Calls live 6 ticks —
// long enough to hear, short enough to stay honest about here-and-now.
//
// r2b: the pool is a ring buffer (no shift-churn at herd scale) and hear
// stride-samples it — at 5k creatures the exhaustive scan was 20% of ALL
// cpu (profiled); the ambient channel tolerates a sampled loudest.

import { TAU, angleWrap } from '../core/util.js';

const LIFE = 6;
const POOL = 1024;   // ring size — ~3 dense call-ticks
const SCAN_MAX = 48; // hear examines at most this many voices (stride-sampled)

export const voicesPlugin = {
  id: 'voices',
  version: '1.1.0',
  requires: ['world'],
  setup(ctx) {
    const world = ctx.deps.world;
    // SoA ring: parallel arrays, head index, no per-call objects
    const SA = (c, n) => new c(n); // r10j: plain — no cross-thread reader remains
    // SoA ring: parallel arrays, head index, no per-call objects. SAB mirrors
    // let the sim worker run `hear` with zero copies (r5).
    const sx = SA(Float64Array, POOL), sy = SA(Float64Array, POOL);
    const sa = SA(Float64Array, POOL), st = SA(Int32Array, POOL);
    const sof = new Array(POOL), sby = new Array(POOL);
    let head = 0, count = 0;

    const api = {
      /** emit already-costed by caller; here: physics + bookkeeping */
      call(creature, amp = 0.5) {
        const i = head;
        sx[i] = creature.x; sy[i] = creature.y; sa[i] = amp;
        st[i] = ctx.kernel.get('time')?.tick ?? 0;
        sof[i] = creature.species?.id ?? null; sby[i] = creature.id;
        head = (head + 1) % POOL;
        if (count < POOL) count++;
        ctx.emit('voice:call', { x: creature.x, y: creature.y, amp, by: creature.id });
      },
      /** the loudest voice in earshot: amp + bearing (sin/cos, relative).
       * Stride-sampled when the ring holds more than SCAN_MAX voices —
        * an ambient channel, not a search index. */
      hear(c) {
        const R = 12 * c.pheno.size + 40; // ~10-20 body-lengths + a floor
        const d0 = 2.5 * c.pheno.size;   // reference distance — near calls dominate
        const now = ctx.kernel.get('time')?.tick ?? 0;
        const R2 = R * R, d02 = d0 * d0;
        let bestAmp = 0, bestSin = 0, bestCos = 0, bestOf = null, found = false;
        const stride = count > SCAN_MAX ? (count / SCAN_MAX) | 0 : 1;
        const cx = c.x, cy = c.y, ch = c.heading, cid = c.id;
        for (let k = 0; k < count; k += stride) {
          const i = (head - 1 - k + 2 * POOL) % POOL; // newest first, int math
          const age = now - st[i];
          if (age > LIFE) break; // ring is time-ordered per voice age bands
          if (sby[i] === cid) continue;
          const dx = sx[i] - cx, dy = sy[i] - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 > R2) continue;
          const pow = (sa[i] * (age === 0 ? 1 : 1 - age / (LIFE + 2))) / (1 + d2 / d02);
          if (pow > bestAmp) {
            bestAmp = pow;
            const rel = angleWrap(Math.atan2(dy, dx) - ch);
            bestSin = Math.sin(rel); bestCos = Math.cos(rel); bestOf = sof[i];
            found = true;
          }
        }
        return found ? { amp: Math.min(1, bestAmp * 2), sin: bestSin, cos: bestCos, of: bestOf } : null;
      },
      get active() { return count; },
    };


    ctx.provide(api);
    ctx.log('info', 'voices — the air carries news now (ring, sampled)', 'voices');
  },
};
