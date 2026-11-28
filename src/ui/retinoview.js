// src/ui/retinoview.js — the ego-centric retina, painted. What the creature's
// vision cone actually feeds the net: the r10e 3x3 polar patch (3 bearings
// x 3 range rings) x 3 content channels, one polar plot per channel, each
// cell labeled with the literal obs value. Same conventions as brainview
// (dpr-aware, dark plate, mono) — the twin of the mind view: world in, net out.
//
// The geometry IS the sim's (creature.js): sectors centered -0.93/0/+0.93 rad
// halfwidth .475, rings at thirds of the vision gene. Heading points UP.
// Values read straight from c.obs — the same numbers think() consumed.

const FONT = 'ui-monospace, monospace';

export const PATCH_B = [-0.93, 0, 0.93]; // bearing centers, rel-heading rad
export const PATCH_HALF = 0.475;
export const PATCH_CH = ['ground', 'food', 'body'];
export const PATCH_NAME = ['L', 'A', 'R']; // bearing labels
export const RING_FRAC = [1 / 3, 2 / 3, 1]; // ring outer edges, x vision
export const OBS0 = 7; // gFar.L — s3 patch: 7..9 far-ground, 10..18 food, 19..27 body

// the value -> paint maps, per channel semantics (dark plate)
function cellFill(ch, v) {
  const a = Math.min(1, Math.abs(v));
    const base = ch === 0 ? '110,190,255' // ground — icy teal, intensity = passability
    : ch === 1 ? '255,190,80' // food — amber, intensity = presence
    : v >= 0 ? '120,220,140' // body+ kin/tree — green
      : '255,120,110'; // body− foe/corpse — red
  return `rgba(${base},${0.10 + 0.75 * a})`;
}

export function renderRetinaInto(cv, obs, opts = {}) {
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const W = cv.width / dpr, H = cv.height / dpr;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(6,10,14,0.55)';
  g.beginPath(); g.roundRect(0.5, 0.5, W - 1, H - 1, 10); g.fill();

  if (!obs || obs.length < OBS0 + 27) {
    g.fillStyle = 'rgba(200,220,255,0.45)';
    g.font = '12px ' + FONT;
    g.textAlign = 'center';
    g.fillText(opts.emptyText ?? 'no retina (mind-less or pre-sense)', W / 2, H / 2);
    return;
  }

  const pad = 14, legendH = 46;
  const compact = !!opts.compact; // dock mode: one legend line, tighter foot
  const panelW = (W - pad * 4) / 3;
  const R = Math.min((panelW - 34) / 2, (H - legendH - 46) / 2);
  // r10dg the gene caption: whose eyes and what geometry — the layout is
  // fixed 3x3x3 by design (stable input semantics); the GENES shape what
  // lands in it. Rendered per creature so the coupling is visible.
  if (opts.meta) {
    g.fillStyle = 'rgba(200,220,255,0.55)';
    g.font = '9px ' + FONT;
    g.textAlign = 'right';
    g.fillText(`vis ${Math.round(opts.meta.vision ?? 0)}px · span ${(opts.meta.visionSpan ?? 0).toFixed(2)}rad`, W - 12, 9);
  }

    for (let ch = 0; ch < 3; ch++) {
    const cx = pad + panelW * (ch + 0.5), cy = (H - legendH) / 2 + 6;
    g.fillStyle = 'rgba(200,220,255,0.75)';
    g.font = '11px ' + FONT;
    g.textAlign = 'center';
    g.fillText(`${PATCH_CH[ch].toUpperCase()}  — obs ${OBS0 + ch}…${OBS0 + ch + 24} step 3`, cx, 20);

    // ring guides; the outer rim carries the one range label
    g.strokeStyle = 'rgba(140,170,200,0.18)';
    for (const f of RING_FRAC) {
      g.beginPath(); g.arc(cx, cy, R * f, 0, Math.PI * 2); g.stroke();
    }
    g.fillStyle = 'rgba(140,170,200,0.5)';
    g.font = '9px ' + FONT;
    g.textAlign = 'left';
    g.fillText('1·vision', cx + 4, cy - R + 10);

    // the 9 cells, bearing-major exactly like obs: cell = b*3+r
    for (let b = 0; b < 3; b++) {
      for (let r = 0; r < 3; r++) {
        const a0 = PATCH_B[b] - PATCH_HALF - Math.PI / 2; // heading UP
        const a1 = PATCH_B[b] + PATCH_HALF - Math.PI / 2;
        const r1 = R * RING_FRAC[r], r0 = r ? R * RING_FRAC[r - 1] : 0;
        // r10di s3: ground = far ring only; food/body rows cell-major
        const raw = ch === 0 ? (r === 2 ? obs[OBS0 + b] : NaN) : obs[OBS0 + 3 + (ch - 1) * 9 + b * 3 + r];
        const v = raw ?? 0, has = Number.isFinite(raw);
        g.beginPath();
        g.arc(cx, cy, r1, a0, a1);
        g.arc(cx, cy, r0, a1, a0, true);
        g.closePath();
        g.fillStyle = has ? cellFill(ch, v) : 'rgba(140,170,200,0.06)';
        g.fill();
        g.strokeStyle = 'rgba(10,14,20,0.9)';
        g.stroke();
        // the number IS the input — mid-radius, faint but legible; no
        // channel data (near/mid ground, s3-cut) paints an empty grid cell
        if (!has) continue;
        const rm = (r0 + r1) / 2, am = (a0 + a1) / 2;
        g.fillStyle = Math.abs(v) > 0.55 ? 'rgba(8,12,16,0.85)' : 'rgba(210,230,250,0.8)';
        g.font = '10px ' + FONT;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(v.toFixed(2).replace('0.', '.'), cx + Math.cos(am) * rm, cy + Math.sin(am) * rm);
        g.textBaseline = 'alphabetic';
      }
    }
    // bearing tags on the outer rim + heading tick
    g.fillStyle = 'rgba(200,220,255,0.8)';
    g.font = '11px ' + FONT;
    g.textAlign = 'center';
    for (const b of [0, 1, 2]) {
      const am = PATCH_B[b] - Math.PI / 2;
      g.fillText(PATCH_NAME[b], cx + Math.cos(am) * (R + 9), cy + Math.sin(am) * (R + 9) + 3);
    }
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.beginPath(); g.moveTo(cx, cy - 4); g.lineTo(cx, cy - 12); g.stroke(); // nose
  }

  // the legend: channel semantics, honest; dock mode drops the second line
  g.fillStyle = 'rgba(160,190,220,0.6)';
  g.font = '10px ' + FONT;
  g.textAlign = 'center';
  g.fillText(compact
    ? 'ground = FAR ring only (s3 cut the .58–.81 near/mid twins) · food · body — values as the net sees them'
    : 'ground = passability, far-ring polar center · food = fruit 1 / laden tree .7 / plant .4 · body = kin +1, foe −1, tree-obstacle .3, corpse −.5', W / 2, H - (compact ? 8 : 18));
  if (!compact) g.fillText('cells = bearing × ring, nearest-wins WITHIN a cell only · zeros are empty field, not missing data', W / 2, H - 4);
}
