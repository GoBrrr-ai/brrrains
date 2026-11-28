// src/plugins/creature.js — the animal body: phenotype from genome, senses,
// locomotion, actions, metabolism. Reproduction/death/speciation live in
// ecology.js; this plugin emits intents ('fa:mate', 'fa:fission', 'fa:death')
// and owns bodies only. Minds (pluggable!) turn observations into actions.
//
// r2-full: hot scalar state lives in SoA typed-array columns (core/soa.js).
// Creature objects are prototype facades — every `c.energy` style access reads
// the columns through the slot index, so plugins keep their object syntax
// while tick phases iterate packed dense slots. Columns are the single source
// of truth; the facade is a view.

import { clamp, TAU, wrap, simRandom } from '../core/util.js';

/** ~0.005 rad polynomial atan2 — 3–4× libm, plenty for retinal binning (r6). */
const HALF_PI = 1.5707963267948966;
const atan2Fast = (y, x) => {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  const mx = ax > ay ? ax : ay, mn = ax < ay ? ax : ay;
  const u = mn / (mx || 1e-12);
  let a = u / (1 + 0.28125 * u * u);
  if (ay > ax) a = HALF_PI - a;
  if (x < 0) a = Math.PI - a;
  return y < 0 ? -a : a;
};
import {  phenotype, randomGenome, N_GENES, mutateBody, randomBody, bodyMass, geneDistance, DIET_HERBIVORE } from '../core/genome.js';
import { BIOME_PHYS, T_WATER_MAX, T_ROCK_MIN } from '../core/biomes.js'; // the biome contract — core, graph-visible (audit)
import { N_OBS, N_OUT, complexity, mutate, blendRows, renormalize, ACT_BIT, actToBits, PATCH_A, PATCH_HALF } from '../core/neural.js';
import { makeStore, F_DEAD, F_SLEEP, F_REST, F_JUV, F_HASACT, F_STARVED } from '../core/soa.js';

    const ph = (g) => ({
  size: phenotype.size(g[0]),
  speed: phenotype.speed(g[1]),
  vision: phenotype.vision(g[2]),
  diet: g[3], aggression: g[4],
  metabolism: phenotype.metabolism(g[5]),
  libido: g[6], fear: g[7],
  longevity: phenotype.longevity(g[8]),
  hue: phenotype.hue(g[9]), pattern: g[10],
  finSize: g[11], spikes: g[12], eyeSize: g[13],
  h1: phenotype.hidden1(g[14]), h2: phenotype.hidden2(g[15]),
  h3: phenotype.hidden3(g[25]), // r10: third hidden width — 0 collapses the layer
  mem: phenotype.mem(g[24]),
  rowEtaGain: phenotype.rowEtaGain(g[28]),
  rowEtaTilt: phenotype.rowEtaTilt(g[29]),
  visionSpan: phenotype.visionSpan(g[16]), care: phenotype.care(g[17]),
  beg: phenotype.beg(g[18]), shareTol: phenotype.shareTol(g[19]),
  gait: phenotype.gait(g[20]), legs: phenotype.legs(g[21]),
  limbLen: phenotype.limbLen(g[22]), loud: phenotype.loud(g[23]),
});

// retinal geometry (r10e): NO rays — a 3x3 egocentric polar patch. 3 bearing
// sectors over ±80° (centers ±53°,0), 3 range rings at thirds of the vision
// gene. The FOV gene still widens/narrows the cone: the rear hemisphere is
// unseen (Olson et al. 2016, arXiv:1602.08802 — stalking works).
// the patch geometry (A, HALF) lives in core/neural — the obs contract's
// spatial half; creature and render read the same sectors (audit)
const PATCH_COS = PATCH_A.map(Math.cos), PATCH_SIN = PATCH_A.map(Math.sin);
// ray-kind ordinal (r6k): what the ray's eye catches — the −1 ambiguity resolved
// kinship from the parents registry — hoisted (r6m): was per-think closure
const relTo = (a, b) => {
  if (!a.parents?.length || !b.id) return -1;
  if (a.parents.includes(b.id)) return 1;
  if (b.parents?.includes(a.id)) return 0.5;
  if (b.parents?.length && a.parents.some((p2) => b.parents.includes(p2))) return 0;
  return -0.33;
};

export const creaturePlugin = {
  id: 'creature',
  version: '3.0.0',
  requires: ['world', 'time', 'settings', 'flora', 'minds'],
  setup(ctx) {
    const world = ctx.deps.world;
    const time = ctx.deps.time;
    const flora = ctx.deps.flora;
    const terrain = () => ctx.kernel.get('terrain');

    // -- the SoA store (r2-full) ----------------------------------------------
    // Hot scalar state, one typed column per field, Float64 throughout (no
    // int-truncation surprises in cooldown math). Ref-valued hot fields (carry,
    // body) ride plain slot-indexed arrays. `snph` is the sense-parity hash,
    // 255 = compute-on-first-tick (id isn't assigned until world.add).
    // worker-ownership flag, carryI encoded carry, sightP/K/F semantic-target
    // world-seqs — all written by whichever side senses (main or worker).
    const st = makeStore({
      x: Float64Array, y: Float64Array, heading: Float64Array, vel: Float64Array,
      energy: Float64Array, maxEnergy: Float64Array, age: Float64Array, dist: Float64Array,
      mateCool: Float64Array, attackCool: Float64Array, careCool: Float64Array,
      callCool: Float64Array, digCool: Float64Array, sniffCool: Float64Array, damageFlash: Float64Array,
      mood: Float64Array, ePrev: Float64Array, // r10n: last-sensed energy — the dot channel
      actTurn: Float64Array, actThrust: Float64Array, actShare: Float64Array, actBeg: Float64Array,
      size: Float64Array, speed: Float64Array, metabolism: Float64Array, visionSpan: Float64Array,
      longevity: Float64Array, legs: Float64Array, mass: Float64Array, brainComplexity: Float64Array, nurtured: Float64Array,
      kills: Float64Array, meals: Float64Array, children: Float64Array,
      flags: Uint8Array, actBits: Uint16Array, snph: Uint8Array, // r11i: u8 capped at bit7 -- grab(256)/drop/dig/call/sleep NEVER existed in the columns; the r10cy '4 act-bits unused' was this
      carryI: Uint8Array,
      sightP: Int32Array, sightK: Int32Array, sightF: Int32Array,
    }, 8192); // r10j: plain arrays — the worker bridge is gone, SAB ballast freed
    const C = st.cols;
    const carryR = [], bodyR = []; // slot-indexed refs — sparse arrays grow silently

    // The facade prototype: accessors bridge the classic `c.field` syntax onto
    // columns. One hidden class for every creature → monomorphic sites everywhere.
    const CreatureProto = {};
    const acc = (name, col = name) => Object.defineProperty(CreatureProto, name, {
      get() { return C[col][this._i]; },
      set(v) { C[col][this._i] = v; },
    });
    for (const n of ['x', 'y', 'heading', 'vel', 'energy', 'maxEnergy', 'age', 'dist', 'mood',
      'mateCool', 'attackCool', 'callCool', 'digCool', 'sniffCool', 'damageFlash',
      'nurtured', 'kills', 'meals', 'children', 'brainComplexity']) acc(n);
    acc('careCd', 'careCool'); // public name → careCool column
    Object.defineProperty(CreatureProto, 'dead', { get() { return !!(C.flags[this._i] & F_DEAD); } });
    Object.defineProperty(CreatureProto, 'reward', {
      /** Event-valence valve (r6j): consumed by the next plasticity tick. */
      value(v) {
        if (typeof v !== 'number' || !Number.isFinite(v)) return;
        this.mindInstance?.reward?.(v);
      },
    });
    Object.defineProperty(CreatureProto, 'sleeping', {
      get() { return !!(C.flags[this._i] & F_SLEEP); },
      set(v) { if (v) C.flags[this._i] |= F_SLEEP; else C.flags[this._i] &= 0xFF ^ F_SLEEP; },
    });
    Object.defineProperty(CreatureProto, 'resting', { get() { return !!(C.flags[this._i] & F_REST); } });
    Object.defineProperty(CreatureProto, 'juvenile', { get() { return !!(C.flags[this._i] & F_JUV); } });
    // carry (r8c resurrection): the hands act died in r7i but carrying didn't —
    // resources.js ground-pickup sets it, eat/beg clears or spends it here, the
    // renderer draws the bundle, persistence round-tries it. Not a vestige.
    Object.defineProperty(CreatureProto, 'carry', {
      get() { return carryR[this._i] ?? null; },
      set(v) { // int mirror for the worker's carrying obs (0 none 1 fruit 2 seed 3 stone)
        carryR[this._i] = v ?? null;
        C.carryI[this._i] = v == null ? 0 : v === 'fruit' ? 1 : v === 'seed' ? 2 : v === 'stone' ? 3 : 4; // r36: berry rides 4 — carriable, eaten as other
      },
    });
    // species → int column (worker kin/foe classification); the object stays
    // the single truth for UI/ecology, the int mirrors it per assignment.
    Object.defineProperty(CreatureProto, 'species', {
      get() { return this._sp ?? null; },
      set(sp) { this._sp = sp; } // r10j: worker int-coding gone with the bridge
    });
    Object.defineProperty(CreatureProto, 'body', {
      get() { return bodyR[this._i] ?? null; },
      set(b) { // mass is a column: anatomy changes are rare, metabolism reads it per tick
        bodyR[this._i] = b;
        const p = this.pheno;
        C.mass[this._i] = b ? bodyMass(b) + ((p?.legs ?? 0) * (p?.limbLen ?? 0) * 0.06) : 0;
      },
    });
    Object.defineProperty(CreatureProto, 'lastAction', {
      get() { // materialized on demand — hot phases read the columns directly
        const s = this._i;
        if (!(C.flags[s] & F_HASACT)) return null;
        const b = C.actBits[s];
        return {
          turn: C.actTurn[s], thrust: C.actThrust[s],
          eat: !!(b & ACT_BIT.eat), attack: !!(b & ACT_BIT.attack), mate: !!(b & ACT_BIT.mate),
          mood: C.mood[s], share: C.actShare[s], beg: C.actBeg[s],
          grab: !!(b & ACT_BIT.grab), drop: !!(b & ACT_BIT.drop), dig: !!(b & ACT_BIT.dig), call: !!(b & ACT_BIT.call), sleep: !!(b & ACT_BIT.sleep),
        };
      },
    });

    /** The facade. Cold identity/heredity on the instance, hot state in columns. */
    /** The facade: cold identity/heredity on the instance, hot state in columns.
     * One hidden class for every creature — accessors must be linked BEFORE
     * the first `new`, so the prototype assignment precedes all instantiation. */
    Creature.prototype = CreatureProto;
    function Creature(o) {
      this._i = st.claim(this);
      C.snph[this._i] = 255; // parity hash: computed on first tick (id arrives at world.add)
      C.flags[this._i] = 0;
      this.kind = 'creature';
      this.genes = o.genes;
      this.pheno = o.ph; // ← before body: the mass setter reads legs/limbLen
      this._sp = null;
      this.species = o.species ?? null;
      this.mindId = o.mindId;
      this.sex = simRandom() < 0.5 ? 'f' : 'm'; // r10ac seeded
      this.generation = o.generation ?? 1;
      this.parents = o.parents ?? null;
      this.mindInstance = null; this.brain = null;
      this.obs = new Float32Array(N_OBS);
      this.sight = { plant: null, kin: null, foe: null };
      this.name = null; this.publishedId = null;
      this.parentsCount = 0;
      this.llmAction = null; this.llmWhy = null; this.lastLlmAction = null; this.jevAction = null;
      // hot columns
      const s = this._i;
      C.x[s] = o.x; C.y[s] = o.y;
      C.heading[s] = simRandom() * TAU; C.vel[s] = 0;
      C.energy[s] = o.energy; C.maxEnergy[s] = 130 + o.ph.size * 7;
      C.age[s] = 0; C.dist[s] = 0;
      C.mateCool[s] = 60; C.attackCool[s] = 0; C.careCool[s] = 0; C.callCool[s] = 0;
      C.digCool[s] = 0; C.sniffCool[s] = 0; C.damageFlash[s] = 0;
      C.mood[s] = 0; C.ePrev[s] = o.energy; // r10n: dot channel baseline
      C.actTurn[s] = 0; C.actThrust[s] = 0; C.actShare[s] = 0; C.actBeg[s] = 0;
      C.actBits[s] = 0;
      C.size[s] = o.ph.size; C.speed[s] = o.ph.speed; C.metabolism[s] = o.ph.metabolism;
      C.visionSpan[s] = o.ph.visionSpan; C.longevity[s] = o.ph.longevity; C.legs[s] = o.ph.legs;
      C.kills[s] = 0; C.meals[s] = 0; C.children[s] = 0; C.nurtured[s] = 0;
      C.brainComplexity[s] = 1;
      C.carryI[s] = 0; C.sightP[s] = -1; C.sightK[s] = -1; C.sightF[s] = -1;
      this.body = mutateBody(null, simRandom); // r10ac seeded
      this.bornTick = o.bornTick ?? 0;
      this.lineage = []; // filled by ecology on birth; genesis stays empty
    }

    const api = { pheno: ph };

    Object.assign(api, {
      /** Spawn a creature. opts: {genes?, x?, y?, mindId?, species?, generation?, via?} */
      spawn(opts = {}) {
        const genes = opts.genes ?? randomGenome(simRandom); // r10ac
        while (genes.length < N_GENES) genes.push(0.5); // legacy 16-float dna — new genes neutral (CR P2)
        const p = ph(genes);
        const mindDef = ctx.kernel.registry('minds').get(opts.mindId ?? 'neural')
          ?? ctx.kernel.registry('minds').get('instinct');
        const c = new Creature({
          genes, ph: p, mindId: mindDef.id,
          x: opts.x ?? world.width / 2, y: opts.y ?? world.height / 2,
          energy: opts.energy ?? 150,
          species: opts.species ?? null,
          generation: opts.generation ?? 1,
          parents: opts.parents ?? null,
        });
        // no drowning at birth (user r6c): god-tools/tests/hybrids may aim at
        // water or rock — spiral to the nearest walkable cell; no-op headless
        const tz0 = ctx.kernel.get('terrain');
        if (tz0?.sampleInto && world.width) {
          const s0 = { type: 0, drag: 1, solid: false };
          tz0.sampleInto(c.x, c.y, s0);
          if (s0.type <= 1 || s0.type >= 6) {
            let spot = null;
            for (let rr = 8; rr <= 96 && !spot; rr += 8) {
              for (let a = 0; a < 8 && !spot; a++) {
                const ang = (a / 8) * Math.PI * 2 + rr * 0.37;
                const x2 = (c.x + Math.cos(ang) * rr + world.width) % world.width;
                const y2 = (c.y + Math.sin(ang) * rr + world.height) % world.height;
                tz0.sampleInto(x2, y2, s0);
                if (s0.type > 1 && s0.type < 6) spot = { x: x2, y: y2 };
              }
            }
            if (spot) { c.x = spot.x; c.y = spot.y; }
          }
        }
        world.add(c);
        if (opts.name) c.name = opts.name; // the menagerie ride-along (cr2 P1-1) — the creator's name survives the spawn
        const pr = c.parents ?? [];
        C.snph[c._i] = ((c.id?.length ?? 0) + (c.id?.charCodeAt(1) ?? 1)) & 3; // eager parity — worker can't lazy-derive
        const mind = mindDef.create?.(c) ?? null;
        c.mindInstance = mind;
        c.brain = mind?.brain ?? null;
        C.brainComplexity[c._i] = c.brain ? complexity(c.brain) : 1;
        ctx.emit('fa:born', { creature: c, via: opts.via ?? 'seed' });
        return c;
      },

      /** Contact test against another entity (creature or plant radius). */
      touching(c, e) {
        if (!e) return false;
        const d = world.delta(C.x[c._i], C.y[c._i], e.x, e.y);
        // items get a muzzle: a point-touch on sparse ground starves the
        // mouth physics (encounter margin was 1.3x, famine by arithmetic).
        // r10c: 6 → 10 — the r8 class of fix; conversion was 1.1% of eat-intents
        const r = c.pheno.size + (e.pheno?.size ?? e.r ?? 3) + (e.pheno ? 1 : 10);
        return d.dx * d.dx + d.dy * d.dy < r * r;
      },

      /** Release every slot — the pre-clear hook for mid-run load/new (the
       * third CR's IMP2): world.clear('creature') drops the entities from the
       * index, but the SoA dense list keeps their slots — without this, the
       * tick phases raise the old population as ghosts until starvation. */
      releaseAll() {
        let n = 0;
        while (st.n) { st.release(st.dense[0]); n++; }
        return n;
      },

      /** Worker bridge payload — fresh refs; re-fetched on every grow. */
      workerPayload() { return { cols: C, dense: st.dense }; },

    });

    // patch-bin LUT: one array load replaces angle compares per sighted entity
    const PATCH_BINS = 64;
    const PATCH_BIN = new Uint8Array(PATCH_BINS).fill(3);
    for (let b = 0; b < PATCH_BINS; b++) {
      const rel = (b + 0.5) / PATCH_BINS * TAU - Math.PI;
      for (let r = 0; r < 3; r++) {
        if (Math.abs(rel - PATCH_A[r]) <= PATCH_HALF) { PATCH_BIN[b] = r; break; }
      }
    }
    const patchBinOf = (rel) => {
      let b = ((rel + Math.PI) * PATCH_BINS / TAU) | 0;
      if (b >= PATCH_BINS) b = PATCH_BINS - 1;
      return PATCH_BIN[b];
    };
    const SENSE_BUDGET = 96; // entities scanned per sense — in crushes, nearest-cell-first keeps the best targets (perf round)
    // patch scratch — per-cell nearest-body tiebreak + content, zero-alloc
    const pBodyD2 = new Float64Array(9), pBody = new Float32Array(9), pFood = new Float32Array(9), pPass = new Float32Array(9);
    const maskCache = new Map(); // r10cy: parsed obs masks, keyed by the raw setting string
    const SAMPLE = { type: 0, drag: 1, solid: false, fertile: 0, food: 0, alarm: 0, elev: 0, moist: 0 }; // terrain scratch
    const AHEAD = { type: 0, drag: 1, solid: false }; // look-ahead scratch (r9)

    // -- the retinal scan, closure-free (r2b) ----------------------------------
    // world.eachInto fills shared scratch; this loop rejects on registers and
    // touches the entity only on cone-pass. The old path paid a closure
    // invocation per probe — measurable at herd density (profiled).
    api.sense = (c, tsvc) => {
      const s = c._i;
      const vis = c.pheno.vision * rangeK, o = c.obs;
      const halfSpan = c.pheno.visionSpan / 2;
      // patch pads — reset per sense, zero allocation in the hot loop (r10e)
      pBodyD2.fill(Infinity); pBody.fill(0); pFood.fill(0);
      const invVis = 1 / vis;
      const v3 = vis * vis / 9, v3x4 = v3 * 4; // patch ring edges: thirds of vision²
      // self state once, from the columns (r2) — the scan below reads neighbors
      const px = C.x[s], py = C.y[s];
      const heading = C.heading[s], myVel = C.vel[s];
      // heading frame, hoisted — the FOV test is a DOT PRODUCT against the
      // cosine cone: no atan2 on rejected probes (r6; the old path trig'd
      // every neighbor). cos^2 form avoids the sqrt too.
      const hx = Math.cos(heading), hy = Math.sin(heading);
      const cosHalf2 = Math.cos(halfSpan) ** 2;
      const narrow = halfSpan <= 1.5707963267948966; // dot prefilter valid <=90
      // the near field (r8k): a whisker disc around the body — contact-range
      // objects are FELT at any angle, or a flank-touching apple is invisible
      // to a narrow cone and the eat chain starves next to lunch
      const nearR = phenotype.nearField(c.pheno.size);
      const nearR2 = nearR * nearR;
      let budget = budgetCap;
      let crowd = 0, pl = null, kin = null, foe = null;
      let fuD2 = Infinity, fuRel = 0; // the snout: nearest fruit/seed, any bearing (r10c)
      let plD = Infinity, kinD = Infinity, foeD = Infinity;
      const nHits = world.eachInto(px, py, vis, null);
      const HE = world.hits.e, HD = world.hits.d2, HX = world.hits.dx, HY = world.hits.dy;
      const mySpecies = c.species;
      for (let i = 0; i < nHits; i++) {
        const e = HE[i];
        if (e === c || e.dead) continue;
        if (--budget < 0) break; // EVERY probe counts — crush bound (r5)
        const d2 = HD[i], dx = HX[i], dy = HY[i];
        const near = d2 < nearR2; // the whisker field sees all sides, up close
        const dot = dx * hx + dy * hy;
        if (!near && narrow && (dot < 0 || dot * dot < cosHalf2 * d2)) continue; // cheap cone reject
        // rel in creature frame, wrapped by construction (atan2 domain)
        const rel = atan2Fast(hx * dy - hy * dx, dot);
        if (!near && (rel > halfSpan || rel < -halfSpan)) continue;
        const kind = e.kind;
        if (kind === 'creature') {
          crowd++;
          if (e.species === mySpecies) { if (d2 < kinD) { kinD = d2; kin = e; } }
          else if (d2 < foeD) { foeD = d2; foe = e; }
        } else if (kind === 'plant' || kind === 'tree' || kind === 'shrub' || (kind === 'item' && (e.type === 'fruit' || e.type === 'seed' || e.type === 'berry'))) { // r8: trees ARE the flora; r36: shrubs + berries join the umwelt
          if (d2 < plD) { plD = d2; pl = e; }
          // the snout tracks FRUIT specifically — a nearer trunk must not mask the meal
          if (kind === 'item' && d2 < fuD2) { fuD2 = d2; fuRel = rel; }
        }
        // the patch bin (r10e): bearing sector x range ring — a MAILBOX, not a
        // nearest-wins ray: every sighted entity lands in its cell, occlusion
        // only where geometry actually hides it
        const rb = patchBinOf(rel);
        if (rb < 3) {
          const ring = d2 < v3 ? 0 : d2 < v3x4 ? 1 : 2;
          const cell = rb * 3 + ring;
          if (kind === 'creature') {
            if (d2 < pBodyD2[cell]) { pBodyD2[cell] = d2; pBody[cell] = e.species === mySpecies ? 1 : -1; }
          } else if (kind === 'item') {
            pFood[cell] = 1; // fruit/seed — the meal, where it lies
          } else if (kind === 'tree') {
            if (e.fruit > 0) pFood[cell] = Math.max(pFood[cell], 0.7); // the orchard, seen
            pBody[cell] = Math.max(pBody[cell], 0.3); // landmark/obstacle
          } else if (kind === 'shrub') { // r36: the understory reads as food, half-promise
            if ((e.fruit ?? 0) > 0) pFood[cell] = Math.max(pFood[cell], 0.45);
            pBody[cell] = Math.max(pBody[cell], 0.2);
          } else if (kind === 'corpse') {
            pBody[cell] = Math.min(pBody[cell], -0.5); // meat, where it lies
          } else if (kind === 'plant') {
            pFood[cell] = Math.max(pFood[cell], 0.4);
          }
        }
      }

      // semantic targets — cone-visible only: what you can't see can eat you
      c.sight.plant = pl; c.sight.kin = kin; c.sight.foe = foe;
      // r6k umwelt: kinship + the other's state — nepotism, mate choice, challenge
      o[35] = kin ? relTo(c, kin) : -1;
      o[36] = kin ? clamp(kin.energy / (kin.maxEnergy || 1), 0, 1) * 2 - 1 : -1;
      o[37] = foe ? clamp(foe.energy / (foe.maxEnergy || 1), 0, 1) * 2 - 1 : -1;
      o[38] = kin ? (kin.sex === 'f' ? 1 : -1) : 0;
      C.sightP[s] = pl?.seq ?? -1; C.sightK[s] = kin?.seq ?? -1; C.sightF[s] = foe?.seq ?? -1;
      // the snout (r10c): bearing×confidence to the nearest fruit/seed — foraging
      // as a gradient the random-founder net can climb. pher.food is a trail of
      // PAST meals (cold-start empty); this is the present. 0,0 = no scent.
      if (fuD2 < Infinity) {
        const fuConf = 1 - Math.sqrt(fuD2) / vis;
        o[39] = fuConf * Math.sin(fuRel); o[40] = fuConf * Math.cos(fuRel);
      } else { o[39] = 0; o[40] = 0; }
      c.sightD2 = plD; // resolve reuses this — no second delta in the eat path
      c.crowd = crowd;

      o[0] = 1;
      o[1] = clamp(C.energy[s] / C.maxEnergy[s], 0, 1) * 2 - 1;
      o[2] = clamp(C.age[s] / c.pheno.longevity, 0, 1) * 2 - 1;
      o[3] = clamp(myVel / Math.max(0.1, c.pheno.speed), 0, 1) * 2 - 1;
      o[4] = Math.sin(heading); o[5] = Math.cos(heading);
      o[6] = time.daylight * 2 - 1;
      const ph2 = tsvc?.sampleInto?.(px, py, SAMPLE);
      o[28] = (ph2?.food ?? 0) * 2 - 1;
      o[29] = (ph2?.alarm ?? 0) * 2 - 1;
      // contact tests from scan distances — zero allocations (perf round)
      const mySize = c.pheno.size;
      const touchD2 = (e, d2) => {
        if (!e) return false;
        const r = mySize + (e.pheno?.size ?? e.r ?? 3) + 1;
        return d2 < r * r;
      };
      o[30] = touchD2(pl, plD) ? 1 : -1;
      o[31] = touchD2(kin, kinD) || touchD2(foe, foeD) ? 1 : -1;
      o[32] = C.mood[s];
      // v3 ground truth: height/moisture/richness underfoot — terrain is legible
      o[33] = (ph2?.elev ?? 0) * 2 - 1;
      // r10di stage2: the moisture col CUT — the .77 duplicate; the soil twin carries the axis
      o[34] = (ph2?.fertile ?? 0.5) * 2 - 1;
      // hands: what is held
      // r10di TRIM: the carrying obs CUT — constant -1 in vivo (the audit); the hands economy lives on outside the net
      // terrain look-ahead (r9): the rays see entities only — walls, water and
      // the map edge were bump-discovered. Passability ~12/26/48px ahead along
      // the heading: normalized drag (grass ≈ +0.75 .. deep water 0), snow-solid
      // quartered, off-world = wall. Feels the ground BEFORE standing in it.
      const passAt = (x, y) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return 0; // NaN-safe (r9b)
        if (x < 0 || y < 0 || x > world.width || y > world.height) return 0; // the edge is a wall
        const t2 = tsvc?.sampleInto?.(x, y, AHEAD);
        if (!t2) return 0;
        const pass = clamp((2.4 - (t2.drag ?? 1)) / 1.6, 0, 1);
        return t2.solid ? pass * 0.25 : pass;
      };
      // the patch's ground channel (r10e): passability at each cell's polar
      // center — the r9 look-ahead generalized from a 1D strip to the 2D field
      for (let b = 0; b < 3; b++) {
        const ca = PATCH_COS[b], sa = PATCH_SIN[b];
        for (let r = 0; r < 3; r++) {
          const dd = (r + 0.5) * vis / 3;
          pPass[b * 3 + r] = passAt(px + ca * dd, py + sa * dd);
        }
      }
      // r10di stage3: the near/mid ground cells CUT — the far ring is the
      // lone in-patch terrain voice (the audit's measured .58-.1 redundancy);
      // the r10db grad dial survives on it: far = delta v mid when on.
      const grad = senseGrad; // r116-cr1: tick-hoisted
      for (let b = 0; b < 3; b++) o[7 + b] = grad ? pPass[b * 3 + 2] - pPass[b * 3 + 1] : pPass[b * 3 + 2] * 2 - 1;
      for (let cell = 0; cell < 9; cell++) {
        o[10 + cell] = pFood[cell] * 2 - 1;
        o[19 + cell] = pBody[cell];
      }
      // ears: the loudest voice in earshot (amp + bearing) — a cocktail-party
      // filter, one channel; third-rate by tick/slot remainder (r2b: the hear
      // r10n THE ROAM CURE: a straight mover's obs are static (census temporal
      // sd p25 0.046 -> out const -> blind cruise). energy.dot is the one
      // channel that always carries news — the fitness derivative itself.
      // r10di stage4: 43 obs — the audit's constants gone; legacy saves hydrate min-copy.
      // r10di s4: energy.dot CUT — the census flatty (sd .034); the efference
      // pair carries the temporal news; the ePrev mirror lives for diag tools
      C.ePrev[s] = C.energy[s];
      // r10t THE PIN CURE: efference copy — the net decided turn_t blind of
      // turn_{t-1}; a constant-out attractor is structurally unbreakable
      // without self-feedback (von Holst reafference). The input now carries
      // the act: empty-field dynamics can oscillate, dampen, or spin up.
      o[41] = C.actTurn[s];
      o[42] = C.actThrust[s];
      // r10di TRIM: the hear triple CUT — structurally silent in the meta (the audit); voices.js lives, the nets go deaf until E pays it back
      // r10cy the OBS MASK: the sensory audit's ablation dial — a comma list
      // of channel indices to flatten to 0 post-sense. Empty = bit-parity.
      // The audit instrument: zero a suspect channel, measure the world.
      const maskStr = senseMaskStr; // r116-cr1: tick-hoisted (the parsed-mask cache below still dedupes the split)
      if (maskStr) {
        let mask = maskCache.get(maskStr);
        if (!mask) {
          mask = new Uint8Array(N_OBS).fill(1);
          for (const tok of String(maskStr).split(',')) { const i = +tok; if (Number.isInteger(i) && i >= 0 && i < N_OBS) mask[i] = 0; }
          maskCache.set(maskStr, mask);
        }
        for (let i = 0; i < N_OBS; i++) if (!mask[i]) o[i] = 0;
      }
      return o;
    };

    ctx.provide(api);

    // -- activity tiers (r6/R4) on columns -------------------------------------
    // busy creatures tick every frame; cruisers ½; parked/sleeping ¼. Tier lifts
    // instantly on state transitions (damage, combat, starvation) — reactions
    // never lag where it matters. Observations go stale by ≤ lag ticks.
    // Density-scaled ladder (r2b): the minds cruise at FULL throttle (64%
    // sprint measured — effort lines are meaningless at density), so past
    // 1800 bodies tier-1 is EVENTS only: being bitten, starving-mobile.
    // Attackers, sprinters and cruisers ride tier-2 — resolve still runs
    // their strikes and movement every tick; only perception stale-izes.
    let tier1R = 0.45, tier4R = 0.1, attackLift = 1, dense = false, denseMul = 1;
    let senseGrad = false, senseMaskStr = ''; // r116-cr1: brain.groundGrad / brain.obsMask — tick-scoped, not per-creature
    // dense-ladder stretch (r2c): at high speed-multiplier the sim tick is a
    // fraction of wall time — tier cadences in ticks become absurd wall rates
    // (tier-2 = 240 Hz at 8×). The stretch keeps wall-perception sane; the
    // oracle runs at 1× where mul is 1. Same trade family as density tiering.
    const stretchFor = (speed) => (speed >= 8 ? 4 : speed >= 6 ? 2 : 1);
    const lagOfS = (s) => {
      if (C.damageFlash[s] > 0) return 1; // being bitten: see who it is NOW
      if (dense) {
        const m = denseMul;
        if (C.energy[s] / C.maxEnergy[s] < 0.25 && C.vel[s] > 0.1) return 1; // starving AND moving
        if (C.flags[s] & F_SLEEP) return 8 * m;
        return C.vel[s] / Math.max(0.2, C.speed[s]) < 0.18 ? 8 * m : 4 * m;
      }
      if (C.attackCool[s] > 0) return attackLift;
      const fl = C.flags[s];
      if (fl & F_SLEEP) return 4;
      const vel = C.vel[s];
      const r = vel / Math.max(0.2, C.speed[s]); // effort vs OWN stride
      // thresholds collapsed to 98% tier-1 (r6 retune)
      if (r < tier4R) return 4;
      if (r > tier1R) return 1;
      if (C.energy[s] / C.maxEnergy[s] < 0.25 && vel > 0.1) return 1; // starving AND moving
      return 2;
    };
    let budgetCap = SENSE_BUDGET; // population-scaled (r6): crushes tighten the retina
    const settings = () => ctx.kernel.get('settings'); // dial reader (r10bh: body.burn / sense.range)
    let burnK = 1, rangeK = 1; // phase-refreshed global multipliers — parity 1, set in their hooks
    const parityOf = (s) => { // (id.len + id[1]) & 3 — id arrives at world.add
      let p = C.snph[s];
      if (p === 255) { const id = st.owner[s]?.id; p = C.snph[s] = ((id?.length ?? 0) + (id?.charCodeAt(1) ?? 1)) & 3; }
      return p;
    };

    ctx.every('tick:sense', () => {
      const tsvc = ctx.kernel.get('terrain'); // hoisted — was a kernel.get per creature
      const t = time.tick;
      rangeK = settings()?.get?.('sense.range') ?? 1; // retinal-radius dial (r10bh cells); parity 1
      senseGrad = settings()?.get?.('brain.groundGrad') ?? false; // r116-cr1: hoisted — was a kernel.get+settings.get per creature-think
      senseMaskStr = settings()?.get?.('brain.obsMask') ?? '';
      const pop = world.count('creature');
      budgetCap = pop > 1300 ? Math.max(44, Math.round((SENSE_BUDGET * 1300) / pop)) : SENSE_BUDGET;
      // density ladder: past 1100 bodies tier-1 is events-only (sprint-cruise
      // is the norm, not an event — 64% measured), attackers ride tier-2, the
      // retina samples fewer probes in the crush. r116: 1800 → 1100 — the
      // boom-transient cliff measured at 1200+ (decide 3x, frames 28ms avg/71
      // max); the ladder must engage BEFORE the hole, not after it.
      if (pop > 1100) { dense = true; tier1R = 0.72; tier4R = 0.18; budgetCap = Math.min(budgetCap, 28); denseMul = stretchFor(time.speed ?? 1); }
      else { dense = false; denseMul = 1; tier1R = 0.45; tier4R = 0.1; attackLift = 1; }
      const D = st.dense, N = st.n, Own = st.owner;
      for (let i = 0; i < N; i++) {
        const s = D[i];
        if (C.flags[s] & F_DEAD) continue;
        if ((t + parityOf(s)) % lagOfS(s) !== 0) continue; // off-phase: keep last obs
        api.sense(Own[s], tsvc);
      }
    });

    ctx.every('tick:decide', () => {
      const t = time.tick;
      const D = st.dense, N = st.n, Own = st.owner;
      for (let i = 0; i < N; i++) {
        const s = D[i];
        const F = C.flags;
        if (F[s] & F_DEAD) continue;
        // parity + tier with sense (r5/r6): the brain thinks when its eyes do —
        // off-phase creatures hold last action; reactions quantised to the tier
        if ((t + parityOf(s)) % lagOfS(s) !== 0) continue;
        const c = Own[s];
        let act = null;
        const mind = c.mindInstance;
        if (mind?.decide) { try { act = mind.decide(c.obs, c); } catch (err) { console.error('mind error', err); } }
        C.actTurn[s] = clamp(act?.turn ?? 0, -1, 1);
        C.actThrust[s] = clamp(act?.thrust ?? 0, 0, 1);
        C.mood[s] = clamp(act?.mood ?? 0, -1, 1); // the social channel — see me, feel me
        C.actShare[s] = clamp(act?.share ?? 0, 0, 1); // green-beard giving
        C.actBeg[s] = clamp(act?.beg ?? 0, 0, 1); // child asking kin for food
        C.actBits[s] = actToBits(act); // the contract lives in core/neural (r8m)
        F[s] |= F_HASACT;
      }
    });

    // -- resolve: column-direct terrain (audit #2) ----------------------------
    // movement read terrain through a fresh sampleInto object per creature per
    // barrier probe; the cell tables are stable within a tick — hoist once,
    // index directly. Identical math: drag = BIOME_PHYS[t].drag·(1+w·.25).
    // the band edges (T_WATER_MAX/T_ROCK_MIN) ride in from core/biomes — one home (the CR)

    ctx.every('tick:resolve', () => {
      const resources = ctx.kernel.get('resources'); // hoisted — was a getter per creature (perf round)
      const tzTrample = ctx.kernel.get('terrain')?.trample;
      const tNow = time.tick; // act-execution parity (r2c)
      const voices = ctx.kernel.get('voices');
      const settings = ctx.kernel.get('settings');
      const trampleK = settings?.get?.('terrain.trample') ?? 1; // herd-wear scale (r7e)
      const barriers = settings?.get?.('world.barriers') ?? true; // water/mountain walls (objective 2)
      const wallSolid = settings?.get?.('walls.solidHeight') ?? 1; // stones needed to block (objective 6)
      const wrapEdges = settings?.get?.('world.wrap') ?? false;
      const actCost = settings?.get?.('body.actionCost') ?? 1; // the creatures-tab dial — every priced act scales (r9)
      // hoisted to tick scope — was a closure allocated PER CREATURE PER TICK
      // (~150k closures/s at 2k pop; r5 hygiene). selfSolid passed per call.
      const G = terrain()?.grid;
      const GT = G?.type, GW = G?.wet, GCOLS = G?.cols, GROWS = G?.rows, GCELL = G?.cell;
      const terrHere = { type: 0, drag: 1, solid: false }, terrThere = { type: 0, drag: 1, solid: false };
      const terrAt = G
        ? (x, y, out) => {
            const cx = Math.min(GCOLS - 1, Math.max(0, Math.floor(x / GCELL)));
            const cy = Math.min(GROWS - 1, Math.max(0, Math.floor(y / GCELL)));
            const t = GT[cy * GCOLS + cx], phys = BIOME_PHYS[t];
            out.type = t; out.solid = phys.solid;
            out.drag = phys.drag * (1 + GW[cy * GCOLS + cx] * 0.25);
            return out;
          }
        : (x, y, out) => { const w = terrain()?.sampleInto?.(x, y, out); return w ?? out; };
      const blockedAt = (x, y, selfSolid) => {
        terrAt(x, y, terrThere);
        return barriers && !selfSolid && (terrThere.type <= T_WATER_MAX || terrThere.type >= T_ROCK_MIN) ? terrThere.type : 0;
      };
      const D = st.dense, N = st.n, Own = st.owner;
      // semantic targets arrive as world-seqs from whichever side sensed (main
      // or worker) — resolved here against the live seq map, staleness-safe
      const seqEntity = (q) => { if (q == null || q < 0) return null; const e = world.bySeq(q); return e && !e.dead ? e : null; };

      // S1 r10p: the eat resolution as a named seam — the resolve god-function
      // sheds its first organ. deps = the per-tick hoists above (settings,
      // actCost, seqEntity) via closure; one closure per TICK, not per creature.
      const resolveEat = (s, c) => {
          const p = c.pheno; // S1: the loop's binding doesn't reach in here
          let t2 = seqEntity(C.sightP[s]);
          // r10c: eat what's IN THE MOUTH, not what's nearest — a nearer tree
          // masked the fruit under it and the touch failed; conversion was 1.1%
          // of eat-intents. Touch-range item rescue (same muzzle as touching).
          if (!t2 || !api.touching(c, t2)) {
            const hit = world.nearest(C.x[s], C.y[s], C.size[s] + 9, 'item', (e) => (e.type === 'fruit' || e.type === 'seed' || e.type === 'berry') && !e.dead); // r36: the understory table
            if (hit?.e) t2 = hit.e;
          }
          // altricial maturation, inline from columns (r2): the juvenile ramp
          const effAge = C.age[s] - Math.min(600, C.nurtured[s] * 12);
          const prog = Math.min(1, effAge / (C.longevity[s] * 0.2));
          const juvenile = effAge < C.longevity[s] * 0.2;
          // the carrion nose only fires every 12 ticks — during a crash EVERY
          // creature intents eat with no plants; an unconditional 123px hash
          // walk each was the resolve killer at 2.6k (r5)
          if (C.sniffCool[s] > 0) C.sniffCool[s]--;
          // HANDS FIRST (r10c, user): a carried fruit/seed is food in reach —
          // grab-then-starve-holding-it was real. One meal per tick: the hand
          // meal preempts sight/corpse. The trophic wall holds (herbs only);
          // carried seed eaten = foregone planting, the husbandry trade-off.
          const carryI = C.carryI[s];
          if ((carryI === 1 || carryI === 2) && p.diet < DIET_HERBIVORE) {
            const ce = carryR[s]?.energy;
            let gotH = Number.isFinite(ce) && ce > 0 ? ce : settings?.get?.('grove.energy') ?? 15; // r10bl: entity-priced (granule); legacy fallback
            if (juvenile) gotH *= prog < 1 ? Math.min(1, 0.78 + 0.30 * prog ** 2 + C.nurtured[s] * 0.008) : 1;
            if (carryI === 1) ctx.emit('flora:fruitEaten', { x: C.x[s], y: C.y[s], by: c.id, pc: +(C.energy[s] / C.maxEnergy[s]).toFixed(3), g: gotH }); // gut dispersal lives + satiety telemetry
            c.carry = null;
            { const sat = +(settings?.get?.('grove.satiety') ?? 0); const pc0 = C.energy[s] / C.maxEnergy[s]; if (sat > 0 && pc0 > 0.7) gotH *= 1 - sat * ((pc0 - 0.7) / 0.3); } // r11c satiety: the full belly extracts less
            C.energy[s] = Math.min(C.maxEnergy[s], C.energy[s] + gotH); C.meals[s]++;
            terrain()?.emit?.(C.x[s], C.y[s], 'food', 0.25);
          } else if (t2 && api.touching(c, t2)) {
            let got;
            if (t2.kind === 'tree' || t2.kind === 'shrub') { // r36: shrubs pickable, half purse
              // the orchard harvest (r8): pick from the canopy — and the
              // trophic split is a WALL now, not a tax: carnies eat creatures,
              // full stop (user). The eater is the gardener: gut drops seeds.
              if (t2.fruit > 0 && p.diet < DIET_HERBIVORE) {
                t2.fruit--;
                got = t2.kind === 'shrub'
                  ? Math.max(6, (settings?.get?.('grove.energy') ?? 15) * 0.5)
                  : settings?.get?.('grove.energy') ?? 15;
                ctx.emit('flora:fruitEaten', { x: C.x[s], y: C.y[s], by: c.id, pc: +(C.energy[s] / C.maxEnergy[s]).toFixed(3), g: got });
                ctx.emit('flora:bites', { plant: t2, amount: got });
              }
            } else if (t2.kind === 'item' && (t2.type === 'fruit' || t2.type === 'berry')) { // r36: berries eat like fruit, half the purse
              if (p.diet < DIET_HERBIVORE) { // ground fruit: same wall (r8)
                const fe = t2.energy;
                got = Number.isFinite(fe) && fe > 0 ? fe : settings?.get?.('grove.energy') ?? 15; // r10bl: entity-priced
                world.remove(t2);
                ctx.emit('flora:fruitEaten', { x: C.x[s], y: C.y[s], by: c.id, pc: +(C.energy[s] / C.maxEnergy[s]).toFixed(3), g: got });
                ctx.emit('flora:bites', { plant: t2, amount: got });
              }
            } else if (t2.kind === 'item') {
              // seeds are husbandry tokens, not snacks (r7g) — carry-plant
              // or leave them; the sprout-your-seedstock failure is real
            }
            if (juvenile) {
              // altricial → precocial ramp: helpless nestlings, competent fledglings.
              got *= prog < 1 ? Math.min(1, 0.78 + 0.30 * prog ** 2 + C.nurtured[s] * 0.008) : 1;
            }
            if (got > 0) {
              { const sat = +(settings?.get?.('grove.satiety') ?? 0); const pc0 = C.energy[s] / C.maxEnergy[s]; if (sat > 0 && pc0 > 0.7) got *= 1 - sat * ((pc0 - 0.7) / 0.3); } // r11c satiety: the graze-lock breaker
              C.energy[s] = Math.min(C.maxEnergy[s], C.energy[s] + got); C.meals[s]++;
              terrain()?.emit?.(C.x[s], C.y[s], 'food', 0.25); // the world remembers where food was
            }
          } else {
            // scent, not sight — the dead are smelled. Carnivores/scavengers
            // taste further (vulture economics)
            let corpse = null;
            if (C.sniffCool[s] <= 0) {
              corpse = world.nearest(C.x[s], C.y[s], 60 + C.size[s] * (2 + 5 * p.diet), 'corpse');
              C.sniffCool[s] = 12; // the nose refires on a rhythm, not per tick (r5)
            }
            if (corpse) { // carrion: carnivores thrive, herbivores pay indigestion (r7b)
              const got = Math.min(corpse.e.energy, 3 + p.diet * 7);
              const eff = 0.35 + p.diet * 0.65;
              corpse.e.energy -= got;
              // the inefficiency is INTERNALIZED: net = got·(2eff−1) — the old
              // code externalized it (pool −3, creature +1.05, 1.95 vanished),
              // so 700 herbivores strip-mined every corpse at 65% waste before
              // a 100%-efficient carnivore arrived. Break-even diet ≈ 0.23.
              const net = got * (2 * eff - 1);
              C.energy[s] = Math.max(0, Math.min(C.maxEnergy[s], C.energy[s] + net));
              C.meals[s]++;
              c.reward?.(Math.max(-0.5, Math.min(0.5, 0.5 * (2 * eff - 1)))); // gut feel: meat hurts a plant-gut
              if (corpse.e.energy <= 0.5) world.remove(corpse.e);
            }
          }
      };
      // S1 r10q slice 2: the kill — Beddington crowd interference, forest
      // shelter, the cooldown. same seam rules as resolveEat.
      const resolveAttack = (s, c) => {
          const p = c.pheno;
          const t2 = seqEntity(C.sightF[s]) ?? seqEntity(C.sightK[s]);
          if (t2 && t2 !== c && !t2.dead && t2.pheno && api.touching(c, t2)) {
            // Beddington interference: a crowd of hunters spoils the kill —
            // pack tactics must be *coordinated*, not piled (arXiv:q-bio/0401025)
            let crowd = 0;
            crowd += world.countNear(C.x[s], C.y[s], 40, 'creature', c.species) - 1; // grid count; self at center always in
            // the forest is a refuge: trees shelter prey, hunts happen at the edges
            const tTerr = terrain()?.sample?.(t2.x, t2.y);
            const shelter = tTerr && tTerr.type === 5 ? 0.75 : 1;
            // diet-weighted strike (r6): specialists hit harder — carnivory
            // must out-damage grazing risk or the niche stays extinct (0.75·diet+0.7: ×1..1.45)
            const dmg = Math.max(1.5, 1.25 * shelter * ((3 + p.aggression * 9) * (0.6 + C.size[s] / 18) * (0.7 + 0.75 * (p.diet ?? 0)) - (t2.pheno?.size ?? 4) * 0.22)) / (1 + crowd * 0.18);
            t2.energy -= dmg; // facade setter → victim's column: always fresh
            t2.reward?.(-0.5); // punished context (r6j): where was I when it hurt
            t2.damageFlash = 10;
            C.attackCool[s] = 15 * (1 + crowd * 0.12); C.energy[s] -= 0.7 * actCost;
            terrain()?.emit?.(t2.x, t2.y, 'alarm', 0.5); // the victim screams via the field
            ctx.emit('fa:attack', { attacker: c, target: t2, dmg });
            if (t2.energy <= 0) { C.kills[s]++; ctx.emit('fa:kill', { killer: c, prey: t2 }); } // r35: the milestone hook
          }
      };

      // S1 r10r slice 3: trophallaxis — green-beard share + juvenile beg, the
      // two-gene care tension. bodies verbatim from the loop; both gates
      // re-checked inside, so a generous-and-begging creature runs both.
      const resolveSocial = (s, c) => {
          const p = c.pheno;
        if (C.actShare[s] > 0.45 && C.energy[s] > C.maxEnergy[s] * 0.55 && C.careCool[s] <= 0) {
          const kin = world.nearest(C.x[s], C.y[s], C.size[s] + 14, 'creature', (e) => {
            if (e === c || e.dead || e.species !== c.species) return false;
            if (!c.genes || !e.genes) return false;
            return geneDistance(c.genes, e.genes) < p.shareTol; // the tag IS the genome distance
          })?.e;
          if (kin && kin.energy < kin.maxEnergy * 0.8) {
            const gift = Math.min(2, C.energy[s] - C.maxEnergy[s] * 0.45);
            if (gift > 0.2) {
              C.energy[s] -= gift; kin.energy = Math.min(kin.maxEnergy, kin.energy + gift * 0.95);
              C.careCool[s] = 12; kin.careCd = 12;
              ctx.emit('fa:share', { from: c, to: kin, gift });
              c.reward?.(0.3); // generosity reinforced by the act itself (r6j)
            }
          }
        }
        if (C.actBeg[s] > 0.45 && C.age[s] < 900 && C.energy[s] < C.maxEnergy[s] * 0.75 && C.careCool[s] <= 0) {
          // begging works best on carers — the two-gene tension that makes care evolvable
          const adult = world.nearest(C.x[s], C.y[s], C.size[s] + 12, 'creature', (e) => {
            if (e === c || e.dead || e.age < 400 || e.energy < 40) return false;
            return e.species === c.species && e.pheno.care * (1 - geneDistance(e.genes ?? c.genes, c.genes)) > 0.25;
          })?.e;
          if (adult) {
            const gift = Math.min(1.2 + adult.pheno.care, adult.energy * 0.05);
            adult.energy -= gift; C.energy[s] = Math.min(C.maxEnergy[s], C.energy[s] + gift * 0.9);
            C.careCool[s] = 16; adult.careCd = 6;
            ctx.emit('fa:care', { parent: adult, child: c, gift });
            adult.reward?.(0.4); // parenting reinforced (r6j)
          }
        }
      };



      for (let i = 0; i < N; i++) {
        const s = D[i];
        if (C.flags[s] & F_DEAD) continue;
        const c = Own[s];
        const hasAct = C.flags[s] & F_HASACT;
        const turn = hasAct ? C.actTurn[s] : 0;
        const thrust = hasAct ? C.actThrust[s] : 0.1;
        const bits = hasAct ? C.actBits[s] : 0;
        const p = c.pheno;
        const heading = wrap(C.heading[s] + turn * 0.16 * (1.15 - C.size[s] / 22), TAU);
        let vel = clamp((C.vel[s] + thrust * 0.16 * (0.5 + C.speed[s] / 2.6)) * 0.955, 0, C.speed[s]);
        const terr = GT
          ? terrAt(C.x[s], C.y[s], terrHere)
          : (terrain()?.sampleInto?.(C.x[s], C.y[s], terrHere) ?? terrHere);
        // sleep is a posture, not a motion: intent + RELATIVE stillness (r6 —
        // the absolute 0.14 locked out every speed>1 genome: 0/5800 observed).
        // Hunger wakes — no creature starves dreaming (Field-Bonsall would approve)
        const slept = !!(bits & ACT_BIT.sleep) && vel < 0.05 + 0.14 * C.speed[s] && C.energy[s] > C.maxEnergy[s] * 0.22;
        if (slept) { C.flags[s] |= F_SLEEP; vel = 0; }
        // r11f the punishment suite, the negative half of the reward economy:
        // the audit found the emission ~10:2 positive -- starvation and failure
        // are metabolically paid but synaptically silent (the 0.5 event-gate
        // never sees the slow burn). signed eff = anti-Hebb on the active
        // traces: the avoidance half the feast-biased regime never had.
        const pu = +(settings?.get?.('neural.punish') ?? 0);
        if (pu > 0) {
          const starved = C.energy[s] < C.maxEnergy[s] * 0.2;
          if (starved && !(C.flags[s] & F_STARVED)) { c.reward?.(-0.6 * pu); C.flags[s] |= F_STARVED; } // the lean-year ping: where was I when the belly emptied
          else if (!starved && C.energy[s] > C.maxEnergy[s] * 0.35) C.flags[s] &= 0xFF ^ F_STARVED; // hysteresis: clear only when honestly fed
        }
        if (!slept) C.flags[s] &= 0xFF ^ F_SLEEP; // r11-final CR C1: the clear is UNCONDITIONAL on wake -- the r11f hunk had orphaned it under the punish gate (F_SLEEP latched forever at pu>0: the hibernation exploit); atomic RMW: worker ORs HASACT on the same byte (r6e)
        C.heading[s] = heading; C.vel[s] = vel;
        if (vel > 0.001) {
          // morphology × terrain: legs grip land but churn water; the legless
          // undulate — slow on land, sleek in rivers (r2-biology §1)
          const wet = (terr.drag ?? 1) > 1.5;
          const loco = p.legs > 0 ? (wet ? 1.9 : 1) : wet ? 1.05 : 1.28;
          const wall = resources?.wallAt?.(C.x[s], C.y[s]) ?? 0;
          if (wall >= wallSolid) { // built barrier — solid, dig your way through (objective 6)
            vel *= 0.4; C.vel[s] = vel;
          }
          let drag = (terr.drag ?? 1) * loco * (wall >= wallSolid ? 2.2 : 1 + wall * 0.5);
          // terrain barriers (objective 2): water & rock/snow walls — but walls
          // are NAVIGABLE, never sticky: a blocked move slides along the axis
          // that's free (creatures follow shorelines instead of vibrating in
          // place), and standing IN rock/water (restored saves) wades out heavy.
          const solidHere = barriers && (terr.type <= T_WATER_MAX || terr.type >= T_ROCK_MIN);
          const x0 = C.x[s], y0 = C.y[s];
          const vx = Math.cos(heading) * vel, vy = Math.sin(heading) * vel;
          let nx = x0 + (terr.solid ? 0 : vx) / drag;
          let ny = y0 + (terr.solid ? 0 : vy) / drag;
          if (nx !== x0 || ny !== y0) {
            if (solidHere) {
              drag = 2.6 / Math.max(0.3, C.size[s] / 6); // wading out of rock/water is heavy going
              nx = x0 + vx / drag; ny = y0 + vy / drag;
            } else if (blockedAt(nx, ny, solidHere)) {
              // slide: keep whichever axis is still open (wall-following)
              const xFree = !blockedAt(x0 + vx / drag, y0, solidHere);
              const yFree = !blockedAt(x0, y0 + vy / drag, solidHere);
              if (xFree && (!yFree || simRandom() < 0.5)) { ny = y0; }
              else if (yFree) { nx = x0; }
              else { nx = x0; ny = y0; vel *= 0.6; C.vel[s] = vel; } // cornered — dead end
            }
          } else if (terr.solid) {
            nx = x0; ny = y0; // snow-solid underfoot: stationary
          }
          C.x[s] = wrapEdges ? wrap(nx, world.width) : clamp(nx, 0.5, world.width - 0.5);
          C.y[s] = wrapEdges ? wrap(ny, world.height) : clamp(ny, 0.5, world.height - 0.5);
          C.dist[s] += vel / Math.max(0.5, drag);
        }
        // trampling (r7e): the world pushes back on density — herds wear the
        // sward, fertility fades under crowding, the patch thins, the herd
        // disperses before it gridlocks. Sleeping bodies don't trample.
        if (tzTrample && !(C.flags[s] & F_SLEEP)) {
          tzTrample(C.x[s], C.y[s], trampleK * 0.00012
            * (1 + 0.35 * Math.min(6, Math.max(0, (c.crowd ?? 1) - 1)))
            * (0.3 + 0.7 * vel / Math.max(0.1, C.speed[s])));
        }
        if (C.mateCool[s] > 0) C.mateCool[s]--;
        if (C.attackCool[s] > 0) C.attackCool[s]--;
        if (C.careCool[s] > 0) C.careCool[s]--;
        if (C.callCool[s] > 0) C.callCool[s]--;

        // ── act execution on think-ticks only (r2c) ─────────────────────────────
        // everything below is the EXECUTION of a decision; the decision is
        // formed on (t+parity)%lag — running it between thinks executed stale
        // intent every tick. Now the body moves every tick, acts on think
        // ticks: same cadence as the perception that informed it. Oracle-
        // judged at 1× (dense tier-2 = every 2nd).
        if ((tNow + parityOf(s)) % lagOfS(s) !== 0) continue;

        // ── act execution (r7i step-back): grab/drop/dig REMOVED — no hands,
        // no carrying, no terraforming. The call is the last non-locomotor act;
        // eating reads ground apples directly, hunger does the rest.
        if ((bits & ACT_BIT.call) && C.callCool[s] <= 0) {
          const amp = 0.25 + 0.75 * p.loud; // PAM: amplitude IS the message (r2-biology §3)
          voices?.call?.(c, amp);
          C.energy[s] -= (0.4 + amp * 1.1) * actCost; // honest signal — loudness is paid for
          C.callCool[s] = 16;
        }

        // ── the hands (r8c): husbandry is a strategy again — priced per the
        // husbandry brief: ~50x under a fruit, dig > grab (durable value)
        const res = ctx.kernel.get('resources');
        const puHand = +(settings?.get?.('neural.punish') ?? 0); // r11f: the miss is a signal too
        if (res) {
          if (C.digCool[s] > 0) C.digCool[s]--;
          // r11-final CR I2: the miss-ping prices ELIGIBLE failures only -- the
          // laden forager asserting grab into a full hand, the armless, the
          // empty-handed drop, the water-standing dig: anatomy and state, not
          // failed reaches. the emit stays unconditional (the census reads it).
          const grabElig = !c.carry && (c.ph?.arms ?? 2) >= 2;
          if (bits & ACT_BIT.grab) { if (res.grab(c)) { C.energy[s] -= 0.2 * actCost; } else { if (grabElig && puHand > 0) c.reward?.(-0.15 * puHand); ctx.emit('res:miss', { x: C.x[s], y: C.y[s], by: c.id, act: 'grab' }); } }
          if (bits & ACT_BIT.drop) { if (res.drop(c)) { C.energy[s] -= 0.1 * actCost; } else { if (c.carry && puHand > 0) c.reward?.(-0.15 * puHand); ctx.emit('res:miss', { x: C.x[s], y: C.y[s], by: c.id, act: 'drop' }); } }
          if ((bits & ACT_BIT.dig) && C.digCool[s] <= 0) { if (res.dig(c)) { C.energy[s] -= 0.5 * actCost; C.digCool[s] = 30; } else { if (!(terrain()?.waterAt?.(C.x[s], C.y[s]) ?? false) && puHand > 0) c.reward?.(-0.15 * puHand); ctx.emit('res:miss', { x: C.x[s], y: C.y[s], by: c.id, act: 'dig' }); } }
        }

        if (bits & ACT_BIT.eat) resolveEat(s, c); // r10c: positional bits — the intent lives (S1 seam)

        if ((bits & ACT_BIT.attack) && C.attackCool[s] <= 0) resolveAttack(s, c); // S1 seam (r10q)

        // ── the social economy: share (green-beard), beg/care (trophallaxis) ────
        // ── the social economy: share, beg — the seam re-checks every gate
        if (C.actShare[s] > 0.45 && C.energy[s] > C.maxEnergy[s] * 0.55 && C.careCool[s] <= 0) resolveSocial(s, c);
        if (C.actBeg[s] > 0.45 && C.age[s] < 900 && C.energy[s] < C.maxEnergy[s] * 0.75 && C.careCool[s] <= 0) resolveSocial(s, c);

        if ((bits & ACT_BIT.mate) && C.mateCool[s] <= 0 && C.energy[s] > C.maxEnergy[s] * 0.32) {
          // cone targets first; the near field (r8l) closes the flank-blind gap —
          // a mate touching the body but behind the eye was UNSEEABLE to the
          // intent and herds plateaued touching (r9: the breed fix)
          let t2 = seqEntity(C.sightK[s]) ?? seqEntity(C.sightF[s]);
          if (!t2) {
            const nearR = phenotype.nearField(C.size[s]);
            t2 = world.nearest(C.x[s], C.y[s], nearR, 'creature', (e) => e !== c && !e.dead)?.e ?? null;
          }
          if (t2 && t2 !== c && api.touching(c, t2) && t2.energy > t2.maxEnergy * 0.34)
            ctx.emit('fa:mate', { a: c, b: t2, tick: time.tick });
          // r8: the lonely-herd rescue — 0.86 locked plateaued singles (en
          // band 50-70 vs gate 74+) out of reproduction forever; 0.70 with the
          // kin-touch miss already implied keeps fission the LAST resort.
          // r10c Allee ramp: the gate scales with rarity — a 3-creature remnant
          // sits at en 0.3-0.4 equilibrium, locked under the flat 0.52 FOREVER
          // (the famine trap, measured). Sparse worlds divide hungry; the 45t
          // census cache is the rareCache pattern (no per-tick scans).
          // r10o: fission stays UNCONDITIONAL — the solitude gate (r10i) was
          // a measured 40kt collapse (mean 7.6 v 18.3, meals 5x down): herds
          // + hard mating + gated division = reproduction famine. Partheno-
          // genesis is the population's engine; contact-mating is the bonus.
          else if (C.energy[s] > C.maxEnergy[s] * fissionGate() && C.age[s] > 600)
            ctx.emit('fa:fission', { a: c, tick: time.tick });
        }
      }
    });

    const climate = () => ctx.kernel.get('climate');
    // the Allee census — 45t cached population, fission-gate ramp only (r10c)
    const popCache = { t: -1, n: 0 };
    const fissionGate = () => {
      if (time.tick - popCache.t > 45) { popCache.t = time.tick; popCache.n = world.count('creature'); }
      return 0.52 - 0.18 * Math.min(1, Math.max(0, (24 - popCache.n) / 18)); // pop≤6 → 0.34, ≥24 → 0.52
    };
    // coldFactor: climate surcharge, discounted beside a wall (r8c) —
    // Lee/Krakauer: structure is memory; here it is a coat. 4 hashes, winter only.
    const COLD_PROBE = [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]]; // r116-cr1: was allocated per call
    const coldFactor = (s) => {
      const cf = climate()?.burnFactor() ?? 1;
      if (cf <= 1.001) return 1;
      const res = ctx.kernel.get('resources');
      if (!res || !res.wallsCount()) return cf;
      const x = C.x[s], y = C.y[s];
      for (const [dx, dy] of COLD_PROBE) { // r116-cr1: the table hoisted — 6 arrays per call per creature per metabolism tick, all winter
        const R = 14;
        if (res.wallAt(x + dx, y + dy)) return 1 + (cf - 1) * 0.4; // a coat, not a furnace
      }
      return cf;
    };
    ctx.every('tick:metabolism', () => {
      const D = st.dense, N = st.n;
      const t = time.tick;
      burnK = settings()?.get?.('body.burn') ?? 1; // global metabolic load dial (r10bh cells); parity 1
      for (let i = 0; i < N; i++) {
        const s = D[i], fl = C.flags[s];
        if (fl & F_DEAD) continue;
        // tier-integral ledger (r2e): the drain is a rate — integrate it on
        // the creature's think-ticks at ×lag. Identical integral, tier-cadence
        // float assoc only. Flags/age/damage refresh on the same tier; tier-1
        // (damageFlash live) decrements every tick by construction.
        const lag = lagOfS(s);
        if ((t + parityOf(s)) % lag !== 0) continue;
        // three-tier energy ledger (r2-biology §4): sleep 0.38 < idle-rest 0.55 < wake.
        const sleeping = fl & F_SLEEP, still = C.vel[s] < 0.06;
        // no-act-yet counts as thrust 1 (never resting) — matches the old `?? 1`
        const resting = (!(fl & F_HASACT) ? 1 : C.actThrust[s]) < 0.08 && !sleeping && still;
        const restFactor = sleeping && still ? 0.38 : resting ? 0.55 : 1;
        let nfl = fl & ~(F_REST | F_JUV);
        if (resting) nfl |= F_REST;
        // altricial maturation, inline: effAge (care-accelerated) vs juvenile window
        const effAge = C.age[s] - Math.min(600, C.nurtured[s] * 12);
        const juvenile = effAge < C.longevity[s] * 0.2;
        const prog = Math.min(1, effAge / (C.longevity[s] * 0.2));
        if (juvenile) nfl |= F_JUV;
        C.flags[s] = nfl;
        // wide vigilance costs: quadratic in retinal arc — evolution tunes the eyes
        const eyeCost = 0.0011 * C.visionSpan[s] * C.visionSpan[s];
        const carryCost = carryR[s] ? 1.12 : 1; // a loaded forager pays
        const juvMetab = juvenile ? 1 - 0.3 * (1 - prog) ** 2 : 1; // small bodies burn less
        // r7i user: lean burns — the grove world runs at 75% metabolic load;
        // the famine equilibrium rises to viable without touching the food dial
        // r8h: motion got cheap — the v^2 term halved (0.006->0.003): roaming
        // is no longer the premium; the user wants explorers, not sitters
        C.energy[s] -= 0.75 * (0.006 + C.size[s] * 0.004 + C.vel[s] * C.vel[s] * 0.003 + C.brainComplexity[s] * 0.00008 + eyeCost)
          * C.metabolism[s] * (0.6 + 0.8 * (C.age[s] / C.longevity[s]))
          * C.mass[s] * restFactor * 0.75 * juvMetab * coldFactor(s) * lag * burnK; // winter is expensive; walls shelter (r8); ×body.burn global (r10bh)
        C.age[s] += lag * (sleeping && still ? 0.55 : 1);
        if (C.damageFlash[s] > 0) C.damageFlash[s] -= Math.min(lag, C.damageFlash[s]);
      }
    });

    ctx.every('tick:cleanup', () => {
      const D = st.dense, N = st.n, Own = st.owner;
      for (let i = 0; i < N; i++) {
        const s = D[i];
        if (C.flags[s] & F_DEAD) continue;
        if (C.energy[s] <= 0) api.death(Own[s], 'starved');
        else if (C.age[s] > C.longevity[s]) api.death(Own[s], 'old age');
      }
      // sweep: release slots of the newly dead — swap-remove rechecks position i
      for (let i = 0; i < st.n;) {
        const s = D[i];
        if (C.flags[s] & F_DEAD) st.release(s); // dense[i] now holds the swapped-in tail
        else i++;
      }
    });

    api.death = (c, cause) => {
      const s = c._i;
      if (C.flags[s] & F_DEAD) return;
      C.flags[s] |= F_DEAD; // atomic: same byte as the worker's HASACT or (r6e)
      world.remove(c);
      try { c.mindInstance?.dispose?.(); } catch { /* optional */ }
      // handlers read live columns (corpse spawn, hall snapshot) — the slot is
      // swept later this tick, values frozen until reuse
      ctx.emit('fa:death', { creature: c, cause, tick: time.tick });
    };

    /**
     * THE missing half of heredity (LIFE-2 follow-up): brains inherit.
     * Architecture comes from the child's own genome (the h[] stack, r10:
     * depth breeds — hidden1/2/3, contiguous zeros collapse); weights blend
     * toward the parents layer-wise where shapes allow, else copy; then
     * mutate. Mem state rides from the mother — the newborn "wakes up" with
     * her frame of mind. No-brain minds (instinct/human/llm) pass through.
     */
    api.inheritBrain = (child, a, b) => {
      const A = a?.brain;
      const B = b?.brain && b.brain !== A ? b.brain : null;
      if (!child.brain || !A) return false;
      const br = child.brain;
      for (let k = 0; k < br.W.length; k++) {
        const stride = k === 0 ? br.obs + br.mem : br.h[k - 1];
        const rows = k < br.h.length ? br.h[k] : N_OUT;
        blendRows(br.W[k], stride, A.W[k] ?? null, A.W[k] ? (k === 0 ? A.obs + A.mem : A.h[k - 1] ?? 0) : 0, k < A.h.length ? A.h[k] : A.W[k] ? N_OUT : 0, B?.W[k] ?? null, B?.W[k] ? (k === 0 ? B.obs + B.mem : B.h[k - 1] ?? 0) : 0, B && k < B.h.length ? B.h[k] : B?.W[k] ? N_OUT : 0, simRandom); // r10dr seeded
        const ab = A.B[k], bb = B?.B[k];
        if (ab) br.B[k].set(ab.subarray(0, Math.min(br.B[k].length, ab.length)));
        if (bb) for (let i = 0; i < Math.min(br.B[k].length, bb.length); i++) if (simRandom() < 0.5) br.B[k][i] = bb[i]; // r10ac
      }
      // memW row-blends too (r6i): mem is a gene — shapes differ across the cross
      blendRows(br.memW, br.h[0] || 1, A.memW, A.h[0] || 1, A.mem, B?.memW ?? null, B ? B.h[0] || 1 : 0, B?.mem ?? 0, simRandom); // r10dr seeded
      // r10m: per-row plasticity gain inherits like a bias row — mother, then
      // the paternal coin; mutate() drifts it log-normal (scale-free)
      if (br.etaR && A.etaR) {
        br.etaR.set(A.etaR.subarray(0, Math.min(br.etaR.length, A.etaR.length)));
        if (B?.etaR) for (let j = 0; j < Math.min(br.etaR.length, B.etaR.length); j++) if (simRandom() < 0.5) br.etaR[j] = B.etaR[j]; // r10ac
      }
      for (let m = 0; m < br.mem; m++) br.state[m] = A.state[m] ?? 0;
      const S = ctx.kernel.get('settings');
      const mRate = S?.get?.('neural.mutationRate') ?? 0.12;
      const mSigma = S?.get?.('neural.mutationSigma') ?? 0.1;
      mutate(br, mRate, mSigma, simRandom, true); // r10ac seeded; rel sigma: lit anchor 5-15% of layer wsd (1712.06567 SI)
      renormalize(br); // r7h: bound the inherited gain — drift-pinned h1 was the "stale brain"
      C.brainComplexity[child._i] = complexity(br);
      if (child.mindInstance) child.mindInstance.brain = br; // the mind owns its inheritance
      return true;
    };

    ctx.log('info', 'creature bodies ready (soa r2)', 'creature');
  },
};
