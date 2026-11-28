// src/core/neural.js — minimal recurrent MLP, N-layer. Pure math, no DOM,
// node-testable. Forward pass is hand-rolled: brains are tiny (<= ~2k
// synapses) and there are hundreds, so clarity and cache-friendly flat arrays
// beat a matrix lib. Every think() stores an activation snapshot — that is
// what the live neuron view renders. Weights evolve; nothing here ever
// backprops (evolution IS the gradient).
//
// r10 DEPTH IS A VARIABLE: the stack is obs+mem → h[0] → … → h[n-1] → out.
// The genome carries hidden WIDTHS (hidden1/2/3, 0 = layer absent, contiguous)
// and the brain stores per-layer matrices `W[k]`/biases `B[k]`. Legacy flat
// accessors (w1/w2/w3/b1/b2/b3/h1/h2) survive as NON-ENUMERABLE aliases —
// the engine is array-native, the consumers keep the classic shape.

import { makeRng, clamp } from './util.js';

export const OBS_LABELS = [
  'bias', 'energy', 'age', 'speed', 'sin(h)', 'cos(h)', 'daylight',
  // THE RETINOTOPIC PATCH (r10e): 3 bearings x 3 range-rings x 3 channels —
  // a spatial map of the visible field, not a feature list. Cell order:
  // r10di stage3 — patch narrowed 27->21: the near/mid ground cells CUT (the
  // measured .58-.81 within-bearing redundancy); far-ring g by bearing, then
  // food x9 and body x9, cell-major b*3+r
  'gFar.L', 'gFar.A', 'gFar.R',
  'p.L1.f', 'p.L2.f', 'p.L3.f', 'p.A1.f', 'p.A2.f', 'p.A3.f', 'p.R1.f', 'p.R2.f', 'p.R3.f',
  'p.L1.b', 'p.L2.b', 'p.L3.b', 'p.A1.b', 'p.A2.b', 'p.A3.b', 'p.R1.b', 'p.R2.b', 'p.R3.b',
  // local chemical memory (stigmergy) + contact
  'pher.food', 'pher.alarm', 'touch.food', 'touch.body', 'mood.self',
  // the ground underfoot (r10di TRIM: carrying + the hear triple CUT —
  // constants in vivo, the audit's zero-information channels; the
  // vestigial hands economy and the silent ether live on OUTSIDE the net)
  'ground.height', 'ground.richness', // r10di stage2: moisture CUT — the .77 duplicate of richness (the SOIL null)
  // r6k umwelt — kinship, the other's state, and the snout (omni-bearing fruit gradient)
  'kin.rel', // parent +1 / child +.5 / sibling 0 / kin -.33 / none -1
  'kin.energy', 'foe.energy', // their hunger — mate choice & challenge-the-weak
  'kin.sex', // +1 f / -1 m / 0 none
  'fruit.sin', 'fruit.cos',
  'turn.dot', 'thrust.dot', // r10t: efference copy — the reafference loop (s4: energy.dot cut, the flat legacy cure)
];
export const N_OBS = OBS_LABELS.length;

// r10de the INPUT HELP: the user-facing tooltip corpus, living NEXT to the
// labels — single source of truth. When a channel changes, its line changes
// with it; the brain view's hover-tooltips render these verbatim.
export const OBS_HELP = [
  "constant 1 — the affine bias; without it the net cannot shift thresholds",
  "own energy, normalized to max (−1 empty … +1 full) — the hunger dial",
  "own age / longevity — the life clock; juveniles read young on it",
  "own speed / speed-gene — am I moving as fast as I chose?",
  "sin(heading) — which way I face, north–south half",
  "cos(heading) — which way I face, east–west half",
  "daylight −1..+1 — the day/night cycle; the world's oldest rhythm",
  "GROUND far-left: passability, far ring — terrain at vision's left edge",
  "GROUND far-ahead: passability ahead, vision edge — the horizon's walkability",
  "GROUND far-right: passability, far-right — vision edge right",
  "FOOD near-left: fruit 1, laden tree .7, plant .4, else −1 — the meal where it lies",
  "FOOD mid-left: as near-left, mid ring",
  "FOOD far-left: as near-left, far ring",
  "FOOD near-ahead: fruit/tree/plant dead ahead, closest third",
  "FOOD mid-ahead: as near-ahead, middle ring",
  "FOOD far-ahead: as near-ahead, far ring",
  "FOOD near-right: as near-left, mirrored right",
  "FOOD mid-right: as near-left, mid ring right",
  "FOOD far-right: as near-left, far ring right",
  "BODY near-left: kin +1, foe −1, tree-obstacle .3, corpse −.5 — who occupies the near-left",
  "BODY mid-left: as near-left, mid ring",
  "BODY far-left: as near-left, far ring",
  "BODY near-ahead: kin/foe/tree/corpse dead ahead, closest third",
  "BODY mid-ahead: as near-ahead, middle ring",
  "BODY far-ahead: as near-ahead, far ring",
  "BODY near-right: kin/foe/tree/corpse, near-right",
  "BODY mid-right: as near-left, mid ring right",
  "BODY far-right: as near-left, far ring right",
  "pheromone food-trail underfoot — the stigmergic memory of past meals (community-shared)",
  "pheromone alarm underfoot — where the crowd hurt/died recently",
  "touch: food in reach? 1 yes / −1 no — the mouth-range check",
  "touch: any body in contact? kin or foe, 1 / −1",
  "my mood, as last emitted — the affect mirror",
  "ground height underfoot, normalized — the terrain vertical",
  "ground richness underfoot — how fertile the soil I stand on is (the moisture twin; r10di stage2 cut the .77 duplicate)",
  "kinship of the nearest kin: parent +1 / child +.5 / sibling 0 / kin −.33 / none −1",
  "that kin's energy −1..+1 — their hunger, for nepotism and care",
  "nearest foe's energy −1..+1 — challenge-the-weak input",
  "nearest kin's sex: +1 female / −1 male / 0 none — mate choice",
  "fruit bearing, sin — the snout: direction to the nearest fruit/seed, ANY bearing (even behind)",
  "fruit bearing, cos — the snout, east–west half; 0,0 = no scent",
  "my last turn output, fed back — the efference copy (reafference; breaks constant-out attractors)",
  "my last thrust output, fed back — the efference copy, drive axis",
];
export const MEM_HELP = 'Elman memory: last tick\'s hidden state, fed back as input — the recurrent bridge across ticks';
export const OUT_LABELS = [
  'turn', 'thrust', 'eat', 'attack', 'mate', 'mood', 'share', 'beg',
  'grab', 'drop', 'dig', 'call', 'sleep', // v3: hands, spades, voices, beds
  'mod', // r10l: neuromodulator M(t) — gates plasticity gain (Backpropamine-lite)
];
export const N_OUT = OUT_LABELS.length;

/** the act-bit contract (r8m): a boolean act's bit IS its out-index shifted —
 * one table, or the main path and the worker drift apart mask by mask. */
export const ACT_BIT = Object.fromEntries(OUT_LABELS.map((n, i) => [n, 1 << i]));
export const actToBits = (act) => {
  const bit = (k) => {
    const v = act?.[k];
    return (v === true || (typeof v === 'number' && v > 0.5)) ? ACT_BIT[k] : 0;
  };
  return bit('eat') | bit('attack') | bit('mate') | bit('grab') | bit('drop') | bit('dig') | bit('call') | bit('sleep');
};

/** hidden widths → the layer geometry. Trims at the first zero (contiguous
 * stacks: a absent middle never hides a wider tail). */
const shapeOf = (h) => {
  const a = (Array.isArray(h) ? h : [h]).map((n) => Math.max(0, Math.round(n || 0)));
  const out = [];
  for (const n of a) { if (!n) break; out.push(n); }
  return out.length ? out : [10];
};

const alias = (o, k, get) => Object.defineProperty(o, k, { get, enumerable: false, configurable: true });

/** brain = { h:[widths], W:[mats], B:[biases], memW, state, last } — W[k]:
 * s[k+1]×s[k], k = 0..h.length (last is the output layer). */
export function createBrain(opts = {}, rng = makeRng()) {
  const h = shapeOf(opts.h ?? (opts.h1 != null ? [opts.h1, opts.h2 ?? 0] : [10, 6]));
  const obs = opts.obs ?? N_OBS;
  const mem = opts.mem ?? 2;
  const widths = [obs + mem, ...h, N_OUT];
  const fill = (n, fan) => { // Xavier-exact: var 2/fan — founders must span behaviors
    const a = new Float32Array(n);
    const s = Math.sqrt(6 / Math.max(1, fan));
    for (let i = 0; i < a.length; i++) a[i] = (rng() * 2 - 1) * s;
    return a;
  };
  const b = {
    h, obs, mem,
    rowEtaGain: opts.rowEtaGain ?? 1, // r10bg tier-2: the lineage's heritable row-eta geography (parity 1/0)
    rowEtaTilt: opts.rowEtaTilt ?? 0,
    W: widths.slice(0, -1).map((fan, k) => fill(widths[k + 1] * fan, fan)), // h.length+1 mats — the head included
    B: widths.slice(1).map((n) => new Float32Array(n)),
    memW: fill(mem * h[0], h[0]),
    etaR: new Float32Array(h[0]).fill(1), // r10m: per-row plasticity gain — 1 = r10l neutral
    state: new Float32Array(mem),
    last: null,
  };
  // legacy aliases — the classic flat shape, invisible to serialization
  alias(b, 'h1', () => b.h[0]);
  alias(b, 'h2', () => b.h[1] ?? 0);
  alias(b, 'h3', () => b.h[2] ?? 0);
  alias(b, 'w1', () => b.W[0]);
  alias(b, 'w2', () => b.W[1] ?? b.W[b.W.length - 1]);
  alias(b, 'w3', () => b.W[b.W.length - 1]);
  alias(b, 'b1', () => b.B[0]);
  alias(b, 'b2', () => b.B[1] ?? b.B[b.B.length - 1]);
  alias(b, 'b3', () => b.B[b.B.length - 1]);
  return b;
}

/** Forward pass. `obs` values should be ~[-1,1]. Writes into per-brain scratch —
 * zero allocation per call. The returned `out` is a VIEW — copy if kept. */
const scratchFor = (b) => {
  const key = b.h.join(',') + ':' + b.obs + ':' + b.mem;
  if (!b._scratch || b._scratch.key !== key) {
    b._scratch = {
      key,
      inp: new Float32Array(b.obs + b.mem),
      acts: b.h.map((n) => new Float32Array(n)),
      out: new Float32Array(N_OUT),
    };
  }
  return b._scratch;
};
export function think(b, obs) {
  const S = scratchFor(b);
  const inp = S.inp, acts = S.acts, out = S.out;
  const nL = b.h.length;
  for (let i = 0; i < b.obs; i++) inp[i] = obs[i] || 0;
  for (let m = 0; m < b.mem; m++) inp[b.obs + m] = b.state[m];
  let src = inp, srcN = b.obs + b.mem;
  for (let k = 0; k <= nL; k++) {
    const W = b.W[k], B = b.B[k], rows = b.h[k] ?? N_OUT; // k=nL → the output head
    const dst = k < nL ? acts[k] : out;
    const gated = k === nL; // the r7g 1.5× sigmoid gain — output head only
    for (let j = 0; j < rows; j++) {
      let s = B[j];
      const row = j * srcN;
      for (let i = 0; i < srcN; i++) s += W[row + i] * src[i];
      dst[j] = gated ? 0.5 + 0.5 * fastTanh(0.75 * s) : fastTanh(s);
    }
    src = dst; srcN = rows;
  }
  for (let m = 0; m < b.mem; m++) { // recurrent memory write (tanh of lin readout off h[0])
    let s = 0;
    const row = m * b.h[0];
    for (let j = 0; j < b.h[0]; j++) s += b.memW[row + j] * acts[0][j];
    b.state[m] = fastTanh(s);
  }
  // r11h the ATTENTIVE MEMORY (the energy-based arm -- lab-emergence 7): the
  // bank of past h1 keys; the mem retrieves its own similar pasts (the
  // modern-Hopfield attention identity -- energy descent, not a linear
  // stamp). parity-exact at dial 0: the block never runs. the bank is
  // runtime scratch, never serialized (the r10bb trace precedent); the
  // memW genes and the shape law untouched.
  const attn = b._memAttn ?? 0;
  if (attn > 0) {
    const h1 = acts[0], nH0 = b.h[0];
    if (!b._bank || b._bankK !== nH0) { b._bank = []; b._bankK = nH0; }
    if (b._bank.length > 0) {
      let Z = 0;
      const w = b._attnW ?? (b._attnW = new Float32Array(8)); // r11-final CR I1: reused -- the bank is hard-capped 8, no per-think churn
      let nW = 0;
      for (const p of b._bank) {
        let dot = 0;
        for (let j = 0; j < nH0; j++) dot += p.h[j] * h1[j];
        const e = Math.exp(3 * (dot / nH0));
        w[nW++] = e; Z += e;
      }
      if (Z > 0) {
        const rec = b._attnRec ?? (b._attnRec = new Float32Array(b.mem));
        rec.fill(0);
        for (let j = 0; j < nW; j++) {
          const ww = w[j] / Z, st = b._bank[j].s;
          for (let m = 0; m < b.mem; m++) rec[m] += ww * st[m];
        }
        for (let m = 0; m < b.mem; m++) b.state[m] = (1 - attn) * b.state[m] + attn * rec[m];
      }
    }
    b._bank.push({ h: Float32Array.from(h1), s: Float32Array.from(b.state) });
    while (b._bank.length > 8) b._bank.shift();
  }
  // view holder reused (was: a fresh object per think — 336k objects/s at 8×)
  const L = b.lastView ?? (b.lastView = {});
  L.in = inp; L.acts = acts; L.h1 = acts[0]; L.h2 = nL > 1 ? acts[1] : null;
  L.out = out; L.hidden = acts[nL - 1];
  b.last = L;
  return out;
}

/** Lifetime plasticity (r6g): reward-gated Hebbian on the FIRST projection
 * W[0] — the lit-minimal token (Soltoggio neuromodulated family). Fires only
 * on net-energy gain since the last think (a meal → the synapses that fired
 * eat together); Δw = η·clamp(|ΔE|)·h₀⊗in, clamped ±4. Uses the think
 * scratch — call immediately after `think()`, same tick, on whichever brain
 * copy actually drove the act (worker clone or main). */
export function plasticityTick(b, eta, energy, depth = 1, tilt = 0, rest = 1) {
  if (!eta || !b?._scratch) return false;
  const pe = b._lastE;
  b._lastE = energy;
  const dE = energy - (pe ?? energy);
  // social/event rewards ride the same channel (r6j): birth of descendants,
  // care given, food shared, earthworks farmed — accumulated via facade
  // reward(); signed, so damage punishes the synapses active at the hit
  const racc = b._racc ?? 0;
  b._racc = 0;
  const { inp } = b._scratch;
  const nL = b.h.length;
  const effDepth = Math.min(depth, nL); // r10bt... er, r10bx: hebb DEPTH — W[0..depth-1]; the out-head stays fixed (semantic act readout)
  const h0 = b._scratch.acts[0];
  const nIn = b.obs + b.mem, nH = b.h[0];
  // running means for centered Hebb — tracked every call (cheap, O(nIn+h1)),
  // not only on events, so centering follows the world between rewards.
  // Zero-seeded: event one blends from raw Hebb into centered as EMA warms.
  if (!b._mIn || b._mIn.length !== nIn) { b._mIn = new Float32Array(nIn); b._mH = new Float32Array(nH); }
  const mIn = b._mIn, mH = b._mH;
  for (let i = 0; i < nIn; i++) mIn[i] += 0.05 * (inp[i] - mIn[i]);
  for (let j = 0; j < nH; j++) mH[j] += 0.05 * (h0[j] - mH[j]);
  // r10bb the ELIGIBILITY TRACE (Miconi 2002.10585 retrofactor): credit
  // spans the approach, not the bite — a decay 0.95 trace of centered
  // coactivity accrues EVERY call, so a meal lands on the ~20 ticks of
  // approach-turning that caused it. the freeze autopsy's armor
  // (centering, the ±4 clamp, the OU leash) carries over untouched.
  if (!b._el || b._el.length !== nIn * nH) b._el = new Float32Array(nIn * nH);
  const el = b._el;
  for (let j = 0; j < nH; j++) {
    const dh = h0[j] - mH[j], row = j * nIn;
    if (dh === 0) continue;
    for (let i = 0; i < nIn; i++) el[row + i] = el[row + i] * 0.95 + dh * (inp[i] - mIn[i]);
  }
  const eff = dE + racc;
  // r10bx deep traces accrue EVERY call (r10bb parity) — before the event gate
  for (let L = 1; L < effDepth; L++) {
    const post = b._scratch.acts[L];
    const nPost = b.h[L], nPre = b.h[L - 1];
    if (!post || !nPost) break;
    if (!b._mD) b._mD = [];
    if (!b._mD[L] || b._mD[L].length !== nPost) b._mD[L] = new Float32Array(nPost);
    const mD = b._mD[L];
    for (let j = 0; j < nPost; j++) mD[j] += 0.05 * (post[j] - mD[j]);
    if (!b._elD) b._elD = [];
    const key = nPost * nPre;
    if (!b._elD[L] || b._elD[L].length !== key) b._elD[L] = new Float32Array(key);
    const elD = b._elD[L];
    for (let j = 0; j < nPost; j++) {
      const dh = post[j] - mD[j], row = j * nPre;
      if (dh === 0) continue;
      for (let i = 0; i < nPre; i++) elD[row + i] = elD[row + i] * 0.95 + dh * (b._scratch.acts[L - 1][i] - mH[i]); // presyn EMA free: mH is layer L-1's dst
    }
  }
  if (Math.abs(eff) < 0.5) return false;
  // r10l: the net's own modulator output scales the event gain in [-1,1] ->
  // [0,2]; 0 (init) = exactly the r6g behavior, so heredity starts neutral
  // and selection grows modulation where it pays (Soltoggio family).
  const mod = b._scratch.out[N_OUT - 1] ?? 0;
  // r10ca the REST: sub-unity gain at neutral mod — plasticity as a spending
  // decision the modulator must earn (r10k Tier1 negative-rest). slope-1
  // keeps the mod unit historical; the floor guard handles the negative end.
  const gainRest = rest === 1 ? 1 + clamp(mod, -1, 1) : Math.max(0.01, rest + clamp(mod, -1, 1));
  if (gainRest <= 0.01) return false; // the brain turned plasticity OFF — its call
  const g = eta * clamp(eff / 10, -3, 3) * gainRest;
  // r7j centered Hebb: the raw h·x product carries the MEAN — obs channels are
  // positive-signed, so Δw walks each row's projection onto E[inp]. Centering
  // learns covariance; saturated rows self-damp. The OU leash bounds rms.
  const W = b.W[0];
  const etaR = b.etaR; // r10m: per-row gain — WHERE plasticity lives, not just when
  // r10cg the HERITABLE geography: the lineage's own gain/tilt (genes 28/29
  // via ph), composed with the population dial-tilt. clamped to [0,2] rows —
  // negative eta = anti-hebb, allowed but bounded.
  const herGain = b.rowEtaGain ?? 1;
  const herTilt = b.rowEtaTilt ?? 0;
  for (let j = 0; j < nH; j++) {
    // r10bz the TILT: per-row eta bias across the layer index — negative
    // sensory-leaning (early rows), positive deep-leaning. 0 = parity.
    const tiltJ = Math.max(0, Math.min(2, 1 + tilt * ((2 * j) / nH - 1) + herTilt * ((2 * j) / nH - 1)));
    const hj = g * (etaR ? etaR[j] : 1) * tiltJ * herGain;
    if (hj === 0) continue;
    const row = j * nIn;
    for (let i = 0; i < nIn; i++) {
      const w = W[row + i] * 0.99 + hj * el[row + i]; // r10bb: the trace, not the instant
      W[row + i] = w > 4 ? 4 : w < -4 ? -4 : w;
    }
    // r10bf the etaR HOMEOSTAT: the walk drifts the gain out, this pulls
    // it home — bounded deviation, the OU armor the weights already wear.
    if (etaR) etaR[j] += (1 - etaR[j]) * 0.01;
  }
  // r10bx HEBB DEPTH 2+: the deeper projections learn on the event — same
  // gate/decay/clamp armor, shared broadcast M, accrual done above. The
  // out-head stays fixed (semantic act readout); etaR stays a layer-0 organ.
  for (let L = 1; L < effDepth; L++) {
    const post = b._scratch.acts[L];
    const nPost = b.h[L], nPre = b.h[L - 1];
    if (!post || !nPost) break;
    const mD = b._mD[L], elD = b._elD[L];
    const WD = b.W[L];
    for (let j = 0; j < nPost; j++) {
      const row = j * nPre;
      for (let i = 0; i < nPre; i++) {
        const w = WD[row + i] * 0.99 + g * elD[row + i];
        WD[row + i] = w > 4 ? 4 : w < -4 ? -4 : w;
      }
    }
  }
  return true;
}

/** Row-blend crossover for weight matrices (r6n). Per-row: coin-blend
 * mother/father where both rows exist, else copy whichever exists. Shapes may
 * differ; nothing re-randomizes. */
export const blendRows = (dst, dStride, Aw, aStride, aRows, Bw, bStride, bRows, rng = Math.random) => {
  const rows = dst.length / dStride | 0;
  for (let j = 0; j < rows; j++) {
    const out = dst.subarray(j * dStride, (j + 1) * dStride);
    const ra = j < aRows ? Aw.subarray(j * aStride, (j + 1) * aStride) : null;
    const rb = Bw && j < bRows ? Bw.subarray(j * bStride, (j + 1) * bStride) : null;
    if (ra && rb) for (let i = 0; i < out.length; i++) out[i] = rng() < 0.5 ? ra[i] ?? 0 : rb[i] ?? 0;
    else { const s = ra ?? rb; if (s) for (let i = 0; i < out.length; i++) out[i] = s[i] ?? 0; }
  }
  return dst;
};

/** Rational tanh (Abramowitz): max |err| 3.2e-4 on (-∞,∞) with the clamps. */
export function fastTanh(x) {
  if (x > 5.8) return 1;
  if (x < -5.8) return -1;
  const x2 = x * x;
  return x * (135135 + x2 * (17325 + x2 * (378 + x2))) /
    (135135 + x2 * (62370 + x2 * (3150 + 28 * x2)));
}

/** Weight mutation with probability `rate`. `sigma` is the perturbation scale;
 * `rel` interprets it per-layer as a fraction of that layer's RMS — the lit
 * anchoring (1712.06567 SI). Uniform delta, clamped ±4. Every layer, every bias. */
export function mutate(b, rate, sigma, rng, rel = false) {
  const pert = (a) => {
    let scale = sigma;
    if (rel) { let s2 = 0; for (let i = 0; i < a.length; i++) s2 += a[i] * a[i]; scale = Math.max(sigma * Math.sqrt(s2 / Math.max(1, a.length)), 0.02); }
    for (let i = 0; i < a.length; i++) if (rng() < rate) a[i] = clamp(a[i] + (rng() * 2 - 1) * scale * 1.5, -4, 4);
  };
  for (const W of b.W) pert(W);
  for (const B of b.B) pert(B);
  pert(b.memW);
  if (b.etaR) for (let i = 0; i < b.etaR.length; i++) if (rng() < rate * 0.5)
    b.etaR[i] = clamp(b.etaR[i] * Math.exp((rng() * 2 - 1) * sigma * 2), 0.1, 3); // r10m: log drift on a gain
  return b;
}

/**
 * Sexual crossover. Depths coin per layer (parents may differ); element blend
 * where shapes match, row-copy (zero padded) where they differ.
 */
export function crossover(a, x, rng) {
  const depth = Math.max(a.h.length, x.h.length);
    const h = [];
  for (let k = 0; k < depth; k++) {
    const av = a.h[k], bv = x.h[k];
    if (av && bv) h.push(rng() < 0.5 ? av : bv);
    else h.push(av ?? bv ?? 0);
  }
  const child = createBrain({ h, obs: a.obs, mem: a.mem }, rng);
  const aw = [a.obs + a.mem, ...a.h], xw = [x.obs + x.mem, ...x.h];
  const cw = [child.obs + child.mem, ...child.h];
  for (let k = 0; k < child.W.length; k++) {
    mix(child.W[k], cw[k], a.W[k] ?? null, aw[k] ?? 0, aw[k + 1] ?? 0, x.W[k] ?? null, xw[k] ?? 0, xw[k + 1] ?? 0, rng);
    mixVec(child.B[k], a.B[k], x.B[k], rng);
  }
  mix(child.memW, child.h[0], a.memW, a.mem, a.h[0], x.memW, x.mem, x.h[0], rng);
  for (let m = 0; m < child.mem; m++) child.state[m] = a.state[m] ?? 0;
  return child;
}

function mix(dst, dstStride, A, rowsA, strideA, B, rowsB, strideB, rng) {
  const rows = dst.length / dstStride | 0;
  for (let j = 0; j < rows; j++) {
    const aRow = A && j < rowsA ? A.subarray(j * strideA, (j + 1) * strideA) : null;
    const bRow = B && j < rowsB ? B.subarray(j * strideB, (j + 1) * strideB) : null;
    const dRow = dst.subarray(j * dstStride, (j + 1) * dstStride);
    if (rowsA === rowsB && strideA === strideB) {
      for (let i = 0; i < dRow.length; i++) dRow[i] = (rng() < 0.5 ? aRow : bRow)[i] ?? 0;
    } else if (aRow && (!bRow || rng() < 0.5)) {
      for (let i = 0; i < dRow.length; i++) dRow[i] = aRow[i] ?? 0;
    } else if (bRow) {
      for (let i = 0; i < dRow.length; i++) dRow[i] = bRow[i] ?? 0;
    } else {
      dRow.fill(0);
    }
  }
}
function mixVec(dst, a, b, rng) {
    for (let i = 0; i < dst.length; i++) {
    const av = a?.[i] ?? 0, bv = b && i < b.length ? b[i] : av;
    dst[i] = rng() < 0.5 ? av : bv;
  }
}

/** Xavier-exact rms restore (r7h), per layer: inheritance + lifetime drift
 * inflates weight rms; wide layers pin their tanh. Rescale each matrix toward
 * its founder rms at the inheritance boundary — direction preserved, factors
 * clamped so a collapsed layer isn't exploded. */
export function renormalize(b) {
  const widths = [b.obs + b.mem, ...b.h, N_OUT];
  for (let k = 0; k < b.W.length; k++) {
    const a = b.W[k], fan = widths[k];
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * a[i];
    const rms = Math.sqrt(s / Math.max(1, a.length));
    if (!(rms > 1e-4)) continue;
    const target = Math.sqrt(6 / Math.max(1, fan)) / Math.sqrt(3);
    const k2 = Math.min(1.1, Math.max(0.5, target / rms));
    if (k2 === 1) continue;
    for (let i = 0; i < a.length; i++) a[i] *= k2;
  }
  return b;
}

export const complexity = (b) =>
  b.W.reduce((acc, w) => acc + w.length, 0) + b.B.reduce((acc, x) => acc + x.length, 0) + b.memW.length;

export const synapses = (b) => b.W.reduce((a, w) => a + w.length, 0);

// -- retinal patch geometry (the fovea contract) --------------------------------
// The 3-sector ring layout of the near field: creature.js senses by these
// bearings, render.js draws the same sectors. Lives here (the obs-contract
// module) and not in creature.js — the audit: render imported them ACROSS
// plugins, a coupling the dependency graph cannot see.
export const PATCH_A = [-0.93, 0, 0.93]; // sector centers; edges derive: A±half
export const PATCH_HALF = 0.475; // bearing-sector halfwidth (rad) — 3 sectors over ±80°

/** JSON round-trip (save/load, inspector export) — v4 layered shape. */
export const serialize = (b) => ({
  h: [...b.h], obs: b.obs, mem: b.mem,
  W: b.W.map((w) => [...w]), B: b.B.map((x) => [...x]),
  memW: [...b.memW],
  state: [...(b.state ?? [])], // the Elman memory rides — P1 round-trip find: the v4 serde wiped it
  etaR: b.etaR ? [...b.etaR] : undefined, // r10m
});
export function deserialize(d, rng = makeRng(1)) {
  // legacy flat shape (v−: w1/w2/w3 + h1/h2) hydrates into the stack
  const h = Array.isArray(d.h) ? [...d.h] : [d.h1 ?? 10, d.h2 ?? 0];
  const b = createBrain({ h, obs: d.obs, mem: d.mem }, rng);
  const srcW = d.W ?? [d.w1, d.w2, d.w3].filter(Boolean);
  const srcB = d.B ?? [d.b1, d.b2, d.b3].filter(Boolean);
  const cp = (dst, src) => { if (!src) return; const n = Math.min(dst.length, src.length); for (let i = 0; i < n; i++) dst[i] = src[i] ?? 0; };
  b.W.forEach((W, k) => cp(W, srcW[k]));
  b.B.forEach((B, k) => cp(B, srcB[k]));
  if (d.memW) cp(b.memW, d.memW.subarray?.(0, b.memW.length) ?? d.memW.slice?.(0, b.memW.length) ?? d.memW);
  if (d.state && b.state) cp(b.state, d.state); // the memory resumes with the weights
  if (d.etaR && b.etaR) cp(b.etaR, d.etaR); // r10m
  return b;
}

// -- the intrinsic module (exp/curiosity; NOT licensed — falsifier first) ------
// Two cheapest curiosity signals from the 2026-11-15 sweep
// (wiki: concepts/curiosity-intrinsic-motivation.md), both feeding the
// reward valve → plasticity gain. The sketch samples 8 dims at stride 6 —
// a spread across the obs vector without semantic hardcoding.
export const CUR_OFF = 0, CUR_COUNT = 1, CUR_RND = 2;
export const CUR_COST = 0.0005; // energy/tick while curious — ~1.6% of the measured median burn (0.031, seed-111 probe)
const CUR_DIMS = 8, CUR_STRIDE = 6, CUR_F = 3, CUR_ETA = 0.02;
let curW = null; // the FIXED random projection — one per process, deterministic

/** One curiosity update for brain `b` seeing `obs`. Returns the bonus
 * (already gain-scaled, ≥0); the CALLER pays CUR_COST from energy and
 * feeds the bonus to brain.reward(). State is lazy per-brain and
 * serde-invisible by design (rebuilt, not resumed). */
export function curiosityTick(b, obs, mode) {
  if (mode === CUR_COUNT) {
    const seen = b._seen ?? (b._seen = new Map());
    let k = 0;
    for (let i = 0; i < CUR_DIMS; i++) k = (k * 2 + (obs[i * CUR_STRIDE] > 0 ? 1 : 0)) >>> 0;
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    if ((b._sc = (b._sc ?? 0) + 1) === 256) { // the decay: old corners fade
      b._sc = 0;
      for (const [kk, v] of seen) seen.set(kk, v * 0.9);
    }
    return 0.6 / Math.sqrt(n); // a fresh corner ≈ 30% of a meal, habituating
  }
  if (mode === CUR_RND) {
    if (!curW) {
      curW = new Float32Array(CUR_F * CUR_DIMS);
      const r = makeRng(0xC0FFEE);
      for (let i = 0; i < curW.length; i++) curW[i] = (r() * 2 - 1) * 0.3;
    }
    const V = b._curV && b._curV.length === CUR_F * CUR_DIMS ? b._curV : (b._curV = new Float32Array(CUR_F * CUR_DIMS));
    if (b._curEma === undefined) b._curEma = 0.5;
    let err = 0;
    for (let j = 0; j < CUR_F; j++) {
      let ft = 0, pr = 0;
      for (let i = 0; i < CUR_DIMS; i++) { const x = obs[i * CUR_STRIDE]; ft += curW[j * CUR_DIMS + i] * x; pr += V[j * CUR_DIMS + i] * x; }
      const f = Math.tanh(ft), d2 = f - pr;
      err += d2 * d2;
      for (let i = 0; i < CUR_DIMS; i++) V[j * CUR_DIMS + i] += CUR_ETA * d2 * obs[i * CUR_STRIDE]; // the delta rule — no backprop
    }
    const prog = Math.max(0, b._curEma - err); // learning progress, NOT error level — the anti-TV cure
    b._curEma += 0.05 * (err - b._curEma);
    return prog * 5; // revision 1 (pre-registered): 20x overdrove early plasticity (pop 6/seed-crash); 5x = the conservative arm
  }
  return 0;
}
