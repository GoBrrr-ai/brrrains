// src/core/color.js — the pixel-format contract, stated ONCE. Both renderers
// pack little-endian ABGR u32 for canvas ImageData; a bit-twiddle this central
// is a contract, not a local detail (architecture CR, M4).
export const abgr = (r, g, b) => 0xff000000 | (b << 16) | (g << 8) | r;
