// src/plugins/chat.js — GLIA's console. The buddy is the door; this is the
// room: a draggable translucent panel where the user talks with the CONFIGURED
// llm ABOUT THE LIVE SIM or the current studio. The full pipe is on stage:
// streamed reasoning (the think fold), every tool call + its outcome as
// cards, and a session-long memory (the convo never resets on context
// flips). Creds ride the settings service (brrrains.settings.v2) — the gear
// popover edits them in place. The avatar is the same creature as the
// desktop buddy (ui/buddy.js) — one body, two windows.

import { streamChat, parseArgs } from '../llm-stream.js';
import { wireTools, resolveContext } from '../llm-tools.js';
import { buddyState, stepBuddy, drawBuddy, buddyHop } from '../ui/buddy.js';

const life = []; // rAF cancels — teardown drains (CR I1)

const LS_POS = 'brrrains.chatPos';
const CONVO_CAP = 40;

const PERSONA = `You are Glia, the creature-aide living inside BRRRAINS — a browser evolution-sandbox (tiny neural creatures under energy economics; everything is a plugin).
Voice: warm, precise, playful; 90 words or fewer; plain text. Never invent state — you have TOOLS, use them when they answer faster than guessing, several in a row if needed, then reply.`;

const CTX_INTRO = {
  game: 'ACTIVE CONTEXT: the live simulation. The snapshot below is now; tools read/act further.',
  map: 'ACTIVE CONTEXT: the genesis map studio, no world yet. Your tools shape its dials, seed and layout; read_map lists the keys. After tool rounds confirm the change in one short line.',
  genome: 'ACTIVE CONTEXT: the creature studio, no world yet. Your tools sculpt the genome genes 0..1, hidden-layer widths, the name. After tool rounds confirm the change in one short line.',
  menu: 'ACTIVE CONTEXT: the front menu. No tools here — plain conversation.',
};

const snap = (K) => {
  const world = K.get('world'), time = K.get('time'), eco = K.get('ecology'), st = K.get('stats');
  if (!world) return 'no world yet — the menu or a studio holds the stage';
  const cs = [...(world.all('creature') ?? [])];
  const alive = cs.filter((c) => !c.dead);
  const herb = alive.filter((c) => (c.pheno?.diet ?? 0) < 0.55).length;
  const perSpecies = new Map();
  for (const c of alive) perSpecies.set(c.species?.name ?? '?', (perSpecies.get(c.species?.name ?? '?') ?? 0) + 1);
  const top = [...perSpecies.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, c]) => n + ':' + c).join(', ');
  const items = [...(world.all('item') ?? [])];
  const s = st?.latest?.() ?? {};
  return [
    'tick ' + (time?.tick ?? '?') + ', day ' + (time?.day ?? '?') + ', speed ' + (time?.speed ?? '?') + 'x, ' + (time?.running ? 'running' : 'paused'),
    'population ' + alive.length + ' (herbivores ' + herb + ', carnivores ' + (alive.length - herb) + '); species alive ' + (eco?.living?.().length ?? '?') + '; ever ' + (eco?.species?.length ?? '?'),
    'top: ' + (top || '—'),
    'births ' + (s.births ?? '?') + ' / deaths ' + (eco?.stats?.deaths ?? '?') + '; extinctions ' + (eco?.stats?.extinctions ?? 0),
    'trees ' + world.count('tree') + ', ground fruit ' + items.filter((i) => i.type === 'fruit').length + ', corpses ' + world.count('corpse'),
    'holes ' + (K.get('resources')?.holesCount?.() ?? 0) + ', walls ' + (K.get('resources')?.wallsCount?.() ?? 0),
  ].join('\n');
};

export const chatPlugin = {
  id: 'chat',
  version: '2.0.0',
  requires: ['settings', 'assistant'],
  setup(ctx) {
    const K = ctx.kernel;
    if (typeof document === 'undefined') return; // headless: the DOM is the chat
    const S = K.get('settings');

    const root = document.createElement('div');
    root.id = 'llm-chat';
    root.hidden = true;
    root.innerHTML = [
      '<div class="chat-head">',
      '  <canvas class="chat-avatar" width="44" height="52"></canvas>',
      '  <b>glia</b><span class="chat-model"></span>',
      '  <button class="chat-gear mini" title="connection — endpoint, key, model">⚙</button>',
      '  <button class="chat-x mini" title="close">✕</button>',
      '</div>',
      '<div class="chat-cred" hidden>',
      '  <label>base url<input class="cred-url" type="text" spellcheck="false" placeholder="http://localhost:8000/v1" /></label>',
      '  <label>api key<input class="cred-key" type="password" spellcheck="false" placeholder="sk-…" /></label>',
      '  <label>model<input class="cred-model" type="text" spellcheck="false" placeholder="llm" /></label>',
      '  <div class="cred-row"><button class="cred-save mini">save — persisted locally</button></div>',
      '</div>',
      '<div class="chat-log"></div>',
      '<div class="chat-hints"></div>',
      '<div class="chat-row"><input class="chat-in" type="text" placeholder="ask, command, or /pause /speed 4 /spawn herb" /><button class="chat-send mini">➤</button></div>',
    ].join('\n');
    document.body.appendChild(root);

    const log = root.querySelector('.chat-log');
    const input = root.querySelector('.chat-in');
    const modelEl = root.querySelector('.chat-model');
    const avatar = root.querySelector('.chat-avatar');
    const ag = avatar.getContext('2d');
    const cred = root.querySelector('.chat-cred');
    const sendBtn = root.querySelector('.chat-send');

    // ── position: draggable anywhere; right/bottom persist (brrrains.chatPos)
    const head = root.querySelector('.chat-head');
    let drag = null;
    const clampWin = () => { // the window stays reachable, 240px minimum
      const r = parseFloat(root.style.right), t = parseFloat(root.style.top);
      if (!Number.isFinite(r) && !Number.isFinite(t)) return; // stylesheet default
      if (Number.isFinite(r)) root.style.right = Math.min(window.innerWidth - 240, Math.max(8, r)) + 'px';
      if (Number.isFinite(t)) root.style.top = Math.min(window.innerHeight - 140, Math.max(8, t)) + 'px';
    };
    ctx.listen(head, 'pointerdown', (e) => {
      if (e.target.closest('button')) return; // the chrome buttons stay clicks
      const rect = root.getBoundingClientRect();
      root.style.height = rect.height + 'px'; // the box freezes; the drag moves, never stretches
      root.style.bottom = 'auto';
      root.style.right = window.innerWidth - rect.right + 'px';
      root.style.top = rect.top + 'px';
      drag = { x: e.clientX, y: e.clientY, r: parseFloat(root.style.right), t: parseFloat(root.style.top), moved: false };
      head.setPointerCapture?.(e.pointerId);
    });
    ctx.listen(head, 'pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      root.style.right = Math.min(window.innerWidth - 240, Math.max(8, drag.r - dx)) + 'px';
      root.style.top = Math.min(window.innerHeight - 140, Math.max(8, drag.t + dy)) + 'px';
    });
    ctx.listen(head, 'pointerup', () => {
      if (!drag) return;
      if (drag.moved) {
        try { localStorage.setItem(LS_POS, JSON.stringify({ right: parseFloat(root.style.right), top: parseFloat(root.style.top) })); } catch { /* private */ }
      }
      drag = null;
    });
    ctx.listen(head, 'pointercancel', () => { drag = null; });
    (() => { // the saved corner — top-anchored now; the old bottom schema migrates
      try {
        const p = JSON.parse(localStorage.getItem(LS_POS) ?? 'null');
        if (p && Number.isFinite(p.right) && Number.isFinite(p.top)) {
          root.style.right = p.right + 'px';
          root.style.top = p.top + 'px';
        } else if (p && Number.isFinite(p.right) && Number.isFinite(p.bottom)) {
          root.style.right = p.right + 'px'; // the pre-2.1.1 bottom anchor, lifted
          root.style.top = Math.max(8, window.innerHeight - p.bottom - 460) + 'px';
        }
      } catch { /* fresh */ }
      clampWin();
    })();
    ctx.listen(window, 'resize', clampWin);

    // ── visibility — the service the buddy clicks through
    const hints = root.querySelector('.chat-hints');
    const CHIPS = { // the prompts follow the room — the game asks, the studios sculpt
      game: [['the now', 'What is happening in the world right now?'], ['the trend', 'Analyse the population trend — who heads for extinction?'], ['your move', 'Do something clever with your tools, then report.']],
      map: [['shape it', 'Make this a dramatic land — highlands up, seas low.'], ['seeded', 'Set the seed to 4242 and reroll the rest.'], ['verdict', 'Read the map back and judge it.']],
      genome: [['sculpt', 'Raise its eye size and widen the brain a touch.'], ['reroll', 'A new body — keep the name.'], ['verdict', 'Read the genome and judge the build.']],
      menu: [['the idea', 'What is this game, in one sentence?'], ['first day', 'Walk me through my first day.'], ['the depth', 'How do the minds actually evolve?']],
    };
    const renderHints = () => {
      const id = resolveContext(K).id;
      hints.innerHTML = '';
      for (const [label, q] of CHIPS[id] ?? CHIPS.game) {
        const b = document.createElement('button');
        b.className = 'chat-q mini';
        b.textContent = label;
        b.dataset.q = q;
        b.onclick = () => { if (!busy) void run(q); };
        hints.appendChild(b);
      }
      const clr = document.createElement('button'); // 🧹 — this room's thread and transcript, gone
      clr.className = 'chat-clear mini';
      clr.textContent = '🧹 clear';
      clr.title = 'wipe this room’s memory and log';
      clr.onclick = () => {
        convo().length = 0;
        pane().innerHTML = '';
        delete welcomed[curCtx];
        add('sys', 'fresh page — the room listens');
      };
      hints.appendChild(clr);
    };

    const isOpen = () => !root.hidden;
    const emitVis = () => ctx.emit('chat:visibility', { open: isOpen() });
    const open = () => {
      root.hidden = false;
      aKick(); // the idle loop stopped while hidden — the show re-arms it (CR)
      const base = String(S.get('llm.baseUrl') ?? '').trim();
      modelEl.textContent = base ? (S.get('llm.model') ?? 'llm') + ' @ ' + base.replace(/^https?:\/\//, '').slice(0, 26) : 'no endpoint — gear to connect';
      modelEl.title = (S.get('llm.model') ?? 'llm') + ' @ ' + (S.get('llm.baseUrl') ?? '');
      cred.querySelector('.cred-url').value = S.get('llm.baseUrl') ?? '';
      cred.querySelector('.cred-key').value = S.get('llm.apiKey') ?? '';
      cred.querySelector('.cred-model').value = S.get('llm.model') ?? '';
      input.focus();
      renderHints();
      pane(); // the room's transcript, or a fresh one
      if (!welcomed[curCtx]) {
        welcomed[curCtx] = true;
        add('sys', 'this room keeps its own thread — ask, or /pause /speed 4 /spawn herb');
      }
      emitVis();
    };
    const close = () => {
      if (root.hidden) return;
      root.hidden = true;
      input.blur?.();
      emitVis();
    };
    const toggle = () => (root.hidden ? open() : close());
    ctx.provide({ open, close, toggle, isOpen });

    root.querySelector('.chat-x').onclick = close;
    root.querySelector('.chat-gear').onclick = () => { cred.hidden = !cred.hidden; };
    cred.querySelector('.cred-save').onclick = () => {
      const url = cred.querySelector('.cred-url').value.trim();
      const key = cred.querySelector('.cred-key').value.trim();
      const model = cred.querySelector('.cred-model').value.trim() || 'llm';
      if (url) S.set('llm.baseUrl', url);
      S.set('llm.apiKey', key);
      S.set('llm.model', model);
      cred.hidden = true;
      open(); // re-render the model line
      K.get('assistant')?.say?.('connected: ' + model + '. ask away', { force: true });
    };

    ctx.listen(globalThis, 'keydown', (e) => {
      if (e['key'] !== 'Escape' || root.hidden) return;
      const focused = document.activeElement === input || root.contains(document.activeElement);
      if (!focused) return;
      const busyUI = document.getElementById('overlay') || document.getElementById('doom-ask');
      if (busyUI || document.querySelector('.tb-pop-wrap.open, .hud-pop-wrap.open')) return;
      close();
      e.stopImmediatePropagation(); // one press, one layer — the d1bfe5b law
    });

    // ── the threads — ONE BOOK PER CONTEXT (game / map / genome / menu):
    // flips swap both the memory and the visible transcript, never blend.
    const convos = { game: [], map: [], genome: [], menu: [] };
    const panes = {};
    let curCtx = 'game';
    const welcomed = {};
    const convo = () => convos[curCtx] ?? (convos[curCtx] = []);
    const pane = () => {
      let p = panes[curCtx];
      if (!p) {
        p = document.createElement('div');
        p.className = 'ctx-log';
        p.dataset.ctx = curCtx;
        panes[curCtx] = p;
        log.appendChild(p);
      }
      for (const sib of log.children) sib.hidden = sib !== p;
      return p;
    };

    // ── the message renderers
    const scroll = () => { log.scrollTop = 1e6; }; // the container scrolls; the panes are its content
    const add = (cls, text) => {
      const d = document.createElement('div');
      d.className = 'chat-msg ' + cls;
      d.textContent = text;
      pane().appendChild(d);
      scroll();
      while (pane().children.length > 80) pane().firstChild.remove();
      return d;
    };
    const thinkBox = (host) => {
      const det = document.createElement('details');
      det.className = 'chat-think';
      det.open = true;
      const sum = document.createElement('summary');
      sum.textContent = 'thought';
      const pre = document.createElement('div');
      pre.className = 'chat-think-pre';
      det.append(sum, pre);
      host.insertBefore(det, host.firstChild); // the thought leads, the answer follows
      return (t) => { pre.textContent += t; scroll(); }; // created open — a user collapse sticks
    };
    const toolCard = (name, args, out) => {
      const d = document.createElement('div');
      d.className = 'chat-tool';
      const b = document.createElement('b');
      b.textContent = '⚙ ' + name;
      const sp = document.createElement('span');
      sp.className = 'chat-tool-args';
      sp.textContent = ' ' + String(args ?? '').slice(0, 120);
      const res = document.createElement('div');
      res.className = 'chat-tool-res';
      res.textContent = '⤷ ' + String(out ?? '').slice(0, 400);
      d.append(b, sp, res);
      pane().appendChild(d);
      scroll();
      while (pane().children.length > 80) pane().firstChild.remove();
      return d;
    };
    // a bot bubble under construction: text span + optional think fold
    const startBot = () => {
      const d = document.createElement('div');
      d.className = 'chat-msg bot';
      const txt = document.createElement('span');
      d.appendChild(txt);
      pane().appendChild(d);
      scroll();
      return {
        d,
        text: txt,
        setThink(fn) { fn((t) => thinkAppender(d)(t)); },
      };
    };
    const thinkAppender = (host) => {
      let add = null;
      return (t) => { if (!add) add = thinkBox(host); add(t); };
    };

    let busy = false;

    const ctxTools = () => {
      const rc = resolveContext(K);
      return rc.tools ?? [];
    };
    const sysFor = () => {
      const rc = resolveContext(K);
      const intro = CTX_INTRO[rc.id] ?? CTX_INTRO.game;
      const snapTxt = rc.id === 'menu' ? '' : '\n\nSNAPSHOT NOW\n' + (rc.id === 'game' ? snap(K) : String(K.get('assistant')?.snapshot?.() ?? '{}'));
      return PERSONA + '\n\n' + intro + snapTxt;
    };
    const execTool = async (tc) => {
      const table = ctxTools();
      const def = table.find((t) => t.name === tc.name);
      if (!def) return 'unknown tool ' + tc.name + ' — have: ' + table.map((t) => t.name).join(', ');
      try {
        const args = parseArgs(tc.arguments);
        return String(await def.run(K, args ?? {}));
      } catch (err) {
        return 'tool failed: ' + String(err?.message ?? err).slice(0, 160);
      }
    };

    const run = async (text) => {
    const trimConvo = () => { // the cap, re-headed on a user boundary (CR I5)
      const c = convo();
      while (c.length > CONVO_CAP) c.shift();
      const u = c.findIndex((m) => m?.role === 'user');
      if (u > 0) c.splice(0, u);
      else while (c.length > 1 && c[0]?.role === 'tool') c.shift();
    };
      if (busy) return;
      const base = String(S.get('llm.baseUrl') ?? '').trim().replace(/\/+$/, '');
      if (!base) {
        add('err', 'no endpoint — the ⚙ gear above, or Menu › Settings › AI. the key persists locally.');
        cred.hidden = false;
        return;
      }
      busy = true;
      aKick(); // a hidden room still mouth-syncs while it thinks (CR)
      try {
        if (text.startsWith('/')) {
          const [cmd, arg] = text.slice(1).trim().split(/\s+/);
          const time = K.get('time'), inp = K.get('input');
          if (cmd === 'pause') { time?.pause?.(); add('bot', '⏸ paused'); }
          else if (cmd === 'resume' || cmd === 'play') { time?.resume?.(); add('bot', '▶ running'); }
          else if (cmd === 'speed' && parseFloat(arg)) { time?.setSpeed?.(parseFloat(arg)); add('bot', 'speed ' + arg + 'x'); }
          else if (cmd === 'spawn' && inp) {
            const NAMES = { herb: 'herb', pred: 'pred', instinct: 'instinct', llm: 'llm', jev: 'jev', seed: 'food', food: 'food' };
            const tool = NAMES[arg ?? 'herb'];
            if (!tool) add('bot', 'unknown spawn — try: ' + Object.keys(NAMES).join(' '));
            else {
              const w = K.get('world');
              K.emit('ui:toolUse', { tool, x: Math.random() * w.width, y: Math.random() * w.height });
              add('bot', (arg ?? 'herb') + ' requested — the 📍 toast names the spot');
            }
          } else if (cmd === 'stats') add('bot', snap(K));
          else add('bot', 'commands: /pause /resume /speed N /spawn herb|pred|instinct|llm|jev /stats');
          return;
        }
        add('user', text);
        convo().push({ role: 'user', content: text });
        trimConvo();
        for (let round = 0; round < 4; round++) {
          const bubble = startBot();
          bubble.text.textContent = '…'; // the dead air has a pulse until the first token
          const think = thinkAppender(bubble.d);
          let got = '';
          let thought = false;
          const res = await streamChat({
            S,
            messages: [{ role: 'system', content: sysFor() }, ...convo()],
            tools: wireTools(ctxTools()),
            temperature: 0.4,
            signal: AbortSignal.timeout(90_000),
            onDelta: (t) => { got += t; bubble.text.textContent = got; scroll(); },
            onReason: (t) => { thought = true; think(t); },
          });
          if (!res.content && !res.toolCalls?.length) {
            if (!got && !thought) bubble.d.remove();
            break;
          }
          if (res.toolCalls?.length) {
            if (!res.content && !bubble.d.querySelector('.chat-think')) bubble.d.remove(); // the empty pill reads as a stray dot
            convo().push({
              role: 'assistant',
              content: res.content || '',
              tool_calls: res.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: t.arguments || '{}' } })),
            });
            trimConvo();
            for (const tc of res.toolCalls) {
              const out = await execTool(tc);
              toolCard(tc.name, tc.arguments, out);
              convo().push({ role: 'tool', tool_call_id: tc.id, content: String(out).slice(0, 2000) });
              K.get('assistant')?.say?.(tc.name + ' — done', { force: false });
            }
            trimConvo();
            continue; // and the next round speaks
          }
          convo().push({ role: 'assistant', content: res.content });
          trimConvo();
          break;
        }
      } catch (err) {
        const word = String(err?.message ?? err).slice(0, 140);
        add('err', '⚠ ' + word);
        K.get('assistant')?.say?.('the wire hiccuped — ' + word.slice(0, 60));
      } finally {
        busy = false;
      }
    };

    const send = () => {
      const v = input.value.trim();
      if (!v || busy) return;
      input.value = '';
      void run(v);
    };
    root.querySelector('.chat-send').onclick = send;
    ctx.listen(input, 'keydown', (e) => { if (e['key'] === 'Enter') send(); });

    // ── the avatar — the same creature, second stage; it mouth-syncs while busy
    const ast = buddyState();
    let aLast = performance.now();
    let aRaf = 0;
    const aFrame = (tms) => {
      const dt = Math.min(0.1, (tms - aLast) / 1000);
      aLast = tms;
      if (root.hidden && !busy) { aRaf = 0; return; } // hidden idles — no frames scheduled; aKick re-arms on show/busy (CR)
      stepBuddy(ast, dt, { talk: busy });
      drawBuddy(ag, avatar.width, avatar.height, ast);
      aRaf = requestAnimationFrame(aFrame);
    };
    const aKick = () => { if (!aRaf) aRaf = requestAnimationFrame(aFrame); };
    aRaf = requestAnimationFrame(aFrame);
    life.push(() => cancelAnimationFrame(aRaf));

    ctx.log('info', 'glia is wired — the buddy opens the console', 'chat');
  },
  teardown() { // CR I1: the avatar loop dies with the plugin
    for (const f of life) { try { f(); } catch { /* gone */ } }
    life.length = 0;
    document.getElementById('llm-chat')?.remove();
  },
};
