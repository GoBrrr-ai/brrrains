// src/plugins/flora.js — the grove, v3.1: TREES, full stop. ALL fruit is
// tree-fruit: grown in the canopy by a climate-bound phenology (winter
// rests, growth fills), on the ground only as windfall shed under the
// mother, and in the world only through gut-carried seeds. No volunteer
// rain, no confetti — if apples appear somewhere, a tree put them there.
// Biomes from terrain's own enum: grass and forest only — no beach, no
// desert sand, no rock, no snow, no water.

import { clamp, TAU } from '../core/util.js';
import { simRandom } from '../core/util.js';
import { T as B } from '../core/biomes.js'; // the biome ids — core, graph-visible (audit)

export const floraPlugin = {
  id: 'flora',
  version: '3.1.0',
  requires: ['world', 'time', 'settings'], // terrain/climate optional via kernel.get
  setup(ctx) {
    const S = ctx.deps.settings;
    const world = ctx.kernel.get('world');
    const time = ctx.kernel.get('time');
    const tz = () => ctx.kernel.get('terrain'); // r11d: the wet field reader -- the r10c accessor law

    for (const spec of [
      // r57.6 the flora ratio — the share of the PLANTABLE land the flora
      // claims, the New-Game creator's dials (the caps were the fixed counts;
      // the ratio scales with the world AND with the richness's gift of land)
      { id: 'grove.treeRatio', label: 'Tree density (the plantable share)', type: 'range', hidden: true, min: 0, max: 0.12, step: 0.002, default: 0.026, tab: 'world' },
      { id: 'grove.shrubRatio', label: 'Understory density (the plantable share)', type: 'range', hidden: true, min: 0, max: 0.08, step: 0.002, default: 0.014, tab: 'world' },
      { id: 'grove.wetGain', label: 'Irrigation vigour (wet-soil fruit bonus)', type: 'range', hidden: true, min: 0, max: 1, step: 0.05, default: 0, tab: 'world' }, // r11d: the cistern closure -- canal-side soil fruits harder; 0 = parity pending the hands-census license
      { id: 'grove.mature', label: 'Sapling years to first fruit (ticks)', type: 'range', min: 0, max: 2400, step: 60, default: 720, tab: 'world' },
      { id: 'grove.fruitRate', label: 'Tree fruiting vigour /tick', type: 'range', min: 0, max: 0.2, step: 0.005, default: 0.042, tab: 'world' }, // r35: 0.035→0.042 — the 2x world's longer rows burn hotter; the canopy refills faster
      // r36 the phenology: feast/famine waves (mast years, seasonal curve,
      // cohort drops) — the literature-grounded campers' cure
      { id: 'grove.phenology', label: 'Phenology — seasonal mast & rest', hint: 'masting years + seasonal curve + cohort windfall; off = the legacy flat regime', type: 'bool', default: true, tab: 'world' },
    ]) ctx.addSetting(spec);

    const fertility = (x, y) => {
      const t = ctx.kernel.get('terrain')?.sample?.(x, y);
      return clamp(t?.fertile ?? 0.5, 0, 1.6);
    };
    const climate = () => ctx.kernel.get('climate');
    // r8g: grass or forest, damp — the TERR.WATER/ROCK consts lied (ROCK=5 is
    // FOREST in terrain's enum): beaches and desert sand grew orchards
    const plantable = (x, y) => {
      const t = ctx.kernel.get('terrain')?.sample?.(x, y);
      return !!t && (t.type === B.GRASS || t.type === B.FOREST) && (t.moist ?? 0) >= 0.35;
    };

    const state = {
      // r57.6 the flora ratio: the caps are the SHARE of the plantable land —
      // the census recounted on every terrain rebuild, so the density dial
      // means the same thing on a lush 6k world and a desert 800 one.
      REF_AREA: 1800 * 1800, // the square default's area (r57.8) — the park floor's yardstick
      areaScale: () => Math.max(0.2, (world.width * world.height) / state.REF_AREA),
      plantableN: -1,
      plantableCount() {
        if (this.plantableN < 0) {
          const g = ctx.kernel.get('terrain')?.grid;
          let n = 0;
          if (g) for (let i = 0; i < g.cols * g.rows; i++) { const t = g.type[i]; if (t === B.GRASS || t === B.FOREST) n++; }
          this.plantableN = n;
        }
        return this.plantableN;
      },
      treeCap: () => Math.round(S.get('grove.treeRatio') * state.plantableCount()),
      shrubCap: () => Math.round(S.get('grove.shrubRatio') * state.plantableCount()),
      cap: () => S.get('grove.cap'),
      rate: () => S.get('grove.rate'),
      energy: () => S.get('grove.energy'),
      granule: () => Math.max(1, Math.round(S.get('grove.granule') ?? 1)), // r10bl: fruits per shed, energy split — intake granularity
      ttl: () => S.get('grove.ttl'),
      mature: () => S.get('grove.mature'),
      fruitRate: () => S.get('grove.fruitRate'),
      wetGain: () => S.get('grove.wetGain') ?? 0,
      phenologyOn: () => S.get('grove.phenology') !== false,
    };

    const treesOf = () => [...world.all('tree')];

    const api = {
      fertility,
      /** Plant a sapling — the crown of husbandry; called by a seed dropped
       * into a dug hole (resources) or directly by tests/probes. */
      plantTree(x, y) {
        if (!plantable(x, y)) return false;
        if (treesOf().length >= state.treeCap()) return false;
        world.add({
          kind: 'tree', x, y, r: 5,
          fruit: 0, cap: 3 + ((simRandom() * 3) | 0), // a small pool, never a granary (r8h: 3-5)
          born: time.tick, _acc: 0,
        });
        ctx.emit('flora:planted', { x, y });
        return true;
      },
      trees: treesOf,
      /** Seed at a point — the 🌱 tool path (r10h: scenario called flora.seedAt
       * which never existed; the tool silently threw into the bus). */
      seedAt(x, y, energy) {
        if (!plantable(x, y)) return false;
        spawnItem('seed', x, y, energy); // the caller's charge lands; undefined rides spawnItem's default (CR)
        return true;
      },
      /** Scatter n saplings on random plantable ground — the 🌸 blooming act
       * (r10h: scenario called flora.populate which never existed). */
      populate(n) {
        let planted = 0;
        for (let i = 0; i < n * 4 && planted < n; i++) {
          const x = simRandom() * world.width, y = simRandom() * world.height;
          if (plantable(x, y) && this.plantTree(x, y)) planted++;
        }
        return planted;
      },
      /** Legacy shim — the hungry eat fruit from trees or the ground. */
      consume() { return 0; },
      count() { let n = 0; for (const it of world.all('item')) if (it.type === 'fruit') n++; return n; },
    };

    const seedFloor = () => { let n = 0; for (const it of world.all('item')) if (it.type === 'seed') n++; return n; };
    const spawnItem = (type, x, y, energy = 1) => {
    if (type === 'seed' && seedFloor() >= 140) return null; // r35: the seed drift caps — promise-confetti drowned the items layer
    return world.add({
      kind: 'item', type, x: clamp(x, 2, world.width - 2), y: clamp(y, 2, world.height - 2),
      r: 2.2, energy, born: time.tick,
    });
  };

    /** r10bl granule shed — kept for the boot orchard feast only. */
    const shedFruit = (x, y) => {
      const gran = state.granule(), e = state.energy() / gran;
      for (let i = 0; i < gran; i++) spawnItem('fruit', x + (simRandom() - 0.5) * 90, y + (simRandom() - 0.5) * 90, e);
    };

    ctx.provide(api);
    const groundFruit = () => { let n = 0; for (const it of world.all('item')) if (it.type === 'fruit' || it.type === 'berry') n++; return n; };

    // ── r36 THE PHENOLOGY — feast/famine waves, not a drip. The campers'
    // cure is LITERATURE, not taste:
    //   - mast seeding (Kelly 1994; Kelly & Sork 2002): high interannual
    //     variance + partial synchrony — boom crops the herd cannot strip,
    //     lean years that force travel between patches;
    //   - phenology (temp/moist-driven flushes): flowering spring, ripening
    //     summer, mast autumn, rest winter — one smooth curve, never zero;
    //   - Janzen-Connell seed shadows: recruitment AWAY from the parent —
    //     the constant halo was the canopy buffet (the camping!);
    //   - cohort ripening: fruits drop in batches — a patch is a FEAST then
    //     bare, the marginal-value patch cycle (Charnov 1976).
    const hash01 = (n) => { const x = Math.sin(n) * 43758.5453; return x - Math.floor(x); };
    // r36c: the CLIMATE is the seasonality — the legacy grow() (temp-driven,
    // 0.22 floor, 39% of the year famine-cull) IS the seasonal curve; the
    // first hand-rolled sinusoid duplicated it with a wrong mean and broke
    // flux parity three ways. Phenology = climate x mast-year x desync.
    const growAt = (ph) => {
      const temp = 0.5 + 0.5 * Math.sin(2 * Math.PI * ph - Math.PI / 2);
      return Math.max(0.22, (temp - 0.15) / 0.85);
    };
    const yearQ = (year, seed) => 0.55 + 0.9 * hash01(year * 7.13 + seed * 31.7); // shared year, personal tilt
    const seasonOf = () => {
      const c = climate();
      const yr = c?.yearTicks ?? 10800;
      // THE CLIMATE'S OWN CLOCK (r141 fix): the birth-phase offset is REAL —
      // the naked tick ratio rotated the whole phenology -90deg against the
      // weather (trees fruiting through the true winter; the r36 parity was
      // mean-based and never saw the phase). one calendar for vigor AND lock.
      return { year: Math.floor(time.tick / yr), ph: c?.yearPhase ?? ((time.tick / yr) % 1) };
    };
    /** the orchard's season lock (user): trees set fruit in the SUMMER quarter
     *  only — full at its center, a cosine shoulder into the neighbors, silence
     *  all winter. the shrubs' autumn table keeps its own shift, un-gated. */
    const summerGate = (ph) => {
      const x = (((ph - 0.375) % 1) + 1) % 1; // the year clock — summer centers .375 (the birth season's quarter)
      const d = Math.min(x, 1 - x);
      if (d >= 0.175) return 0;
      return d <= 0.125 ? 1 : 0.5 * (1 + Math.cos(((d - 0.125) / 0.05) * Math.PI));
    };
    /** fruiting multiplier for a plant this tick — the whole weather.
     *  EXACT flux parity with the legacy regime at yearQ mean 1.0: same
     *  grow() floor and mean, the mast variance rides ON it. phaseShift
     *  slides a plant along the climate year (shrubs: winter shoulder). */
    const phenology = (plant, phaseShift = 0) => {
      if (S.get('grove.phenology') === false) return 1;
      const { year, ph } = seasonOf();
      const idH = hash01(String(plant.id ?? 'x').split('').reduce((a, c) => a + c.charCodeAt(0), 0) * 3.1);
      const q = yearQ(year + idH * 0.3, idH); // partial synchrony (conspecifics desync)
      // x0.62 THE LEAN DIRECTIVE (r36c): the herd's climb transient eats the
      // window — flux scales the climb rate, and the oracle samples t16k
      // mid-climb. 0.62 keeps the trap-era cull pace: herd ~150 at the
      // window, ground stock fat. (r36b probes: 1.04->herd 550 tails 8;
      // 0.72->tails 24-43; the stock is herd-invariant at K, the CLIMB
      // is the dial the window sees.)
      return Math.max(0.10, growAt(((ph + idH * 0.05 + phaseShift) % 1 + 1) % 1) * q) * 0.54;
    };
    /** the windfall radius: Janzen-Connell — half near the crown, half far */
    const scatter = (x, y) => {
      const r = simRandom() < 0.5 ? 8 + simRandom() * 30 : 30 + Math.pow(simRandom(), 1.6) * 95;
      const a = simRandom() * Math.PI * 2;
      return [x + Math.cos(a) * r, y + Math.sin(a) * r];
    };
    const shedCohort = (t, n, type = 'fruit', e = null) => { // feast, then bare (MVT)
      for (let i = 0; i < n && t.fruit > 0; i++) {
        if (type === 'fruit' && stockNow() >= state.cap()) break; // THE CEILING (r141c, the r7i dial restored): ground saturated — the crown KEEPS the harvest, apples stay visible on the tree
        t.fruit--;
        const [x, y] = scatter(t.x, t.y);
        spawnItem(type, x, y, e ?? state.energy() / state.granule());
      }
    };

    // ── the orchards, whole the whole food cycle (r8g): canopies fill by
    // growth, windfall sheds UNDER the mother, mast years flood the recovery
    // when the ground is bare. No ground spawner — no tree, no apple.
    let stockCache = -1, stockAt = -1e9;
    const stockNow = () => {
      if (time.tick - stockAt > 16) { stockAt = time.tick; stockCache = groundFruit(); }
      return stockCache;
    };
    ctx.every('tick:metabolism', () => {
      const grow = climate()?.growth?.() ?? 1;
      // rot: fallen fruit softens and goes — no eternal stockpiles. r35: seeds
      // rot TOO; r36: berries are tender — half the fruit ttl, no cellar
      if ((time.tick & 63) === 0) {
        // r56 cataclysm: blown-flat trees decay back into the soil — the glade
        // heals, the orchard replants. (fallenT set by the shockwave pass.)
        for (const t of treesOf()) {
          if (t.fallen != null && time.tick - t.fallenT > 2400) { world.remove(t); continue; }
        }
        const ct = climate()?.temp ?? 1;
        const keep = state.ttl() * (0.45 + 0.55 * ct); // the frost eats the windfall (user): winter ground stock rots fast, summer parity — the r8 cellar retires
        const keepSeed = Math.max(150, state.ttl() * 0.3); // seeds are promises, not pantries
        const keepBerry = Math.max(120, state.ttl() * 0.18);
        for (const it of world.all('item')) {
          const age = time.tick - (it.born ?? 0);
          if (it.type === 'fruit' && age > keep) world.remove(it);
          else if (it.type === 'seed' && age > keepSeed) world.remove(it);
          else if (it.type === 'berry' && age > keepBerry) world.remove(it);
        }
      }
      if ((time.tick & 7) === 0) {
        const mast = stockNow() < 30 ? 2 : 1; // bare ground => the orchard floods (recovery)
        const calPh = seasonOf().ph; // the season lock's calendar — one read per tick
        for (const t of treesOf()) {
          if (time.tick - (t.born ?? 0) < state.mature()) continue; // saplings wait
          // r36: the PHENOLOGY multiplier — season curve x mast-year quality
          // x the winter floor (the seasonality verdict stands: lean, never
          // barren). phenology off => the legacy flat 0.22-floor regime.
          const ph = phenology(t);
          const gate = summerGate(calPh); // THE SEASON LOCK (user): fruit sets in the summer window only — the winter orchard is barren, famine is real
          const vigour = state.phenologyOn() ? Math.max(0.10, ph) * gate * mast : Math.max(0.22, grow) * gate * mast;
          const wet = tz()?.wetAt?.(t.x, t.y) ?? 0; // r11d: the cistern halo -- the canal payoff closes here
          t._acc += 8 * state.fruitRate() * state.rate() * vigour * (1 + state.wetGain() * wet);
          if (t._acc >= 1 && t.fruit < t.cap) { t._acc -= 1; t.fruit++; }
          // r36 COHORT windfall: a heavy crown drops 2-3 at once, Janzen-
          //Connell scatter — feast then bare; the patch cycle forces travel
          if (t.fruit > 2 && gate > 0 && simRandom() < 0.028 * state.rate() * gate) shedCohort(t, 2 + ((simRandom() * 2) | 0)); // the windfall rides the season — no winter ground rain (user)
          if (gate === 0 && t.fruit > 0 && (time.tick & 63) === 0) t.fruit--; // the wither: the off-season pool dies ON the branch, no ground item — the tree enters spring bare
        }
        // the understory: shrubs fruit on the OPPOSITE phase (autumn-heavy,
        // winter shoulder) — the lean seasons' second table, and a second
        // color in the umwelt (the complexity/cognition literature)
        for (const sh of world.all('shrub')) {
          const ph = phenology(sh, 0.5); // half-year offset: autumn/winter peak
          sh._acc += 8 * 0.020 * state.rate() * Math.max(0.08, ph) * (state.phenologyOn() ? 1 : Math.max(0.22, grow));
          if (sh._acc >= 1 && sh.fruit < sh.cap) { sh._acc -= 1; sh.fruit++; }
          if (sh.fruit >= 2 && simRandom() < 0.05) shedCohort(sh, 1, 'berry', Math.max(6, state.energy() * 0.5));
        }
      }
    });

    // the orchard, as one move: mature laden trees shedding windfall at their
    // feet — the founders land under food, the world starts honest (r8g).
    // FACTORED (r22): the seed slider rebuilds the ground under standing
    // scenery — trees locked to the old fields strand in water/rock — so the
    // orchard replants itself on every terrain:rebuilt.
    const plantOrchard = () => {
      // cr2 P1-2: the dial's promise IS the boot — the creator ghosts trees at
      // grove.treeRatio × plantable (the share law, ≈117 on the default world)
      // while this planted a 24·areaScale grove and left the ratio as a mere
      // late-game ceiling: design a forest, get a park. treeCap already rides
      // the same census, so boot = ceiling = the preview's verdict.
      const target = Math.max(8, state.treeCap());
      const maxTries = Math.max(8000, target * 20); // the dial scales the hunt too — 12% on a huge world is thousands
      let planted = 0, tries = 0;
      while (planted < target && tries < maxTries) {
        tries++;
        const x = 20 + simRandom() * (world.width - 40), y = 20 + simRandom() * (world.height - 40);
        if (!plantable(x, y)) continue;
        if (api.plantTree(x, y)) {
          const tr = treesOf().at(-1);
          if (tr) {
            tr.born = time.tick - 4000;
            tr.fruit = Math.max(1, tr.cap - 1 - ((simRandom() * 2) | 0)); // laden, never over cap
            for (let w = 0; w < 2; w++) shedFruit(tr.x, tr.y); // founder feast, granule-aware (r10bl)
          }
          planted++;
        }
      }
    };
    // r36 the UNDERSTORY: berry shrubs on forest edge + moist grass, never
    // under a crown (gap colonization — the shade-tolerant successor; the
    // Janzen-Connell distance from the trees keeps a real understory layer)
    const nearTree = (x, y, r) => treesOf().some((t) => Math.hypot(t.x - x, t.y - y) < r);
    const plantUnderstory = () => {
      const cap = state.shrubCap(); // the plantable-share census (r57.6)
      if (!cap) return;
      let planted = 0, tries = 0;
      while (planted < cap && tries < 12000) {
        tries++;
        const x = 12 + simRandom() * (world.width - 24), y = 12 + simRandom() * (world.height - 24);
        const t = ctx.kernel.get('terrain')?.sample?.(x, y);
        if (!t || (t.type !== B.FOREST && !(t.type === B.GRASS && (t.moist ?? 0) > 0.62))) continue;
        if (nearTree(x, y, 46)) continue;
        world.add({ kind: 'shrub', x, y, r: 3.4, fruit: 1 + ((simRandom() * 2) | 0), cap: 2 + ((simRandom() * 2) | 0), born: time.tick - 4000, _acc: 0 });
        planted++;
      }
    };
    ctx.every('boot:populate', () => { plantOrchard(); plantUnderstory(); });
    ctx.on('terrain:rebuilt', () => {
      state.plantableN = -1; // the census recounts — the density means the same on any world (r57.6)
      for (const t of treesOf()) world.remove(t);
      for (const s of world.all('shrub')) world.remove(s);
      plantOrchard();
      plantUnderstory();
    });

    // gut dispersal: the eater is the gardener (creature emits on fruit eat).
    // r35: 0.35→0.18 — seeds piled into confetti; a fifth of meals garden.
    ctx.on('flora:fruitEaten', ({ x, y }) => {
      if (simRandom() < 0.18) spawnItem('seed', x + (simRandom() - 0.5) * 14, y + (simRandom() - 0.5) * 14);
    });
    ctx.log('info', 'the orchard stands — fruit by season, seed by gut, winter rests', 'flora');
  },
};
