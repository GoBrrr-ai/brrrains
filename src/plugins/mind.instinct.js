import { simRandom, clamp1 } from '../core/util.js'; // CR M4
// src/plugins/mind.instinct.js — a hand-written competent policy: the control
// group. Drop evolved creatures against it and watch selection happen. It also
// serves as the graceful fallback whenever a fancier mind fails. Reads ONLY the
// sensory vector — exactly like the neural minds, so the comparison is fair.

// r10h/s3: the retinotopic patch — 9 cells [bear 0..2][ring 0..2]. stage-3
// narrowed the channels: gFar lone at 7+b (far ring), food 10+b*3+r, body
// 19+b*3+r. Bearing centers mirror creature.js PATCH_A (body-frame, const).
const PATCH_A = [-0.93, 0, 0.93];
const cellF = (b, r) => 10 + b * 3 + r;
const cellB = (b, r) => 19 + b * 3 + r;
const TOUCH_FOOD = 30, TOUCH_BODY = 31; // r10di s3 reindex (was 36/37, r10e 24/25)

export const instinctMind = {
  id: 'mind.instinct',
  version: '2.0.0',
  requires: ['minds'],
  setup(ctx) {
    ctx.addMind({
      id: 'instinct',
      label: 'Instinct (hand-written)',
      icon: '🧭',
      plugin: 'mind.instinct',
      create(creature) {
        let wander = simRandom() * 2 - 1;
        return {
          decide(obs, c) {
            const P = c.pheno;
            const hungry = c.energy < c.maxEnergy * 0.85;

            // nearest food / foe / kin CELL: scan the 3x3 patch, nearest-ring wins.
            // body codes: kin +1, tree +0.3, corpse -0.5, foe -1 — >0.5 is kin,
            // <-0.2 is meat-or-menace; food is anything the f channel lit.
            let foodB = -1, foodRing = 9, foeB = -1, foeRing = 9, kinB = -1, kinRing = 9;
            for (let b = 0; b < 3; b++) for (let r = 0; r < 3; r++) {
              const f = obs[cellF(b, r)], body = obs[cellB(b, r)];
              if (f > -0.2 && r < foodRing) { foodRing = r; foodB = b; }
              if (body < -0.2 && r < foeRing) { foeRing = r; foeB = b; }
              else if (body > 0.5 && r < kinRing) { kinRing = r; kinB = b; }
            }
            const foeClose = foeB >= 0 && foeRing === 0; // inside the nearest third
            const touchBody = obs[TOUCH_BODY] === 1;

            let turn, thrust;
            if (hungry && foodB >= 0 && obs[TOUCH_FOOD] !== 1) {
              turn = clamp1(PATCH_A[foodB] * 2.2); thrust = 0.9; // graze-seek
            } else if (P.diet > 0.45 && foeClose && c.energy > c.maxEnergy * 0.35 && P.aggression > 0.35) {
              turn = clamp1(PATCH_A[foeB] * 2.2); thrust = 0.85; // hunt
            } else if (foeClose && P.aggression < 0.45) {
              turn = -clamp1(PATCH_A[foeB] * 2.2); thrust = 0.95; // flee — mirror the bearing
            } else if (kinB >= 0 && c.mateCool <= 0 && c.energy > c.maxEnergy * 0.6) {
              turn = clamp1(PATCH_A[kinB] * 2); thrust = 0.7; // court
            } else {
              if (simRandom() < 0.03) wander = simRandom() * 2 - 1;
              turn = wander * 0.5; thrust = hungry ? 0.14 : 0.04; // idle ≈ free (LIFE-2 #25)
            }

            return {
              turn, thrust,
              eat: hungry && (obs[TOUCH_FOOD] === 1 || (foodB < 0 && simRandom() < 0.2)),
              attack: !!(foeClose && touchBody && P.aggression > 0.3 && c.attackCool <= 0),
              mate: !!(kinB >= 0 && touchBody && c.mateCool <= 0 && c.energy > c.maxEnergy * 0.62), // r10m: kinR died in the r10e remap — EVERY decide threw, the control group was a vegetable
              mood: 0, share: 0, beg: c.age < 900 && c.energy < c.maxEnergy * 0.5 ? 0.8 : 0, // juveniles beg — the honest default
              // hands & voice & bed: competent defaults, beatable by evolution
              grab: !c.carry && obs[TOUCH_FOOD] === 1 && simRandom() < 0.3, // sometimes hands, sometimes mouth
              drop: !!c.carry && simRandom() < 0.02, // occasional planting/dropping — gardens start as accidents
              dig: simRandom() < 0.006,
              call: !!(foeClose && simRandom() < 0.1) || (c.mateCool <= 0 && simRandom() < 0.01),
              sleep: obs[6] < -0.35 && c.energy > c.maxEnergy * 0.5 && thrust < 0.1, // bed down at night, fed
            };
          },
          dispose() { /* stateless enough */ },
        };
      },
    });
    ctx.log('info', 'instinct minds online', 'mind.instinct');
  },
};
