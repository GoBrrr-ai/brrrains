// src/ui/buddy.js — the assistant's body. NOT a new painter: the REAL
// creature engine (ui/brainsprite.js) wearing the ur-biped genome — the
// exact skin the Genome Studio opens with (mainmenu DEFAULT_GENES pins, idx
// per its GENE_IDX). The buddy STANDS (frame rest, no walk); life comes from
// the engine's own live layer (blink, mood mouth) plus a breath bob, an
// arm-wave (frame oscillation + comic arcs at the hand anchor) and a talk
// mouth (random open shapes on the mouth anchor). drawBuddy paints,
// stepBuddy advances — shared by the desktop buddy and the chat avatar.

import { planFromGenes } from '../core/brainplan.js';
import { N_GENES } from '../core/genome.js';
import { brainsprite } from './brainsprite.js';

// the ur-biped pins — mainmenu's DEFAULT_GENES verbatim (indices = GENE_IDX):
// size .4444, hue 350, pattern .7733, eyeSize 1, eyes .2 (=2 balls), lobes
// .85, limbs .1 (=1 pair, the biped), limbLen .25, arms .1, armLen .25
const PINS = { 0: 0.4444, 9: 350 / 360, 10: 0.7733, 13: 1, 42: 0.2, 38: 0.85, 21: 0.1, 22: 0.25, 39: 0.1, 40: 0.25 };
let PLAN = null;
const urPlan = () => {
  if (PLAN) return PLAN;
  const g = new Array(N_GENES).fill(0.5);
  for (const k in PINS) g[+k] = PINS[k];
  PLAN = planFromGenes(g);
  return PLAN;
};

/** the state — one per body; the desktop buddy and the chat avatar each own one */
export const buddyState = (over = {}) => ({
  t: 0, breath: 0, // clocks
  face: 1, // 1 = SW (right half), 0 = SE (left) — the gaze follows the screen side
  run: 0, // the run cycle timer (s); >0 = the legs scamper
  blink: 0, blinkPh: -1, blinkAt: 1.5 + Math.random() * 2,
  wave: 0, waveAt: 5 + Math.random() * 5, // wave progress s; 0 = idle
  talking: false, mouth: 0.35, mouthAt: 0, mood: 0.3,
  hop: 0, hopV: 0, // the greeting spring
  ...over,
});

/** advance one frame. dt seconds. opts.talk keeps the mouth flapping.
 * Every number stays finite and bounded — the tests pin those bounds. */
export function stepBuddy(st, dt, opts = {}) {
  const d = Math.min(0.1, Math.max(0, dt)); // tab-restore spikes stay sane
  st.t += d; st.breath += d;
  // the blink clock — 2.4..6s, occasional double
  if (st.blinkPh >= 0) {
    st.blinkPh += d;
    st.blink = Math.sin(Math.min(1, st.blinkPh / 0.26) * Math.PI);
    if (st.blinkPh > 0.26) {
      st.blinkPh = -1; st.blink = 0;
      if (Math.random() < 0.22) st.blinkAt = st.t + 0.3; // the double-blink
    }
  } else if (st.t >= st.blinkAt) {
    st.blinkPh = 0;
    st.blinkAt = st.t + 2.4 + Math.random() * 3.4;
  }
  // the wave — every 8..17s, 1.6s long
  if (st.wave > 0) {
    st.wave += d;
    if (st.wave > 1.6) { st.wave = 0; st.waveAt = st.t + 8 + Math.random() * 9; }
  } else if (st.t >= st.waveAt) st.wave = 0.0001;
  // the talk mouth — a fresh random aperture ~9x/s; idle eases shut
  if ((opts.talk ?? st.talking) && st.t >= st.mouthAt) {
    st.mouth = 0.12 + Math.random() * 0.78;
    st.mood = Math.random() * 0.9 - 0.1;
    st.mouthAt = st.t + 0.07 + Math.random() * 0.08;
  }
  if (!(opts.talk ?? st.talking)) st.mouth += (0.35 - st.mouth) * Math.min(1, d * 6);
  // the run damps out; everything else keeps its own clock
  if (st.run > 0) st.run = Math.max(0, st.run - d);
  // the hop — damped spring
  st.hopV += (-170 * st.hop - 10 * st.hopV) * d;
  st.hop += st.hopV * d;
  return st;
}

/** force the wave now (greetings, chat-open) */
export const buddyWave = (st) => { if (!st.wave) { st.wave = 0.0001; st.talking = false; } };
/** force the hop now (bubble pops, achievements) */
export const buddyHop = (st) => { if (Math.abs(st.hop) < 0.6) st.hopV = 88; };

/** paint the body into a 2d context of w x h. Pure draw, no state mutation.
 * The sprite is the ENGINE's own bake (brainsprite.sprite, tier 1) — the
 * buddy is literally a game creature facing you, feet anchored bottom-center. */
export function drawBuddy(g, w, h, st) {
  const plan = urPlan();
  g.clearRect(0, 0, w, h);
  const K = Math.max(0.2, Math.min(w / 182, (h - 10) / 172)); // design 170x160 + margin
  const bob = Math.sin(st.breath * 1.9) * 2.1; // the breath, design px — r138: readable again (1.3 vanished at avatar sizes)
  const cx = w / 2;
  const footY = h - 7 - Math.max(-2, Math.min(14, st.hop));
  // the ground shadow — breathes inverse to the bob
  g.fillStyle = 'rgba(0,0,0,0.30)';
  g.beginPath();
  g.ellipse(cx, h - 4.5, 33 * K * (1 - bob * 0.018), 4.4 * K, 0, 0, 6.2832);
  g.fill();
  // the frame — the run scamper overrides the wave; rest is the standing pose.
  // view = st.face: 1 SW when parked right, 0 SE when left — always facing in.
  const view = st.face === 0 ? 0 : 1;
  const fr = st.run > 0
    ? [1, 2, 3, 4, 5, 4][(Math.floor(st.run * 14)) % 6]
    : st.wave > 0 ? [6, 7, 8, 7][Math.floor(st.wave * 5) % 4] : 0; // r138: the engine's OWN arm, raised and rocking (the wave frames); no overlay limb
  const spr = brainsprite.sprite(plan, view, fr, 1, 0.45);
  if (spr) g.drawImage(spr, cx - 85 * K, footY - 140 * K - bob, 170 * K, 160 * K);
  // the engine's live layer — its blink, its mood mouth (one painter, two windows)
  const A = brainsprite.anchors(plan, view, 0.45, fr);
  g.save();
  g.translate(cx, footY - bob);
  g.scale(K, K);
  brainsprite.live(g, plan, A, { mood: st.mood, blink: st.blink }, K);
  if (st.talking || st.mouth > 0.42) {
    // the talk mouth — a random open shape over the engine's mouth anchor
    const mx = A.mouth ? A.mouth[0] : 0;
    const my = A.mouth ? A.mouth[1] + 1.2 : -92;
    g.fillStyle = 'rgba(43,21,24,0.92)';
    g.beginPath();
    g.ellipse(mx, my, 2.1 + st.mouth * 1.7, 0.7 + st.mouth * 2.7, 0, 0, 6.2832);
    g.fill();
  }
  if (st.wave > 0.15 && A.hand) {
    // the arcs ride the engine's OWN raised hand — the wave frames (6..8) do the waving
    const fade = Math.sin(Math.min(1, st.wave / 1.6) * Math.PI);
    const hx = A.hand[0], hy = A.hand[1];
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 2.2 / K;
    g.lineCap = 'round';
    const s = A.hand[0] < 0 ? -1 : 1; // r139b: the offsets point OUTWARD — the mirrored view flips the hand side
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = (1 - i * 0.22) * fade; // r139: full-white lead arc — the blend was sub-visible on pink
      g.beginPath();
      g.arc(hx + s * 4 + i * 4.5 * s, hy - 3 - i * 3.5, 5.5 + i * 3, -0.9, 0.7);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  g.restore();
  return { K, footY, bob };
}
