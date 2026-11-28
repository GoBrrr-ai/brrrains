// src/core/brainplan.js — the genome → brain-sprite plan mapping. Pure, node-testable.
//
// The creature's VISUAL identity as a pure function of its genes (the house
// law: every visible trait derivable, evolution directly readable). The plan
// feeds src/ui/brainsprite.js — the cached brain-sprite factory. Fields the
// genome has no channel for ride plan0 constants (the founder look); the
// gameplay phenotype lives in creature.js and is untouched — this is skin.
//
// Channels (gene idx → plan field), the audit's bridge, locked:
//   hue      ← species hue ?? phenotype.hue(g[9])      (herd color, verbatim fallback)
//   sat      ← 20 + 75·pattern      g[10]             (20..95, plan0 .77→78)
//   size     ← affine of phenotype.size             (plan .6..1.5)
//   legs     ← phenotype.legs(g[21])·2              (pairs→count, exact)
//   legLen   ← affine of phenotype.limbLen g[22]
//   eyeSize  ← clamp(g[13], .5, 1.6)                (near-identity)
//   lobes    ← 3 + body segments (2..12 → 5..12; the dup/diverge anatomy, visible)
//   folds    ← ∝√brainComplexity (the locked cortex-density law; 0..8)
//   width    ← ∩ bodyMass (massive bodies broader)
//   seed     ← FNV-1a of the gene bytes (per-lineage lobe asymmetry; quantized away)
//   arms     ← legs>0 ? 2 : 0 (fin arms on limbed bodies; legless swim bare)
//   constants: light 83 smile 1 bounce .8 gray 0
//   eyes 2   — the rooster lock (1–2 by genome); no sim gene free, v1 pins 2.
//   r43 the skin block (the audit §5, user) — gene channels for the rest:
//   width   ← mass·(0.8+0.4·g[37])   (the corpus baseline the dial shapes)
//   lobes   ← round(1+4·g[38]) + segments   (the baseline + the dup/diverge body)
//   arms    ← round(2·g[39])·2    — the DECOUPLING: the gene owns the pairs;
//             the legless float may carry them; .5 reproduces the old z-law
//   armLen  ← 0.4+1.2·g[40]  (.5 → 1, the old const)
//   fissure ← 0.2+0.8·g[41]   (.5 → .6, the old const)
//   finSize/spikes: the teeth law's length ingredients (no dial — the genes
//   breed them); the painter crest/sweep lands with the skin pass.

import { phenotype, bodyMass } from './genome.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** FNV-1a over the gene bytes → 32-bit → plan seed range 1..999. */
export const geneSeed = (g) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < g.length; i++) {
    h ^= (g[i] * 255) | 0;
    h = (Math.imul(h, 0x01000193)) >>> 0;
  }
  return 1 + (h % 999999); // r115i: the WHOLE-genome identity needs the space — 999 buckets collided constantly
};

/**
 * The plan for a genome. opts (all optional):
 *   hue       — species hue override (ecology's founder-shifted palette)
 *   complexity — brainComplexity column (fold density, the locked law)
 *   segments   — body.length (lobe count)
 *   mass       — bodyMass(body) (width)
 */
export function planFromGenes(genes, opts = {}) {
  const g = genes ?? [];
    const at = (i) => (typeof g[i] === 'number' && Number.isFinite(g[i]) ? g[i] : 0.5);
  const size = phenotype.size(at(0));
  const legsPairs = Math.round(phenotype.legs(at(21))); // 0..4 pairs — 0 is a LEGAL body (the legless float, user); the old max(1) silenced it and dead-armed the grab gate (cr2 P3)
  const visionSpan = phenotype.visionSpan(at(16)), vN = clamp((visionSpan - 0.5) / 1.1, 0, 1); // the cone norm — eye geometry's own axis
  const aggr = at(4), metaN = (phenotype.metabolism(at(5)) - 0.55) / 1.15; // 0..1
  const diet = at(3), carn = clamp((diet - 0.4) * 2.2, 0, 1); // the trophic wall reads as dentition
  const mass = opts.mass ?? 1;
  const complexity = Math.max(1, opts.complexity ?? 9);
  const segments = Math.max(2, opts.segments ?? 3);
  // r43 the skin block — the studio's dials, genome-backed (the audit §5). the
  // defaults at gene .5 reproduce the const plan exactly: the neutral law.
  const widthF = 0.8 + 0.4 * at(37); // the mass factor — the corpus baseline the dial shapes
  return {
    hue: ((opts.hue ?? phenotype.hue(at(9))) % 360 + 360) % 360 | 0,
    sat: Math.round(20 + 75 * clamp(at(10), 0, 1)),
    light: 83,
    size: +(0.6 + 0.9 * ((size - 3) / 6)).toFixed(2),
    width: +(0.8 + 0.5 * clamp(((mass * widthF) - 1) / 0.6, 0, 1)).toFixed(2),
    lobes: clamp(Math.round(1 + 4 * at(38)) + segments, 5, 12), // the gene baseline + the body's dup/diverge
    folds: clamp(Math.round(2 + Math.sqrt(complexity) * 0.75), 0, 8),
    eyes: clamp(Math.round(1 + 5 * at(42)), 1, 6), // the EYEBALL COUNT 1..6 (user's dial); the span-link retired — count is its own gene now
    eyeSize: +clamp(at(13), 0.5, 1.6).toFixed(2),
    eyeGap: +(0.7 + 0.6 * vN).toFixed(2), // wide-FOV → wide-set (audit #5)
    legs: legsPairs * 2,
    legLen: +(0.2 + 0.9 * clamp((phenotype.limbLen(at(22)) - 0.25) / 0.75, 0, 1)).toFixed(2), // 0.2..1.1 — the user's height cap (was 1.6, giraffe era)
    legThick: +(0.75 + 0.55 * clamp((aggr + metaN) / 2, 0, 1)).toFixed(2), // robustness morphology (audit #6)
    teeth: +(carn * (0.35 + 0.65 * Math.max(at(12), at(11) * 0.8))).toFixed(2), // carnivores smile with knives (user) — length×count via spikes/finSize
    arms: 2 * (1 + Math.round(2 * at(39))), // the DECOUPLING + the FLOOR (user): 1..3 pairs; .5 → 4
    armLen: +(0.4 + 1.2 * at(40)).toFixed(2), // .5 → 1, the const plan's arm
    fissure: +(0.2 + 0.8 * at(41)).toFixed(2), // .5 → .6, the const plan's split
    smile: 1,
    bounce: 0.8,
    gray: 0,
    pattern: +clamp(at(10), 0, 1).toFixed(2), // the skin-fold stream's dial (the user's unpinned swirls)
    seed: geneSeed(g),
  };
}

/** The plan0 founder look as gene values: the visual channels pinned to the
 * ur-brain (pink biped, hue 350), everything else left to evolution. Fed to
 * randomGenome's bias by ecology's founders — the species starts plan0-shaped
 * and drifts. pattern .7733→sat 78 · size .4444→pheno 5.67→plan 1 ·
 * legs .25→1 pair · limbLen .8889→legLen 1 · eyeSize 1. */
export const FOUNDER_VISUAL = {
  size: 0.4444,
  hue: 350 / 360,
  pattern: 0.7733,
  eyeSize: 1,
  limbs: 0.1,    // 1+round(3g): .1 → 1 pair, the ur-biped (the floor law)
  arms: 0.1,     // 1+round(2g): .1 → 1 arm pair
  limbLen: 0.8889, // → pheno .9167 → plan legLen exactly 1 (the .2+.9g curve)
};
