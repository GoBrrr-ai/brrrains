// src/plugins/defaults.js — the world's physical constants, declared like
// everything else: as settings. Present in every boot (browser and headless
// tests alike) so tunables are never implicit.

export const defaultsPlugin = {
  id: 'defaults',
  version: '1.0.0',
  setup(ctx) {
    const S = [
      // world shape — r35: 2x area by user directive (1600x1000 felt
      // cramped); r57.8: the SQUARE law — the default AND the slider maxes
      // are square. 1800² ≈ the 2300x1400 area (+0.6%, density parity);
      // the genesis disk rides min-dim — the eco oracle holds the cradle.
      { id: 'world.width', label: 'World width', type: 'range', hidden: true, min: 600, max: 6000, step: 100, default: 1800, tab: 'world' }, // r57 the New-Game creator owns the size
      { id: 'world.height', label: 'World height', type: 'range', hidden: true, min: 500, max: 6000, step: 100, default: 1800, tab: 'world' },
      { id: 'time.scale', label: 'Time scale', type: 'range', min: 0.25, max: 3, step: 0.25, default: 1, tab: 'world' },
      // flora — r6h scarcity: growth/seed 0.32/0.5 → 0.22/0.35. The graze-meta
      // needs food to be worth WORKING for (agriculture) and lives to be long
      // enough for lifetime plasticity to bite (lit scope condition).
      { id: 'grove.cap', label: 'Max apples on the ground', type: 'range', min: 40, max: 1200, step: 10, default: 450, tab: 'world' },
      { id: 'grove.rate', label: 'Orchard vigour multiplier', hint: 'scales tree fruiting + windfall — the master difficulty dial (r8g: no ground spawner, trees only)', type: 'range', min: 0, max: 3, step: 0.01, default: 1, tab: 'world' },
      { id: 'grove.energy', label: 'Apple energy', hint: 'r10c 16 -> 22: the eat-contract repair tripled meals yet the ledger sat AT break-even — survival without growth. Yield-per-encounter is the famine-trap lever (r7i inverted), encounter scarcity untouched', type: 'range', min: 5, max: 60, step: 1, default: 22, tab: 'world' },
      { id: 'grove.satiety', label: 'Satiety (digestive taper)', hint: 'r11c lab: eat efficiency tapers above a 70% belly -- 0 = the historical always-full-purse graze (the park-under-the-canopy minimum); the taper scales to 1-sat at a full belly. The surplus-vanishes-at-cap economics made grazing free', type: 'range', hidden: true, min: 0, max: 1, step: 0.05, default: 0, tab: 'world' },
      { id: 'grove.ttl', label: 'Apple rot (ticks)', type: 'range', min: 300, max: 6000, step: 100, default: 2400, tab: 'world' },
      { id: 'grove.granule', label: 'Windfall granule (fruits per shed)', hint: 'r10bl anti-boom: each shed drops N fruits at energy/N — finer intake, more nodes. 1 = the historical fat apple', type: 'range', min: 1, max: 6, step: 1, default: 1, tab: 'world' },
      // presentation (r4: terrain drawn as vector tiles — no bitmap detail knob)
      // movement rules (visual round — objectives 2/3/6)
      { id: 'world.barriers', label: 'Water & mountains impassable', type: 'bool', default: true, tab: 'world' },
      { id: 'world.wrap', label: 'Wrap world edges (torus)', type: 'bool', default: false, tab: 'world' },
      { id: 'walls.solidHeight', label: 'Wall height that blocks (stones)', type: 'range', min: 1, max: 3, step: 1, default: 1, tab: 'world' },
      { id: 'render.maxHz', label: 'Render cap (Hz)', hint: 'the world-redraw ceiling — 60 halves the GPU load on 120Hz screens; the sim ticks are time-based, unaffected', type: 'range', min: 30, max: 120, step: 30, default: 60, tab: 'run' },
      { id: 'ui.glass', label: 'Frosted-glass blur', hint: 'the panels blur whatever moves beneath them — off paints them opaque: the cheap composite', type: 'bool', default: true, tab: 'run' },
      { id: 'ecology.gestationFrac', label: 'Gestation, fraction of lifespan', hint: '1-5 percent of the parents horizon — viviparity, brief (r8d)', type: 'range', min: 0.005, max: 0.08, step: 0.005, default: 0.03, tab: 'creatures' },
      // the creatures tab — bodies, brains, acts. Everything animal, nothing world.
      { id: 'body.actionCost', label: 'Action energy cost ×', hint: 'multiplies every priced act: call, grab, drop, dig, attack. 1 = tuned default; 0 = free actions', type: 'range', min: 0, max: 4, step: 0.05, default: 1, tab: 'creatures' },
      { id: 'body.burn', label: 'Metabolic load ×', hint: 'global multiplier on the burn line — the famine dial. 0.75 = the equilibrium default (r10bn: fin x2.1 3-battery-replicated, min-troughs halved); 1.0 = the r7i lean-load era', type: 'range', min: 0.1, max: 3, step: 0.05, default: 0.75, tab: 'creatures' },
      { id: 'sense.range', label: 'Vision radius ×', hint: 'multiplies the retinal range of every creature (cone span unchanged). 1 = genome-tuned 70–260px', type: 'range', min: 0.5, max: 3, step: 0.05, default: 1, tab: 'creatures' },
      { id: 'brain.design', label: 'Design newborn brains (override genes)', hint: 'when on, the sliders below shape EVERY new brain — founders, births and mind-swaps — instead of the hidden1/hidden2/mem genes', type: 'bool', hidden: true, default: false, tab: 'creatures' },
      { id: 'brain.h1', label: 'Brain — hidden layer 1 width', hint: 'neurons in the first hidden layer (gene default 4-24)', type: 'range', hidden: true, min: 1, max: 32, step: 1, default: 12, tab: 'creatures' },
      { id: 'brain.h2', label: 'Brain — hidden layer 2 width', hint: '0 = single-hidden-layer brain; otherwise obs→h1→h2→…', type: 'range', hidden: true, min: 0, max: 32, step: 1, default: 8, tab: 'creatures' },
      { id: 'brain.h3', label: 'Brain — hidden layer 3 width', hint: '0 = none; needs layer 2 — depth is a variable (r10), the genome breeds it', type: 'range', hidden: true, min: 0, max: 32, step: 1, default: 6, tab: 'creatures' },
      { id: 'brain.h4', label: 'Brain — hidden layer 4 width', hint: '0 = none; needs layer 3', type: 'range', hidden: true, min: 0, max: 32, step: 1, default: 4, tab: 'creatures' },
      { id: 'brain.h5', label: 'Brain — hidden layer 5 width', hint: '0 = none; needs layer 4 — the designer ceiling; the genome carries the same five slots', type: 'range', hidden: true, min: 0, max: 32, step: 1, default: 0, tab: 'creatures' },
      { id: 'brain.mem', label: 'Brain — memory cells (recurrent)', hint: 'Elman state slots fed back into the input each tick — working memory (gene default 2-6)', type: 'range', hidden: true, min: 0, max: 12, step: 1, default: 3, tab: 'creatures' },
      { id: 'brain.hebbDepth', label: 'Hebb depth (layers trained)', hint: 'r10bx: how many projections lifetime Hebb trains. 1 = the historical sensory-filter-only rule; 2 also trains the next map (shared modulator, per-layer centering)', type: 'range', hidden: true, min: 1, max: 3, step: 1, default: 1, tab: 'creatures' },
      { id: 'brain.hebbTilt', label: 'Hebb row tilt', hint: 'r10bz: per-row plasticity bias across h1 — negative trains the sensory-direct rows harder, positive the deep rows. 0 = uniform (the historical rule); the Tier-2 heritable version wraps this if it earns', type: 'range', hidden: true, min: -1, max: 1, step: 0.05, default: 0, tab: 'creatures' },
      { id: 'brain.hebbRest', label: 'Hebb rest gain', hint: 'r10ca: plasticity gain at neutral modulation — sub-unity makes learning a spending decision the modulator must earn. 0.7 = the r10cc-licensed equilibrium value (fin x2.1 4/6, gens x1.4); 1 = the historical always-on rest', type: 'range', hidden: true, min: 0.1, max: 1, step: 0.05, default: 0.7, tab: 'creatures' },
      { id: 'brain.memAttn', label: 'Attentive memory (the Hopfield arm) -- the mem blend toward similarity retrieval over the episode bank', type: 'range', hidden: true, min: 0, max: 1, step: 0.1, default: 0, tab: 'creatures' }, // r11h: parity 0 = the linear-Elman stamp, bit-exact
      { id: 'brain.rowEtaHeritable', label: 'Heritable row-eta (tier-2)', hint: 'r10cg: when on, genes 28/29 give each lineage its own plasticity gain/tilt geography — pad-neutral, selection-shaped. off = uniform legacy rule', type: 'bool', default: true, hidden: true, tab: 'creatures' },
      { id: 'brain.obsMask', label: 'Obs mask (audit ablation)', hint: 'r10cy: comma-list of input channels to flatten to 0 — the sensory-audit ablation dial. empty = every channel live', type: 'text', default: '', hidden: true, tab: 'creatures' },
      { id: 'brain.groundGrad', label: 'Ground-gradient retinotopy', hint: 'r10db: the ground channel encodes far-field deltas (near absolute, mid/far increments) instead of 3 absolute samples — decorrelates the smooth-terrain redundancy, same info. off = historical absolutes', type: 'bool', default: false, hidden: true, tab: 'creatures' },
      { id: 'terrain.trample', label: 'Trampling — herds wear the sward', hint: '0 disables; density fades into fertile ground elsewhere', type: 'range', min: 0, max: 2, step: 0.1, default: 1, tab: 'world' },
      // fauna genesis
      { id: 'fauna.population', label: 'Founders (herbivores/predators)', type: 'json', hidden: true, default: { herbivores: 44, predators: 10 }, tab: 'world' }, // r35: 2x world, 2x founders — density parity
      { id: 'fauna.genesisRadius', label: 'Genesis dispersal radius', hint: 'founder scatter radius, fraction of the smaller dimension (0.3 = the historical tight disk; 2x founders on the 2x-area world recreates its density exactly)', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.3, hidden: true, tab: 'world' },
      { id: 'eco.immigrateCadence', label: 'Immigration valve cadence (ticks)', hint: 'how often the refuge valve checks for a near-empty world (r8 metapopulation insurance; r10bo stability dial)', type: 'range', min: 100, max: 1800, step: 50, default: 300, hidden: true, tab: 'world' }, // lab-balance r118: the crater-pad cadence (was 600)
      { id: 'eco.immigrateBelow', label: 'Immigration valve threshold', hint: 'the valve immigrates a niche-aware wanderer while fewer than this many live (r8: <6; r10bo stability dial)', type: 'range', min: 2, max: 20, step: 1, default: 12, hidden: true, tab: 'world' }, // lab-balance r118: the crater-pad dose (was 6) — min x1.2-6 on 9/10 seeds @48kt, boom-bust amplitude p95/p5 x0.17-0.27
      { id: 'eco.immigrantEnergy', label: 'Immigrant energy', hint: 'arrival wallet for valve wanderers (r8: 55 humble; r10bp provisioning — richer arrivals survive the walk to food)', type: 'range', min: 20, max: 200, step: 5, default: 55, hidden: true, tab: 'world' },
      { id: 'eco.immigrantPilot', label: 'Food-pilot immigrants', hint: 'drop valve wanderers under a laden tree — the r10bs flip: cv-median 0.118 v 0.179, cell-stability 7/12 v 4/12, crisis-only (silent in healthy runs)', type: 'bool', default: true, hidden: true, tab: 'world' },
      { id: 'ecology.softCap', label: 'Carrying capacity (births throttle above)', hint: 'keep ≲ 0.8 × max plants — the governor bends, food decides. r35: 2x world, 2x cap (density parity)', type: 'range', min: 100, max: 4000, step: 20, default: 1200, tab: 'world' },
      // evolution
      { id: 'evolution.mutationRate', label: 'Mutation rate', type: 'range', min: 0, max: 1, step: 0.01, default: 0.18, tab: 'evolution' },
      { id: 'evolution.mutationAmount', label: 'Mutation strength', type: 'range', min: 0.01, max: 0.5, step: 0.01, default: 0.12, tab: 'evolution' },
      { id: 'evolution.speciesThreshold', label: 'Species split distance (gene delta)', hint: 'a newborn farther than this from every known prototype buds a new species', type: 'range', min: 0.05, max: 0.4, step: 0.01, default: 0.16, tab: 'evolution' },
    ];
    for (const s of S) ctx.addSetting(s);
  },
};
