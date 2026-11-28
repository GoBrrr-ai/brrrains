// api.js — the Sanctuary client. Same contract as server.js; errors are thrown
// with server messages so views can distinguish not-found from turbulence.

export async function api(path, opts = {}) {
  if (opts.body && typeof opts.body !== 'string') {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers ?? {}) };
    opts.body = JSON.stringify(opts.body);
  }
  const r = await fetch(path, { credentials: 'include', ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
  return data;
}

/** Server ids are numeric; tolerate the kernel's `e123` style everywhere (audit #2). */
export const numId = (id) => String(id).replace(/^\D+/, '') || String(id);

export const fmt = (n, d = 0) => (+n).toLocaleString('en', { maximumFractionDigits: d });

export const ago = (ts) => {
  const s = (Date.now() - ts) / 1000;
  if (s < 90) return `${s | 0}s ago`;
  if (s < 5400) return `${(s / 60) | 0}m ago`;
  if (s < 172800) return `${(s / 3600) | 0}h ago`;
  return `${(s / 86400) | 0}d ago`;
};

export const MINDS = { neural: '🧠 evolved', instinct: '🧭 instinct', random: '🎲 random', human: '🎮 human', llm: '🛰️ llm', jev: '⚖️ jev' };
export const mindLabel = (m) => MINDS[m] ?? m;

export const dnaOf = (c) => {
  const payload = { v: 1, g: c.genes.map((g) => +(+g).toFixed(4)), m: c.mindId, n: c.species ?? null };
  return btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/=+$/, '');
};

export const downloadJson = (name, data) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = name;
  a.click();
};
