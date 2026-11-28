// src/debug/query.js — the read side of the debug loop.
//
// One canonical JSON shape for "what is the sim doing", pure and DOM-free:
//   row(c)            — the compact per-creature record (the contract)
//   snapshot(k, opts) — the whole world; opts {events, brains} bolt on extras
//   detail(k, ref)    — one creature, deep: genome, brain, lineage, last think
//   eventsOf(k, opts) — ledger slices
//
// Consumers: src/plugins/debug.js (pushes snapshots to the sanctuary relay)
// and dbg.mjs (filters/renders). The row shape is a contract — the field
// names below are what every tool keys on; change here, nowhere else.

import { GENE_NAMES, DIET_HERBIVORE } from '../core/genome.js';
import { N_OUT, complexity, synapses, serialize } from '../core/neural.js';

const r1 = (x) => Math.round((+x || 0) * 10) / 10;

/** 8×8 row-major occupancy bins for entities (NW origin). */
function bin8(world, ents, kind) {
  const g = new Array(64).fill(0);
  const w = world.width || 1, h = world.height || 1;
  for (const e of ents) {
    const gx = Math.min(7, Math.max(0, (e.x / w) * 8 | 0));
    const gy = Math.min(7, Math.max(0, (e.y / h) * 8 | 0));
    g[gy * 8 + gx]++;
  }
  return { kind, w, h, g };
}

/** The creature row — compact, flat, greppable. */
export function row(c) {
  return {
    seq: c.seq, id: c.id ?? null,
    x: r1(c.x), y: r1(c.y), hd: r1(c.heading ?? 0),
    en: Math.round(c.energy ?? 0), enMax: Math.round(c.maxEnergy ?? 0),
    age: Math.round(c.age ?? 0),
    sp: c.species?.name ?? null, hue: c.species?.hue ?? null,
    diet: (c.pheno?.diet ?? 0) < DIET_HERBIVORE ? 'h' : 'c',
    // state flags, dense: d=dead z=sleeping r=resting j=juvenile
    st: (c.dead ? 'd' : '') + (c.sleeping ? 'z' : '') + (c.resting ? 'r' : '') + (c.juvenile ? 'j' : '') || '-',
    act: c.lastAction ?? null,
    vel: r1(c.vel ?? 0),
    gen: c.generation ?? 1, kids: c.children | 0, kills: c.kills | 0, meals: c.meals | 0,
    bc: c.brainComplexity | 0, mind: c.mindId ?? null,
  };
}

/** Deep view of one creature's brain: serialized weights + the last think. */
function brainView(b) {
  if (!b) return null;
  const last = b.last ? {
    out: [...b.last.out].map(r1),
    h1: b.last.h1 ? [...b.last.h1].map(r1) : null,
    in: b.last.in ? [...b.last.in].map(r1) : null, // 0..42 — label with OBS_LABELS
  } : null;
  return { ...serialize(b), cx: complexity(b), syn: synapses(b), last };
}

/** Brains for the given seqs (caps at 16 — the payload rides every push). */
function brainsOf(creatures, seqs) {
  const want = new Set((seqs ?? []).map(Number).filter(Number.isFinite).slice(0, 16));
  const out = {};
  for (const c of creatures) {
    if (!want.size) break;
    if (!want.has(c.seq) || !c.brain) continue;
    want.delete(c.seq);
    out[c.seq] = brainView(c.brain);
  }
  return out;
}

/** The world in one object. `events` > 0 appends ledger tails; `brains`
 *  (array of seqs) appends serialized brains for exactly those creatures. */
export function snapshot(k, { events = 0, brains = null } = {}) {
  const time = k.get('time'), world = k.get('world');
  const eco = k.get('ecology'), stats = k.get('stats'), settings = k.get('settings');
  const cs = world ? [...world.all('creature')] : [];
  const herb = cs.filter((c) => c.pheno?.diet < DIET_HERBIVORE).length;
  const fruit = world ? [...world.all('item')].filter((i) => i.type === 'fruit') : [];
  const out = {
    t: Date.now(),
    tick: k.tick, day: time?.day ?? null, daylight: time ? +time.daylight.toFixed(3) : null,
    fps: time?.fps != null ? +time.fps.toFixed(1) : null,
    running: time ? time.running : null,
    speed: time?.speed ?? null,
    seed: settings?.get?.('terrain.seed') ?? null,
    pop: cs.length, herb, carn: cs.length - herb,
    fruit: fruit.length, // ground food (grove v3.1: windfall items — 'plant' kind is persistence-only)
    trees: world?.count?.('tree') ?? null,
    // 8×8 occupancy, row-major from the NW corner: who is where, at a glance.
    // The starvation question is spatial — 'fruit piling while creatures starve'
    // is a distribution failure and only visible on a grid.
    density: world ? [bin8(world, fruit, 'fruit'), bin8(world, cs, 'crit')] : null,
    species: eco?.living?.().map((s) => ({ name: s.name, count: s.count, hue: s.hue })) ?? [],
    stats: stats?.latest?.() ?? null, // windowed births/deaths/avg-genes (stats plugin)
    creatures: cs.map(row),
  };
  if (events > 0) out.events = eventsOf(k, { last: events });
  if (brains) out.brains = brainsOf(cs, brains);
  return out;
}

/** Find a creature by seq (number-ish) or entity id (string). */
export function findCreature(k, ref) {
  const world = k.get('world');
  if (!world) return null;
  const n = Number(ref);
  for (const c of world.all('creature')) {
    if (Number.isFinite(n) && c.seq === n) return c;
    if (c.id === ref) return c;
  }
  return null;
}

/** Everything the row omits: genome (labelled), pheno, lineage, brain. */
export function detail(k, ref) {
  const c = findCreature(k, ref);
  if (!c) return null;
  const eco = k.get('ecology');
  return {
    ...row(c),
    pheno: c.pheno ? { ...c.pheno } : null,
    genes: GENE_NAMES.map((g, i) => [g, c.genes?.[i] != null ? +(+c.genes[i]).toFixed(4) : null]),
    lineage: eco?.lineageOf ? eco.lineageOf(c) : null,
    body: c.body ?? null,
    brain: brainView(c.brain),
  };
}

/** Ledger tail. `match` substring-filter on evt; newest last. Data payloads
 *  are slimmed to ≤240 chars — the relay body rides a 2MB cap and rare fat
 *  events (extinction dumps) killed pushes with RST storms (dbg session 1). */
export function eventsOf(k, { match = null, last = 30 } = {}) {
  const led = k.ledger ?? [];
  const hit = match ? led.filter((e) => String(e.evt).includes(match)) : led;
  return hit.slice(-last).map((e) => {
    let data = e.data;
    try { if (data && JSON.stringify(data).length > 240) data = { _slim: true, keys: Object.keys(data).slice(0, 6) }; } catch { data = null; }
    return { tick: e.tick, evt: e.evt, src: e.src, data };
  });
}
