// src/ui/brainview.js — the neural-network painting, extracted so both the
// in-src inspector AND the sanctuary creature pages render brains identically.
// Usage: renderBrainInto(canvas, brain, now?) — call every frame for live
// activations, or once for a static structure (brain.last == null).
//
// TRUE architecture, COMPLETE (r9b/r10): one node per neuron — every layer the
// h[] stack defines, obs+memory inputs, the output head — EVERY synapse of
// EVERY layer drawn (the complete connectome; the r8 hairball is cured by the
// alpha law, not by hiding edges), plus the recurrent memW loop and each
// neuron's bias as a signed rim tick. Depth is a variable (r10): columns
// multiply with the genome's hidden1/2/3.

import { OBS_LABELS, OBS_HELP, MEM_HELP, OUT_LABELS } from '../core/neural.js';

const FONT = 'ui-monospace, monospace';

export function renderBrainInto(cv, brain, now = performance.now(), opts = {}) {
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const W = cv.width / dpr, H = cv.height / dpr;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(6,10,14,0.55)';
  g.beginPath(); g.roundRect(0.5, 0.5, W - 1, H - 1, 10); g.fill();

  if (!brain) {
    g.fillStyle = 'rgba(200,220,255,0.45)';
    g.font = '12px ' + FONT;
    g.textAlign = 'center';
    g.fillText(opts.emptyText ?? 'no network', W / 2, H / 2);
    return;
  }

  const nOut = OUT_LABELS.length;
  const nH = brain.h.length;
  const nIn = brain.obs + brain.mem;
  const act = brain.last ?? null;
  // r35 the FOCUS: opts.focus = an input index. Solo-reads one channel —
  // its edges full, everything else dimmed to a whisper; the node ringed.
  const focus = Number.isInteger(opts.focus) ? opts.focus : null;
  const SC = opts.scale ?? 1; // the density dial — the inspector pours smaller, the studio keeps 1 (r117)
  const edgeDim = (k, i) => (focus == null || (k === 0 && i === focus) ? 1 : 0.16);
  const nodeDim = (li, j) => (focus == null || (li === 0 && j === focus) ? 1 : 0.3);

  // ── columns: the true layer stack — one per hidden width, however deep ──────
  const widths = [nIn, ...brain.h, nOut];
  const cols = widths.map((n, i) => ({
    n,
    kind: i === 0 ? 'in' : i === widths.length - 1 ? 'out' : `h${i}`,
    bias: i === 0 ? null : brain.B[i - 1],
  }));
  const padX = 104, padTop = 30, bottom = 40; // generous frame (r10l)
  const span = cols.length - 1;
  const room = H - padTop - bottom;
  const GAP_CAP = 26; // responsive layers: a 3-neuron layer needn't span the world (r10l)
  const yMid = padTop + room / 2;
  cols.forEach((c, i) => {
    c.x = span ? padX + (W - padX * 2) * (i / span) : W / 2;
    const gap = Math.min(GAP_CAP, room / Math.max(1, c.n - 1));
    c.gap = gap;
    c.h = (c.n - 1) * gap; // the column's visual height — small layers center compact
    c.r = Math.max(1.5, Math.min(4.4, gap * 0.30)) * SC;
    c.pts = Array.from({ length: c.n }, (_, j) => ({
      x: c.x, // r10fix: points carry their x — the edge/mem loops read pt.x; undefined painted NaN paths (the invisible connectome)
      y: c.n === 1 ? yMid : yMid - c.h / 2 + j * gap,
      mem: c.kind === 'in' && j >= brain.obs, // the recurrence rows label ALWAYS (r23)
      label: c.kind === 'in'
        ? (j < brain.obs ? OBS_LABELS[j] : `mem${j - brain.obs + 1}`)
        : c.kind === 'out' ? OUT_LABELS[j] : null,
    }));
  });
  const inCol = cols[0], h0Col = cols[1], outCol = cols[cols.length - 1];

  // activation per column; dormant structure gets a faint placeholder
  const layerActs = act
    ? [act.in, ...(act.acts ?? []), act.out]
    : cols.map((c) => Array.from({ length: c.n }, () => 0.12));
  const alive = act ? 1 : 0.45;

  // ── edges: EVERY synapse of EVERY layer, always ────────────────────────────
  for (let k = 0; k < brain.W.length; k++) {
    const A = cols[k], B = cols[k + 1];
    const Wm = brain.W[k];
    const actsA = layerActs[k];
    for (let j = 0; j < B.n; j++) {
      const b = B.pts[j];
      for (let i = 0; i < A.n; i++) {
        const a = A.pts[i];
        if (!a || !b) continue;
        const w = Wm[j * widths[k] + i] ?? 0;
        const aw = Math.abs(w);
        const sig = Math.abs((actsA?.[i] ?? 0) * w);
        const strength = Math.sqrt(Math.min(1, sig * 2.2)); // gamma: mid signals must READ (r9b)
        // density compensation (r10): a 49→24 fan stacks ~30 translucent
        // strokes per pixel — additive source-over blows it out regardless of
        // per-edge alpha. Scale by the fan's width; sparse layers keep theirs.
        const dense = Math.min(1, 14 / Math.max(8, A.n));
        const dimF = edgeDim(k, i);
        const alpha = Math.min(0.58, (0.07 + 0.26 * strength + 0.09 * Math.min(1, aw * 2)) * alive * (0.45 + 0.55 * dense)) * dimF;
        g.strokeStyle = `hsla(${w >= 0 ? 152 : 22},60%,52%,${alpha})`;
        g.lineWidth = 0.9 + aw * 1.3;
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2, b.x, b.y);
        g.stroke();
        if (act && strength > 0.55) { // travelling pulses — the "thinking" shimmer
          const t = (now * 0.00045 + ((i * 31 + j * 17) % 97) / 97) % 1;
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          const px = (1 - t) ** 2 * a.x + 2 * (1 - t) * t * mx + t ** 2 * b.x;
          const py = (1 - t) ** 2 * a.y + 2 * (1 - t) * t * my + t ** 2 * b.y;
          g.fillStyle = `hsla(${w >= 0 ? 150 : 25},95%,70%,${Math.min(1, 0.16 + 0.45 * strength)})`; // present, not confetti (r10)
          g.beginPath(); g.arc(px, py, 1.6, 0, Math.PI * 2); g.fill();
        }
      }
    }
  }

  // recurrent memory: memW (h0 → state → next tick's inputs) — dashed. The
  // per-synapse fan swung through a hardcoded x=6 control point and shredded
  // the label column on every canvas width (r20, user); the recurrence is a
  // BUS now: one dashed arc per slot, h0's waist → its memory dot, bowed
  // through the gutter — the loop reads without a hairball.
  if (brain.mem > 0) {
    g.save();
    g.setLineDash([3, 3]);
    g.strokeStyle = `rgba(120,170,210,${0.45 * alive})`;
    g.lineWidth = 1.3;
    const h0yMid = (h0Col.pts[0].y + h0Col.pts[h0Col.pts.length - 1].y) / 2;
    const bow = Math.min(24, (h0Col.x - inCol.x) * 0.3); // never into the labels
    for (let m = 0; m < brain.mem; m++) {
      const tgt = inCol.pts[brain.obs + m];
      if (!tgt) continue;
      g.beginPath();
      g.moveTo(h0Col.x, h0yMid);
      g.quadraticCurveTo((h0Col.x + tgt.x) / 2 - bow, (h0yMid + tgt.y) / 2, tgt.x - 4, tgt.y);
      g.stroke();
    }
    g.restore();
    // fence the mem inputs — a dashed lane label, the recurrence made legible
    const m0 = inCol.pts[brain.obs]?.y ?? 0;
    const m1 = inCol.pts[nIn - 1]?.y ?? 0;
    if (m1 > m0) {
      g.save();
      g.setLineDash([2, 3]);
      g.strokeStyle = 'rgba(120,170,210,0.30)';
      g.roundRect(4, m0 - inCol.gap * 0.5, inCol.x - 10, m1 - m0 + inCol.gap, 6);
      g.stroke();
      g.restore();
      // no in-lane caption: it mashed the border+arc+label band (r23) —
      // the footer's `mem N ↺` is the single name of the loop
    }
  }

  // ── nodes + labels ──────────────────────────────────────────────────────────
  const breathe = 0.5 + 0.5 * Math.sin(now * 0.004);
  layerActs.forEach((acts, li) => {
    const col = cols[li];
    if (!col) return;
    const labelEvery = li === 0 ? 1 : (col.gap < 12.5 ? 2 : 1); // the INPUTS: every label (user)
    col.pts.forEach((p, j) => {
      const v = acts?.[j] ?? 0;
      const mag = Math.min(1, Math.abs(v));
      const dimF = nodeDim(li, j);
      const r = (col.r + mag * 2 * SC + (act ? breathe * mag * 0.8 : 0)) * (dimF < 1 ? 0.8 : 1);
      g.fillStyle = `hsla(${v >= 0 ? 152 : 22},80%,${40 + mag * 32}%,${(0.35 + mag * 0.65) * dimF})`;
      g.beginPath(); g.arc(col.x, p.y, r, 0, Math.PI * 2); g.fill();
      if (li === 0 && j === (cv.__hover ?? -1)) { // the hover ring — the dot vivid (user)
        g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.6;
        g.beginPath(); g.arc(col.x, p.y, r + 2.6 * SC, 0, Math.PI * 2); g.stroke();
      }
      // the bias, honestly: a signed tick on the rim — part of every real
      // pre-activation. length ∝ |b|.
      const bv = col.bias?.[j] ?? 0;
      if (Math.abs(bv) > 0.02) {
        const len = 2 + Math.min(4.5, Math.abs(bv) * 1.4);
        g.strokeStyle = `hsla(${bv >= 0 ? 152 : 22},70%,60%,0.8)`;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(col.x, p.y - r - 0.5);
        g.lineTo(col.x, p.y - r - 0.5 - len);
        g.stroke();
      }
      const isOut = li === layerActs.length - 1;
      const isHov = li === 0 && j === (cv.__hover ?? -1); // the hovered input — the white label, the vivid dot (user)
      const showLabel = p.label && (p.mem || isHov || (li === 0 || isOut) && j % labelEvery === 0); // the hovered shows EVEN at the odd index
      if (showLabel) {
        // inputs: LEFT of the dot, right-aligned into it; outputs: RIGHT, left-aligned (r10)
        const lA = li === 0 ? (0.35 + mag * 0.5) * dimF : 0.75 * dimF;
        g.fillStyle = isHov ? 'rgba(255,255,255,0.96)' : `rgba(190,212,232,${lA})`;
        g.font = (isHov ? 'bold 9px ' : isOut ? '10px ' : '9px ') + FONT;
        g.textAlign = li === 0 ? 'right' : 'left';
        g.fillText(p.label, li === 0 ? p.x - 12 : (isOut ? p.x + 34 : p.x + 12), p.y + 3);
      }
      if (isOut) {
        // the value IS the action potential: printed left of the dot (label
        // now lives right), ringed past the sigmoid midline
        const v2 = acts?.[j] ?? 0;
        g.fillStyle = v2 > 0.5 ? 'rgba(123,216,143,0.9)' : 'rgba(160,190,210,0.5)';
        g.font = '9px ' + FONT;
        g.textAlign = 'left';
        g.fillText(v2.toFixed(2), p.x + 8, p.y + 3); // value first, label beyond (r10)
        if (v2 > 0.55) {
          g.strokeStyle = 'rgba(123,216,143,0.65)';
          g.lineWidth = 1;
          g.beginPath(); g.arc(col.x, p.y, r + 2.5 * SC, 0, Math.PI * 2); g.stroke();
        }
      }
    });
  });

  // r35 the focus ring — the chosen input, named
  if (focus != null && inCol.pts[focus]) {
    const p = inCol.pts[focus];
    g.strokeStyle = 'rgba(255,230,140,0.95)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(p.x, p.y, ((inCol.r ?? 4) + 5) * SC + Math.sin(now * 0.006) * 1.2, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,230,140,0.9)'; g.font = '10px ' + FONT; g.textAlign = 'left';
    g.fillText(`◉ ${focus < brain.obs ? OBS_LABELS[focus] : 'mem' + (focus - brain.obs + 1)}`, 8, 14);
  }

  // captions — layer name AND population: the architecture, readable
  g.fillStyle = 'rgba(160,190,210,0.45)';
  g.font = '9.5px ' + FONT;
  g.textAlign = 'center';
  const names = cols.map((c, i) =>
    i === 0 ? `senses ${brain.obs}` : i === cols.length - 1 ? `action ${nOut}` : `hidden ${c.n}`);
  // crowded columns collide — four captions on a narrow panel smeared into
  // one unreadable line (r20, user). first and last always show; middles
  // only when clear (the architecture also lives in the inspector's row).
  const boxes = names.map((t, i) => ({ t, w: g.measureText(t).width, x: cols[i].x }));
  const keep = boxes.map(() => true);
  let lastR = -1e9;
  for (let i = 0; i < boxes.length - 1; i++) {
    const l = boxes[i].x - boxes[i].w / 2;
    if (l < lastR + 8) keep[i] = false; else lastR = l + boxes[i].w;
  }
  const lastBox = boxes[boxes.length - 1], lastL = lastBox.x - lastBox.w / 2;
  if (lastL < lastR + 8) {
    for (let i = boxes.length - 2; i > 0; i--) {
      if (!keep[i]) continue;
      if (boxes[i].x + boxes[i].w / 2 > lastL - 8) keep[i] = false; else break;
    }
  }
  boxes.forEach((b, i) => { if (keep[i]) g.fillText(b.t, b.x, H - 8); });
  if (brain.mem > 0) {
    g.textAlign = 'left';
    g.fillText(`mem ${brain.mem} ↺`, 8, H - 8); // the loop, named where it lives
  }
  // the legend — how to read a connectome (skipped in the bare mode: the studio's hero)
  if (!opts.bare) {
    g.textAlign = 'right';
    g.fillStyle = 'rgba(160,190,210,0.45)';
    let legend = 'green + · orange − · rim tick = bias · width = |w| · hover an input for its meaning';
    g.font = '9.5px ' + FONT;
    if (g.measureText(legend).width > W - 16) g.font = '8.5px ' + FONT; // narrow docks: shrink before shed
    if (g.measureText(legend).width > W - 16) legend = legend.replace('green + · orange − · ', '');
    g.fillText(legend, W - 10, 12); // right-anchored: the tail (hover hint) survives every width (r23)
  }

  // r10de the input tooltips: stash the input-column geometry, mount the
  // hover handlers once per canvas. The help corpus lives in neural.js,
  // next to the labels it describes — single source of truth.
  cv.__reti = { pts: inCol.pts, obs: brain.obs, w: W, h: H, gap: inCol.gap };
  mountTip(cv);
}

// -- the hover tooltip --------------------------------------------------------
const tipMounted = new WeakMap();
const labelLens = new WeakMap(); // the cv → the input-label widths — the label-zone hit needs them once
function mountTip(cv) {
  if (tipMounted.has(cv) || typeof document === 'undefined') return;
  tipMounted.set(cv, true);
  const tip = document.getElementById('brain-tip') ?? (() => {
    const t = document.createElement('div');
    t.id = 'brain-tip';
    document.body.appendChild(t);
    return t;
  })();
  const hide = () => { tip.style.display = 'none'; cv.__hover = -1; };
  cv.addEventListener('mousemove', (e) => {
    const d = cv.__reti;
    if (!d) return hide();
    const rect = cv.getBoundingClientRect();
    const sx = d.w / rect.width, sy = d.h / rect.height;
    const mx = (e.clientX - rect.left) * sx, my = (e.clientY - rect.top) * sy;
    const hitR = 8; // the DOT only — the labels between never trigger (user)
    let best = -1, bd = hitR * hitR;
    for (let j = 0; j < d.pts.length; j++) {
      const dx = d.pts[j].x - mx, dy = d.pts[j].y - my;
      const dist = dx * dx + dy * dy;
      if (dist < bd) { bd = dist; best = j; }
    }
    if (best < 0) { // the LABEL zone — the row band beside the dot, the text span wide (user: the labels hover too, mem rows included)
      let lens = labelLens.get(cv);
      if (!lens) {
        const m = cv.getContext('2d'); m.save(); m.font = '9px ' + FONT;
        lens = d.pts.map((pp) => pp.label ? m.measureText(pp.label).width : 0);
        m.restore(); labelLens.set(cv, lens);
      }
      let bdY = 1e9;
      for (let j = 0; j < d.pts.length; j++) {
        const p = d.pts[j];
        if (!p.label) continue; // inputs AND mem — every labeled row of the column
        if (Math.abs(p.y - my) > 9) continue; // the row band
        const w = lens[j] || 0;
        if (mx > p.x - 18 - w && mx < p.x - 4) { // the label spans left of the dot
          const dy = Math.abs(p.y - my);
          if (dy < bdY) { best = j; bdY = dy; } // the NEAREST row wins — the band may hold two
        }
      }
    }
    if (best < 0) { cv.__hover = -1; return hide(); }
    cv.__hover = best; // the render lights it — the white label, the vivid dot
    const isObs = best < d.obs;
    const title = isObs ? `#${best} · ${OBS_LABELS[best]}` : `memory m${best - d.obs + 1}`;
    const body = isObs ? OBS_HELP[best] ?? 'undocumented channel — fix me in neural.js OBS_HELP' : MEM_HELP;
    tip.innerHTML = `<b>${title}</b><span>${body}</span>`;
    tip.style.display = 'block';
    const tw = 300, th = 74;
    const px = Math.min(innerWidth - tw - 12, e.clientX + 16);
    const py = Math.min(innerHeight - th - 12, e.clientY + 12);
    tip.style.left = px + 'px';
    tip.style.top = py + 'px';
  });
  cv.addEventListener('mouseleave', hide);
  const obs = new MutationObserver(() => { // disconnected with the canvas — no observer accumulation (CR M3)
    if (!cv.isConnected) { hide(); obs.disconnect(); tipMounted.delete(cv); }
  });
  obs.observe(document.body, { childList: true, subtree: true });
}
