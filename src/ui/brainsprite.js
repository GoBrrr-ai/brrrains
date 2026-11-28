// src/ui/brainsprite.js — the brain-creature sprite factory (presentation).
//
// Port of task/brains-creature-driver.html SECTION A (the audited, perf-hardened
// painter + cache). The genome→plan law lives in core/brainplan.js; THIS module
// is skin + cache only. consume from render-iso's drawCreature:
//   const spr = entitySprite(c, view, frame, tier);
//   g.drawImage(spr, sx - 85 * K, footY - 140 * K);   // feet anchor (85,140), box 170×160
// K = 2.2·size/60 (silhouette width ≈ the old 2·size ellipse). tier via tierFor(zoom).
// Overlays (shadow/mood/carry/health/flash) stay vector in the eye.

import { planFromGenes } from '../core/brainplan.js';
import { bodyMass } from '../core/genome.js';

// plan schema [min,max,step,label,default] — 21 visual fields; the plan mapper
// (core/brainplan.js) emits exactly these keys. normal() is tolerant: missing →
// default, out-of-range → clamp; bridge drift can never NaN the painter.
const GENES = {
  hue: [0, 360, 1, 'hue', 350], sat: [20, 95, 1, 'sat', 78], light: [55, 90, 1, 'light', 83],
  size: [0.6, 1.5, 0.01, 'size', 1], width: [0.8, 1.4, 0.01, 'width', 1], lobes: [5, 12, 1, 'lobes', 8],
  folds: [0, 8, 1, 'folds', 4], eyes: [0, 8, 1, 'eyes', 2], eyeSize: [0.5, 1.6, 0.01, 'eyeSize', 1],
  eyeGap: [0.5, 1.5, 0.01, 'eyeGap', 1], legs: [0, 8, 2, 'legs', 2], legLen: [0.2, 1.6, 0.01, 'legLen', 1],
  legThick: [0.5, 1.6, 0.01, 'legThick', 1], teeth: [0, 1, 0.05, 'teeth', 0], arms: [2, 6, 2, 'arms', 2], armLen: [0.3, 1.6, 0.01, 'armLen', 1], // the pairs 1..3, the user's scale
  fissure: [0, 1, 0.05, 'fissure', 0.6], smile: [-1, 1, 0.1, 'smile', 1],
  bounce: [0, 2, 0.1, 'bounce', 0.8], gray: [0, 1, 0.05, 'gray', 0], seed: [1, 999, 1, 'seed', 7],
  pattern: [0, 1, 0.01, 'pattern', 0.5], // the skin-fold law (user): the swirls' stream — pattern alone
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const snap = (k, v) => { const g = GENES[k]; if (!g) return 0; const [a, b, s] = g; return +clamp(Math.round(((v ?? a) - a) / s) * s + a, a, b).toFixed(2); };
function normal(p) {
  if (p?._norm) return p._norm; // r116-cr1: plans are spawn-stable — the 24-key object was rebuilt per creature per frame
  const o = {}; for (const k in GENES) { const v = p?.[k]; o[k] = snap(k, v ?? GENES[k][4]); }
  if (p) p._norm = o;
  return o;
}
/** quantized identity — near-equal plans SHARE cache entries (herds).
 *  cr2 P3: the seed rode at step 1 (1..999) — per-industrial keys, the 4096
 *  cap thrashed above ~90 close-zoom creatures. the key bands it at 24 (~42
 *  pattern buckets): herd-mates share a skin, the pass-1 intent. paint keeps
 *  the true seed — the first bake of a band wins, the delta is spot-noise. */
const SEED_BAND = 24000; // r115k: re-tuned for the 1..999999 seed space — the same ~40-shareable-bands ratio the 999-era 24 held
function qkey(p) {
  if (p?._qk) return p._qk; // r116-cr1: ditto — the 24-field string, per frame x per creature
  let s = '';
  for (const k in GENES) s += (k === 'seed' ? Math.round((p?.seed ?? 7) / SEED_BAND) * SEED_BAND : snap(k, p?.[k])).toString() + ',';
  if (p) p._qk = s;
  return s;
}
/** age → band. 0 baby (big-headed) · 1 adult · 2 elder (gray, folds, scars). */
const ageBand = (f) => f < 0.18 ? 0 : f > 0.78 ? 2 : 1;
const FRAMES = 6;   // walk-cycle poses — 6 over 4: 60° gait steps, pair π offsets land whole
const AGE_MOD = [
  { s: 0.90, eye: 1.30, fold: 0.45, gray: 0, scars: 0, light: 0 },   // baby
  { s: 1, eye: 1, fold: 1, gray: 0, scars: 0, light: 0 },             // adult
  { s: 1.04, eye: 0.90, fold: 1.7, gray: 0.42, scars: 2, light: -3 }, // elder
];
const rngOf = (s) => () => ((s = Math.imul(s ^ s >>> 15, s | 1) + 0x6D2B79F5 | 0), ((s ^ s >>> 7) >>> 0) / 4294967296);

/* ─── THE PAINTER — local space: +x = facing. Views 1/2 mirrored by caller. ─── */
function paint(x, p, front, fr, age) {
  const A = AGE_MOD[age] ?? AGE_MOD[1];
  const ph = (fr % FRAMES) / FRAMES * Math.PI * 2, H = p.hue, S = p.sat, Lt = p.light + A.light;
  /* THE SKIN STREAM (user): EVERY decorative roll — the lobe bumps, the folds
     (placement AND radius), the scars — keys on the PATTERN gene ALONE. no
     slider but pattern reshuffles the body; the genome seed rides the cache. */
  const rnd = rngOf(1 + Math.round(clamp(p.pattern ?? 0.5, 0, 1) * 9999));
  const gray = clamp(A.gray + p.gray * 0.6, 0, 0.9);
  const satG = Math.round(S * (1 - 0.72 * gray));
  const skin = `hsl(${H} ${satG}% ${Lt}%)`;
  const darkC = `hsl(${H} ${satG}% ${Lt - 15}%)`;
  const out = `hsl(${H} 38% 26%)`;
  const limbC = `hsl(${(H + 25) % 360} 65% ${Lt - 5}%)`;
  const R = 30, rx = R * p.width * 0.95 * (0.96 + 0.08 * A.s), ry = R * 0.8 * (0.96 + 0.06 * A.s), L = 8 + p.legLen * 28;
  const d = front ? 1 : -1;
  const bob = -Math.abs(Math.sin(ph)) * p.bounce * 3, cy = -(L + ry * 0.9) + bob, off = d * 0.3;
  x.lineCap = x.lineJoin = 'round';
  const stroke = (pts, w, col) => {
    for (const [c2, ww] of [[out, w + 4], [col, w]]) {
      x.strokeStyle = c2; x.lineWidth = ww; x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) x.lineTo(pts[i][0], pts[i][1]); x.stroke();
    }
  };
  /* legs — behind the corpus, always */
  const pairs = p.legs / 2, legs = [];
  for (let g2 = 0; g2 < pairs; g2++) for (const s2 of [-1, 1]) legs.push({ s: s2, p: g2, z: pairs > 1 ? g2 / (pairs - 1) - 0.5 : 0 });
  legs.sort((a, b) => (a.z - b.z) * d);
  for (const l of legs) {
    const q = ph + (l.p % 2 ? Math.PI : 0) + (l.s > 0 ? Math.PI : 0), lift = Math.max(0, -Math.sin(q)) * 7, sw = Math.cos(q) * 6 * (p.legs ? 1 : 0); // the lift rides the FORWARD transit (x=cos rising, q∈π..2π) — the old +sin lifted on the backward slide: the moonwalk the studio front views wear (user; the game masked it with motion)
    const hx = l.s * rx * 0.42 * (pairs > 1 ? 0.85 : 1) + l.z * rx * 0.9, hy = cy + ry * 0.78;
    const fx2 = hx + sw, fy = l.z * d * 3 - lift;
    const kx = (hx + fx2) / 2 + l.s * (p.legs >= 6 ? L * 0.3 : L * 0.08), ky = (hy + fy) / 2 - (p.legs >= 6 ? L * 0.12 : 0);
    stroke([[hx, hy], [kx, ky], [fx2, fy]], 3.2 * p.legThick, limbC);
  }
  /* arms — USER Z-LAW: the −x-local arm is ON TOP on FRONT views, REVERSED on
     back views (−x behind, +x on top) — near flank always on top.
     Behind arm first, roots hidden by the body fill; top arm redrawn after
     the surface marks. */
  const arm = (s2) => {
    const AL = 8 + p.armLen * 26;
    for (let j = 0; j < p.arms / 2; j++) {
      const ax = s2 * rx * 0.78, ay = cy + ry * 0.45 + j * 8;
      // r138 the wave frames (6+): the SAME arm, raised and rocking — the hand up.
      // the body stays at rest (ph wraps to 0); only the arm leaves the pose.
      const waveA = fr >= 6 && s2 === (front ? 1 : -1) ? 2.5 + Math.sin((((fr - 6) % 3) / 3) * 6.2832) * 0.25 : 0; // r139b: 39..67deg elevation — reads as a wave, never a scarecrow arm
      const a = waveA || s2 * 0.55 + Math.sin(ph + (s2 > 0 ? 0 : Math.PI) + j * Math.PI) * 0.55;
      stroke([[ax, ay], [ax + Math.sin(a) * AL, ay + Math.cos(a) * AL * 0.9]], 3.2, limbC);
    }
  };
  if (p.arms) arm(front ? 1 : -1);
  /* body — lobes + core + CEREBELLUM + STEM, one union */
  const nLob = Math.max(5, Math.round(p.lobes * (age === 0 ? 1.12 : 1)));
  const lob = []; for (let i = 0; i < nLob; i++) { const a = i / nLob * 6.2832 + 0.3; lob.push([Math.cos(a) * rx * 0.72, cy + Math.sin(a) * ry * 0.72, R * (0.3 + rnd() * 0.07)]); }
  const cerb = [-rx * 0.56, cy + ry * 0.60, rx * 0.32, ry * 0.30];   // under-rear lobe
  const stA = [-rx * 0.38, cy + ry * 0.62], stB = [-rx * 0.70, cy + ry * 0.92], stW = Math.max(2.6, rx * 0.14);
  const sil = new Path2D(); sil.ellipse(0, cy, rx * 0.8, ry * 0.8, 0, 0, 6.2832);
  for (const [px, py, r] of lob) { sil.moveTo(px + r, py); sil.arc(px, py, r, 0, 6.2832); }
  sil.moveTo(cerb[0] + cerb[2], cerb[1]); sil.ellipse(cerb[0], cerb[1], cerb[2], cerb[3], 0, 0, 6.2832);
  sil.moveTo(stA[0] + stW, stA[1]);
  sil.ellipse((stA[0] + stB[0]) / 2, (stA[1] + stB[1]) / 2, stW, Math.hypot(stB[0] - stA[0], stB[1] - stA[1]) / 2 + 0.6, -0.72, 0, 6.2832);
  for (const [col, e] of [[out, 2.7], [skin, 0]]) {   // outline pass, then skin
    x.fillStyle = col; x.beginPath(); x.ellipse(0, cy, rx * 0.8 + e, ry * 0.8 + e, 0, 0, 6.2832); x.fill();
    for (const [px, py, r] of lob) { x.beginPath(); x.arc(px, py, r + e, 0, 6.2832); x.fill(); }
    x.beginPath(); x.ellipse(cerb[0], cerb[1], cerb[2] + e, cerb[3] + e, 0, 0, 6.2832); x.fill();
    x.strokeStyle = col; x.lineWidth = stW + e * 2; x.beginPath(); x.moveTo(stA[0], stA[1]); x.lineTo(stB[0], stB[1]); x.stroke();
  }
  /* chewing aperture on the stem */
  x.fillStyle = 'rgba(30,14,18,.55)'; x.beginPath();
  x.ellipse(stB[0] + 1, stB[1] - 0.5, stW * 0.4, stW * 0.24, -0.7, 0, 6.2832); x.fill();
  /* the folds — the pattern stream (above); the count stays the complexity law */
  x.strokeStyle = darkC; x.lineWidth = 1.8;
  const nF = Math.max(0, Math.round(p.folds * A.fold) + (age === 2 ? 2 : 0));
  for (let i = 0; i < nF; i++) {
    const px = (rnd() * 2 - 1) * rx * 0.6 + off * rx * 0.4, py = cy + (front ? -ry * (0.25 + rnd() * 0.55) : ry * (rnd() * 1.2 - 0.7)), a = rnd() * 6;
    x.globalAlpha = 0.5 + 0.5 * A.gray; x.beginPath(); x.arc(px, py, 3 + rnd() * 5, a, a + 2.5); x.stroke(); x.globalAlpha = 1; // the radius too — the stream is all-pattern
  }
  /* scars — elders wear the years */
  if (A.scars) {
    x.strokeStyle = `hsla(${H},30%,${clamp(Lt + 13, 0, 96)}%,.85)`; x.lineWidth = 1.1;
    for (let i = 0; i < A.scars; i++) {
      const a = rnd() * 6.2832, rr = Math.sqrt(rnd()) * 0.55;
      const px = Math.cos(a) * rx * rr, py = cy + Math.sin(a) * ry * rr * 0.9, a2 = a + 1.1 + i;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a2) * 5, py + Math.sin(a2) * 3); x.stroke();
    }
  }
  /* hemispheres — meridian half-ellipse, far side shaded; clipped to union */
  const fa = p.fissure, bx = Math.abs(d * rx * 0.5), PI = Math.PI;
  if (fa > 0) {
    x.save(); x.clip(sil);
    const half = (end) => { x.beginPath(); d > 0 ? x.ellipse(0, cy, bx, ry * 0.95, 0, -PI / 2, end) : x.ellipse(0, cy, bx, ry * 0.95, 0, PI / 2, PI * 1.5); };
    half(PI / 2); x.lineTo(d * rx * 2, d > 0 ? cy + ry * 0.95 : cy - ry * 0.95); x.lineTo(d * rx * 2, d > 0 ? cy - ry * 0.95 : cy + ry * 0.95); x.closePath();
    x.globalAlpha = 0.06 + fa * 0.14; x.fillStyle = darkC; x.fill();
    half(front ? 0.25 : PI / 2);
    x.strokeStyle = out; x.globalAlpha = 0.1 + fa * 0.12; x.lineWidth = 2 + fa * 3; x.stroke();
    x.globalAlpha = 0.3 + fa * 0.45; x.lineWidth = 1.3 + fa * 1.2; x.stroke();
    x.restore(); x.globalAlpha = 1;
  }
  /* the TOP arm — front: local −x · back: local +x (user z-law, see arms note) */
  if (p.arms) arm(front ? -1 : 1);
  /* face — front only; baby eyes oversized (the big-headed read) */
  if (front) {
    const fx = rx * 0.42, n = p.eyes, rows = n > 4 ? 2 : 1, top = Math.ceil(n / rows), er = (3.1 + p.eyeSize * 2.9) * A.eye, gap = er * 2.7 * p.eyeGap * 0.92;
    let maxW = 0;
    for (let r2 = 0; r2 < rows; r2++) {
      const cnt = r2 ? n - top : top; maxW = Math.max(maxW, (cnt - 1) * gap);
      for (let i = 0; i < cnt; i++) {
        const ex = fx + (i - (cnt - 1) / 2) * gap, ey = cy + (rows > 1 ? -ry * 0.2 + r2 * er * 2.3 : 0);
        x.fillStyle = '#2b1518'; x.beginPath(); x.arc(ex, ey, er, 0, 6.2832); x.fill();
        x.fillStyle = '#fff'; x.beginPath(); x.arc(ex - er * 0.3, ey - er * 0.3, er * 0.32, 0, 6.2832); x.fill();
      }
    }
    const my = cy + ry * (rows > 1 ? 0.5 : 0.4);
    /* teeth — the carnivore's badge: corner fangs hanging from the smile ENDS
       (the live curve's endpoints never move; the centre dip belongs to the
       mood stroke — fangs there vanish under it, user). Length = the index. */
    if (p.teeth > 0.1) {
      const tl = 2.2 + 3.2 * p.teeth;
      x.fillStyle = 'rgba(255,252,246,.94)';
      for (const s2 of [-1, 1]) {
        const tx = fx + s2 * 4.2;
        x.beginPath(); x.moveTo(tx - 1.2, my + 1.1); x.lineTo(tx + 1.2, my + 1.1); x.lineTo(tx, my + 1.1 + tl); x.closePath(); x.fill();
      }
    }
    /* NO baked mouth — the mouth is the LIVE layer (mood-curved, vector; see
       render-iso's anchors block). The face rests expressionless; life bends it. */
  }
}

/* ─── renderer + LRU cache ─── */
const TIERS = [0.55, 1];   // far / near baked res; the zoom NEVER evicts
function renderPlan(p, view, fr, tier, age) {
  const q = normal(p), res = TIERS[clamp(tier, 0, 1)] * q.size;
  const W = Math.max(8, Math.ceil(170 * res)), H = Math.max(8, Math.ceil(160 * res)), c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.setTransform(res, 0, 0, res, 0, 0);
  x.translate(85, 140); if (view === 1 || view === 2) x.scale(-1, 1);
  paint(x, q, view < 2, fr, age);
  return c;
}
const cache = new Map();
const S = { hits: 0, misses: 0, bakes: 0, evicts: 0, mem: 0 };
let CAP = 4096;
function trim() {
  while (cache.size > CAP) {
    const e = cache.entries().next().value;
    cache.delete(e[0]); S.evicts++; S.mem -= e[1].width * e[1].height * 4;
  }
}
function sprite(p, view, fr, tier, ageFrac) {
  const age = ageBand(ageFrac ?? 1), k = qkey(p) + '|' + clamp(tier, 0, 1) + '|' + age + '|' + view + '|' + fr;
  let cv = cache.get(k);
  if (cv) { S.hits++; cache.delete(k); cache.set(k, cv); return cv; }   // LRU touch
  S.misses++;
  cv = renderPlan(p, view, fr, tier, age);
  S.bakes++; cache.set(k, cv); S.mem += cv.width * cv.height * 4; trim();
  return cv;
}
const tierFor = (zoom) => zoom >= 1.8 ? 1 : 0;   // mirrors the eye's LOD (sprites own tiers 2/3)
const stats = () => ({ entries: cache.size, memMB: +(S.mem / 1048576).toFixed(2), hits: S.hits, misses: S.misses, bakes: S.bakes, evicts: S.evicts });
const flush = () => { cache.clear(); S.mem = 0; };
const setCap = (n) => { CAP = Math.max(256, n | 0); trim(); };

/** heading → view. VERIFIED == the engine projection (render-iso vx/vy):
    front = cosθ+sinθ>0 · right = cosθ−sinθ>0 → 0 SE / 1 SW / 2 NW / 3 NE. */
const viewOf = (heading) => {
    const c = Math.cos(heading), s = Math.sin(heading);
    return (c + s > 0 ? (c - s > 0 ? 0 : 1) : (c - s > 0 ? 3 : 2));
};

/** LIVE-MARK ANCHORS — design-space points the eye vector-draws per frame
 * (mood mouth+blush, sleep lids, carry bundle). Rest pose (no bob, no
 * swing); MIRRORED for views 1/2 exactly as paint renders them. The geometry
 * duplicates paint's formulas — keep the two in lockstep (the drift risk). */
function anchors(p, view, ageFrac, frame = 0) {
  const q = normal(p), age = ageBand(ageFrac ?? 1), A = AGE_MOD[age];
  const R = 30, rx = R * q.width * 0.95 * (0.96 + 0.08 * A.s), ry = R * 0.8 * (0.96 + 0.06 * A.s), L = 8 + q.legLen * 28;
  const front = view < 2, mir = view === 1 || view === 2 ? -1 : 1;
  // THE BOB — the painter's own motion model (paint: −|sin ph|·bounce·3 on cy).
  // frame 0 = the rest pose; the marks ride the corpus exactly as the baked eyes do.
  const ph = (((frame ?? 0) % FRAMES) + FRAMES) % FRAMES / FRAMES * Math.PI * 2;
  const cy = -(L + ry * 0.9) - Math.abs(Math.sin(ph)) * q.bounce * 3;
  const fx = rx * 0.42, my = cy + ry * (q.eyes > 4 ? 0.5 : 0.4);
  // eyes — the same placement math as the face block
  const n = q.eyes, rows = n > 4 ? 2 : 1, top = Math.ceil(n / rows), er = (3.1 + q.eyeSize * 2.9) * A.eye, gap = er * 2.7 * q.eyeGap * 0.92;
  const eyes = [];
  if (front) for (let r2 = 0; r2 < rows; r2++) {
    const cnt = r2 ? n - top : top;
    for (let i = 0; i < cnt; i++) eyes.push([fx + (i - (cnt - 1) / 2) * gap, cy + (rows > 1 ? -ry * 0.2 + r2 * er * 2.3 : 0), er]);
  }
  // the carry hand — the TOP arm's tip (paint arm(): the z-law's on-top pass),
  // root s·rx·.78 / cy+ry·.45, swing a=s·.55+sin(ph±π/2)·.55, len 8+armLen·26
  const sArm = front ? -1 : 1, AL = 8 + q.armLen * 26;
  const ax = sArm * rx * 0.78, ay = cy + ry * 0.45;
  const waveA = frame >= 6 ? 2.5 + Math.sin((((frame - 6) % 3) / 3) * 6.2832) * 0.25 : 0; // r139b: mirrors the paint's raised arc (2.5 ± 0.25)
  const aa = waveA || sArm * 0.55 + Math.sin(ph + (sArm > 0 ? 0 : Math.PI)) * 0.55;
  const m = (pt) => [pt[0] * mir, pt[1]];
  const hand = m(waveA
    ? [rx * 0.78 + Math.sin(waveA) * AL, ay + Math.cos(waveA) * AL * 0.9] // r139b: the raised tip in PAINT space — m() mirrors it with the rest (view1 flips the sprite!)
    : [ax + Math.sin(aa) * AL, ay + Math.cos(aa) * AL * 0.9]);
  return {
    front,
    mouth: front ? m([fx, my]) : null,
    eyes: front ? eyes.map(([x2, y2, r2]) => [...m([x2, y2]), r2]) : [],
    hand, // r139b: m()'ed at construction — the arm's end, the view mirror applied
    shoulder: m([ax, ay]), armLen: AL, // r138: the arm's root + length — the raised wave mounts HERE
    body: [0, cy],
    er,
  };
}

/** THE LIVE LAYER — the vector marks over the cached skin: the mood mouth,
 * sleep lids, the carried goods. Draws in DESIGN space — the caller pre-transforms
 * (translate feet, scale K). ONE implementation by construction: the game eye
 (render-iso) and the driver harness (task/brains-creature-driver.html) both
 * land here, so the composition cannot drift between them. st: {mood,sleeping,carry}. */
function live(g, p, A, st, K = 1) {
  const mood = Math.max(-1, Math.min(1, st?.mood ?? 0));
  if (A.front) {
    if (A.mouth) { // THE MOUTH — the face rests expressionless; life bends it
      const [mx, my] = A.mouth;
      g.strokeStyle = `hsl(${p.hue} 38% 26%)`; g.lineWidth = Math.max(1.1 / K, 2.2); g.lineCap = 'round';
      g.beginPath(); g.moveTo(mx - 5, my);
      g.quadraticCurveTo(mx, my + (0.25 + 0.75 * mood) * 6, mx + 5, my); g.stroke();
    }
    if (st?.sleeping) { // lids: skin half-caps + the lash line
      const skin = `hsl(${p.hue} ${p.sat}% ${p.light}%)`;
      for (const [ex, ey, er] of A.eyes) {
        g.fillStyle = skin; g.beginPath(); g.ellipse(ex, ey - er * 0.12, er * 1.15, er * 0.8, 0, 0, 6.2832); g.fill();
        g.strokeStyle = '#0c0f14'; g.lineWidth = Math.max(0.5 / K, er * 0.5);
        g.beginPath(); g.moveTo(ex - er, ey); g.lineTo(ex + er, ey); g.stroke();
      }
    }
  }
  if (st?.blink > 0 && A.eyes.length) { // THE BLINK — the studio's clock (user): a skin lid descends over the ball, the lash rides its edge; st.blink 0..1, the game may pass its own clock later
    const skin = `hsl(${p.hue} ${p.sat}% ${p.light}%)`;
    for (const [ex, ey, er] of A.eyes) {
      const lidY = ey - er + 2 * er * Math.min(1, st.blink), half = Math.sqrt(Math.max(0, er * er - (ey - lidY) ** 2));
      g.save(); g.beginPath(); g.rect(ex - er * 1.3, ey - er * 1.3, er * 2.6, Math.max(0.5, lidY - (ey - er * 1.3))); g.clip();
      g.fillStyle = skin; g.beginPath(); g.arc(ex, ey, er * 1.03, 0, 6.2832); g.fill();
      g.restore();
      if (half > 0.4) { // no lash while the lid rests at the top
        g.strokeStyle = 'rgba(12,15,20,.8)'; g.lineWidth = Math.max(0.5 / K, er * 0.16); g.lineCap = 'round';
        g.beginPath(); g.moveTo(ex - half, lidY); g.lineTo(ex + half, lidY); g.stroke();
      }
      if (st.blink > 0.5) { // r137: the crease — the shut eye keeps its socket, the face never reads as blank
        g.strokeStyle = 'rgba(12,15,20,.45)'; g.lineWidth = Math.max(0.5 / K, er * 0.12); g.lineCap = 'round';
        g.beginPath(); g.arc(ex, ey + er * 0.35, er * 0.72, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      }
    }
  }
  if (st?.carry && A.hand) { // the goods ride the hand tip — arm swing included
    const [hx, hy] = A.hand;
    g.fillStyle = st.carry === 'fruit' ? '#e5533d' : st.carry === 'stone' ? '#9aa3ad' : st.carry === 'seed' ? '#d8c98a' : '#7a4fd1';
    g.beginPath(); g.arc(hx, hy, 8.4, 0, 6.2832); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = Math.max(0.4 / K, 1); g.stroke();
  }
}

/** entity convenience: memoized plan (species hue + pheno channels) → sprite.
    The memo keys on species.id — hybrids/god-reassigned species re-plan once. */
function entitySprite(c, frame, tier) {
  const key = c.species?.id ?? '';
  if (c._bpFor !== key) {
    c._bpFor = key;
    c._bplan = planFromGenes(c.genes, {
      hue: c.species?.hue,
      complexity: c.brainComplexity ?? 9,
      segments: c.body?.length ?? 3,
      mass: c.body ? bodyMass(c.body) : 1,
    });
  }
  const moving = (c.vel ?? 0) > 0.05;
  return sprite(c._bplan, viewOf(c.heading ?? 0), moving ? ((frame | 0) % FRAMES) : 0, tier, (c.age ?? 0) / (c.pheno?.longevity ?? 9000));
}

export const brainsprite = { GENES, version: '1.3.0', FRAMES, paint, normal, qkey, ageBand, sprite, renderPlan, entitySprite, live, anchors, viewOf, tierFor, stats, flush, setCap, TIERS };
