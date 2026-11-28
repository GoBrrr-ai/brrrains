// src/plugins/scenario.js — god tools & scenario shapers. Registers toolbar
// commands; handles the click-tools ('ui:toolUse'). Nothing here runs the sim —
// it only perturbs it, which is the most fun kind of power.

import {randomGenome, N_GENES} from '../core/genome.js';
import {simRandom, wrap} from '../core/util.js'; // r10dr: the founders, seeded — util, not genome (the merge fixup)
import { championScore } from '../core/fitness.js'; // the 👱 ruler — stated once (audit)

export const scenarioPlugin = {
  id: 'scenario',
  version: '1.0.0',
  requires: ['input', 'world', 'flora', 'creature', 'time', 'ecology', 'cataclysm'],
  setup(ctx) {
    const input = ctx.deps.input;
    const world = ctx.deps.world;
    const flora = ctx.deps.flora;
    const creature = ctx.deps.creature;
    const time = ctx.deps.time;
    const ecology = ctx.deps.ecology;

    // -- click tools ---------------------------------------------------------
    ctx.addCommand({ id: 'tool.inspect', label: 'look', icon: '🖱️', tool: 'inspect', tip: 'select creatures (default)' });
    ctx.addCommand({ id: 'tool.food', label: 'seed', icon: '🌿', tool: 'food', tip: 'drag to plant food' });
    ctx.addCommand({ id: 'tool.herb', label: 'herbivore', icon: '🐾', tool: 'herb', tip: 'spawn a random herbivore' });
    ctx.addCommand({ id: 'tool.pred', label: 'predator', icon: '🦈', tool: 'pred', tip: 'spawn a carnivore' });
    ctx.addCommand({ id: 'tool.instinct', label: 'drone', icon: '🧭', tool: 'instinct', tip: 'spawn instinct-driven drone' });
    ctx.addCommand({ id: 'tool.llm', label: 'llm', icon: '🛰️', tool: 'llm', tip: 'spawn an LLM-powered soul' });
    ctx.addCommand({ id: 'tool.jev', label: 'jev', icon: '⚖️', tool: 'jev', tip: 'spawn a decision-model soul (JEV)' });
    ctx.addCommand({ id: 'tool.bolt', label: 'smite', icon: '⚡', tool: 'bolt', tip: 'strike the nearest creature' });
    ctx.addCommand({ id: 'tool.meteor', label: 'meteor', icon: '☄️', tool: 'meteor', tip: 'fireball from the sky — the impact throws the world (r60)' });
    ctx.addCommand({ id: 'tool.nuke', label: 'nuke', icon: '💥', tool: 'nuke', tip: 'armed 10s — shockwave, mushroom, crater (r56)' });
    ctx.addCommand({ id: 'tool.hole', label: 'black hole', icon: '🕳️', tool: 'hole', tip: 'a growing singularity — it consumes (r56)' });

    /** the ghost's vector → the spawn's, when the arm rolled one (r102). */
    const ghostGenes = () => {
      const g = input.mouse?.toolData?.genes;
      return Array.isArray(g) && g.length === N_GENES ? Float32Array.from(g) : undefined;
    };
    ctx.on('ui:tool', ({ tool }) => {
      // r102 the seed-honest ghost: the spawner's genes roll AT ARM — the
      // ghost renders the vector the click will place; the toolData channel
      // (the custom-spawn's own) carries it. every arm a fresh fate.
      const bias = GHOST_BIAS[tool]?.();
      if (!bias) return;
      input.mouse.toolData = { genes: [...randomGenome(simRandom, bias)], ghostRoll: true };
    });
    ctx.on('ui:toolUse', ({ tool, x, y }) => {
      switch (tool) {
        case 'food': {
          for (let i = 0; i < 3; i++) flora.seedAt(x + rnd(-14, 14), y + rnd(-14, 14), 8 + simRandom() * 10);
          break;
        }
        case 'herb': placed(spawnNear(x, y, GHOST_BIAS.herb(), ghostGenes()), 'herbivore'); break;
        case 'pred': placed(spawnNear(x, y, GHOST_BIAS.pred(), ghostGenes()), 'predator'); break;
        case 'instinct': placed(creature.spawn({ x, y, mindId: 'instinct', genes: ghostGenes() }), 'the instinct'); break;
        case 'llm': placed(creature.spawn({ x, y, mindId: 'llm', genes: ghostGenes() }), 'the llm'); break;
        case 'jev': placed(creature.spawn({ x, y, mindId: 'jev', genes: ghostGenes() }), 'the jev'); break;
        case 'custom': {
          // r35 the menagerie spawn: the tool carries a saved genome —
          // genes through the front door, phenotype/species/brain derive
          const rec = input.mouse?.toolData;
          // r62 the length law dies: records carry N_GENES (37) since the brain
          // genes landed — the === 30 relic deafened EVERY click-spawn, the
          // creator's journey ended in silence (cr2 P1-1). legacy 30 pads
          // exactly like mainmenu.importJson; over-length refuses.
          const g = rec?.genes;
          if (Array.isArray(g) && g.length > 0 && g.length <= N_GENES) {
            const padded = new Float32Array(N_GENES); padded.set(g);
            placed(creature.spawn({ genes: padded, x, y, mindId: 'neural', via: 'created', name: rec.name ?? null }), rec.name ?? 'the created');
          }
          break;
        }
        case 'bolt': {
          const c = nearestCreature(x, y, 60);
          if (c) {
            ctx.emit('fx:bolt', { x: c.x, y: c.y });
            creature.death(c, 'smited');
          }
          break;
        }
        // r61: every doom tool asks first — the pause card, yes/no (the decree).
        // ask() self-guards the one-doom-at-a-time rule and toasts when busy.
        case 'nuke': ctx.deps.cataclysm?.ask('nuke', x, y); break;
        case 'hole': ctx.deps.cataclysm?.ask('hole', x, y); break;
        case 'meteor': ctx.deps.cataclysm?.ask('meteor', x, y); break;
      }
      // r127 the one-shot law: a placement tool retires after serving — the
      // cursor goes home to inspect (no accidental second doom, no herb-strewn
      // floor from a forgotten arm)
      const ONE_SHOT = ['food', 'herb', 'pred', 'instinct', 'llm', 'custom', 'bolt', 'nuke', 'hole', 'meteor'];
      if (ONE_SHOT.includes(tool)) {
        const inp = ctx.kernel.get('input');
        if (inp?.mouse?.tool && inp.mouse.tool !== 'inspect') inp.tool('inspect');
      }
    });

    const rnd = (a, b) => a + simRandom() * (b - a); // r10dr seeded
    // cr2 P2-6: every god-placement SPEAKS — what landed, and where it really
    // stands (spawn's own spiral may have walked it ashore; the clicked point
    // was never the promise). the truth rides the returned creature.
    const placed = (c, what) => { if (c) ctx.emit('ui:toast', { message: `📍 ${what} at (${c.x | 0}, ${c.y | 0})` }); };
    const spawnNear = (x, y, bias, preGenes = null) => {
      // r102 the seed-honest ghost: the pre-rolled vector (the arm's own, the
      // ghost's very genes) consumes when present — the N_GENES-length law
      // guards the channel (the r62 relic-shape lesson).
      const g = Array.isArray(preGenes) && preGenes.length === N_GENES
        ? Float32Array.from(preGenes)
        : randomGenome(simRandom, bias); // r10dr the founders, seeded
      return creature.spawn({ genes: g, x: wrap(x + rnd(-6, 6), world.width), y: wrap(y + rnd(-6, 6), world.height) });
    };
    // the per-spawner gene-bias, SINGLE-SOURCED — the arm-roll and the
    // click-bias call the same lambdas; the ghost's vector IS the click's
    // shape (r102).
    const GHOST_BIAS = {
      herb: () => ({}),
      pred: () => ({ diet: 0.6 + simRandom() * 0.4, aggression: 0.5 + simRandom() * 0.5 }),
      instinct: () => ({}),
      llm: () => ({}),
      jev: () => ({}),
    };
    const nearestCreature = (x, y, r) => {
      let best = null, bd = r * r;
      for (const c of world.all('creature')) {
        const d = (c.x - x) ** 2 + (c.y - y) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      return best;
    };

    // -- instant actions ------------------------------------------------------
    ctx.addCommand({
      id: 'act.plants', label: 'blooming', icon: '🌸', tip: 'seed 120 plants at random',
      run: () => {
        const n = flora.populate(120); // the truth, not the wish (cr2 P2-6)
        ctx.emit('ui:toast', { message: `🌸 a bloom — ${n} seed${n === 1 ? '' : 's'} take root` });
      }, // r10h gave the api its populate; r16 the toast (audit #9)
    });
    ctx.addCommand({
      id: 'act.plague', label: 'plague', icon: '🦠', tip: 'cull 30% of the weakest',
      run: () => {
        const all = [...world.all('creature')].sort((a, b) => a.energy / a.maxEnergy - b.energy / b.maxEnergy);
        const victims = all.slice(0, Math.floor(all.length * 0.3));
        for (const c of victims) creature.death(c, 'plague');
        ctx.emit('ui:toast', { message: `🦠 plague — ${victims.length} of the weakest culled` }); // r16
      },
    });
    ctx.addCommand({
      id: 'act.energize', label: 'energize', icon: '✨', tip: 'everyone +40 energy',
      run: () => {
        let n = 0;
        for (const c of world.all('creature')) { c.energy = Math.min(c.maxEnergy, c.energy + 40); n++; }
        ctx.emit('ui:toast', { message: `✨ energized — ${n} creatures +40` }); // r16
      },
    });
    // r10df the FOLLOW BOND: champion/random re-pick on death — the camera
    // never stares at a corpse. arm = the last pick's kind; a USER deselect
    // (null) releases it, a death re-fires it.
    let arm = null;
    const pickBest = () => {
      let best = null, score = -1;
      for (const c of world.all('creature')) {
        const s = championScore(c); // the 👱 ruler — core/fitness (audit)
        if (s > score) { score = s; best = c; }
      }
      if (best) {
        input.select(best);
        input.cam.follow = best.id;
        input.cam.zoom = Math.max(input.cam.zoom, 1.8);
      }
      return best;
    };
    const pickRandom = () => {
      const alive = [...world.all('creature')].filter((c) => !c.dead);
      if (!alive.length) return;
      const c = alive[(simRandom() * alive.length) | 0];
      input.select(c);
      input.cam.follow = c.id;
      input.cam.zoom = Math.max(input.cam.zoom, 1.8);
      return c;
    };
    ctx.every('frame', () => {
      if (!arm) return;
      const sel = input.selected;
      if (sel?.dead) (arm === 'best' ? pickBest : pickRandom)();
    });

    ctx.addCommand({
      id: 'act.follow-best', label: 'champion', icon: '👑', tip: 'select the fittest creature — re-picks when it dies',
      run: () => { arm = 'best'; pickBest(); },
    });

    ctx.addCommand({
      id: 'act.visit-random', label: 'random', icon: '🎲', tip: 'visit a random living creature — re-picks when it dies',
      run: () => { arm = 'random'; pickRandom(); },
    });

    ctx.log('info', 'scenario tools ready', 'scenario');
  },
};
