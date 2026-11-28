#!/usr/bin/env node
// dbg.mjs — the emojai debug lens. Read the live sim (or run a headless one)
// from the shell: no browser, no inspector, no playwright.
//
//   dbg status                      world at a glance (last pushed snapshot)
//   dbg ls [--diet h|c] [--sp Name] [--st z] [--sort en|age|kids] [--limit 20]
//   dbg creature 7 [--brain]        one creature, deep; --brain fetches weights
//   dbg events [--eco] [--last 30]  the ledger tail
//   dbg history [--n 120]           the push history (pop/time series)
//   dbg watch                       status, refreshed; --json = NDJSON stream
//   dbg sim --ticks 3000 --seed 7   headless ecosystem run (no browser at all)
//
// Global: --url http://localhost:8123 (or EMOJAI_URL), --json for raw data.
// The live side needs a game tab open (the debug bridge pushes ~1Hz);
// `dbg sim` needs nothing but node.

import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { bootHeadless } from './src/debug/headless.js';
import { OBS_LABELS, OUT_LABELS } from './src/core/neural.js';

const URL0 = process.env.EMOJAI_URL ?? 'http://localhost:8123';
const INT = (v, d = 0) => (Number.isFinite(+v) ? Math.trunc(+v) : d);

// -- http ----------------------------------------------------------------------
const gj = async (url, path) => {
  const r = await fetch(url + path);
  if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`);
  return r.json();
};
const pj = async (url, path, body) => {
  const r = await fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`);
  return r.json();
};

// -- render kit ------------------------------------------------------------------
const dim = (s) => `\x1b[2m${s}\x1b[0m`, bold = (s) => `\x1b[1m${s}\x1b[0m`, cyan = (s) => `\x1b[36m${s}\x1b[0m`;
const noC = { dim: String, bold: String, cyan: String };
const table = (rows, cols, io, C) => {
  const view = rows.map((r) => cols.map((c) => String(c.val(r) ?? '')));
  const w = cols.map((c, i) => Math.max(c.head.length, ...view.map((r) => r[i].length)));
  io.log(C.dim(cols.map((c, i) => c.head.padEnd(w[i])).join('  ')));
  for (const r of view) io.log(r.map((v, i) => (cols[i].dim ? C.dim(v) : v).padEnd(w[i])).join('  ').trimEnd());
};

/** The standard creature grid. */
const CREATURE_COLS = [
  { head: 'seq', val: (c) => c.seq }, { head: 'species', val: (c) => (c.sp ?? 'wildling').slice(0, 12) },
  { head: 'd', val: (c) => c.diet }, { head: 'st', val: (c) => c.st, dim: true },
  { head: 'en', val: (c) => `${c.en}/${c.enMax}` }, { head: 'age', val: (c) => c.age },
  { head: 'x,y', val: (c) => `${c.x},${c.y}` },
  { head: 'act(t|th)', val: (c) => c.act ? `${(+c.act.turn).toFixed(2)}|${(+c.act.thrust).toFixed(2)}${c.act.eat ? 'E' : ''}${c.act.mate ? 'M' : ''}${c.act.attack ? 'K' : ''}` : '–' },
  { head: 'kids', val: (c) => c.kids }, { head: 'kls', val: (c) => c.kills }, { head: 'cx', val: (c) => c.bc },
  { head: 'mind', val: (c) => c.mind, dim: true },
];

const statusLines = (s, io, C) => {
  if (!s) { io.log('no snapshot yet — is the game tab open? (the debug bridge pushes ~1Hz)'); return 1; }
  const age = Math.round(s.ageMs / 1000);
  io.log(`${bold(`tick ${s.tick}`)} · day ${s.day} · ☀ ${s.daylight} · ${s.fps ?? '?'}fps · ${s.running ? '▶' : '⏸'} ${s.speed}x · seed ${s.seed ?? '?'} ${C.dim(`(${age}s ago)`)}`);
  io.log(`🐾 ${s.pop} (h${s.herb} c${s.carn}) · 🍎 ${s.fruit} · 🌳 ${s.trees} · species: ${s.species.slice(0, 6).map((x) => `${x.name}×${x.count}`).join(', ') || '—'}`);
  const st = s.stats;
  if (st) io.log(C.dim(`window: +${st.births} births −${st.deaths} deaths · avg diet ${st.avg.diet.toFixed(2)} speed ${st.avg.speed.toFixed(2)} cx ${st.avg.brain.toFixed(0)}`));
  return 0;
};

const dump = (io, json, obj) => { if (json) io.log(JSON.stringify(obj)); return obj; };

// -- commands ---------------------------------------------------------------------
const cmdStatus = async (url, json, io, C) => {
  const { snapshot: s } = await gj(url, '/api/debug/snapshot');
  if (json) return dump(io, json, s), 0;
  return statusLines(s && { ...s, ageMs: Date.now() - (s.t ?? Date.now()) }, io, C);
};

const cmdLs = async (url, o, json, io, C) => {
  const { snapshot: s } = await gj(url, '/api/debug/snapshot');
  if (!s) return io.log('no snapshot — open the game'), 1;
  let cs = s.creatures ?? [];
  if (o.diet) cs = cs.filter((c) => c.diet === o.diet);
  if (o.sp) cs = cs.filter((c) => (c.sp ?? '').toLowerCase().includes(String(o.sp).toLowerCase()));
  if (o.st) cs = cs.filter((c) => c.st.includes(String(o.st)));
  const key = { en: 'en', age: 'age', kids: 'kids', kills: 'kills', cx: 'bc', seq: 'seq' }[o.sort ?? 'en'];
  const dir = o.asc ? 1 : -1;
  cs.sort((a, b) => dir * ((a[key] ?? 0) - (b[key] ?? 0)));
  if (o.limit) cs = cs.slice(0, INT(o.limit, 20));
  if (json) return dump(io, json, cs), 0;
  table(cs, CREATURE_COLS, io, C);
  return 0;
};

const cmdCreature = async (url, id, o, json, io, C) => {
  if (id === undefined) return io.log('usage: dbg creature <seq|id>'), 2;
  const { snapshot: s } = await gj(url, '/api/debug/snapshot');
  let row = s?.creatures?.find((c) => c.seq === INT(id, -1) || c.id === id);
  let brain = null;
  if (o.brain && row) {
    // the config round-trip: ask the page to attach this brain to its next push
    await pj(url, '/api/debug/config', { brains: true, ids: [row.seq] });
    const deadline = Date.now() + INT(o.wait ?? 4, 4) * 1000;
    while (Date.now() < deadline) {
      const j = await gj(url, '/api/debug/snapshot').catch(() => ({}));
      if (j.snapshot?.brains?.[row.seq]) { brain = j.snapshot.brains[row.seq]; break; }
      await new Promise((r) => setTimeout(r, 200));
    }
    await pj(url, '/api/debug/config', { brains: false, ids: null }).catch(() => {});
  }
  if (row && json) return dump(io, json, { ...row, brain }), 0;
  if (!row) return io.log(`creature ${id} not in the last snapshot (dead? stale? try dbg ls)`), 1;
  const a = row.act ?? {};
  io.log(`${bold(`#${row.seq} ${row.sp ?? 'wildling'}`)} ${C.dim(row.id ?? '')} · ${row.diet === 'h' ? 'herbivore' : 'carnivore'} · gen ${row.gen} · mind ${row.mind}`);
  io.log(`en ${row.en}/${row.enMax} · age ${row.age} · at ${row.x},${row.y} hd ${row.hd} vel ${row.vel} · st ${row.st}`);
  io.log(`act: turn ${a.turn ?? '–'} thrust ${a.thrust ?? '–'}${a.eat ? ' EAT' : ''}${a.attack ? ' ATTACK' : ''}${a.mate ? ' MATE' : ''}${a.call ? ' CALL' : ''}${a.dig ? ' DIG' : ''} · mood ${a.mood ?? '–'}`);
  io.log(`life: ${row.kids} kids · ${row.kills} kills · ${row.meals} meals · cx ${row.bc}`);
  if (brain) {
    io.log(cyan(`\nbrain h[${brain.h?.join(',')}] cx ${brain.cx} syn ${brain.syn} mem ${JSON.stringify(brain.mem)}`));
    if (brain.last) {
      io.log(bold('last out:') + ' ' + OUT_LABELS.map((n, i) => `${n}=${brain.last.out[i]}`).join(' '));
      const tops = brain.last.in
        ?.map((v, i) => [v, i]).sort((x, y) => Math.abs(y[0]) - Math.abs(x[0])).slice(0, 8)
        .map(([v, i]) => `${OBS_LABELS[i]}=${v}`).join(', ');
      io.log(bold('top obs: ') + (tops ?? '–'));
    }
  } else if (o.brain) io.log(dim2('no brain captured before the wait elapsed'), ''), 0;
  return 0;
};

const dim2 = (s) => dim(s);
const cmdHeat = async (url, _o, json, io, C) => {
  const { snapshot: s } = await gj(url, '/api/debug/snapshot');
  const d = s?.density;
  if (!d) return io.log('no density in snapshot — stale tab? reload to get the new bridge'), 1;
  if (json) return dump(io, json, s.density), 0;
  for (const kind of ['fruit', 'crit']) {
    const g = d.find((x) => x.kind === kind)?.g ?? [];
    io.log(bold(kind) + C.dim(`  (${d[0]?.w}×${d[0]?.h}, 8×8, NW origin)`));
    for (let r = 0; r < 8; r++) io.log('  ' + g.slice(r * 8, r * 8 + 8).map((v) => String(v).padStart(3)).join(''));
  }
  io.log(C.dim(`pop ${s.pop} · fruit ${s.fruit} — hunger is spatial: empty crit bins beside full fruit bins = foraging failure`));
  return 0;
};

const cmdEvents = async (url, o, json, io, C) => {
  const { snapshot: s } = await gj(url, '/api/debug/snapshot');
  let ev = s?.events ?? [];
  if (!s) return io.log('no snapshot — the bridge pushes events only when cfg.events>0 (default 12)'), 1;
  if (o.match) ev = ev.filter((e) => String(e.evt).includes(o.match));
  if (json) return dump(io, json, ev), 0;
  for (const e of ev) io.log(`${C.dim(`t${String(e.tick).padStart(6)}`)} ${String(e.evt).padEnd(18)} ${C.dim(e.src?.padEnd(9) ?? '')} ${JSON.stringify(e.data ?? {}).slice(0, 100)}`);
  return 0;
};

const cmdHistory = async (url, o, json, io) => {
  const { history: h } = await gj(url, `/api/debug/history?n=${INT(o.n ?? 60, 60)}`);
  if (json) return dump(io, json, h), 0;
  for (const s of h) io.log(`t${String(s.tick).padStart(6)} pop ${String(s.pop).padStart(4)} h${s.herb ?? '?'} c${s.carn ?? '?'} 🍎${s.fruit ?? '?'} 🌳${s.trees ?? '?'}`);
  return 0;
};

const cmdWatch = async (url, o, json, io, C) => {
  const every = INT(o.every ?? 1, 1) * 1000;
  for (;;) {
    try {
      const j = await gj(url, '/api/debug/snapshot');
      if (json) io.log(JSON.stringify(j.snapshot));
      else { io.log('\x1b[2J\x1b[H'); statusLines(j.snapshot && { ...j.snapshot, ageMs: Date.now() - (j.snapshot.t ?? 0) }, io, C); }
    } catch (e) { io.log(C.dim(String(e.message))); }
    await new Promise((r) => setTimeout(r, every));
  }
};

const cmdSim = async (o, json, io, C) => {
  const t0 = Date.now();
  const k = await bootHeadless({
    seed: INT(o.seed, 0), tiny: o.tiny, herbivores: INT(o.herb, 0), predators: INT(o.carn, 0), softCap: INT(o.cap, 0),
    settings: o.set ? Object.fromEntries(o.set.map((s) => { const [k, v] = s.split('='); return [k, +v]; })) : null,
  });
  const time = k.get('time'), world = k.get('world');
  const ticks = INT(o.ticks ?? 1200, 1200), every = Math.max(1, INT(o.every ?? 200, 200));
  const DIET_H = 0.5; // herbivore ceiling on the diet gene — mirror the census
  const food = () => [...world.all('item')].filter((i) => i.type === 'fruit').length; // windfall = items (grove v3.1: no 'plant' kind live)
  let min = 1e9, auc = 0, sampled = 0;
  for (let done = 0; done < ticks; done += every) {
    time.advance(Math.min(every, ticks - done));
    const cs = [...world.all('creature')].filter((c) => !c.dead);
    min = Math.min(min, cs.length); auc += cs.length * every; sampled++;
    const h = cs.filter((c) => c.pheno.diet < DIET_H).length;
    io.log(C.dim(`t${String(time.tick).padStart(6)} `) + `pop ${String(cs.length).padStart(4)} h${String(h).padStart(4)} c${String(cs.length - h).padStart(4)} 🍎 ${String(food()).padStart(4)} 🌳 ${world.count('tree')}` +
      (json ? '' : C.dim(`  births ${k.ledger.filter((e) => e.evt === 'eco:birth').length} deaths ${k.ledger.filter((e) => e.evt === 'fa:death').length}`)));
  }
  const { snapshot } = await import('./src/debug/query.js');
  const snap = snapshot(k, { events: 12 });
  const births = k.ledger.filter((e) => e.evt === 'eco:birth').length;
  const deaths = k.ledger.filter((e) => e.evt === 'fa:death').length;
  const MEALS = [...world.all('creature')].reduce((a, c) => a + c.meals, 0);
  io.log(`${bold(`fin ${snap.pop} min ${min === 1e9 ? snap.pop : min} auc ${(auc / Math.max(1, ticks)).toFixed(0)} meals ${MEALS}`)} · +${births} −${deaths} · ${Date.now() - t0}ms wall` +
    (o.set?.length ? ` · ${o.set.join(' ')}` : ''));
  if (json) io.log(JSON.stringify({ ...snap, cell: { min: min === 1e9 ? snap.pop : min, auc: auc / Math.max(1, ticks), fin: snap.pop, births, deaths, meals: MEALS } }));
  return snap.pop > 0 ? 0 : 1;
};

// -- main ---------------------------------------------------------------------
export async function main(argv = process.argv.slice(2), io = console) {
  const color = io === console && process.stdout.isTTY;
  const C = color ? { dim, bold, cyan } : noC;
  let o, positionals;
  try {
    ({ values: o, positionals } = parseArgs({
      args: argv, allowPositionals: true, options: {
        url: { type: 'string', short: 'u' }, json: { type: 'boolean', short: 'j' },
        sort: { type: 'string' }, asc: { type: 'boolean' }, limit: { type: 'string', short: 'l' },
        diet: { type: 'string' }, sp: { type: 'string' }, st: { type: 'string' },
        brain: { type: 'boolean', short: 'b' }, wait: { type: 'string' },
        match: { type: 'string', short: 'm' }, n: { type: 'string' }, every: { type: 'string' },
        ticks: { type: 'string' }, seed: { type: 'string' }, tiny: { type: 'boolean' },
        herb: { type: 'string' }, carn: { type: 'string' }, cap: { type: 'string' },
        set: { type: 'string', multiple: true },
      },
    }));
  } catch (e) { io.log(`args: ${e.message}`); return 2; }
  const url = (o.url ?? URL0).replace(/\/$/, '');
  const [cmd, arg] = positionals;
  try {
    switch (cmd) {
      case undefined:
      case 'help': io.log(__doc__); return cmd ? 0 : 2;
      case 'status': return await cmdStatus(url, o.json, io, C);
      case 'ls': case 'ps': return await cmdLs(url, o, o.json, io, C);
      case 'creature': case 'c': return await cmdCreature(url, arg, o, o.json, io, C);
      case 'events': case 'log': return await cmdEvents(url, o, o.json, io, C);
      case 'heat': return await cmdHeat(url, o, o.json, io, C);
      case 'history': return await cmdHistory(url, o, o.json, io);
      case 'watch': return await cmdWatch(url, o, o.json, io, C);
      case 'sim': return await cmdSim(o, o.json, io, C);
      default: io.log(`unknown command '${cmd}' — try status|ls|creature|events|history|watch|sim`); return 2;
    }
  } catch (e) {
    io.log(`✗ ${e.message?.message ?? e.message ?? e}`);
    return 1;
  }
}

const __doc__ = `dbg — emojai debug lens
  status · ls · creature <id> [--brain] · heat · events [--match s] · history [--n] · watch [--json] · sim --ticks N [--seed S] [--tiny]
  global: --json (raw), --url (default $EMOJAI_URL or http://localhost:8123)`;

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main().then((code) => process.exitCode = code ?? 0);
