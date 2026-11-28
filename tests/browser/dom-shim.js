// tests/browser/dom-shim.js — the no-op DOM, just honest enough to boot the
// FULL game manifest headless (r134 the coverage harness). Zero deps: every
// surface is a recorded stub; the canvas 2d context is a Proxy that no-ops
// any method and accepts any property, with the four shape-carriers special-
// cased. The point is never pixel truth — it is the plugin setup/tick/frame
// paths EXECUTING under node so the coverage sees them.

let mk = null; // the installer's factory — the element querySelectors create stubs through it

const stubEl = (tag = 'div') => {
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    children: [], parentElement: null, dataset: {}, style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '', cssText: '' },
    _attrs: new Map(), _cls: new Set(),
    width: 300, height: 150, clientWidth: 1280, clientHeight: 720, offsetWidth: 100, offsetHeight: 20,
    value: '', checked: false, hidden: false, textContent: '', innerHTML: '', title: '',
    classList: {
      add: (...c) => c.forEach((x) => el._cls.add(x)),
      remove: (...c) => c.forEach((x) => el._cls.delete(x)),
      toggle: (c, f) => { const on = f === undefined ? !el._cls.has(c) : !!f; on ? el._cls.add(c) : el._cls.delete(c); return on; },
      contains: (c) => el._cls.has(c),
    },
    setAttribute: (k, v) => el._attrs.set(k, String(v)),
    getAttribute: (k) => (el._attrs.has(k) ? el._attrs.get(k) : null),
    removeAttribute: (k) => el._attrs.delete(k),
    appendChild: (c) => { el.children.push(c); if (c && typeof c === 'object') c.parentElement = el; return c; },
    append: (...cs) => cs.forEach((c) => el.appendChild(c)),
    removeChild: (c) => { const i2 = el.children.indexOf(c); if (i2 >= 0) el.children.splice(i2, 1); return c; },
    insertBefore: (c) => el.appendChild(c),
    replaceChild: (n, o) => { const i2 = el.children.indexOf(o); if (i2 >= 0) el.children[i2] = n; return o; },
    remove: () => { el.parentElement?.removeChild?.(el); },
    after: (...cs) => cs.forEach((c) => el.parentElement?.appendChild?.(c)),
    before: (...cs) => cs.forEach((c) => el.parentElement?.appendChild?.(c)),
    prepend: (...cs) => cs.forEach((c) => el.appendChild?.(c)),
    contains: () => false,
    closest: () => null,
    querySelector: (q) => mk?.(/canvas|cv/i.test(String(q)) ? 'canvas' : 'div') ?? null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener: () => {},
    focus() {}, blur() {}, click() {},
    getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }),
    scrollIntoView() {}, scrollTo() {},
    setPointerCapture() {}, releasePointerCapture() {},
    getContext: () => null, // canvases upgrade via with2d below
    toDataURL: () => '',
    data: undefined,
  };
  return el;
};

// the 2d context: Proxy no-ops, the shape-carriers real
const ctx2d = () => {
  const state = { canvas: null, fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, font: '', lineCap: '', lineJoin: '', globalCompositeOperation: '', imageSmoothingEnabled: true };
  const special = {
    canvas: null,
    measureText: (s = '') => ({ width: String(s).length * 6 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}),
    getImageData: (x = 0, y = 0, w = 1, h = 1) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h }),
    createImageData: (w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData() {}, drawImage() {}, fillRect() {}, strokeRect() {}, clearRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {},
    fill() {}, stroke() {}, clip() {}, save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    setTransform() {}, resetTransform() {}, quadraticCurveTo() {}, bezierCurveTo() {}, roundRect() {},
    fillText() {}, strokeText() {}, setLineDash() {}, createConicGradient: () => ({ addColorStop() {} }),
  };
  return new Proxy(state, {
    get(t, k) {
      if (k in t) return t[k];
      if (k in special) return special[k];
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
};

const with2d = (el) => {
  const c = ctx2d();
  c.canvas = el;
  el.getContext = (kind) => (String(kind ?? '2d').startsWith('2d') ? c : null);
  return el;
};

const install = (globalThis) => {
  if (globalThis.__domShim) return globalThis.__domShim;
  const byId = new Map();
  const els = [];
  mk = (tag) => { const e = tag === 'canvas' ? with2d(stubEl('canvas')) : stubEl(tag); els.push(e); return e; };
  const body = mk('body');
  const document = {
    body,
    documentElement: mk('html'),
    head: mk('head'),
    readyState: 'complete',
    visibilityState: 'visible',
    getElementById: (id) => { if (!byId.has(id)) byId.set(id, mk(/canvas|cv/i.test(id) ? 'canvas' : 'div')); return byId.get(id); },
    createElement: (tag) => mk(tag),
    createTextNode: (t = '') => { const e = mk('span'); e.textContent = String(t); return e; },
    createComment: (t = '') => { const e = mk('span'); e.textContent = String(t); return e; },
    createDocumentFragment: () => mk('fragment'),
    querySelector: (q) => (/canvas|cv/i.test(String(q)) ? mk('canvas') : mk('div')),
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    dispatchEvent: () => true,
    createEvent: () => ({ initEvent() {} }),
    exitFullscreen: async () => {},
    requestAnimationFrame: undefined, // the boot fills it from globalThis
    hidden: false,
  };
  const windowProps = {
    document,
    location: { search: '', href: 'http://localhost/', protocol: 'http:', pathname: '/', origin: 'http://localhost' },
    navigator: { userAgent: 'node-shim', language: 'en', devicePixelRatio: 1, maxTouchPoints: 0, hardwareConcurrency: 4 },
    devicePixelRatio: 1,
    innerWidth: 1280, innerHeight: 720,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    // r134: the capped raf — the plugins' render loops re-arm forever; the cap
    // lets node's event loop drain so the test process can EXIT (the hang)
    requestAnimationFrame: (() => { let n = 0; return (f) => (n++ > 600 ? 0 : setTimeout(() => f(16), 0)); })(),
    cancelAnimationFrame: (id) => clearTimeout(id),
    getComputedStyle: () => ({ getPropertyValue: () => '', setProperty() {} }),
    URL: globalThis.URL,
    performance: globalThis.performance,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    ImageData: class { constructor(d, w = 1, h = 1) { this.data = d ?? new Uint8ClampedArray(Math.max(4, w * h * 4)); this.width = w; this.height = h; } },
    Path2D: class { moveTo() {} lineTo() {} arc() {} rect() {} ellipse() {} closePath() {} quadraticCurveTo() {} bezierCurveTo() {} addPath() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} unobserve() {} },
    IntersectionObserver: class { observe() {} disconnect() {} unobserve() {} },
    AudioContext: class { constructor() { this.currentTime = 0; this.destination = {}; this.state = 'running'; } createGain() { return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; } createOscillator() { return { type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {}, onended: null }; } async decodeAudioData() { return { getChannelData: () => new Float32Array(1) }; } async resume() {} async close() {} },
    CustomEvent: class { constructor(type, o = {}) { this.type = type; Object.assign(this, o); } },
    PointerEvent: class { constructor(type, o = {}) { this.type = type; Object.assign(this, { offsetX: 0, offsetY: 0, clientX: 0, clientY: 0, pointerId: 1, buttons: 1 }, o); } },
    localStorage: globalThis.localStorage ?? (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(String(k), String(v)), removeItem: (k) => m.delete(k) }; })(),
    requestIdleCallback: (f) => setTimeout(f, 0),
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } // r134: the window bus — the ctx.listen(globalThis) sites
  };
  for (const [k2, v] of Object.entries(windowProps)) if (globalThis[k2] === undefined) globalThis[k2] = v;
  if (globalThis.window === undefined) globalThis.window = globalThis; // the alias, the browser way
  const shim = { document, els, byId };
  globalThis.__domShim = shim;
  return shim;
};

export const domShim = { install, stubEl, ctx2d };
