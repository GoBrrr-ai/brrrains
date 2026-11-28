// src/plugins/input.js — keyboard/mouse: camera, selection, god-tools, and the
// human mind's controls. Publishes `input` service; nothing else touches the
// DOM events directly.

import { planFromGenes } from '../core/brainplan.js'; // r99: the ghost's gene-true plan (the cursor-attached creature)
import { brainsprite } from '../ui/brainsprite.js'; // the same sprite-path the world renders — the ghost IS the look
import { N_GENES } from '../core/genome.js'; // r102: the ghost-vector's length law (the r62 relic-guard)

const KEYS = {
  turnLeft: ['ArrowLeft', 'a', 'A'], turnRight: ['ArrowRight', 'd', 'D'],
  thrust: ['ArrowUp', 'w', 'W'], brake: ['ArrowDown', 's', 'S'],
  eat: ['e', 'E'], attack: ['f', 'F'], mate: ['m', 'M'],
  grab: ['g', 'G'], drop: ['x', 'X'], dig: ['c', 'C'],
  call: ['v', 'V'], sleep: ['b', 'B'],
};

export const inputPlugin = {
  id: 'input',
  version: '1.0.0',
  requires: ['time', 'world'],
  setup(ctx) {
    const time = ctx.deps.time;
    // r134: the headless-safe canvas — the wide manifest boots without a DOM
    // (tests/browser/manifest-full); the listeners and the tags no-op on null
    const canvas = typeof document !== 'undefined' ? document.getElementById('stage') : null;

    const cam = {
      x: 0, y: 0, zoom: 1, // (r116-cr3: the target vestige deleted — a zoom-easing never built)
      follow: null,          // creature id or null
      w: canvas?.clientWidth ?? 960, h: canvas?.clientHeight ?? 540,
    };
    // center on world
    const mouse = { x: 0, y: 0, down: false, dragging: false, tool: 'inspect', toolData: null, lx: 0, ly: 0 };
    // cr2 P1-3 (1)(2): the armed truth, ALWAYS visible — a chip by the readouts
    // and a crosshair stage. the r32 toast fades; the state must persist.
    let toolTag = null;
    const toolTagSync = () => {
      if (!globalThis.document) return; // headless tests
      const armed = mouse.tool && mouse.tool !== 'inspect' && mouse.tool !== 'pan';
      document.body.classList.toggle('tool-armed', !!armed);
      if (!armed) { toolTag?.remove(); toolTag = null; return; }
      if (!toolTag) { toolTag = document.createElement('div'); toolTag.id = 'tool-tag'; document.body.appendChild(toolTag); }
      const cmd = mouse.tool === 'custom' ? null : [...ctx.kernel.registry('commands').values()].find((c) => c.tool === mouse.tool);
      const what = mouse.tool === 'custom'
        ? `🧬 ${mouse.toolData?.name ?? 'created creature'}`
        : cmd ? `${cmd.icon ?? '🥚'} ${cmd.label}` : mouse.tool;
      toolTag.textContent = `${what} — click the map to place`;
    };
    // r99 the tool-cursor (user): the armed tool rides the pointer — the
    // registry's own icon as the ghost; inspect/pan = the plain arrow, NO
    // ghost (the explicit default). pointer-events none: the ghost never
    // eats the click. the gene-true sprite-ghost = the r100 crumb (the
    // entitySprite chain wants a live creature; the icon-layer ships now).
    let ghost = null;
    const ghostSync = () => {
      const armed = mouse.tool && mouse.tool !== 'inspect' && mouse.tool !== 'pan';
      if (!armed) { ghost?.remove(); ghost = null; return; }
      if (!ghost) { ghost = document.createElement('div'); ghost.id = 'cursor-ghost'; document.body.appendChild(ghost); }
      const cmd = mouse.tool === 'custom' ? null : [...ctx.kernel.registry('commands').values()].find((c) => c.tool === mouse.tool);
      const ghostVec = mouse.toolData?.genes;
      if (Array.isArray(ghostVec) && ghostVec.length === N_GENES) {
        // r100/102 the gene-true ghost: the vector the click WILL place —
        // the custom's saved genome or the arm's pre-roll (the seed-honest
        // ghost) — through the world's own sprite-path.
        ghost.textContent = '';
        try {
          const plan = planFromGenes([...ghostVec]);
          const cv = brainsprite.sprite(plan, brainsprite.viewOf(0), 0, 0, 0.5);
          cv.className = 'ghost-cv';
          const old = ghost.querySelector('canvas');
          if (old) old.replaceWith(cv); else ghost.appendChild(cv);
        } catch { ghost.textContent = '🧬'; }
      } else {
        ghost.textContent = cmd?.icon ?? '🥚';
      }
      ghost.dataset.tool = mouse.tool;
      ghost.title = mouse.tool === 'custom' ? `🧬 ${mouse.toolData?.name ?? 'created creature'}` : (cmd?.label ?? mouse.tool);
    };
    const keysDown = new Set();
    const human = { creature: null, turn: 0, thrust: 0, eat: false, attack: false, mate: false, grab: false, drop: false, dig: false, call: false, sleep: false };
    let possessRestore = null;

    /** Restore the wrapped mind and clear possession — the ONLY exit path (audit #6). */
    const releasePossess = () => {
      let restored = null;
      const heldId = possessRestore?.[0]?.id; // before the nulling — the follow guard needs it
      const prevFollow = possessRestore?.[3];
      if (possessRestore) {
        const [old, inst, oldMindId] = possessRestore;
        if (!old.dead) { old.mindInstance = inst; old.mindId = oldMindId; restored = old; }
        possessRestore = null;
      }
      human.creature = null;
      // hand the camera back: if the follow still points at the fish we held,
      // restore what the user watched before (a follow re-aimed DURING
      // possession is the user's newest intent and survives)
      if (heldId && cam.follow === heldId) cam.follow = prevFollow ?? null;
      if (restored) { // brain-flag/worker re-sync after the swap-back (r5)
        ctx.emit('fa:brain', { creature: restored });
      }
      ctx.emit('ui:possess', { creature: null });
    };

    const api = {
      cam,
      mouse,
      human,
      get selected() { return sel; },
      select(c) { sel = c; ctx.emit('ui:selection', { creature: c }); },
      /** Possess = wrap the creature's mind: yours while selected, theirs otherwise. */
      possess(c) {
        releasePossess();
        if (!c || c.dead) return;
        const orig = c.mindInstance;
        const origMindId = c.mindId;
        const humanDef = ctx.kernel.registry('minds').get('human');
        const humanInst = humanDef?.create?.(c);
        if (humanInst && orig) {
          c.mindInstance = { ...orig, decide: (obs, me) => (human.creature === me && humanInst.decide ? humanInst.decide(obs, me) : orig.decide?.(obs, me)) };
        } else if (humanInst) {
          c.mindInstance = humanInst;
        }
        possessRestore = [c, orig, origMindId, cam.follow]; // 4th: the follow we displaced — restored on release
        human.creature = c;
        cam.follow = c.id; // drive what you see (r14): else the fish wanders offscreen while you hold W
        cam.zoom = Math.max(cam.zoom, 1.8);
        c.mindId = 'human+';
        ctx.emit('fa:brain', { creature: c });
        ctx.emit('ui:possess', { creature: c });
      },
      tool: (t, data = null) => {
        mouse.tool = t; mouse.toolData = data; ctx.emit('ui:tool', { tool: t });
        toolTagSync();
        ghostSync();
        // the arm must be AUDIBLE (r32): a silent placement mode reads as a
        // broken click. mirror the possess toast — name the tool, say where.
        if (t && t !== 'inspect' && t !== 'pan') {
          const cmd = [...ctx.kernel.registry('commands').values()].find((c) => c.tool === t);
          if (cmd) ctx.emit('ui:toast', { message: `${cmd.icon ?? '🥚'} ${cmd.label} — click the map to place` });
        }
      },
      screenToWorld(px, py) {
        return { x: (px - cam.w / 2) / cam.zoom + cam.x, y: (py - cam.h / 2) / cam.zoom + cam.y };
      },
      worldToScreen(x, y) {
        return { x: (x - cam.x) * cam.zoom + cam.w / 2, y: (y - cam.y) * cam.zoom + cam.h / 2 };
      },
    };
    let sel = null;
    ctx.provide(api);
    const world = ctx.deps.world;
    // the active eye's ground-plane mapper — the iso renderer overrides these
    // when ?iso=1 (it provides screenToWorld/worldToScreen/pick); 2D math here
    // is the timeless default. the wheel-zoom anchor and the click-pick route
    // through the SAME mapper, so every pointer gesture speaks one projection.
    const isoEye = () => {
      const s = ctx.kernel.get('render-iso');
      const r = s?.active ? s : null;
      return r;
    };
    const w2s = (px, py) => {
      const iso = isoEye();
      if (iso) return iso.screenToWorld(px, py);
      return { x: (px - cam.w / 2) / cam.zoom + cam.x, y: (py - cam.h / 2) / cam.zoom + cam.y };
    };
    cam.x = world.width / 2; cam.y = world.height / 2;
    // -- pinch-zoom (r124, the CR3 deferral lands): two pointers on the stage —
    // the distance ratio drives zoom, the midpoint anchors it (the wheel's law:
    // the world point under the fingers stays). While the pinch lives the pan
    // branch yields; on release the survivor keeps panning from its own corner.
    // Incremental: each move's ratio rides the previous frame's spread.
    const pts = new Map(); // pointerId -> {x,y}, stage-space
    const pinch = { active: false, dist: 0 };
    const pinchApply = () => {
      const [a, b] = [...pts.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      if (pinch.dist) {
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const before = w2s(mx, my);
        cam.zoom = Math.min(6, Math.max(0.12, cam.zoom * (dist / pinch.dist)));
        const after = w2s(mx, my);
        if (!cam.follow) { cam.x += before.x - after.x; cam.y += before.y - after.y; }
        mouse.dragging = true; // a pinch is a gesture, not a click: no pick on release
      }
      pinch.dist = dist;
    };
    // -- pointer ---------------------------------------------------------------
    ctx.listen(canvas, 'pointerdown', (e) => {
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic probes carry no active pointer */ }
      pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pts.size === 2) { pinch.active = true; pinch.dist = 0; } // the first move calibrates
      mouse.down = true; mouse.dragging = false;
      mouse.lx = e.offsetX; mouse.ly = e.offsetY;
    });
    // the ghost's xy on the window-level: the arm happens over the toolbar
    // (outside the canvas) — the first map-approach places it, no stale-pop.
    ctx.listen(globalThis, 'pointermove', (e) => {
      if (ghost) { ghost.style.left = `${e.clientX + 14}px`; ghost.style.top = `${e.clientY + 18}px`; }
    });
    ctx.listen(canvas, 'pointermove', (e) => {
      mouse.x = e.offsetX; mouse.y = e.offsetY;
      if (ghost) { ghost.style.left = `${e.clientX + 14}px`; ghost.style.top = `${e.clientY + 18}px`; }
      if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pinch.active && pts.size >= 2) { pinchApply(); return; } // the pinch consumes both fingers
      if (!mouse.down) return;
      const dx = e.offsetX - mouse.lx, dy = e.offsetY - mouse.ly;
      if (Math.abs(dx) + Math.abs(dy) > 2) mouse.dragging = true;
      if (mouse.tool === 'pan' || mouse.dragging) {
        cam.follow = null;
        const dx = e.offsetX - mouse.lx, dy = e.offsetY - mouse.ly;
        const iso = isoEye();
        if (iso?.panScreen) iso.panScreen(dx, dy); // the eye owns its inverse
        else { cam.x -= dx / cam.zoom; cam.y -= dy / cam.zoom; }
        mouse.lx = e.offsetX; mouse.ly = e.offsetY;
      }
    });
    const endPointer = (e) => {
      pts.delete(e.pointerId);
      if (pinch.active && pts.size < 2) {
        pinch.active = false;
        const p = [...pts.values()][0];
        if (p) { mouse.lx = p.x; mouse.ly = p.y; } // the survivor pans from its own last corner, no jump
      }
      mouse.down = pts.size > 0; // a finger remains mid-pinch: keep the press alive
    };
    ctx.listen(canvas, 'pointerup', (e) => {
      endPointer(e);
      if (mouse.dragging) return; // it was a pan (or a pinch)
      const iso = isoEye();
      if (mouse.tool === 'inspect') {
        // the pick belongs to the eye that draws the bodies — iso picks in
        // SCREEN space against the projected silhouette (the axis-aligned
        // world-radius box missed rotated bodies entirely)
        const hit = iso ? iso.pick(e.offsetX, e.offsetY) : nearestCreature(api.screenToWorld(e.offsetX, e.offsetY).x, api.screenToWorld(e.offsetX, e.offsetY).y, 24 / cam.zoom);
        api.select(hit);
      } else {
        const w = w2s(e.offsetX, e.offsetY);
        ctx.emit('ui:toolUse', { tool: mouse.tool, x: wrapA(w.x, world.width), y: wrapA(w.y, world.height) });
      }
    });
    ctx.listen(canvas, 'pointercancel', endPointer); // lifted off-window, pen polarity, the browser's own gesture — same exit
    ctx.listen(canvas, 'wheel', (e) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0012);
      const before = w2s(e.offsetX, e.offsetY);
      cam.zoom = Math.min(6, Math.max(0.12, cam.zoom * factor));
      const after = w2s(e.offsetX, e.offsetY);
      if (!cam.follow) { cam.x += before.x - after.x; cam.y += before.y - after.y; }
    }, { passive: false });

    const nearestCreature = (x, y, r) => {
      let best = null, bd = r * r;
      for (const c of world.all('creature')) {
        const d = (c.x - x) ** 2 + (c.y - y) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      return best;
    };
    const wrapA = (v, m) => ((v % m) + m) % m;

    // -- keyboard --------------------------------------------------------------
    ctx.listen(globalThis, 'keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      keysDown.add(e.key);
      if (e.key === ' ') { e.preventDefault(); ctx.emit('ui:togglePause', {}); }
      if (e.key >= '1' && e.key <= '5') ctx.emit('ui:speed:'+(+e.key-1), {});
      if (e.key === 'Escape' && !document.getElementById('overlay') && !document.getElementById('doom-ask') && !document.querySelector('.tb-pop-wrap.open, .hud-pop-wrap.open')) {
        api.select(null); releasePossess();
        if (mouse.tool && mouse.tool !== 'inspect') api.tool('inspect'); // cr2 P1-3 (3): bare esc disarms — the way home from a lost arm
      } // full release: mind restored, not half-possessed (audit #6); modal then menus eat it — topmost layer first (r28/r29)
    });
    ctx.listen(globalThis, 'keyup', (e) => keysDown.delete(e.key));
    ctx.listen(globalThis, 'blur', () => keysDown.clear());

    // refresh human state + camera follow each frame (before render)
    ctx.every('frame', () => {
      const any = (arr) => arr.some((k) => keysDown.has(k));
      human.turn = (any(KEYS.turnRight) ? 1 : 0) - (any(KEYS.turnLeft) ? 1 : 0);
      human.thrust = (any(KEYS.thrust) ? 1 : 0) - (any(KEYS.brake) ? 0.6 : 0);
      human.eat = any(KEYS.eat); human.attack = any(KEYS.attack); human.mate = any(KEYS.mate);
      human.grab = any(KEYS.grab); human.drop = any(KEYS.drop); human.dig = any(KEYS.dig);
      human.call = any(KEYS.call); human.sleep = any(KEYS.sleep);

      if (cam.follow) {
        const c = [...world.all('creature')].find((k) => k.id === cam.follow);
        if (c) {
          // lift-aware framing (r31): the body renders lift*z ABOVE the ground
          // point — on peaks at high zoom it slid to/past the top edge. bias
          // the aim along the pure-vertical world diagonal (x-y neutral):
          // half the lift, zoom-free; the renderer publishes the one quantizer.
          const lift = ctx.kernel.get('render-iso')?.liftAt?.(c.x, c.y) ?? 0;
          const d = lift / 2.7; // /2K: pure screen-vertical, sx-neutral
          cam.x += (c.x - d - cam.x) * 0.12;
          cam.y += (c.y - d - cam.y) * 0.12;
        }
      }
      cam.w = canvas.clientWidth; cam.h = canvas.clientHeight;
    });

    ctx.log('info', 'input ready — drag pan, wheel zoom, click select', 'input');
  },
};
