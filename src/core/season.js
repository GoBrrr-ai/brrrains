// src/core/season.js — the year, as color. PURE: phase in, palette out; no DOM,
// no state — both painters (render.js flat, render-iso.js projected) read the
// same tables so the world wears ONE season. The temp law is climate.js's own
// sinusoid verbatim: temp(p) = .5+.5·sin(2πp−π/2) — colored p0, hot p.5.
// Bands: the phase quantises to 48 steps/yr; a band turn is the painters' cue
// to repaint (~48 rebakes/year, the pass the ground already pays).

export const SEASON_BANDS = 48;

export const bandOf = (phase) =>
  Math.min(SEASON_BANDS - 1, Math.max(0, Math.round(phase * SEASON_BANDS - 0.5)));

const tempOf = (p) => 0.5 + 0.5 * Math.sin(2 * Math.PI * p - Math.PI / 2);

const phaseOf = (b) => (b + 0.5) / SEASON_BANDS;

/** snow ground-alpha per band, 0..~0.78 — deep winter white, gone by mid-spring */
let SNOW = null;
export const snowAlpha = (band) => {
  if (!SNOW) {
    SNOW = new Float32Array(SEASON_BANDS);
    for (let b = 0; b < SEASON_BANDS; b++) {
      SNOW[b] = Math.min(1, Math.max(0, (0.45 - tempOf(phaseOf(b))) / 0.35)) * 0.78;
    }
  }
  return SNOW[((band % SEASON_BANDS) + SEASON_BANDS) % SEASON_BANDS]; // r133-cr N2: the modulo idiom guarantees 0..47 — no miss to coalesce
};

// the canopy's year in rgb anchors — dun under the snow, flush on the thaw,
// deep at the heat peak, gold→rust down the slide, dun into the cold. p1 wraps.
const RGB_STOPS = [
  [0.0, 92, 98, 70], [0.18, 114, 152, 70], [0.32, 62, 124, 56], [0.5, 38, 102, 48],
  [0.62, 188, 138, 36], [0.72, 172, 70, 32], [0.84, 88, 90, 72], [1.0, 92, 98, 70],
];

const lerpStops = (stops, p, out) => {
  let k = 1;
  while (k < stops.length - 1 && stops[k][0] < p) k++;
  const a = stops[k - 1], b = stops[k];
  const t = (p - a[0]) / (b[0] - a[0] || 1);
  for (let j = 0; j < 3; j++) out[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * t;
  return out;
};

const RGB_CACHE = new Map(); // band -> [r,g,b]
/** canopy base rgb per band — the 2D painter's premultiplied string source */
export const canopyRGB = (band) => {
  const b = ((band % SEASON_BANDS) + SEASON_BANDS) % SEASON_BANDS;
  let c = RGB_CACHE.get(b);
  if (!c) {
    c = [0, 0, 0];
    lerpStops(RGB_STOPS, phaseOf(b), c);
    const sa = snowAlpha(b) * 0.72; // the crowns wear the ground's snow (user): dun → white, eased; gone by summer
    if (sa > 0) { c[0] += (236 - c[0]) * sa; c[1] += (240 - c[1]) * sa; c[2] += (246 - c[2]) * sa; }
    RGB_CACHE.set(b, c);
  }
  return c;
};

// the hsl deltas for the painted canopy (the iso lobes are hsl-native) — the
// same year, phrased in the painter's own space: desaturated duns in the cold,
// a hue slide to gold/rust on the autumn, flush brightness on the thaw.
const HSL_STOPS = [
  [0.0, 4, -14, -6], [0.18, 6, 2, 6], [0.32, 0, 0, 0], [0.5, -2, 2, -2],
  [0.62, -58, 16, 10], [0.72, -46, 12, 6], [0.84, 6, -18, -8], [1.0, 4, -14, -6],
];

const HSL_CACHE = new Map(); // band -> [dh, ds, dl]
/** canopy hue/sat/light DELTAS per band — add to the painter's summer base */
export const canopyHueDelta = (band) => {
  const b = ((band % SEASON_BANDS) + SEASON_BANDS) % SEASON_BANDS;
  let c = HSL_CACHE.get(b);
  if (!c) {
    c = [0, 0, 0];
    lerpStops(HSL_STOPS, phaseOf(b), c);
    const sa = snowAlpha(b); // the iso's same law — the crowns whiten: light lifts, saturation drains (user)
    if (sa > 0) { c[0] += 5 * sa; c[1] -= 34 * sa; c[2] += 24 * sa; }
    HSL_CACHE.set(b, c);
  }
  return c;
};
