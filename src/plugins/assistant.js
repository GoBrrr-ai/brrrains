// src/plugins/assistant.js — THE BUDDY. A fixture of the desktop: the
// ur-biped stands bottom-right (the real creature skin, ui/buddy.js),
// breathing, blinking, waving — and everything the user should know (toasts,
// tool arms, placements, view changes, chat errors) pops as a comic speech
// bubble FROM THE CREATURE. Also the assistant context service: which
// toolset the chat loop may fire (map / genome / game / menu). mainmenu
// emits rich mm:ctx closures; the derivation rule covers bare pings.
// Click = chat. Drag = reposition (LS brrrains.buddyPos).

import { buddyState, stepBuddy, drawBuddy, buddyWave, buddyHop } from '../ui/buddy.js';
import { voiceStream } from '../llm-voice.js';

const life = []; // rAF/interval cancels — teardown drains (CR I1)

const pick = (arr) => arr[(Math.random() * arr.length) | 0];

const TOOL_QUIPS = [
  'the {t} — armed. point me at the world',
  '{t}? chosen. click and I shall see',
  'the {t} is in your hand now',
];
const USE_QUIPS = [
  '{t} lands at {x}, {y} — noted',
  'one {t}, at {x} {y}. the world felt that',
  '{t} placed. I saw where',
];
const DIAL_QUIPS = [
  'the {d} turns — I see it',
  '{d}: noted, the shape shifts',
  'ooh, the {d} — good instinct',
  '{d} moves. the world listens',
];
const FOCUS_QUIPS = [
  'eyes on {w} — the chosen one',
  '{w}, watched. every breath noted',
  'the lens finds {w} — hello, you',
];
// the screen lines — canned ONLY as the no-endpoint fallback; with a wire the
// screen comments are glia's own (llm-voice 'screen'), never these (r119)
const SCREEN_LINES = {
  game: 'the herd lives. ask me anything — or order me',
  menu: 'welcome. the worlds waited for you',
  newgame: 'a world to shape? name a dial — or the whole land',
  creator: 'life, uncoded. name a gene and I move it',
  roster: 'the table of life — name a founder, seal a fate',
  histories: 'the library of what lived',
  settings: 'the machine room. mind the dials',
  inspector: 'one creature, watched closely',
  evolution: 'the long story — who begat whom, and why',
  logs: 'the run\u2019s diary, line by line',
};
const SCREEN_LABEL = {
  game: 'the living simulation',
  menu: 'the main menu',
  newgame: 'the Map Editor',
  creator: 'the Genome Studio',
  roster: 'the Species Roster',
  histories: 'the run-history gallery',
  settings: 'the settings',
  inspector: 'the Inspector panel',
  evolution: 'the Evolution panel',
  logs: 'the event-log panel',
};

export const assistantPlugin = {
  id: 'assistant',
  version: '1.0.0',
  setup(ctx) {
    const K = ctx.kernel;
    // ── the state (headless-safe: no DOM below this point is touched yet)
    let context = 'game', tools = [], snapshot = null;
    const queue = []; // pending bubble lines, fifo, cap 3
    let shown = null; // { text, until } — the bubble on stage
    let lastText = '', lastAt = -9;
    const now = () => Date.now() / 1000;
    const bubbleEsc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); // the bubble paints html — text arrives escaped; **bold** is the one markup it earns
    let hop = () => {}, wave = () => {}; // real bodies arrive with the DOM layer
    let bubble = null, st = null; // r119-cr N2: hoisted — the async voice path touches these; headless + a truthy endpoint would TDZ and latch vBusy

    const say = (text, opts = {}) => {
      const s = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
      if (!s) return;
      const t = now();
      if (!opts.force && s === lastText && t - lastAt < 4) return; // the same line, spam
      lastText = s; lastAt = t;
      while (queue.length >= 3) queue.shift();
      queue.push({ text: s, force: !!opts.force });
      if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('buddy:queue'));
    };

    const applyCtx = (id, t2, s2) => {
      if (id === context && t2 === tools) return;
      context = id; tools = t2 ?? []; snapshot = s2 ?? null;
    };

    const api = {
      get context() { return context; },
      get tools() { return tools; },
      get snapshot() { return snapshot; },
      get pending() { return queue.length; },
      get shown() { return shown?.text ?? null; },
      say,
      hop: () => hop(),
    };
    ctx.provide(api);

    // ── the voice — when an endpoint is configured the lines are WRITTEN by
    // the llm (one egocentric sentence per event kind); otherwise the canned
    // quips, verbatim as ever. Single-flight, latest-wins; per-kind cooldowns
    // gate only the voiced path.
    const COOLDOWN = { genome: 2600, map: 2600, tool: 4200, event: 7000, screen: 4200, focus: 5200, roster: 2600 };
    let vBusy = false, vNext = null;
    const lastKindAt = {};
    const vRecent = []; // the voice's own memory — the same joke never twice
    const vLog = []; // the truth ring — every decision, for the debugger and the curious
    const vlog = (entry) => { vLog.push({ t: Date.now(), ...entry }); while (vLog.length > 14) vLog.shift(); };
    if (typeof globalThis !== 'undefined') globalThis.__gliaVoice = { log: vLog, state: () => ({ busy: vBusy, queued: vNext?.kind ?? null, lastKindAt: { ...lastKindAt } }) };
    const speak = (kind, facts, fallback) => {
      const S2 = K.get('settings');
      if (!String(S2?.get('llm.baseUrl') ?? '').trim()) { vlog({ kind, stage: 'no-endpoint', fallback }); say(fallback); return; }
      const nowMs = Date.now();
      if (nowMs - (lastKindAt[kind] ?? 0) < COOLDOWN[kind]) { vlog({ kind, stage: 'cooldown', since: nowMs - (lastKindAt[kind] ?? 0) }); return; }
      lastKindAt[kind] = nowMs;
      vNext = { kind, facts, fallback };
      if (vBusy) { vlog({ kind, stage: 'queued' }); return; } // the mouth says one thing at a time; the latest wins
      vBusy = true;
      vlog({ kind, stage: 'dispatch', facts });
      if (!bubble) { vBusy = false; return; } // r119-cr N2: no body, no stage — the latch releases
      void (async () => {
        while (vNext) {
          const j = vNext;
          vNext = null;
          // the live stage — the bubble owns an ellipsis IMMEDIATELY; the
          // tokens paint as they land; reasoning shows as more nothing.
          shown = { text: '', until: Infinity, stream: true };
          bubble.textContent = '…';
          bubble.hidden = false;
          bubble.classList.remove('bud-pop');
          void bubble.offsetWidth; // retrigger the pop
          bubble.classList.add('bud-pop');
          st.talking = true;
          buddyHop(st);
          const t0 = Date.now();
          let line = null;
          try {
            line = await voiceStream(K.get('settings'), j.kind, j.facts, {
              signal: AbortSignal.timeout(6000),
              recent: vRecent.slice(-3),
              onDelta: (full) => { // the token paint — the dot yields to the first word
                const shown2 = full.replace(/^["'\s]+/, '');
                if (shown2) bubble.textContent = shown2;
              },
            });
          } catch (err) { vlog({ kind: j.kind, stage: 'throw', err: String(err?.message ?? err).slice(0, 80) }); }
          const ms = Date.now() - t0;
          if (line) { vRecent.push(line); while (vRecent.length > 4) vRecent.shift(); }
          vlog({ kind: j.kind, stage: line ? 'voiced' : 'fallback', ms, line: line ?? j.fallback, facts: j.facts });
          if (line) bubble.textContent = line;
          else bubble.textContent = j.fallback;
          shown.text = bubble.textContent;
          // the hold earns its seconds: ~2.2s floor, +45ms per character, 7s lid —
          // the clock starts at generation-end, not at the dispatch
          shown.until = now() + Math.min(7, Math.max(2.2, 1.4 + shown.text.length * 0.045));
          shown.stream = false;
        }
        vBusy = false;
      })();
    };

    // ── the ears. everything the user does, the creature narrates.
    // r119 the canned-diet: with a wire, EVERY line is glia's own — the canned
    // quips fall back only when no endpoint speaks. The standing exceptions:
    // milestones/achievements pass verbatim (the trophy, word for word), and
    // the dead pass in silence — no death reactions, neither canned nor voiced.
    ctx.on('ui:toast', (e) => {
      const msg = String(e?.message ?? '');
      if (/milestone/i.test(msg)) { say(msg, { force: true }); hop(); return; }
      speak('event', { msg }, msg);
    });
    ctx.on('ui:tool', (e) => speak('tool', { tool: e?.tool ?? 'tool' }, pick(TOOL_QUIPS).replaceAll('{t}', e?.tool ?? 'tool')));
    ctx.on('ui:toolUse', (e) => speak('tool', { tool: e?.tool ?? 'tool', where: `${(e?.x ?? 0) | 0}, ${(e?.y ?? 0) | 0}` }, pick(USE_QUIPS).replaceAll('{t}', e?.tool ?? '?').replaceAll('{x}', String((e?.x ?? 0) | 0)).replaceAll('{y}', String((e?.y ?? 0) | 0))));
    ctx.on('ui:pane', (e) => { // the panel flip — inspector, evolution, the log: screens, commented
      const id = String(e?.id ?? '');
      if (SCREEN_LABEL[id]) speak('screen', { screen: SCREEN_LABEL[id] }, SCREEN_LINES[id]);
    });
    ctx.on('ui:selection', (e) => { // the lens lands: a click, the 👱 champion, the 🎲 random visit
      const c = e?.creature;
      if (!c) return;
      const who = String(c.name ?? c.species?.name ?? 'a creature');
      speak('focus', { who }, pick(FOCUS_QUIPS).replaceAll('{w}', who));
    });
    // the sculpt-watcher, r134: ONE word per sculpt. the drag scrubs silently —
    // the bubble waits for the RELEASE (`change`, the unpressed final value)
    // and tells the arc from the drag-start snapshot to where the hand settled.
    // keyboard steps change per press: discrete intents, the voice cooldown
    // absorbs the stutter. no mid-drag bubbles, no LLM stampede.
    const startVal = new WeakMap(); // the drag's first word — the from of from→to
    if (typeof document !== 'undefined') {
      // the pre-drag snapshot: pointerdown/focusin freeze the BEFORE value
      const snapshot = (e) => {
        const t = e.target;
        if (!t || t.tagName !== 'INPUT' || t.type !== 'range') return;
        const mm = document.getElementById('mainmenu');
        if (!mm || !mm.contains(t)) return;
        startVal.set(t, Number(t.value));
      };
      ctx.listen(document, 'pointerdown', snapshot, true);
      ctx.listen(document, 'focusin', snapshot, true);
    }
    let clickAt = 0; // the pressed-edit throttle
    let hintEl = null, hintAt = 0; // the hover-hint state — screen-scoped (r119-cr N6)
    if (typeof document !== 'undefined') ctx.listen(document, 'change', (e) => {
      const t = e.target;
      if (!t || t.tagName !== 'INPUT' || ['checkbox', 'radio'].includes(t.type)) return;
      const mm = document.getElementById('mainmenu');
      if (!mm || !mm.contains(t)) return;
      const view = mm.dataset.view;
      // r119: the studio, the forge, the table only — the settings dials go
      // silent (system config is not a world-edit; the canned-spam cut)
      if (view !== 'creator' && view !== 'newgame' && view !== 'roster') return;
      const kind = view === 'creator' ? 'genome' : view === 'roster' ? 'roster' : 'map';
      const label = (t.getAttribute('aria-label') ?? t.title ?? 'the dial').toLowerCase();
      const num = (x) => String(+(+x).toFixed(3));
      if (t.type === 'range') {
        const v = Number(t.value);
        const from = startVal.has(t) ? startVal.get(t) : v;
        startVal.set(t, v); // the next arc starts here
        if (v === from) return; // a release without a move is silence (r134-cr N1: the arm dies before the ternary)
        const dir = v > from ? 'raised' : 'lowered';
        speak(kind, { label, from: num(from), to: num(v), dir }, pick(DIAL_QUIPS).replaceAll('{d}', label));
        return;
      }
      speak(kind, { label, to: String(t.value ?? '').slice(0, 24), dir: 'set' }, `${label}: set. noted`);
    });
    if (typeof document !== 'undefined') {
      // the pressed edits — the brain tab's ✕/+ layer/🎲, the roster's dice:
      // a title that DESCRIBES an edit is the edit's name (r119)
      ctx.listen(document, 'click', (e) => {
        const t = e.target?.closest?.('button[title]');
        if (!t) return;
        const mm = document.getElementById('mainmenu');
        if (!mm || !mm.contains(t)) return;
        const v = mm.dataset.view;
        if (v !== 'creator' && v !== 'roster') return;
        const tip = t.getAttribute('title') ?? '';
        if (!/layer|random|roll|dice|remov|append/i.test(tip)) return;
        const now = Date.now();
        if (now - clickAt < 1200) return; // the flurry is one bubble
        clickAt = now;
        const label = tip.split('(')[0].trim().toLowerCase();
        speak(v === 'creator' ? 'genome' : 'roster', { label, dir: 'set' }, `${label} — done`);
      });
      // the menu's manners: hovering an option whispers its tooltip through
      // the bubble — the hint is the bubble's now, the stream keeps ownership.
      // an idle queue only (r119-cr N3): a busy queue holds milestones, the
      // hover-spam must not evict them.
      ctx.listen(document, 'mouseover', (e) => {
        if (shown?.stream || queue.length) return;
        const t = e.target?.closest?.('[title]');
        if (!t || t === hintEl) return;
        const mm = document.getElementById('mainmenu');
        // r134: the front door's manners only — the main menu screen. the
        // studios keep their tooltips native; the bubble speaks options there.
        if (!mm || mm.dataset.view !== 'menu' || !mm.contains(t)) return;
        hintEl = t;
        const tip = (t.getAttribute('title') ?? '').trim();
        const now = Date.now();
        if (!tip || now - hintAt < 1200) return;
        hintAt = now;
        say(tip, { force: true });
      });
    }
    ctx.on('chat:visibility', (e) => { if (e?.open) { wave(); } });
    let seenView = null; // the screen-sense: the VIEW is the truth, context serves the chat tools
    const speakScreen = (v) => speak('screen', { screen: SCREEN_LABEL[v] ?? SCREEN_LABEL.game }, SCREEN_LINES[v] ?? SCREEN_LINES.game);
    ctx.on('mm:ctx', (e) => {
      if (e.id) { applyCtx(e.id, e.tools, e.snapshot); return; }
      // the bare ping — rederive from the menu root's own view datum
      const mm = typeof document !== 'undefined' ? document.getElementById('mainmenu') : null;
      const v = mm?.dataset?.view;
      const id = !mm ? 'game'
        : v === 'newgame' ? 'map'
        : v === 'creator' ? 'genome'
        : v === 'menu' || v === 'roster' || v === 'histories' || v === 'settings' ? 'menu'
        : 'game';
      applyCtx(id, id === context ? tools : [], null);
      const view = mm?.dataset?.view ?? 'game';
      if (view !== seenView) { seenView = view; hintEl = null; hintAt = 0; speakScreen(view); } // every screen, commented once; the hint state dies with the screen (r119-cr N6)
    });

    if (typeof document === 'undefined') return; // headless: service + ears only
    // ── the body
    const wrap = document.createElement('div');
    wrap.id = 'buddy';
    wrap.className = 'settle'; // the opening placement is instant — the CSS rest spot never gets to animate a bottom-right cameo (user)
    wrap.style.visibility = 'hidden'; // the reveal waits for the REAL perch (user): no wrong-spot cameo, no teleport — the first sight is the final sight
    const cv = document.createElement('canvas');
    cv.className = 'buddy-cv';
    cv.width = 136; cv.height = 158;
    cv.title = 'Click to talk to Glia Assistant!';
    bubble = document.createElement('div');
    bubble.className = 'bud-bubble';
    bubble.hidden = true;
    wrap.append(bubble, cv);
    document.body.appendChild(wrap);
    const g = cv.getContext('2d');

    const fit = () => { // dpr-honest bitmap, css-sized box
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = 136 * dpr; cv.height = 158 * dpr;
      cv.style.width = '136px'; cv.style.height = '158px';
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();

    // ── the choreography — Glia is staged, never dumped: every screen owns a
    // spot (menu: atop the card, centered; map/creator: the visualiser's
    // bottom-right; roster: above the table; the living world: the corner,
    // on the gradient). Moves animate as a run; the gaze follows the side.
    const W = () => window.innerWidth, H = () => window.innerHeight;
    // the living-world perch: ON the toolbar's left shoulder — the bar's own
    // 104px padding is her stage (r117; the corner gradient is retired).
    const GAME = { right: 16, bottom: 10 };
    const toolbarSpot = () => {
      const tb = document.getElementById('toolbar');
      if (!tb) return null;
      const t = tb.getBoundingClientRect();
      if (t.width < 40) return null;
      const x = Math.max(10, t.left - 14); // 20px lefter than the first pass — the shoulder, not the seam
      return { right: W() - x - 136, bottom: Math.max(8, H() - t.top - 26) };
    };
    const spotFor = () => {
      const mm = document.getElementById('mainmenu');
      if (!mm) return toolbarSpot() ?? { ...GAME, bottom: 10 };
      const view = mm.dataset.view;
      const card = mm.querySelector('.mm-card');
      if (view === 'menu' && card) {
        const c = card.getBoundingClientRect();
        const hr = mm.querySelector('.mm-hero')?.getBoundingClientRect(); // THE TITLE is the roof (user): clear the hero, not the card shell — the front door's headroom is hers
        const lip = hr?.top ?? c.top;
        return { right: W() - (c.left + c.width / 2 + 68), bottom: H() - Math.max(lip - 16, 150) };
      }
      if ((view === 'newgame' || view === 'creator') && card) {
        const stage = mm.querySelector('.cs-stage canvas.cc-canvas:not([hidden])');
        if (stage) {
          const s = stage.getBoundingClientRect();
          return { right: W() - s.right + 14, bottom: H() - s.bottom + 12 };
        }
      }
      if (view === 'roster') {
        const rt = mm.querySelector('.rt-head');
        if (rt) {
          const r = rt.getBoundingClientRect();
          return { right: W() - (r.left + r.width / 2 + 68), bottom: H() - r.top + 4 }; // centered on the TABLE, the whole span of it
        }
      }
      if (card) { // any other menu face: the card's shoulder, top-right
        const c = card.getBoundingClientRect();
        return { right: Math.max(20, W() - c.right - 24), bottom: H() - c.bottom + 40 };
      }
      return { ...(toolbarSpot() ?? { right: 16, bottom: 10 }) };
    };
    const applySpot = (anim = true) => {
      const s = spotFor();
      const old = wrap.getBoundingClientRect();
      const nRight = Math.max(4, Math.min(W() - 140, s.right));
      const nBottom = Math.max(4, Math.min(H() - 60, s.bottom));
      if (anim && !ptr) {
        const dx = (W() - nRight - old.width) - old.left;
        const dy = (H() - nBottom - old.height) - old.top;
        if (Math.abs(dx) > 70 || Math.abs(dy) > 70) { // a journey, not a jump — run it
          st.run = 0.85;
          st.face = dx < 0 ? 1 : 0;
        }
      }
      wrap.style.right = nRight + 'px';
      wrap.style.bottom = nBottom + 'px';
      lastApplied = wrap.style.right + '|' + wrap.style.bottom;
      if (st.run <= 0) st.face = (W() - nRight - 68) < W() / 2 ? 0 : 1; // the resting gaze: SE left, SW right
    };
    let lastApplied = '';
    ctx.on('mm:ctx', () => setTimeout(() => { if (settled) applySpot(); }, 80)); // after the view's own layout settles — post-settle only; pre-settle the per-frame track owns the epoch (no stale anim applies)
    ctx.listen(window, 'resize', () => { fit(); applySpot(false); });

    // ── the life loop — own rAF: the buddy breathes even while the sim pauses
    st = buddyState();
    hop = () => buddyHop(st);
    wave = () => buddyWave(st);
    applySpot(false); // the choreographed opening spot, before the first frame
    let raf = 0, last = performance.now();
    let frameN = 0;
    let settleFrames = 0; // consecutive identical-perch frames
    let settled = false; // the layout has held — the journey legs unfreeze
    const frame = (tms) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (tms - last) / 1000);
      last = tms;
      frameN++;
      if (wrap.style.visibility !== 'visible' && (document.querySelector('.mm-hero') || frameN > 90)) wrap.style.visibility = 'visible'; // the curtain lifts with the home face (or 1.5s failsafe) — never a misplaced Glia
      // THE CORE (user): the perch is DERIVED every frame until the layout
      // holds still — she tracks the boot card, the veil-lift, the font and
      // margin settles LIVE; no intermediate parks, no late nudges, no
      // snapshot-then-lurch. the transition (the journey) returns only once
      // she has landed; the drag owns the wrap meanwhile.
      if (!settled && !ptr) {
        const bootEl = document.getElementById('boot');
        const bootDone = !bootEl; // the REMOVAL, not the fade — `.gone` starts the veil, its 700ms tail (boot-chrome) may still reflow; the settle holds through it
        const before = wrap.style.right + '|' + wrap.style.bottom;
        applySpot(false);
        settleFrames = wrap.style.right + '|' + wrap.style.bottom === before ? settleFrames + 1 : 0;
        if (frameN > 600 || (settleFrames > 45 && bootDone)) { settled = true; wrap.classList.remove('settle'); }
      } else if (frameN % 120 === 0 && !ptr && wrap.style.right + '|' + wrap.style.bottom === lastApplied) {
        wrap.classList.add('settle'); applySpot(false); // the quiet reconcile — never fights the user's drag; lands INSTANT, a 2s-late 0.8s glide reads as the late-shift
        requestAnimationFrame(() => wrap.classList.remove('settle')); // the transition re-arms a frame later; the correction never animates
      }
      stepBuddy(st, dt, { talk: st.talking });
      if (st.run <= 0 && !ptr) st.face = wrap.getBoundingClientRect().left + 68 < window.innerWidth / 2 ? 0 : 1; // the perch rules the gaze
      drawBuddy(g, 136, 158, st);
      // the bubble queue — one line on stage ~3.4s, hop on arrival
      const t = now();
      if (shown && !shown.stream && t > shown.until) { shown = null; bubble.hidden = true; st.talking = false; }
      if (!shown && queue.length) {
        const nxt = queue.shift();
        shown = { text: nxt.text, until: t + 3.4 };
        bubble.innerHTML = bubbleEsc(nxt.text).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
        bubble.hidden = false;
        bubble.classList.remove('bud-pop');
        void bubble.offsetWidth; // retrigger the pop
        bubble.classList.add('bud-pop');
        st.talking = true;
        buddyHop(st);
        if (Math.random() < 0.3) buddyWave(st);
      }
      if (!bubble.hidden) { // the viewport law: whole bubble on-screen, 20px from every edge, above OR beside the creature
        const wr = wrap.getBoundingClientRect();
        const vw = window.innerWidth, vh = window.innerHeight;
        // r119 the horizontal solve — CENTERED on her (wrap mid = 68px) whenever
        // the room allows; the edges clamp, the law holds. the tail tracks her
        // crown via --tail; pinned inside the bubble when the clamp wins.
        const bw = bubble.offsetWidth;
        const a = wr.right - vw + 20; // the right-edge floor for the offset
        const b = wr.right - bw - 20; // the left-edge ceiling
        let off = 68 - bw / 2;
        if (a > off) off = a;
        if (b < off) off = b;
        const offPx = off + 'px';
        if (bubble.style.right !== offPx) bubble.style.right = offPx; // r119-cr N4: no dirty style while static
        const tailPx = `${Math.max(6, Math.min(bw - 25, 68 - off - 8.5))}px`;
        if (bubble.style.getPropertyValue('--tail') !== tailPx) bubble.style.setProperty('--tail', tailPx);
        // the vertical mode — above by default; below when the top would clip
        const h = bubble.offsetHeight;
        const aboveTop = wr.bottom - 82 - h;
        const belowBottom = wr.top + 162 + h;
        const below = !(aboveTop >= 14) && belowBottom <= vh - 14;
        const leftHalf = wr.left + 68 < vw / 2;
        bubble.classList.toggle('below', below);
        bubble.classList.toggle('bud-mir', below && leftHalf); /* the corner manners: below-RIGHT on the left half, mirrored on the right */
        if (!below) { bubble.style.bottom = '82px'; bubble.style.top = ''; bubble.style.left = ''; }
        else if (leftHalf) { bubble.style.top = '162px'; bubble.style.bottom = ''; bubble.style.left = '-6px'; bubble.style.right = 'auto'; bubble.style.setProperty('--tail-l', `${Math.max(6, Math.min(bw - 25, 74 - 8.5))}px`); } /* below-RIGHT of her; the mirrored tail tracks her crown too (r119-cr N1) */
        else { bubble.style.top = '162px'; bubble.style.bottom = ''; bubble.style.left = ''; }
      }
    };
    raf = requestAnimationFrame(frame);
    life.push(() => cancelAnimationFrame(raf));

    // the opening line (user): EVERY launch, the menu's first voice is the
    // introduction — the wave and the name. no once-ever flag; the boot chrome
    // dies, the card settles, she greets. menu boots only (?nomenu probes and
    // in-game restores stay silent).
    let lastIdle = performance.now() + 8000;
    const greetT = setTimeout(() => {
      if (typeof document === 'undefined' || (!document.getElementById('mainmenu') && !document.getElementById('boot'))) return;
      say('Hi! I\u2019m **Glia**, and this is **Brrrains**!', { force: true });
      wave();
    }, 900);
    life.push(() => clearTimeout(greetT));
    const idleProbe = setInterval(() => { // the long silence never returns
      if (!st.talking && st.wave === 0 && performance.now() - lastIdle > 24000) { buddyWave(st); lastIdle = performance.now(); }
    }, 4000);
    life.push(() => clearInterval(idleProbe));

    // ── drag vs click: >5px of travel drags (in-screen, until the next
    // choreographed spot), else chat toggles. Transparent pixels never
    // capture: the pointerdown alpha-tests and re-throws to what's beneath.
    const alphaAt = (e) => {
      try {
        const x = Math.round((e.offsetX * cv.width) / 136), y = Math.round((e.offsetY * cv.height) / 158);
        if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return 0;
        return cv.getContext('2d').getImageData(x, y, 1, 1).data[3];
      } catch { return 255; }
    };
    let ptr = null;
    ctx.listen(cv, 'pointerdown', (e) => {
      if (alphaAt(e) < 10) { // the void around the creature — pass the press through
        cv.style.pointerEvents = 'none';
        const el = document.elementFromPoint(e.clientX, e.clientY);
        cv.style.pointerEvents = '';
        el?.dispatchEvent(new PointerEvent('pointerdown', { clientX: e.clientX, clientY: e.clientY, bubbles: true, pointerId: 1, isPrimary: true, buttons: 1, pointerType: 'mouse' }));
        return;
      }
      ptr = { x: e.clientX, y: e.clientY, r: parseFloat(wrap.style.right) || 16, b: parseFloat(wrap.style.bottom) || 10, moved: false };
      cv.setPointerCapture?.(e.pointerId);
    });
    ctx.listen(cv, 'pointermove', (e) => {
      if (!ptr) return;
      if (!document.getElementById('mainmenu')) return; // in-game the perch is choreographed — no dragging, the dot points where she lives
      const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
      if (!ptr.moved && Math.hypot(dx, dy) < 5) return;
      if (!ptr.moved) wrap.classList.add('dragging'); // the transition yields to the hand
      ptr.moved = true;
      wrap.style.right = Math.min(window.innerWidth - 144, Math.max(4, ptr.r - dx)) + 'px';
      wrap.style.bottom = Math.min(window.innerHeight - 60, Math.max(4, ptr.b - dy)) + 'px'; // bottom-anchored: dy inverts
      const cx = window.innerWidth - parseFloat(wrap.style.right) - 68;
      st.face = cx < window.innerWidth / 2 ? 0 : 1; // the gaze follows the drag
    });
    const release = (e) => {
      if (!ptr) return;
      const moved = ptr.moved;
      ptr = null;
      wrap.classList.remove('dragging');
      if (moved) return; // the spot engines reassert on the next screen change
      buddyWave(st);
      const chat = K.get('chat');
      if (chat?.toggle) chat.toggle();
      else ctx.emit('mm:goto', { view: 'settings', sub: 'ai' }); // no chat plugin: the creds door
      hop();
    };
    ctx.listen(cv, 'pointerup', release);
    ctx.listen(cv, 'pointercancel', () => { ptr = null; });

    ctx.log('info', 'the buddy stands watch', 'assistant');
  },
  teardown() { // CR I1: the loops die with the plugin — no 60fps ghosts
    for (const f of life) { try { f(); } catch { /* gone */ } }
    life.length = 0;
    document.getElementById('buddy')?.remove();
  },
};
