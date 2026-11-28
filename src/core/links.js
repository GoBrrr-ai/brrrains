// src/core/links.js — outbound URLs, stated once.
export const SANCTUARY_URL = 'pages/dist/index.html#/explore';
// The SPA's own dist file + hash route: serves on the node server (direct
// file read) and any static host (GH Pages incl. sub-paths) alike — relative,
// so a site root prefix rides free. The pretty path-rewrites (/explore,
// /c/<id>) remain server-side niceties for shared path links; the SPA is
// hash-routed with a one-time path→hash boot bridge (app.jsx) — cr2 P2-11.
