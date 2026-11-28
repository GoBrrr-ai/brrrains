// src/llm-tools.js — what the assistant may DO, per context. Three disjoint
// sets: the live-sim game table here, and the map-genome/creature-genome
// sets injected as closures by the mainmenu views (the dials/genes are
// view-private state — the plugin kernel never sees them). The chat loop
// asks resolveContext() once per send; every run(K, args) returns a STRING
// (the tool message content the model reads next round).

/** The in-game (live simulation) set. Every run guards its services — the
 *  assistant must answer with words, never throw at the user. */
export const GAME_TOOLS = [
  {
    name: 'world_report',
    description: 'Full census of the live simulation: tick, weather, population by diet and species, births/deaths, food on the ground, walls and holes.',
    parameters: { type: 'object', properties: {} },
    run: (K) => {
      const world = K.get('world'), time = K.get('time'), eco = K.get('ecology'), st = K.get('stats');
      if (!world) return 'no world exists yet — start a simulation first';
      const creatures = [...(world.all('creature') ?? [])].filter((c) => !c.dead);
      const herb = creatures.filter((c) => (c.pheno?.diet ?? 0) < 0.55).length;
      const perSpecies = new Map();
      for (const c of creatures) perSpecies.set(c.species?.name ?? '?', (perSpecies.get(c.species?.name ?? '?') ?? 0) + 1);
      const top = [...perSpecies.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, c]) => `${n}:${c}`).join(', ');
      const items = [...(world.all('item') ?? [])];
      const s = st?.latest?.() ?? {};
      return [
        `world ${world.width}x${world.height}; tick ${time?.tick ?? '?'}, day ${time?.day ?? '?'}, daylight ${Math.round((time?.daylight ?? 0) * 100)}%, speed ${time?.speed ?? '?'}x, ${time?.running ? 'running' : 'paused'}`,
        `population ${creatures.length} (herbivores ${herb}, carnivores ${creatures.length - herb}); species alive ${eco?.living?.().length ?? '?'}; ever ${eco?.species?.length ?? '?'}`,
        `top species: ${top || '—'}`,
        `births ${s.births ?? eco?.stats?.births ?? '?'} / deaths ${eco?.stats?.deaths ?? '?'}; extinctions ${eco?.stats?.extinctions ?? 0}`,
        `trees ${world.count('tree')}; ground fruit ${items.filter((i) => i.type === 'fruit').length}; seeds ${items.filter((i) => i.type === 'seed').length}; corpses ${world.count('corpse')}`,
        `holes ${K.get('resources')?.holesCount?.() ?? 0}, walls ${K.get('resources')?.wallsCount?.() ?? 0}`,
      ].join('\n');
    },
  },
  {
    name: 'set_paused',
    description: 'Pause or resume the simulation clock.',
    parameters: { type: 'object', properties: { paused: { type: 'boolean', description: 'true pauses, false resumes' } }, required: ['paused'] },
    run: (K, a) => {
      const t = K.get('time');
      if (!t) return 'no clock';
      if (a.paused) { t.pause?.(); return 'paused'; }
      t.resume?.(); // r85: resume, never the ?? toggle — a double-pause lie once froze the tick
      return 'running';
    },
  },
  {
    name: 'set_speed',
    description: 'Set simulation speed multiplier (0.25 to 8).',
    parameters: { type: 'object', properties: { speed: { type: 'number', description: 'multiplier, 0.25..8' } }, required: ['speed'] },
    run: (K, a) => {
      const v = Math.min(8, Math.max(0.25, +a.speed || 1));
      K.get('time')?.setSpeed?.(v);
      return `speed ${v}x`;
    },
  },
  {
    name: 'spawn_creature',
    description: 'Place creatures with EVOLVED neural brains on the map: herbivore or predator. Never LM-scripted minds — the brains evolve from the founders.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['herb', 'pred'], description: 'the strain — an evolved neural brain (r134: the LLM tool spawns no llm/jev/instinct minds)' },
        count: { type: 'integer', description: 'how many, EXACT (1..24, default 1)' },
        x: { type: 'number', description: 'optional world x — the batch rings around it' },
        y: { type: 'number', description: 'optional world y' },
      },
      required: ['kind'],
    },
    run: (K, a) => {
      const world = K.get('world');
      if (!world) return 'no world — start a simulation first';
      const n = Math.min(24, Math.max(1, (a.count | 0) || 1));
      const px = Number.isFinite(+a.x) ? Math.min(world.width, Math.max(0, +a.x)) : null;
      const py = Number.isFinite(+a.y) ? Math.min(world.height, Math.max(0, +a.y)) : null;
      const seen = () => new Set([...world.all('creature')].map((c) => c.id));
      const before = seen();
      const ping = (x, y) => K.emit('ui:toolUse', { tool: a.kind, x, y });
      for (let i = 0; i < n; i++) {
        const spread = (i - (n - 1) / 2) * 9;
        const x = px == null ? Math.random() * world.width : Math.max(0, Math.min(world.width, px + spread));
        const y = py == null ? Math.random() * world.height : Math.max(0, Math.min(world.height, py + spread * 0.6));
        ping(x, y);
      }
      // r134 the precise-N contract: the handler places one per ping — verify,
      // and top up any silent no-shows (bounded 2n) so the number is EXACT.
      const countNew = () => [...world.all('creature')].filter((c) => !before.has(c.id)).length;
      for (let tries = 0; countNew() < n && tries < n * 2; tries++) { // r134-cr N2: the counter is the guard
        ping(px ?? Math.random() * world.width, py ?? Math.random() * world.height);
      }
      // the last of the batch is the star — selected, followed, on the inspect table
      let last = null;
      for (const c of world.all('creature')) if (!before.has(c.id)) last = c;
      const input = K.get('input');
      if (last && input?.select) {
        input.select(last);
        const cam = input.cam;
        if (cam) { cam.follow = last.id; cam.zoom = Math.max(cam.zoom ?? 1, 1.6); }
      }
      const where = px == null ? 'scattered' : `pinned at ${px | 0},${py | 0}`;
      const got = countNew();
      return got > 0
        ? `spawned ${got} x ${a.kind} ${where} — the 📍 toasts name the landings; the last one sits on your inspect table` // r134-cr N3: honest at zero
        : `none took — the world refused ${n} x ${a.kind} (full, or no land); ${where}`;
    },
  },
  {
    name: 'drop_food',
    description: 'Scatter food items (fruit) on the ground for the creatures.',
    parameters: { type: 'object', properties: { count: { type: 'integer', description: 'how many (1..12, default 3)' }, x: { type: 'number', description: 'optional world x — the scatter centers on it' }, y: { type: 'number', description: 'optional world y' } } },
    run: (K, a) => {
      const world = K.get('world');
      if (!world) return 'no world — start a simulation first';
      const n = Math.min(12, Math.max(1, (a.count | 0) || 3));
      const px = Number.isFinite(+a.x) ? Math.min(world.width, Math.max(0, +a.x)) : null;
      const py = Number.isFinite(+a.y) ? Math.min(world.height, Math.max(0, +a.y)) : null;
      for (let i = 0; i < n; i++) {
        const x = px == null ? Math.random() * world.width : Math.max(0, Math.min(world.width, px + (Math.random() * 2 - 1) * 22));
        const y = py == null ? Math.random() * world.height : Math.max(0, Math.min(world.height, py + (Math.random() * 2 - 1) * 22));
        K.emit('ui:toolUse', { tool: 'food', x, y });
      }
      return `dropped ${n} food${px == null ? ' across the wilds' : ` around ${px | 0},${py | 0}`}`;
    },
  },
  {
    name: 'cataclysm',
    description: 'Arm a world-scale cataclysm: nuke, meteor or black hole. Auto-confirms the doom dialog (the user asked you).',
    parameters: { type: 'object', properties: { kind: { type: 'string', enum: ['nuke', 'meteor', 'hole'] }, x: { type: 'number' }, y: { type: 'number' } }, required: ['kind'] },
    run: (K, a) => {
      const cat = K.get('cataclysm'), world = K.get('world');
      if (!cat || !world) return 'no world to smite';
      if (typeof cat.busy === 'function' && cat.busy()) return 'a cataclysm is already in progress';
      const x = Number.isFinite(+a.x) ? +a.x : world.width * (0.3 + Math.random() * 0.4);
      const y = Number.isFinite(+a.y) ? +a.y : world.height * (0.3 + Math.random() * 0.4);
      const ret = cat.ask?.(a.kind, x, y) ?? 'asked'; // ask(kind,x,y) owns pause→doom-dialog→launch (CR C2)
      // the user consented by asking the assistant — confirm the doom dialog,
      // and let the show RUN: the ask pauses the clock, a paused sky is no sky
      setTimeout(() => {
        document.querySelector('#doom-ask [data-a=yes]')?.click();
        const time = K.get('time');
        if (time && !time.running) time.resume?.();
      }, 700);
      return `armed ${a.kind} at ${x | 0},${y | 0} — ${typeof ret === 'string' ? ret : 'the sky responds'}`;
    },
  },
  {
    name: 'species_ledger',
    description: 'The species book: every species ever evolved, living or extinct, with peak population.',
    parameters: { type: 'object', properties: {} },
    run: (K) => {
      const eco = K.get('ecology');
      const all = eco?.species ?? [];
      if (!all.length) return 'no species recorded yet';
      const living = new Set(eco.living?.() ?? []);
      return all.slice(-24).map((s) => `${living.has(s) ? '●' : '○'} ${s.name ?? s.id ?? '?'}${s.peak ? ` peak ${s.peak}` : ''}`).join('\n');
    },
  },
];

/** The wire shape the chat-completions API expects, from the flat table. */
export const wireTools = (tools) => tools.map((t) => ({
  type: 'function',
  function: { name: t.name, description: t.description, parameters: t.parameters ?? { type: 'object', properties: {} } },
}));

/** The context resolution — ONE place that knows the policy:
 *  'map'/'genome' → the view-injected closure tools only (the dials/genes
 *  ARE the world there); 'menu' → none, the assistant just talks; anything
 *  else / no assistant service → the live-sim game table. */
export function resolveContext(K) {
  const a = K.get?.('assistant');
  const id = a?.context ?? 'game';
  if (id === 'map' || id === 'genome') return { id, tools: a.tools ?? [] };
  if (id === 'menu') return { id, tools: [] };
  return { id: 'game', tools: GAME_TOOLS };
}
