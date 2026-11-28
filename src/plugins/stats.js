// src/plugins/stats.js — the memory of the run. Samples the world every
// time:sample into a bounded history; the evolution tab draws it. Also keeps
// per-species census handy and windowed birth/death rates.

export const statsPlugin = {
  id: 'stats',
  version: '1.0.0',
  requires: ['time', 'world', 'ecology'],
  setup(ctx) {
    const world = ctx.deps.world;
    const ecology = ctx.deps.ecology;
    const time = ctx.deps.time;

    const hist = [];          // {t, pop, plants, births, deaths, kills, avg:{...}, perSpecies:[[name,count]..]}
    const windowCounters = { births: 0, deaths: 0, kills: 0 };
    let lastPop = 0;

    ctx.on('eco:birth', () => windowCounters.births++);
    ctx.on('eco:death', () => windowCounters.deaths++);

    ctx.on('time:sample', () => {
      if (time.tick % 60 !== 0) return; // /2 cadence — the ema-worthy signal is unchanged (audit #8)
      let killSum = 0;
      const genes = { size: 0, speed: 0, diet: 0, aggression: 0, vision: 0, brain: 0 };
      const perSpecies = new Map();
      let n = 0;
      for (const c of world.all('creature')) {
        n++;
        killSum += c.kills;
        genes.size += c.pheno.size; genes.speed += c.pheno.speed; genes.diet += c.pheno.diet;
        genes.aggression += c.pheno.aggression; genes.vision += c.pheno.vision; genes.brain += c.brainComplexity;
        const key = c.species?.name ?? 'wildling';
        perSpecies.set(key, (perSpecies.get(key) ?? 0) + 1);
      }
      const div = Math.max(1, n);
      hist.push({
        t: time.tick,
        pop: n,
        plants: world.count('plant'),
        births: windowCounters.births,
        deaths: windowCounters.deaths,
        kills: killSum,
        dPop: n - lastPop,
        avg: {
          size: genes.size / div, speed: genes.speed / div, diet: genes.diet / div,
          aggression: genes.aggression / div, vision: genes.vision / div, brain: genes.brain / div,
        },
        perSpecies: [...perSpecies.entries()].sort((a, b) => b[1] - a[1]),
      });
      lastPop = n;
      windowCounters.births = 0; windowCounters.deaths = 0;
      if (hist.length > 720) hist.splice(0, hist.length - 720);
    });

    ctx.provide({
      history: () => hist,
      latest: () => hist[hist.length - 1] ?? null,
      summary() {
        const l = hist[hist.length - 1];
        if (!l) return null;
        return {
          pop: l.pop, peakPop: Math.max(...hist.map((h) => h.pop)),
          births: hist.reduce((s, h) => s + h.births, 0),
          deaths: hist.reduce((s, h) => s + h.deaths, 0),
          species: ecology.living().length,
          speciesEver: ecology.species.length,
          extinctions: ecology.stats.extinctions,
        };
      },
    });

    ctx.log('info', 'stats recorder ready', 'stats');
  },
};
