// src/ui/atoms.js — the shared DOM atoms. One dial, one mini-button: the
// r116 dedup (the dial lived x2 — mainmenu's creator and ui's settings —
// and the mini-button x2 more). Plain functions, no plugin ctx, importable
// from any layer (the ui/* law: DOM primitives, zero kernel knowledge).

/** The labelled range dial: head row (label + live value) over the track.
 * Returns handles — `set(v)` for programmatic moves, `inp`/`val` for the
 * rare external graft (tip attrs, ids). The onInput gets the number. */
export function dial(label, value, min, max, step, onInput, fmt = (v) => `${v}`) {
  const row = document.createElement('label');
  row.className = 'set-row dial';
  const head = document.createElement('div');
  head.className = 'dial-head';
  const name = document.createElement('span'); name.textContent = label;
  const val = document.createElement('span'); val.className = 'val'; val.textContent = fmt(value);
  head.append(name, val);
  const wrap = document.createElement('div'); wrap.className = 'dial-track';
  const inp = document.createElement('input');
  inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
  inp.setAttribute('aria-label', label); // r116: the dial names itself — the visual label is a span, invisible to AT
  inp.oninput = () => { const v = +inp.value; val.textContent = fmt(v); onInput?.(v, row); };
  wrap.appendChild(inp);
  row.append(head, wrap);
  return { row, head, inp, val, set(v) { inp.value = v; val.textContent = fmt(+v); } };
}

/** The small action button. `title` optional; never styled inline — .mini in css. */
export const mini = (label, fn, title) => {
  const b = document.createElement('button');
  b.className = 'mini'; b.type = 'button'; b.textContent = label; b.title = title ?? '';
  b.onclick = fn;
  return b;
};
