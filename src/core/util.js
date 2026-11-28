// src/core/util.js — pure, DOM-free helpers. No dependencies. Node-testable.

/** Deterministic PRNG (mulberry32). Every stochastic system takes a rng() fn. */
export function makeRng(seed = (Math.random() * 0xffffffff) >>> 0) {
  let a = seed >>> 0;
  const rng = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.seed = a;
  return rng;
}

export const TAU = Math.PI * 2;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v) => Math.max(0, Math.min(1, v ?? 0)); // the CR dedup (was x2 in plugins)
export const clamp1 = (v) => Math.max(-1, Math.min(1, v ?? 0)); // the CR dedup (was x3)
export const lerp = (a, b, t) => a + (b - a) * t;
/** Map a gene in [0,1] to [lo,hi]. */
export const gene = (lo, hi) => (g) => lerp(lo, hi, clamp(g, 0, 1));
export const rand = (rng, lo, hi) => lo + rng() * (hi - lo);
export const pick = (rng, arr) => arr[(rng() * arr.length) | 0];
export const wrap = (v, m) => ((v % m) + m) % m;

/** Angle wrap to [-PI, PI]. */
export function angleWrap(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

// r10ac: the sim rng — ONE seedable stream for the structural lottery
// (spawn sex/heading/body/genes, inheritance coins, immigration edges).
// the biology core keeps its own pinned stream; this covers the rest, so
// seedSim(n) + terrain.seed reproduce the entire world state, spawns on.
let _sim = makeRng(0xBADA55);
export const seedSim = (n) => { if (Number.isFinite(n) && n > 0) _sim = makeRng(n); };
export const simRandom = () => _sim();
