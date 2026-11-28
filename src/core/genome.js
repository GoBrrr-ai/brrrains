// src/core/genome.js — genes, phenotypes, heredity, species. Pure, node-testable.
//
// A genome is 16 floats in [0,1]. Every visual and physical trait of a creature
// is a pure function of its genes — so evolution is directly visible: herds
// darken, predators grow spikes, fast genes spread. Species are clusters on
// gene-space distance, budding off parents (cheap, honest phylogeny).

import { clamp, lerp, makeRng } from './util.js';

export const GENE_NAMES = [
  'size', 'speed', 'vision', 'diet', 'aggression', 'metabolism', 'libido',
  'fear', 'longevity', 'hue', 'pattern', 'finSize', 'spikes', 'eyeSize',
  'hidden1', 'hidden2',
  'visionSpan', // radians of cone (0.5-1.6) — narrow-vigilant ↔ wide-aware; rear-blind by design (r8k)
  'care',       // propensity to feed nearby children (trophallaxis)
  'beg',        // intensity of begging for food from kin
  'share',      // food-sharing tolerance: share with kin closer than this gene-distance
  'gait',       // stride frequency — legs this fast, no faster
  'limbs',      // leg PAIRS 0..4 — 0 slithers, 1 walks bipedal, 2+ scurries
  'limbLen',    // relative leg length — runners vs clamberers
  'loud',       // call power — heard further, paid for in energy (honest signal)
  'mem',        // recurrent units 2..6 — social/bookkeeping memory; the cognition ceiling lifter (r6i)
  'hidden3',    // r10: hidden WIDTHS — 0 = absent; DEPTH is a variable. APPENDED: ph() indices above are hard-coded
  'hidden4',    // r10b: 4th hidden width (needs 1..3 present — contiguous collapse)
  'hidden5',    // r10b: 5th hidden width — the depth ceiling, five wide slots
  'rowEtaGain', // r10bg: tier-2 heritable plasticity — the lineage's row-eta SCALE (pad 0.5 = x1 parity)
  'rowEtaTilt', // r10bg: the lineage's row-eta TILT (pad 0.5 = flat/parity; evolution finds each line's plasticity geography)
  'hidden6',    // r42: the depth ceiling lifts 5 -> 12 — APPENDED (the pheno hard-codes 0..29; see creature.js PH)
  'hidden7',    // the creator designs deep stacks; the genome carries them and
  'hidden8',    // the breeder inherits them. 0 = absent, contiguous collapse
  'hidden9',    // (the hiddenStack law) — legacy 30-genes read as 5-deep
  'hidden10',
  'hidden11',
  'hidden12',
  'width',      // r43 the skin block (the audit's §5, user): the corpus mass factor — the plan's width baseline
  'lobes',      // the lobe-count baseline; the body segments stack on top (the dup/diverge anatomy)
  'arms',       // the arms decoupling — pairs OWNED by the gene, the z-law (legs⇒arms) retired to the default
  'armLen',     // the arm length
  'fissure',    // the hemisphere split's depth
  'eyes',       // r44: the EYEBALL COUNT 1..6 (user's dial) — visual anatomy, decoupled from vision span; legacy pads .5 → 4 eyes
];
export const N_GENES = GENE_NAMES.length;

/** the trophic wall (r8): diet below this eats the orchard; at/above, meat only.
 * ONE number — creature eat-gates, the ecology valve and the census read it. */
export const DIET_HERBIVORE = 0.55;

// Phenotype ranges — the sim's "physics constants" for bodies.
export const RANGES = {
  size: [3, 9], speed: [0.5, 2.6], vision: [70, 260], diet: [0, 1], // r8d: far-sight is a gene worth its eyeCost, not a constant
  aggression: [0, 1], metabolism: [0.55, 1.7], libido: [0.2, 1],
  fear: [0, 1], longevity: [4000, 14000], hue: [0, 1], pattern: [0, 1], // r8d: ~3-4x the learning window; seasons keep plasticity open
  finSize: [0, 1], spikes: [0, 1], eyeSize: [0.4, 1.6], hidden1: [4, 32], hidden2: [0, 32], // r115k: the widths to 32 — the studio's dials promised it, the codec clamped it away
  hidden3: [0, 32], // r10: the third hidden width — depth evolves (0 = two-layer)
  hidden4: [0, 32], // r10b
  hidden5: [0, 32], // r10b — deeper needs NEAT-style history (deliberately not taken); the WIDTH ceiling lifted r115k
  rowEtaGain: [0, 1], // r10bg: maps 2^(x*2-1) -> [0.5,2] gain; pad .5 = exactly 1 (the r10cg parity law)
  rowEtaTilt: [0, 1], // r10bg: maps (x-.5)*2 -> [-1,1] tilt; pad .5 = flat
  hidden6: [0, 32], hidden7: [0, 32], hidden8: [0, 32], // r42: the deep slots — 0 = absent
  hidden9: [0, 32], hidden10: [0, 32], hidden11: [0, 32], hidden12: [0, 32],
  mem: [2, 6], // recurrent width — the working-memory gene (r6i)
  // v3: vision starts narrow (~54°..250°) — wide vigilance must earn its keep
  visionSpan: [0.5, 1.6], care: [0, 1], beg: [0, 1], share: [0.02, 0.3], // r8h: 29-92deg — rear-blind by design; the head points where the attention is
  gait: [0.5, 2.4], limbs: [0, 1], limbLen: [0.25, 1], loud: [0, 1],
  // r43 the skin block — the studio's dials (the audit §5); [0,1] unit-scaled
  width: [0, 1], lobes: [0, 1], arms: [0, 1], armLen: [0, 1], fissure: [0, 1], eyes: [0, 1],
};

export const phenotype = {
  size: (g) => lerp(...RANGES.size, g),
  speed: (g) => lerp(...RANGES.speed, g),
  vision: (g) => lerp(...RANGES.vision, g),
  metabolism: (g) => lerp(...RANGES.metabolism, g),
  longevity: (g) => lerp(...RANGES.longevity, g),
  hue: (g) => Math.round(lerp(...RANGES.hue, g) * 360),
  hidden1: (g) => Math.round(lerp(...RANGES.hidden1, g)),
  hidden2: (g) => Math.round(lerp(...RANGES.hidden2, g)),
  hidden3: (g) => Math.round(lerp(...RANGES.hidden3, g ?? 0.4)), // r10; legacy 25-genes pad neutral-thin
  hidden4: (g) => Math.round(lerp(...RANGES.hidden4, g ?? 0.35)),
  hidden5: (g) => Math.round(lerp(...RANGES.hidden5, g ?? 0.3)),
  mem: (g) => Math.round(lerp(...RANGES.mem, g ?? 0.5)),
  // r10bg tier-2 heritable plasticity: the per-line row-eta geography.
  // Pad parity is EXACT: gain(.5)=2^0=1, tilt(.5)=0 — legacy genomes and
  // the dial path are numerically untouched until mutation acts.
  rowEtaGain: (g) => Math.pow(2, ((g ?? 0.5) - 0.5) * 2),
  rowEtaTilt: (g) => ((g ?? 0.5) - 0.5) * 2,
  /** radians of visible arc — the retinal sweep, not the radius (that's `vision`).
   * r8k: PLAIN RADIANS, one unit everywhere (the x2π made 180-576 cones —
   * creatures saw behind themselves twice over; the ui circle was honest) */
  visionSpan: (g) => lerp(...RANGES.visionSpan, g),
  /** the near field (r8m): whisker radius around the body — contact range is
   * felt at any angle. THE one formula; sensor, worker mirror and ui derive
   * from here — never copy it again. */
  nearField: (size) => 16 + size * 1.5,
  care: (g) => g ?? 0.5, beg: (g) => g ?? 0.5, shareTol: (g) => lerp(...RANGES.share, g ?? 0.5),
  gait: (g) => lerp(...RANGES.gait, g ?? 0.5),
  legs: (g) => 1 + Math.round((g ?? 0.5) * 3), // 1..4 pairs — the pair FLOOR (user): no legless float
  limbLen: (g) => lerp(...RANGES.limbLen, g ?? 0.5),
  loud: (g) => g ?? 0.5,
};

/** Locomotion class label — pairs 0 slither, 1 biped, 2 quadruped, 3/4 many-legged. */

/** the hidden-width stack from a genome: hidden1..5, collapsing at the first
 * zero (contiguous — no gap implies no tail). THE depth ontology: slots, not
 * a number, so crossover blends layer-wise and mutation tunes widths. */
const HIDDEN_IDX = [14, 15, 25, 26, 27, 30, 31, 32, 33, 34, 35, 36]; // hidden1..12 — r42: the ceiling 5->12; 28/29 rowEta BETWEEN 27 and 30 (hard-coded, creature.js PH)
export const hiddenStack = (g) => {
  const out = [];
  for (let k = 0; k < HIDDEN_IDX.length; k++) {
    const w = Math.round(lerp(...RANGES[`hidden${k + 1}`], g?.[HIDDEN_IDX[k]] ?? 0));
    if (!w) break;
    out.push(w);
  }
  return out.length ? out : [10];
};

/** r42: legacy genome pad — pre-37 arrays (the 5-deep era) read absent deep
 *  slots as 0/absent; breed/clone normalize so NaN never enters weights.
 *  r43: the skin block (idx >= SKIN_GENE_IDX0) pads NEUTRAL .5 — the legacy
 *  creatures keep their look under the new dials (width/lobes/arms/…). */
export const SKIN_GENE_IDX0 = 37;
const padGenes = (g) => {
  const v = g instanceof Float32Array ? g : Float32Array.from(g ?? []);
  if (v.length >= N_GENES) return v;
  const out = new Float32Array(N_GENES);
  out.set(v);
  for (let i = v.length; i < N_GENES; i++) out[i] = i >= SKIN_GENE_IDX0 ? 0.5 : 0;
  return out;
};

export function randomGenome(rng = Math.random, bias = {}) {
  const g = new Float32Array(N_GENES);
  for (let i = 0; i < N_GENES; i++) g[i] = rng();
  for (const [k, v] of Object.entries(bias)) g[GENE_NAMES.indexOf(k)] = clamp(v, 0, 1);
  return g;
}

/** Uniform + blend crossover, then mutation. `rate` per-gene, sigma `amount`. */
export function breed(a, b, { mutationRate = 0.15, mutationAmount = 0.12 } = {}, rng = Math.random) {
  a = padGenes(a); b = padGenes(b); // r42: legacy 30-genes breed NaN-free into 37
  const child = new Float32Array(N_GENES);
  for (let i = 0; i < N_GENES; i++) {
    const t = rng();
    child[i] = t < 0.4 ? a[i] : t < 0.8 ? b[i] : (a[i] + b[i]) / 2;
    if (rng() < mutationRate) child[i] = clamp(child[i] + (rng() * 2 - 1) * mutationAmount, 0, 1);
  }
  return child;
}

/** Asexual clone with mutation — fallback reproduction when lonely. */
export function cloneGenome(g, { mutationRate = 0.15, mutationAmount = 0.12 } = {}, rng = Math.random) {
  const child = padGenes(g); // r42: legacy pad — the deep slots default absent
  for (let i = 0; i < N_GENES; i++)
    if (rng() < mutationRate) child[i] = clamp(child[i] + (rng() * 2 - 1) * mutationAmount, 0, 1);
  return child;
}

/** Weighted gene distance in [0,1] — axes weighted by their range width. */
export function geneDistance(a, b) {
  let s = 0;
  for (let i = 0; i < N_GENES; i++) {
    const [lo, hi] = RANGES[GENE_NAMES[i]];
    const w = 1 / (hi - lo || 1);
    s += Math.abs(a[i] - b[i]) * w;
  }
  return s / N_GENES;
}


// -- species -----------------------------------------------------------------
// Species: {id, name, hueSeed, founder genes, parent, born, count}. Membership
// = within `threshold` gene distance of the founder prototype. New species bud
// when a newborn is far from every extant prototype.

export const SPECIES_THRESHOLD = 0.14;

const SYL_A = ['Ka', 'Ve', 'Zo', 'Mi', 'Tha', 'Ru', 'Nel', 'Or', 'Pu', 'Gla', 'Dro', 'Ssei'];
const SYL_B = ['run', 'lka', 'mon', 'ther', 'vex', 'oli', 'nith', 'qua', 'ssar', 'mba'];
export const speciesName = (rng = Math.random) => {
  const A = SYL_A, B = SYL_B;
  return A[(rng() * A.length) | 0] + B[(rng() * B.length) | 0];
};

// -- bodies: the segment chain (dup/diverge morphology, Sims-style) -----------
// A body is 2..12 segments {len,ang,wid,kind}. NOT part of the 20-gene vector:
// it mutates by duplication+perturbation on inheritance, so lineages carry
// visible anatomy that drifts with the same dynamics as the genes. Kinds:
// body-kind encoding: 0 fin, 1 spike, 2 eye-stalk, 3 jaw — render + gameplay read these
export const randomBody = (rng = Math.random) =>
  Array.from({ length: 3 }, () => newSegment(rng, null));

function newSegment(rng, base) {
  const TAU = Math.PI * 2;
  const s = base
    ? { len: clamp(base.len + (rng() * 2 - 1) * 1.2, 1.5, 9), ang: base.ang + (rng() * 2 - 1) * 0.5, wid: clamp(base.wid + (rng() * 2 - 1) * 0.4, 0.5, 3), kind: base.kind }
    : { len: 2 + rng() * 3, ang: rng() * TAU, wid: 1 + rng(), kind: (rng() * 4) | 0 };
  s.ang = ((s.ang % TAU) + TAU) % TAU;
  return s;
}

export function mutateBody(body, rng = Math.random, { dupP = 0.08, perturb = 0.15 } = {}) {
  let segs = body?.map((s) => ({ ...s })) ?? randomBody(rng);
  if (rng() < dupP && segs.length < 12) segs.push(newSegment(rng, segs[(rng() * segs.length) | 0])); // dup/diverge
  if (rng() < 0.04 && segs.length > 2) segs.splice((rng() * segs.length) | 0, 1);
  for (const s of segs) {
    if (rng() < 0.5) s.len = clamp(s.len + (rng() * 2 - 1) * perturb * 4, 1.5, 9);
    if (rng() < 0.5) s.ang += (rng() * 2 - 1) * perturb;
    if (rng() < 0.3) s.wid = clamp(s.wid + (rng() * 2 - 1) * 0.2, 0.5, 3);
    if (rng() < 0.05) s.kind = (rng() * 4) | 0;
  }
  return segs;
}

/** Mass factor — segments are paid for in metabolism (nothing is free). */
export const bodyMass = (body) => 1 + (body?.reduce((a, s) => a + s.len * s.wid, 0) ?? 0) * 0.012;

/** Creature names: parent-rooted, species-prefixed, unique tail. */
export const creatureName = (speciesNameStr, parents, rng = Math.random) => {
  const root = String(speciesNameStr ?? 'wild').toLowerCase().slice(0, 3);
  const inherit = parents?.filter(Boolean).map((p) => String(p).split('-')[1]).filter(Boolean);
  const syl = [...SYL_A, ...SYL_B];
  const tail = inherit?.length && rng() < 0.6
    ? inherit[(rng() * inherit.length) | 0] // a surname from a parent — lineage readable in the name
    : syl[(rng() * syl.length) | 0];
  return `${root}-${tail}-${(rng() * 90 + 10) | 0}`;
};

