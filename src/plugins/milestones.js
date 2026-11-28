// src/plugins/milestones.js — the run's trophy shelf. Watches the event
// ledger's semantic moments (first kill, first hole, first wall, first canal,
// first planted tree, first species, first extinction, first birth, the
// century mark…) and renders them as a timeline: achieved lit with their
// tick, pending dim. Pure subscribers — the house pattern; no emitters here.

const ORDER = [
  { id: 'birth', icon: '🐣', label: 'first birth', evt: 'eco:birth' },
  { id: 'kill', icon: '⚔️', label: 'first hunt kill', evt: 'fa:kill' },
  { id: 'hole', icon: '🕳', label: 'first hole dug', evt: 'res:dug', where: (e) => !e.canal && e.stage !== 'turned' },
  { id: 'turned', icon: '🌱', label: 'first soil turned', evt: 'res:dug', where: (e) => e.stage === 'turned' },
  { id: 'wall', icon: '🧱', label: 'first wall raised', evt: 'res:built' },
  { id: 'canal', icon: '🌊', label: 'first canal dug', evt: 'res:dug', where: (e) => !!e.canal },
  { id: 'planted', icon: '🌳', label: 'first tree planted', evt: 'res:planted' },
  { id: 'species', icon: '🧬', label: 'first new species', evt: 'eco:species' },
  { id: 'fission', icon: '🦠', label: 'first fission', evt: 'eco:birth', where: (e) => e.via === 'fission' },
  { id: 'immigrant', icon: '🚶', label: 'first immigrant', evt: 'eco:immigrant' },
  { id: 'extinct', icon: '🪦', label: 'first species extinction', evt: 'eco:extinct' },
  { id: 'hundred', icon: '💯', label: 'population 100', sampled: true, where: (e) => e.n >= 100 }, // no eco:pop emitter exists — the tick sampler below owns it (cr2 P2-13; the dead listener masked the shelf's own count)
  { id: 'winter', icon: '❄️', label: 'first winter survived', evt: 'climate:season', where: (e) => e.name === 'winter' },
  { id: 'wiped', icon: '☠️', label: 'full extinction (game over)', evt: 'eco:wiped' },
];

export const milestonesPlugin = {
  id: 'milestones',
  version: '1.0.1',
  setup(ctx) {
    const done = new Map(); // id -> tick
    const time = () => ctx.kernel.get('time');
    for (const m of ORDER) {
      if (m.sampled) continue; // the sampler's prize — no event to hear (cr2 P2-13)
      ctx.on(m.evt, (e) => {
        if (done.has(m.id)) return;
        if (m.where && !m.where(e ?? {})) return;
        done.set(m.id, time()?.tick ?? 0);
        ctx.kernel.log('info', `milestone: ${m.label}`, 'milestones');
        ctx.emit('ui:toast', { message: `${m.icon} milestone — ${m.label}` });
      });
    }
    // the population watch — sampled, not evented (no such emitter exists)
    ctx.every('tick:cleanup', () => {
      if (done.has('hundred')) return;
      const n = ctx.kernel.get('world')?.count('creature') ?? 0;
      if (n >= 100) { done.set('hundred', time()?.tick ?? 0); ctx.emit('ui:toast', { message: '💯 milestone — population 100' }); }
    });
    const api = {
      all: () => ORDER.map((m) => ({ ...m, tick: done.get(m.id) ?? null })),
      count: () => done.size,
      /** the timeline strip — lit achievements, dim pending (ui mounts it) */
      render(el) {
        el.innerHTML = `<h4>🏆 milestones — the run's history in ${ORDER.length} firsts</h4><div class="mile-row">` +
          ORDER.map((m) => {
            const t = done.get(m.id);
            return `<span class="mile${t != null ? ' got' : ''}" data-tip="${t != null ? `tick ${t}` : 'not yet'}">${m.icon}<small>${m.label.split(' ').slice(-2).join(' ')}</small></span>`;
          }).join('') + '</div>';
      },
    };
    ctx.provide(api);
    ctx.log('info', 'milestones: watching for the run\u2019s firsts', 'milestones');
  },
};
