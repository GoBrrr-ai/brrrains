// src/plugins/ecology.js — reproduction, speciation, corpses, lineage.
// Listens to intents from creature.js ('fa:mate', 'fa:fission', 'fa:death') and
// owns everything hereditary: crossover, mutation, species budding, extinctions.

import {  breed, cloneGenome, geneDistance, randomGenome, speciesName, mutateBody, creatureName, DIET_HERBIVORE } from '../core/genome.js';
import { FOUNDER_VISUAL } from '../core/brainplan.js'; // the plan0 founder skin (visual genes only)
import { makeRng, simRandom } from '../core/util.js';

export const ecologyPlugin = {
  id: 'ecology',
  version: '1.0.0',
  requires: ['creature', 'world', 'time', 'settings'],
  setup(ctx) {
    const creature = ctx.deps.creature;
    const world = ctx.deps.world;
    const time = ctx.deps.time;
    const S = ctx.deps.settings;

    const state = {
      species: [],          // {id,name,prototype,parent,born,extinctions?}
      rng: makeRng(0xBADA55),
      births: 0, deaths: 0, extinctions: 0, careEvents: 0, shareEvents: 0, careEnergy: 0,
      hall: { oldest: null, killer: null, mother: null, species: null },
      pregnancies: [],      // r7i: gestation — conceived zygotes awaiting birth
      miscarried: 0,
    };
    const rareCache = { t: -1e9, n: 0 }; // hunter-census cache (r5) — see fa:mate
    const speciesOf = (genes, parentSpecies) => {
      const threshold = S.get('evolution.speciesThreshold');
      // cladistic conservatism (r2c): the overwhelming common case is a child
      // of its parent's species — test that ONE distance before walking all
      // species. Halves the birth-time matrix in steady state; a novel split
      // still walks (parent distance ≥ half-threshold implies the full argmin
      // differs from parent only in the rare tie band).
      if (parentSpecies && !parentSpecies.extinct) {
        const dP = geneDistance(genes, parentSpecies.prototype);
        if (dP < threshold * 0.5) return { sp: parentSpecies, novel: false, d: dP };
      }
      let best = null, bestD = Infinity;
      for (const sp of state.species) {
        if (sp.extinct) continue;
        const d = geneDistance(genes, sp.prototype);
        if (d < bestD) { bestD = d; best = sp; }
      }
      if (best && bestD < threshold) return { sp: best, novel: false, d: bestD };
      const sp = {
        id: 'sp' + (state.rng() * 1e9 | 0).toString(36),
        name: speciesName(state.rng),
        prototype: Float32Array.from(genes),
        parent: parentSpecies?.name ?? null,
        born: time.tick,
        count: 0, peak: 0, extinct: false,
        hue: Math.round(((genes[9] * 360) + 17 * state.species.length) % 360),
      };
      state.species.push(sp);
      ctx.emit('eco:species', { species: sp, parentOf: parentSpecies?.id, distance: bestD });
      ctx.log('info', `new species: ${sp.name}${parentSpecies ? ` (bud of ${parentSpecies.name})` : ''}`, 'eco');
      return { sp, novel: true, d: bestD };
    };
    // -- reproduction ----------------------------------------------------------
    // Carrying-capacity governor (perf round): birth cooldowns stretch smoothly
    // as the population nears the cap — booms still happen, they just bend.
    // Without it, a boom to ~900 creatures makes per-tick sense/resolve costs
    // O(density) and the frame stutters (objective #7).
    const crowdPressure = () => {
      const cap = S.get('ecology.softCap');
      if (!cap) return 1;
      const pop = world.count('creature');
      // superlinear in overshoot (r6 balance): ×1..11 — the old ×8.5 ceiling
      // let 10x-cap booms breed straight through the perf envelope
      return pop <= cap ? 1 : 1 + 2.5 * Math.min(4, (pop / cap - 1) * 1.5);
    };
    ctx.on('fa:mate', ({ a, b }) => {
      const cfg = {
        mutationRate: S.get('evolution.mutationRate'),
        mutationAmount: S.get('evolution.mutationAmount'),
      };
      const cost = 0.36;
      // carnivores must be WELL fed to breed — dampens the boom-bust predation
      // cycle. Allee floor: hunters down to their last few get a breeding window
      // (Allee 1931 — rarity itself suppresses recovery otherwise; the barrier
      // round's rock/water walls made prey dips starve carn below the gate)
      const carnish = ((a?.pheno?.diet ?? 0) + (b?.pheno?.diet ?? 0)) / 2 > 0.5; // ?: stale facade raced a death (live TypeError @220s, r6)
      let gate = carnish ? 0.5 : 0.3; // r7i: 0.4 locked the hungry band (en 45-55 vs gate 74) out of breeding forever — the famine trap; herbivores breed lean now
      // hunter rarity census, cached — a full population scan PER MATING was
      // O(pop) inside the boom's per-tick mating storm (r5)
      if (carnish) {
        if (time.tick - rareCache.t > 45) {
          rareCache.t = time.tick;
          rareCache.n = 0;
          for (const c of world.all('creature')) if (!c.dead && c.pheno.diet >= 0.5) rareCache.n++;
        }
        if (rareCache.n <= 8) gate -= 0.15; // ≤8 hunters: gate 0.35 — recovery window; self-closes as they recover
      }
      // crowding wants food, not births (r6): the conception gate rises up to
      // +0.10 past cap — hunger, not cooldowns, absorbs the overshoot
      const cap = S.get('ecology.softCap');
      if (cap > 0) gate += 0.1 * Math.min(1, Math.max(0, world.count('creature') / cap - 1));
      // assortative pair-guard (r6): distant crosses churn bud-species to
      // extinction (920 and counting) without ever establishing — 1.5× the
      // split threshold is still generous, hybrids included
      if (geneDistance(a.genes, b.genes) > S.get('evolution.speciesThreshold') * 1.5) return;
      if (a.energy < a.maxEnergy * gate || b.energy < b.maxEnergy * gate) return;
      // ── CONCEPTION, not birth (r7i gestation): the zygote rides the mother
      // for ecology.gestation ticks — no instant parents, offspring are CARRIED
      const genes = breed(a.genes, b.genes, cfg, state.rng);
      const { sp } = speciesOf(genes, a.species);
      const crowd = (() => { let n = 0; world.each((a.x + b.x) / 2, (a.y + b.y) / 2, 60, 'creature', () => { n++; }); return n; })();
      const cool = Math.round(240 * (1.7 - (a.pheno.libido + b.pheno.libido) / 2) * (1 + Math.min(2.5, crowd * 0.1)) * crowdPressure());
      // r8d: gestation = gestationFrac x mean lifespan, clamped to 1-5% of the
      // parents' horizon — long-lived lines carry longer; the death-coupling
      // nearly vanishes at this ratio (Polyworld: 10t vs 500-1000t lives)
      const lifeMean = ((a.longevity ?? 5000) + (b.longevity ?? 5000)) / 2;
      const gest = Math.round(Math.min(0.05, Math.max(0.01, S.get('ecology.gestationFrac') ?? 0.03)) * lifeMean);
      state.pregnancies.push({
        genes, sp,
        mother: a, motherId: a.id, fatherRef: { id: b.id, ref: b }, fatherId: b.id, // r116-cr1: the id the death-guard reads — ref alone alias'd reused slots (phantom paternity)
        due: time.tick + gest,
        endowment: Math.max(40, Math.min(a.maxEnergy * 0.55, (a.energy + b.energy) * cost)), // the runway, escrowed at conception
        bodySrc: state.rng() < 0.5 ? a : b,
        nameSeed: [a.name, b.name],
        gen: Math.max(a.generation, b.generation) + 1,
      });
      a.energy *= 1 - cost; b.energy *= 1 - cost;
      a.mateCool = Math.max(cool, gest); // one pregnancy at a time
      b.mateCool = cool;
      a.pregUntil = time.tick + gest; // the mother carries — visibly, on her terms
    });

    // ── the immigration valve (r8): metapopulations survive by newcomers —
    // an inbred remnant dies synchronously in the second winter (measured,
    // two-year oracle). Every day, a sparse world (<6 alive) gains one
    // wanderer from the mainland: random genes, humble body, no history.
    // r35: gated behind `eco.immigration` — DEFAULT OFF per design brief:
    // nothing spawns from nowhere; the last death is the GAME OVER screen.
    // The seed-prefixed reimmigration below shares the gate.
    ctx.every('tick:cleanup', () => {
      if (!(S.get('eco.immigration') ?? false)) return;
      // r8g: refuges refill fast — 1800t starved the wanderer pipeline.
      // r10bo: cadence + threshold are dials (stability cells); parity 600/6.
      const valveCadence = S.get('eco.immigrateCadence') ?? 600;
      const valveBelow = S.get('eco.immigrateBelow') ?? 6;
      if (time.tick === 0 || time.tick % valveCadence !== 0) return;
      let alive = 0, herb = 0;
      for (const c of world.all('creature')) if (!c.dead) { alive++; if (c.pheno.diet < DIET_HERBIVORE) herb++; }
      // r36b NICHE RESCUE (Brown & Kodric-Brown 1977: the rescue effect is
      // per-population, not world-wide): a 500-herd with carn 0 got NO valve —
      // the old gate `alive >= below => return` orphaned single-niche
      // extinction, and the pred niche is a senescence lottery at 1-3. A
      // missing niche (<2) immigrates into a crowded world too.
      if (alive >= valveBelow && herb >= 2 && alive - herb >= 2) return;
      // refill the MISSING niche (r8g): random diets coin-flipped the valve —
      // a carnive wanderer cannot restart an extinct herbivore niche
      const genes = randomGenome(state.rng); // r11h: the 1:1 law -- the wanderer's genome rode naked Math.random, the last unseeded ring
      if (herb < 2) genes[3] = 0.2 + state.rng() * 0.2; // herbivore
      else if (alive - herb < 2) genes[3] = 0.7 + state.rng() * 0.2; // carnivore
      const { sp } = speciesOf(genes, null);
      // r10bp: the collapse mode — arrivals starve in spent patches. The
      // food-pilot drops the wanderer under a LADEN tree (a standing meal
      // ticket); the energy dial thickens the wallet. Both parity-safe.
      const pilot = S.get('eco.immigrantPilot') ?? false;
      const energy0 = S.get('eco.immigrantEnergy') ?? 55;
      let px, py;
      if (pilot) {
        const laden = [...world.all('tree')].filter((t) => (t.fruit ?? 0) > 2);
        if (laden.length) {
          const t = laden[(simRandom() * laden.length) | 0];
          px = t.x + (simRandom() - 0.5) * 40;
          py = t.y + (simRandom() - 0.5) * 40;
        }
      }
      const edge = simRandom() < 0.5; // r10ac seeded
      const c = creature.spawn({
        genes, species: sp,
        x: px ?? (edge ? simRandom() * world.width : world.randomPos(simRandom).x),
        y: py ?? (edge ? simRandom() * world.height : world.randomPos(simRandom).y),
        generation: 0, energy: energy0, via: 'immigration',
      });
      c.name = creatureName(sp.name, ['wind', 'wander'], state.rng);
      ctx.emit('eco:immigrant', { creature: c });
    });

    // ── the birth sweep (r7i gestation): due pregnancies become children;
    // a mother lost mid-term loses the pregnancy — care has a cost
    ctx.every('tick:cleanup', () => {
      const P = state.pregnancies;
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i];
        if (time.tick < p.due) continue;
        // r10i: slot-reuse-safe parents — id-validated, death-marked. A reused
        // slot's new occupant must never pay fatherhood nor donate genes.
        const mother = !p.motherGone && p.mother.id === p.motherId && !p.mother.dead ? p.mother : null;
        if (!mother) { P.splice(i, 1); state.miscarried++; continue; } // no mother, no child
        const fref = p.fatherRef.ref;
        const father = !p.fatherGone && fref && fref.id === p.fatherRef.id && !fref.dead ? fref : null;
        const child = creature.spawn({
          genes: p.genes, species: p.sp,
          x: p.mother.x + (state.rng() - 0.5) * 14,
          y: p.mother.y + (state.rng() - 0.5) * 14,
          generation: p.gen,
          parents: father ? [mother.id, father.id] : [mother.id],
          energy: p.endowment,
          via: 'mating',
        });
        child.body = mutateBody(!father || state.rng() < 0.5 ? mother.body : father.body, state.rng); // anatomy inherits w/ drift
        creature.inheritBrain?.(child, mother, father ?? mother);
        child.name = creatureName(p.sp.name, p.nameSeed, state.rng);
        child.parentsCount = father ? 2 : 1; // r116-cr3: the count tells the truth (a mid-term father dies)
        p.mother.children++; if (father) father.children++;
        p.mother.reward?.(1); // birth reward lands on the mother who carried
        state.births++;
        ctx.emit('eco:birth', { child, parents: [p.mother, father].filter(Boolean), via: 'mating' });
        P.splice(i, 1);
      }
    });

    ctx.on('fa:fission', ({ a }) => {
      const genes = cloneGenome(a.genes, {
        mutationRate: S.get('evolution.mutationRate') * 1.4,
        mutationAmount: S.get('evolution.mutationAmount'),
      }, state.rng);
      const { sp } = speciesOf(genes, a.species);
      const split = 0.42;
      const child = creature.spawn({
        genes, species: sp, x: a.x + (state.rng() - 0.5) * 10, y: a.y + (state.rng() - 0.5) * 10,
        // generation +1 (r7): a clone-mutate IS the next generation — the old
        // same-gen fission kept fission-heavy populations at gen 1 forever
        // (measured: genMean 1.0 after 33 days, 59% of births fission)
        generation: a.generation + 1, parents: [a.id], energy: Math.max(40, Math.min(a.maxEnergy * 0.5, a.energy * split)), via: 'fission',
      });
      child.body = mutateBody(a.body, state.rng, { dupP: 0.12 });
      creature.inheritBrain?.(child, a, null); // fission: clone-mutate the parent's mind
      child.name = creatureName(sp.name, [a.name], state.rng);
      a.energy *= 1 - split;
      let crowdF = 0;
      world.each(a.x, a.y, 60, 'creature', () => { crowdF++; });
      a.mateCool = 300 * (1 + Math.min(2.5, crowdF * 0.1)) * crowdPressure();
      a.children++; state.births++;
      a.reward?.(0.6); // fission counts, half-weight (r6j)
      ctx.emit('eco:birth', { child, parents: [a], via: 'fission' });
    });

    // corpses rot on a half-life — scavengers must show up, nothing waits
    ctx.every('tick:cleanup', () => {
      for (const corpse of world.all('corpse')) {
        corpse.energy -= corpse.energy * 0.004; // τ ≈ 170 ticks
        if (corpse.energy < 0.5) world.remove(corpse);
      }
    });

    // care economy counters (fa:care emitted by creature social tick)
    ctx.on('fa:care', ({ gift }) => { state.careEvents++; state.careEnergy = (state.careEnergy ?? 0) + gift; });
    ctx.on('fa:share', ({ gift }) => { state.shareEvents = (state.shareEvents ?? 0) + 1; });

    // -- death ------------------------------------------------------------------
    ctx.on('fa:death', ({ creature: c, cause }) => {
      state.deaths++;
      for (const p of state.pregnancies) { // r10i: gestation outlives facades —
        // mark the loss NOW; a reused slot would alias its new occupant
        if (p.motherId === c.id) p.motherGone = true;
        if (p.fatherId === c.id) p.fatherGone = true;
      }
      world.add({
        kind: 'corpse',
        x: c.x, y: c.y,
        energy: 6 + c.pheno.size * 2.2 + c.energy * 0.25,
        r: c.pheno.size * 0.8,
        of: c.species?.id,
        decay: 0,
      });
      // hall of fame keeps VALUES, not the entity: r2-full recycles creature
      // slots, so a stored facade would silently alias its successor
      const H = state.hall;
      const snap = (x) => ({ dead: true, age: x.age, kills: x.kills, children: x.children, name: x.name, id: x.id, species: x.species });
      if (!H.oldest || c.age > H.oldest.age) H.oldest = snap(c);
      if (!H.killer || c.kills > H.killer.kills) H.killer = snap(c);
      if (!H.mother || c.children > H.mother.children) H.mother = snap(c);
      ctx.emit('eco:death', { creature: c, cause, age: c.age, children: c.children, kills: c.kills });
    });

    // species census — the SINGLE writer of sp.count (no per-death races).
    // Every 60 ticks: extinctions fire when a census sees zero.
    let lastCensus = -1;
    const census = () => {
      const alive = new Map();
      for (const c of world.all('creature')) alive.set(c.species?.id, (alive.get(c.species?.id) ?? 0) + 1);
      for (const sp of state.species) {
        const n = alive.get(sp.id) ?? 0;
        const was = sp.count; sp.count = n; sp.peak = Math.max(sp.peak, n);
        if (n === 0 && !sp.extinct && time.tick - sp.born > 300) { // r116-cr3: the latch is !extinct — was>0 froze zero-count-young species out of their own extinction (ghost rows, undercounted milestones)
          sp.extinct = true; sp.diedTick = time.tick; state.extinctions++;
          // in-memory cap (r6e): the array only ever grew — 920 entries and
          // climbing at 250kt, censused/charts-iterated forever. Keep the
          // newest 600 extinct; the save path prunes its own tail regardless.
          const ext = state.species.filter((x) => x.extinct);
          if (ext.length > 600) {
            const drop = new Set(ext.slice(0, ext.length - 600));
            state.species = state.species.filter((x) => !drop.has(x));
          }
          ctx.emit('eco:extinct', { species: sp });
          ctx.log('warn', `species extinct: ${sp.name} (lived ${time.tick - sp.born} ticks)`, 'eco');
        }
      }
      lastCensus = time.tick;
    };
    ctx.every('tick:cleanup', () => { if (time.tick - lastCensus >= 60) census(); });

    // -- r35 the WIPE WATCH: valves off means extinction is FINAL. When the
    // last resident dies (and no pregnancy lingers), the world is over —
    // one event; the ui shows the GAME OVER screen. Re-arms on new life.
    let wiped = false;
    ctx.every('tick:cleanup', () => {
      const alive = world.count('creature');
      if (alive > 0) { wiped = false; return; }
      if (wiped || state.pregnancies.length) return;
      wiped = true;
      ctx.log('warn', 'EXTINCTION: the world is empty — game over', 'eco');
      ctx.emit('eco:wiped', { since: time.tick });
    });

    { // the master immigration switch — declared here, next to its readers
      ctx.addSetting({ id: 'eco.immigration', label: 'Immigration valves (newcomers when sparse)', hint: 'off: extinction is final — the game over screen. on: the mainland valves below repopulate a dying world', type: 'bool', default: false, tab: 'evolution' });
    }

    // -- reimmigration (island biogeography, MacArthur–Wilson 1967): an empty
    // niche is restocked from the "mainland" — every 900 ticks, if the
    // carnivore class is empty, a pair wanders in. Barrier-world hunts are
    // marginal; without rescue, one bad century removes predators forever
    // and the meta goes herbivore-locked (observed: carn → 0 by t2300).
    let lastImmigration = -900;
    ctx.every('tick:cleanup', () => {
      if (!(S.get('eco.immigration') ?? false)) return; // r35: the same master valve
      if (time.tick - lastImmigration < 900 || time.tick < 1200) return;
      if (time.tick % 30 !== 0) return; // the census walks the whole stand — 1/30th rate; the decision cadence is 900 ticks
      let carn = 0;
      for (const c of world.all('creature')) if (!c.dead && c.pheno.diet >= 0.5) carn++;
      if (carn > 0) return;
      lastImmigration = time.tick;
      const immigrantGenes = () => cloneGenome(
        randomGenome(state.rng, { diet: 0.6 + state.rng() * 0.4, aggression: 0.5 + state.rng() * 0.5, visionSpan: 0.7 + state.rng() * 0.2 }),
        { mutationRate: 0.2, mutationAmount: 0.1 }, state.rng);
      const terrainSvc = ctx.kernel.get('terrain');
      for (let i = 0; i < 2; i++) {
        let p = world.randomPos();
        for (let tr = 0; tr < 8; tr++) {
          const t = terrainSvc?.sampleInto?.(p.x, p.y, {}) ?? { type: 4 };
          if (t.type > 1 && t.type < 6) break;
          p = world.randomPos();
        }
        creature.spawn({ genes: immigrantGenes(), x: p.x, y: p.y, via: 'reimmigration' });
      }
      ctx.log('info', 'reimmigration: predator pair wanders in from the mainland', 'eco');
    });

    /** Late species assignment (e.g. plain creature.spawn without species). */
    ctx.on('fa:born', ({ creature: c }) => {
      if (!c.species) c.species = speciesOf(c.genes, null).sp;
      if (!c.name) c.name = creatureName(c.species.name, null, state.rng);
    });

    // -- the genesis: founder pairs per niche, seeded around the meadow ------
    ctx.every('boot:populate', () => {
      const world2 = ctx.deps.world;
      if (world2.count('creature') > 0) return; // a restored run IS the genesis (CR P0)
      const n = S.get('fauna.population');
      const genesisRadius = S.get('fauna.genesisRadius') ?? 0.3; // fraction of min-dim (r10bj cells; 0.3 = the historical disk)
      const center = { x: world2.width / 2, y: world2.height / 2 };
      const around = (r) => {
        const a = state.rng() * Math.PI * 2, d = state.rng() * r;
        return { x: wrapPos(center.x + Math.cos(a) * d, world2.width), y: wrapPos(center.y + Math.sin(a) * d, world2.height) };
      };
      // barrier-aware genesis: founders belong on land (objective 2) — the
      // wade-out rule still exists, but a founder in a lake is a bad start
      const terrainSvc = ctx.kernel.get('terrain');
      const onLand = (p) => {
        if (!terrainSvc || !(S.get('world.barriers') ?? true)) return p;
        for (let i = 0; i < 200; i++) { // r57: the wet founder fix — 7 tries stranded founders on lakes; the land is practically guaranteed in 200
          const t = terrainSvc.sampleInto?.(p.x, p.y, {}) ?? null;
          if (!t || (t.type > 1 && t.type < 6)) return p; // shore..forest
          p = around(Math.min(world2.width, world2.height) * genesisRadius);
        }
        return p;
      };
      const founders = (count, bias, namePrefix) => {
      const genomes = [];
      const founderBias = { ...FOUNDER_VISUAL, ...bias }; // the plan0 skin: visual channels pinned, the rest evolved
      for (let i = 0; i < 2; i++) genomes.push(randomGenome(state.rng, founderBias));
      for (let i = 0; i < count; i++) { // founders get named, dated bodies

        const g = i < 2 ? genomes[i] : cloneGenome(pick(state.rng, genomes), { mutationRate: 0.35, mutationAmount: 0.18 }, state.rng);
        const p = onLand(around(Math.min(world2.width, world2.height) * genesisRadius));
          creature.spawn({ genes: g, ...p, via: 'genesis' });
      }
    };
    // r114c the founding roster: a two-stage genesis — the New Game roster
    // hands us its species at boot:populate. Each menagerie genome anchors a
    // NAMED species (foundSpecies) and lands as two exact founders + two
    // mutants — the same shape the classic path gives its herds. 'default'
    // or a malformed entry keeps the classic random genesis verbatim.
    // Consumed once; absent/empty roster = the legacy path, untouched.
    const roster = state.roster;
    state.roster = null;
    const legacyGenesis = () => {
      founders(n.herbivores, { visionSpan: 0.7 + state.rng() * 0.2 }, 'herb');
      founders(n.predators, { diet: 0.6 + state.rng() * 0.4, aggression: 0.5 + state.rng() * 0.5, visionSpan: 0.7 + state.rng() * 0.2 }, 'pred');
    };
    if (roster?.length) {
      for (const r of roster) {
        const pop = Math.max(2, Math.min(200, (r?.pop ?? 20) | 0)); // r115h the table's slider — founders per species
        if (r?.kind === 'default' || !r?.genes?.length) {
          const herb = Math.ceil(pop * 2 / 3), pred = pop - herb; // the classic ratio, scaled to the dial
          founders(herb, { visionSpan: 0.7 + state.rng() * 0.2 }, 'herb');
          founders(pred, { diet: 0.6 + state.rng() * 0.4, aggression: 0.5 + state.rng() * 0.5, visionSpan: 0.7 + state.rng() * 0.2 }, 'pred');
          continue;
        }
        const sp = foundSpecies(r.name || 'kin', r.genes);
        const sRng = r.seed == null || r.seed === '' ? state.rng : makeRng(r.seed | 0); // r114e: the table's dice — a pinned seed founders the same variation every run
        for (let i = 0; i < pop; i++) { // r115h: two exact founders + the slider's rest, mutated
          const g = i < 2 ? sp.prototype : cloneGenome(sp.prototype, { mutationRate: 0.35, mutationAmount: 0.18 }, sRng);
          const p = onLand(around(Math.min(world2.width, world2.height) * genesisRadius));
          creature.spawn({ genes: g, ...p, via: 'genesis' });
        }
      }
    } else legacyGenesis();
  });

    const wrapPos = (v, m) => ((v % m) + m) % m;
    const pick = (rng, arr) => arr[(rng() * arr.length) | 0];


    /** r114c the named-species anchor — hoisted from api so the boot:populate
     *  roster path shares it with the god-tools. */
    const foundSpecies = (name, genes) => {
      const sp = {
        id: 'sp' + (state.rng() * 1e9 | 0).toString(36), name,
        prototype: Float32Array.from(genes), parent: null, born: time.tick,
        count: 0, peak: 0, extinct: false, hue: Math.round(genes[9] * 360),
      };
      state.species.push(sp);
      return sp;
    };

    const api = {
      get species() { return state.species; },
      get stats() { const { births, deaths, extinctions, careEvents, shareEvents, careEnergy } = state; return { births, deaths, extinctions, careEvents, shareEvents, careEnergy }; },
      speciesOf: (genes, parent) => speciesOf(genes, parent)?.sp,
      living: () => state.species.filter((s) => !s.extinct && s.count > 0),
      hall: () => state.hall,
      /** Inject a fully-formed species (used by scenario/god tools). */
      foundSpecies,
      /** r114c the New Game roster — consumed once at the next boot:populate. */
      setRoster: (list) => { state.roster = Array.isArray(list) ? list : null; },
      /** r116-cr2 the save ring, leg two — pregnancies & hall as PURE data
       * (live refs stripped; rebuilt by id on restore, misses ride the
       * miscarriage path and self-heal). */
      pregnanciesPure: () => state.pregnancies.map((p) => ({
        genes: p.genes, spId: p.sp?.id ?? null, motherId: p.motherId, fatherId: p.fatherId ?? p.fatherRef?.id ?? null,
        due: p.due, endowment: p.endowment, nameSeed: p.nameSeed ?? [], gen: p.gen ?? 1,
        motherGone: !!p.motherGone, fatherGone: !!p.fatherGone,
      })),
      repregnate: (list, byIdx, liveSp) => {
        if (!Array.isArray(list)) return;
        for (const p of list) {
          if (!p || !Number.isFinite(p.due)) continue;
          const mother = p.motherIdx >= 0 ? byIdx.get(p.motherIdx) ?? null : null;
          const father = p.fatherIdx >= 0 ? byIdx.get(p.fatherIdx) ?? null : null;
          state.pregnancies.push({
            genes: p.genes, sp: (p.spId && liveSp.get(p.spId)) || null,
            mother, motherId: mother?.id ?? null, fatherRef: { id: father?.id ?? null, ref: father }, fatherId: father?.id ?? null,
            due: p.due, endowment: p.endowment ?? 60, nameSeed: p.nameSeed ?? [], gen: p.gen ?? 1,
            motherGone: !mother, fatherGone: !father, // a pre-dead parent simply absent — the miscarriage path owns it
          });
        }
      },
      hallPure: () => {
        const strip = (e) => e ? { ...e, species: e.species?.name ?? null } : null; // the name rides; the object rebinds on hydrate
        const H = state.hall;
        return { oldest: strip(H.oldest), killer: strip(H.killer), mother: strip(H.mother), species: strip(H.species) };
      },
      hydrateHall: (h) => {
        if (!h || typeof h !== 'object') return;
        const byName = new Map(state.species.map((x) => [x.name, x]));
        const hb = (e) => e ? { ...e, species: (e.species && byName.get(e.species)) ?? null } : null;
        state.hall = { oldest: hb(h.oldest), killer: hb(h.killer), mother: hb(h.mother), species: hb(h.species) };
      },
    };
    /** Genealogy: everything we know about a creature's family (ids only). */
    api.lineageOf = (c) => ({ parents: c.parents, children: c.children, generation: c.generation });
    /** Replace hereditary state wholesale (persistence restore, CR-safe). */
    api.hydrate = ({ species = [], stats = null, genealogy = null } = {}) => {
      state.species = species.map((s) => ({ ...s, prototype: Float32Array.from(s.prototype ?? [0]) }));
      if (stats) Object.assign(state, {
        births: stats.births | 0, deaths: stats.deaths | 0, extinctions: stats.extinctions | 0,
        careEvents: stats.careEvents | 0, shareEvents: stats.shareEvents | 0, careEnergy: stats.careEnergy ?? 0,
      });
      // (genealogy param accepted for v3-save compat; the tree is retired —
      // per-creature counters carry the memory at O(1), r5)
    };
    const deathsSafe = (s) => s.deaths | 0;
    ctx.provide(api);

    ctx.log('info', 'ecology ready', 'eco');
  },
};
