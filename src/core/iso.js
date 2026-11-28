// src/core/iso.js — the isometric projection contract. Pure math, no DOM,
// node-testable: the renderer plugin consumes it, the tests pin its
// invariants (round-trip, depth order). The world stays square and
// simulation-true; this is where it becomes a 2:1 dimetric PIXEL stage.
//
// Classic 2:1 dimetric: a unit step along +x moves right-down on screen,
// +y moves left-down — the diamond tile. z is elevation, drawn as a pure
// vertical lift (the Knight Lore / Head Over Heels convention: fake height
// with −y, never with perspective).

/** The dial set. k = screen px per world-unit pair-step; tileW = 2·k·cell? —
 * derived, not declared. zScale: px of screen lift per unit elevation. */
export const ISO_DEFAULTS = { k: 1.35, zScale: 14 };

/** world (x,y,z) → screen px, camera already applied by the caller's
 * transform. Fractional in; the caller snaps at draw for crisp pixels. */
export const isoProject = (x, y, z = 0, { k = ISO_DEFAULTS.k, zScale = ISO_DEFAULTS.zScale } = {}) => ({
  sx: (x - y) * k,
  sy: ((x + y) * k) / 2 - z * zScale,
});

/** screen px → world floor plane (z lost — the inverse is 2D by design).
 * Exact inverse of isoProject at z=0. */
export const isoUnproject = (sx, sy, { k = ISO_DEFAULTS.k } = {}) => ({
  x: sx / k / 2 + sy / k,
  y: sy / k - sx / k / 2,
});

/** The painter's key: world diagonal index. Entities BETWEEN tiles (the
 * fractional .5) paint after their floor tile, before the next diagonal —
 * the tie-break that keeps a body on its own diamond. */
export const isoDepth = (x, y) => Math.floor(x) + Math.floor(y) + 0.5;

/** The visible-world AABB for a screen rect, inflated a tile: world cells
 * outside it cannot paint inside. Conservative (the diamond inscribes the
 * box) — culling correctness > tightness. */
export const isoVisibleBounds = (x0, y0, x1, y1, k = ISO_DEFAULTS.k) => {
  const a = isoUnproject(x0, y0 - 32, { k }); // −32: elevation lift headroom
  const b = isoUnproject(x1, y1 + 32, { k });
  const c = isoUnproject(x0, y1 + 32, { k });
  const d = isoUnproject(x1, y0 - 32, { k });
  return {
    x0: Math.min(a.x, b.x, c.x, d.x) - 2, x1: Math.max(a.x, b.x, c.x, d.x) + 2,
    y0: Math.min(a.y, b.y, c.y, d.y) - 2, y1: Math.max(a.y, b.y, c.y, d.y) + 2,
  };
};
