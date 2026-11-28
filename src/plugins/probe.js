// src/plugins/probe.js — the ?probe=SECONDS dev instrument: frames/s and
// per-phase cost histograms, printed every 5s to the console. The audit's
// breach: main.js REPLACED kernel.runPhase to see inside the dispatch; now the
// kernel exposes the tiny onPhase hook and this plugin is a mere subscriber.
// Absent unless the query param asks — diagnostics only (perf-round tooling).

let off = null;
const timers = [];

export const probePlugin = {
  id: 'probe',
  version: '1.0.0',
  setup(ctx) {
    const sec = +(typeof location !== 'undefined' ? new URLSearchParams(location.search).get('probe') : 0) || 0;
    if (!(sec > 0)) return;

    const frames = [];
    let last = performance.now();
    const t0 = last;
    const phaseMs = {};
    off = ctx.kernel.onPhase((name, ms) => {
      if (name !== 'frame' && !name.startsWith('tick:')) return;
      const o = phaseMs[name] ?? (phaseMs[name] = { n: 0, ms: 0, max: 0 });
      o.n++; o.ms += ms; if (ms > o.max) o.max = ms;
      if (name === 'frame') { const now = performance.now(); frames.push(now - last); last = now; }
    });
    const dump = () => {
      const el = (performance.now() - t0) / 1000;
      const sorted = [...frames].sort((a, b) => a - b);
      const q = (p) => +(sorted[Math.floor(sorted.length * p)] ?? 0).toFixed(1);
      const phases = Object.entries(phaseMs)
        .map(([k, v]) => `${k.replace('tick:', '')}:${(v.ms / v.n).toFixed(2)}ms(max${v.max.toFixed(0)})`)
        .join(' ');
      console.log(`[probe t+${el.toFixed(0)}s] frames${frames.length} fpsP50${(1000 / Math.max(0.1, q(0.5))).toFixed(0)} fpsP90(${(1000 / Math.max(0.1, q(0.9))).toFixed(0)}) worst${q(0.99)}ms :: ${phases}`);
    };
    for (let t2 = 5; t2 < sec; t2 += 5) timers.push(setTimeout(dump, t2 * 1000));
    timers.push(setTimeout(() => { dump(); console.log('[probe] done'); }, sec * 1000));
  },
  teardown() { for (const t of timers) clearTimeout(t); timers.length = 0; off?.(); off = null; },
};
