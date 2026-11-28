// src/plugins/mind.neural.js — the evolved brain. A tiny recurrent MLP whose
// architecture (hidden sizes) is itself genetic. Every think() snapshot feeds
// the live neuron view. Energy accounting includes the brain's complexity, so
// evolution trades intelligence against metabolism — the central tension.

import { createBrain, think, mutate, crossover, plasticityTick, curiosityTick, N_OBS } from '../core/neural.js';
import { hiddenStack } from '../core/genome.js';
import { makeRng } from '../core/util.js';

/** The out→action map, shared with the sim worker (r5) — keep thresholds in
 * lockstep with the doc'd contract: one mind, one interpretation.
 *
 * r9 one-act discipline: a firing CROWD of acts (measured live: a starving
 * herbivore emitting attack .82 / mate .73 / eat .55 / beg .94 at once) is
 * energy noise and decision mush. ONE body act executes per tick — the
 * strongest conviction among those past threshold; locomotion (turn/thrust)
 * and the mood channel always ride. Same rule for the social pair: the
 * louder of share/beg, never both. Single source: main path AND worker
 * import this, so the discipline is contract-exact on both sides. */
const HANDS = [['grab', 8], ['drop', 9], ['dig', 10]]; // r11-final CR I1: hoisted -- was rebuilt per think
let HAND_RIDE = false; // r11e: the hand ride -- set from the mind boot (main-side only; no worker runtime exists, r133-cr L3)
const ACT_SPECS = [ // [key, out index, fire threshold]
  ['eat', 2, 0.42], ['attack', 3, 0.5], ['mate', 4, 0.55],
  ['grab', 8, 0.5], ['drop', 9, 0.5], ['dig', 10, 0.5],
  ['call', 11, 0.5], ['sleep', 12, 0.5],
];
export const neuralAct = (out) => {
  const act = {
    turn: out[0] * 2 - 1,
    thrust: out[1],
    mood: out[5] * 2 - 1,      // the social channel — see me, feel me
    share: 0, beg: 0,
  };
  let best = null, bestV = -1;
  for (const [k, i, th] of ACT_SPECS) {
    const fire = out[i] > th;
    act[k] = k === 'eat' || k === 'attack' || k === 'mate' ? false : 0;
    if (fire && out[i] > bestV) { bestV = out[i]; best = k; }
  }
  if (best) { // the winner keeps its raw value; the rest silence
    const [, i] = ACT_SPECS.find(([k]) => k === best);
    act[best] = best === 'attack' || best === 'mate' ? true : out[i];
  }
  // r10k: grazing-while-walking — eat is a MOUTH act, not motor; it rides
  // alongside the one-act winner. The contest starved eat to ~1 intent per
  // creature per 300 ticks (measured): no food -> no dE -> no Hebb on the
  // eat row -> still rarer. The r9 crowd-noise was MOTOR acts; a bite + a
  // step is just grazing. Threshold unchanged (0.42).
  act.eat = out[2] > 0.42;
  // r11e: the HAND ride -- the r10k mouth precedent, the hands economy needs
  // firings to have a selection gradient (the r11d zero-census: 0 digs in
  // 29M creature-ticks -- the argmax contest never hands the body to a paw).
  // ONE hand act, the strongest past threshold; the crowd stays capped.
  if (HAND_RIDE) {
    let hk = null, hv = -1;
    for (const [k, i] of HANDS) if (out[i] > 0.42 && out[i] > hv) { hv = out[i]; hk = k; }
    if (hk && !(act[hk] > 0.5)) act[hk] = true; // r11g: the mask's 0.5 dead zone (actToBits) ate .42-.5 convictions -- the ride passes bools
  }
  // one social act: the louder of share/beg
  let soc = null, socV = -1;
  if (out[6] > 0.45 && out[6] > socV) { socV = out[6]; soc = 'share'; }
  if (out[7] > 0.45 && out[7] > socV) soc = 'beg';
  if (soc) act[soc] = out[soc === 'share' ? 6 : 7];
  return act;
};

export const neuralMind = {
  id: 'mind.neural',
  version: '1.0.0',
  requires: ['minds', 'settings'],
  setup(ctx) {
    const S = ctx.deps.settings;
    HAND_RIDE = !!S.get('neural.handRide'); // r11e: the boot-time knob
    const rng = makeRng(0x5EED);

    ctx.addMind({
      id: 'neural',
      label: 'Evolved neural net',
      icon: '🧠',
      plugin: 'mind.neural',
      create(creature) {
        // brain architect (r10b): the h stack from the hidden1..5 genes via
        // hiddenStack() — contiguous zeros collapse, DEPTH BREEDS. The designer
        // overrides (creatures tab) shape EVERY newborn when enabled.
        const d = S.get('brain.design');
        const h = d
          ? (() => {
              const out = [];
              for (let k = 1; k <= 5; k++) {
                const w = Math.round(S.get(`brain.h${k}`) ?? 0);
                if (!w) break;
                out.push(w);
              }
              return out.length ? out : [10];
            })()
          : hiddenStack(creature.genes);
        const mem = d ? Math.round(S.get('brain.mem') ?? 2) : creature.pheno.mem ?? 2;
        const herit = S.get('brain.rowEtaHeritable') ?? true; // r10cg: the tier-2 capacity dial
        const brain = createBrain({
          h, obs: N_OBS, mem,
          rowEtaGain: herit ? creature.pheno.rowEtaGain ?? 1 : 1,
          rowEtaTilt: herit ? creature.pheno.rowEtaTilt ?? 0 : 0,
        }, rng);
        brain._memAttn = +(S.get('brain.memAttn') ?? 0); // r11h: the attentive-memory blend, per-brain at mount
        const org = creature;
        const mind = {
          brain,
          // reward valve for the event system (r6j): care/share/birth/farming
          // pings land here; consumed by the next plasticity tick, then reset
          reward(v) { brain._racc = Math.max(-5, Math.min(5, (brain._racc ?? 0) + v)); },
          decide(obs) {
            const out = think(brain, obs); // [turn,thrust,eat,attack,mate,mood,share,beg,grab,drop,dig,call,sleep]
            // lifetime plasticity (r6g): main-path mirror of the worker's rule —
            // fires on the brain that actually drove the act
            plasticityTick(brain, S.get('neural.plasticity') ?? 0, org.energy, S.get('brain.hebbDepth') ?? 1, S.get('brain.hebbTilt') ?? 0, S.get('brain.hebbRest') ?? 1);
            // the intrinsic module (exp/curiosity): novelty → the same reward
            // valve, paid for in energy — never a free lunch (the falsifier's
            // no-lottery clause). 0 off | 1 count | 2 rnd.
            const cm = S.get('neural.curiosity') ?? 0;
            if (cm) {
              const bonus = curiosityTick(brain, obs, cm);
              if (bonus > 0) { mind.reward(bonus); org.energy = Math.max(0.1, org.energy - 0.0002); }
            }
            return neuralAct(out);
          },
        };
        return mind;
      },
    });

    // expose neural-specific settings
    ctx.addSetting({ id: 'neural.curiosity', label: 'Intrinsic curiosity (exp): 0 off · 1 count-novelty · 2 rnd-progress', type: 'range', min: 0, max: 2, step: 1, default: 0, tab: 'evolution' });
    ctx.addSetting({ id: 'neural.handRide', label: 'Hand ride -- a paw acts alongside the contest winner (the hands: dig, grab, drop)', type: 'bool', default: true, tab: 'evolution' }); // r11e; r133 default ON -- the user decree: the hands are the game's theater, the argmax contest alone never fires them (the r11d zero-census) -- stored settings keep their own value
    ctx.addSetting({ id: 'neural.punish', label: 'Punishment -- the negative reward suite (starve-edge, failed hand) scaling', type: 'range', min: 0, max: 1, step: 0.05, default: 0, tab: 'evolution' }); // r11f: the avoidance half; the damage ping (-.5 r6j) predates and stays unscaled
    HAND_RIDE = !!S.get('neural.handRide'); // r11e: re-read post-decl -- the early read met undeclared keys (the boot-order lesson)
    ctx.on?.('settings:changed', (e) => { if (e?.id === 'neural.handRide') HAND_RIDE = !!S.get('neural.handRide'); }); // r11-final CR I4: the toggle was boot-frozen -- silent no-op mid-run
    ctx.addSetting({ id: 'neural.mutationRate', label: 'Brain mutation rate (per weight)', type: 'range', min: 0, max: 1, step: 0.01, default: 0.12, tab: 'evolution' });
    ctx.addSetting({ id: 'neural.mutationSigma', label: 'Brain mutation σ (×layer RMS)', type: 'range', min: 0.005, max: 0.6, step: 0.005, default: 0.1, tab: 'evolution' });
    // lifetime plasticity (r6g): reward-gated Hebbian gain — 0 disables
    ctx.addSetting({ id: 'neural.plasticity', label: 'Lifetime plasticity η (reward-gated Hebbian)', type: 'range', min: 0, max: 0.2, step: 0.005, default: 0.03, tab: 'evolution' });

    // Heredity note: brains inherit via creature.inheritBrain() at birth
    // (row-blend + mutation, mem state from the mother). The old eco:birth
    // rewrite double-crossed/double-mutated — deleted (CR P1). The ancient
    // retarget()/crossover tooling went with it (unreferenced; the delta-CR
    // N3 class) — git history keeps it if a tool ever wants it back.

    ctx.log('info', 'neural minds: evolution is the optimizer', 'mind.neural');
  },
};
