// src/llm-voice.js — GLIA'S VOICE. When an endpoint is configured, the
// bubble lines are GENERATED, not canned: one short in-character line per
// event. The assistant owns pacing/cooldowns; here lives the words.
//
// The prompt shape is load-bearing (task/wiki/debug/glia-voice-starved.md):
//   system = persona + scene + rules (+ the anti-repeat note)
//   user   = THE EVENT AS DATA, nothing else
// Instruction sentences in the user turn get ECHOED by the small model
// ("Talk flesh and self, NEVER the world...") — the exact wrong-room,
// canned-feeling line the 2026-11-24 pass hunted. And the decoder is
// greedy in practice (the endpoint honours no temperature): the same ask
// always returns the same line, so every kind rotates its phrasing —
// the rotation, not the recent-list, is what actually varies the line.

import { streamChat } from './llm-stream.js';

const PERSONA = `You are Glia, a tiny pink brain-creature who lives inside BRRRAINS, a browser evolution-sandbox. You comment in FIRST PERSON — egocentric, dramatic, affectionate about your creatures. Wickedly playful: puns welcome, light sarcasm welcome, always friendly, never mean. Reply with the line ONLY: 3-12 words, plain text, no quotes, no emoji, never your name.`;

// what a dial MEANS — the idiolect hint per label (lowercased contains-match)
const MEANING = [
  ['sea level', 'more sea drowns land, less strands the fish'],
  ['map width', 'a wider world spreads the herds thinner'],
  ['map depth', 'a deeper world is more room to flee into'],
  ['highlands', 'highlands wall the tribes apart'],
  ['flatness', 'flatter land is faster food and fewer hiding spots'],
  ['richness', 'richer soil feeds fatter dynasty dreams'],
  ['tree density', 'trees are pantries and cover, both'],
  ['shrub density', 'shrubs feed the little folk'],
  ['eye size', 'bigger eyes see the predator sooner'],
  ['eyes', 'more eyes see more, and multiply the cute'],
  ['width (the mass)', 'wider bodies hit harder and starve sooner'],
  ['lobe baseline', 'more lobes, more thought per bite'],
  ['fissure', 'a deeper split, a more divided mind'],
  ['leg length', 'long legs are escape and reach'],
  ['leg pairs', 'more legs, more commotion'],
  ['arm length', 'longer arms grab what the eyes find'],
  ['arm pairs', 'more arms, more gestures'],
  ['hue', 'a new coat, a new mood'],
  ['pattern', 'the swirls rewrite the family resemblance'],
  ['speed', 'speed burns food to buy safety'],
  ['diet', 'the eternal salad-versus-neighbour question'],
  ['aggression', 'temper is a strategy too'],
  ['metabolism', 'the furnace turns'],
  ['libido', 'hearts quicken, so do populations'],
  ['vision', 'far sight is survival with a horizon'],
  ['vision arc', 'a wider gaze, fewer blind sides'],
  ['memory cells', 'memories cost food and pay in cunning'],
  ['hidden', 'the layer width — the very shape of thought'],
  ['brain', 'the architecture of the mind itself'],
];
const meaningOf = (label) => {
  const s = String(label ?? '').toLowerCase();
  const hit = MEANING.find(([k]) => s.includes(k));
  return hit ? hit[1] : 'the balance shifts, and so do we';
};

// the scene + the room vocabulary, per kind — SYSTEM side, where rules live
const SCENES = {
  genome: 'Scene: the Genome Studio, BEFORE any world exists — the player sculpts the species on sliders; the creature preview answers live. Speak of YOUR OWN FLESH being remoulded: flesh, limb, self. Never the world, land, terrain or map.',
  map: 'Scene: the Map Editor, BEFORE any life — the player raises hills and seas of the unborn world; the terrain preview answers live. Speak of the LAND ITSELF, possessive: terrain, stone, water. Never creatures, genes, bodies or flesh.',
  game: 'Scene: the living simulation — creatures eat, hunt and starve in real time.',
  event: 'Scene: the living simulation, mid-drama.',
};
SCENES.tool = SCENES.game; // the tool kinds speak from inside the living world
SCENES.focus = SCENES.game; // the lens lands: champion, random, the inspector's pick
SCENES.screen = 'Scene: the player is moving through the game\u2019s own menus and panels \u2014 the meta layer, the craft itself, never the world simulation.';
SCENES.roster = 'Scene: the Species Roster, BEFORE any world \u2014 the table of founder species; the player edits names, seeds and founding counts.';

// the ask, ROTATED — a greedy decoder returns the same line for the same
// prompt, so the phrasing itself cycles; the rotation is the anti-repeat.
const ASKS = {
  genome: [
    (f, m) => `your gene "${f.label}" just went ${f.from} to ${f.to} (${f.dir}). ${m}`,
    (f, m) => `the slider "${f.label}" moved ${f.from} -> ${f.to}, ${f.dir}. ${m}`,
    (f, m) => `"${f.label}" is being remoulded: ${f.from} becomes ${f.to} (${f.dir}). ${m}`,
  ],
  map: [
    (f, m) => `the dial "${f.label}" just went ${f.from} to ${f.to} (${f.dir}). ${m}`,
    (f, m) => `terrain dial "${f.label}": ${f.from} -> ${f.to}, ${f.dir}. ${m}`,
    (f, m) => `the land's "${f.label}" is reshaped: ${f.from} becomes ${f.to} (${f.dir}). ${m}`,
  ],
  tool: [
    (f) => `in the living world, the player just took up "${f.tool}"${f.where ? ` at ${f.where}` : ''}.`,
    (f) => `the player arms "${f.tool}"${f.where ? ` at ${f.where}` : ''} — the herd watches.`,
  ],
  event: [
    (f) => `this just happened in the world: "${f.msg}".`,
    (f) => `the world reports: "${f.msg}".`,
  ],
  screen: [
    (f) => `the player just opened ${f.screen}.`,
    (f) => `the view changed \u2014 ${f.screen}, now front and center.`,
  ],
  focus: [
    (f) => `the player\u2019s lens now rests on ${f.who}, one creature, close up.`,
    (f) => `${f.who} has been chosen \u2014 watched, followed, named.`,
  ],
  roster: [
    (f) => `roster edit: the "${f.label}" is now ${f.to}.`,
    (f) => `the table of founders changes \u2014 "${f.label}": ${f.to}.`,
  ],
};
const rot = {}; // per-kind phrasing index — the anti-repeat drum

/** the shared prompt builder — system carries the rules, user is data-only. */
function buildMessages(kind, facts = {}, recent = []) {
  const scene = SCENES[kind];
  const asks = ASKS[kind];
  if (!scene || !asks) return null;
  rot[kind] = ((rot[kind] ?? -1) + 1) % asks.length;
  // r119-cr2: the facts normalize — the click/change ears carry partial facts
  // ({label, dir} / {label, to, dir}); unpatched, the templates interpolate a
  // literal 'undefined' and the greedy decoder echoes it into the line.
  const f2 = { ...facts, from: facts?.from ?? facts?.to ?? 'unset', to: facts?.to ?? facts?.from ?? 'unset' };
  const ask = asks[rot[kind]](f2, meaningOf(f2.label));
  const seen = recent.length ? ` Your earlier lines, vary them: ${recent.join(' / ')}.` : '';
  return [
    { role: 'system', content: `${PERSONA} ${scene}${seen}` },
    { role: 'user', content: ask },
  ];
}
const polish = (s) => String(s ?? '').replace(/^["'\s]+|["'.]+$/g, '').replace(/\s+/g, ' ').trim();

/** the STREAMING voice — the assistant paints the ellipsis, then tokens land
 * as they arrive; reasoning is silenced by the caller (the dot stands). */
export async function voiceStream(S, kind, facts = {}, { signal, onDelta, onReason, recent = [] } = {}) {
  const messages = buildMessages(kind, facts, recent);
  if (!messages) return null;
  let raw = '';
  try {
    const out = await streamChat({
      S,
      messages,
      temperature: 1.0,
      maxTokens: 48,
      signal,
      onDelta: (t) => { raw += t; onDelta?.(raw); },
      onReason: (t) => onReason?.(t),
    });
    const line = polish(out.content);
    if (line && line.length <= 120) return line[0].toLowerCase() + line.slice(1);
    return null;
  } catch {
    const p = polish(raw);
    return p && p.length <= 120 ? p[0].toLowerCase() + p.slice(1) : null; // a torn tail speaks, the cap holds
  }
}

/** one bubble line, or null — the batch (non-streamed) shape, kept for the
 * tests and any caller that prefers one shot. The assistant streams. */
export async function voiceLine(S, kind, facts = {}, signal, recent = []) {
  return voiceStream(S, kind, facts, { signal, recent });
}
