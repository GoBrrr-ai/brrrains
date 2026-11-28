// src/plugins/ui.js — chrome: HUD, toolbar, tabbed side panel, fullscreen
// overlay. Renders whatever other plugins registered (panelTabs, commands,
// settings) — it owns no sim features itself. The plugin manager lives under
// Settings › system, next to the ledger: machinery inspecting machinery.

import { championScore } from '../core/fitness.js'; // the 👱 ruler — stated once (audit)
import { TIME_SPEEDS } from './time.js';
import { dial } from '../ui/atoms.js'; // r116 the atom dedup
import { lerp } from '../core/util.js'; // CR M4
import { SANCTUARY_URL } from '../core/links.js'; // the universal href (cr2 P2-11)

// plugin-scope disposables — teardown runs OUTSIDE setup's closure (r10h: the
// old const hudTimer lived in setup and teardown's clearInterval threw
// ReferenceError, leaking the 500ms sync interval and the ResizeObserver)
let hudTimer = null, rightSyncTimer = null, hudRO = null;


export const uiPlugin = {
  id: 'ui',
  version: '2.0.0',
  requires: ['input', 'time'],
  setup(ctx) {
    const input = ctx.deps.input;
    const time = ctx.deps.time;
    const kernel = ctx.kernel;

    const hud = document.getElementById('hud');
    const toolbar = document.getElementById('toolbar');
    const tabsEl = document.getElementById('tabs');
    const panelEl = document.getElementById('panel');

    // -- tabs -------------------------------------------------------------------
    const panes = new Map(); // id -> {el, tab, btn}
    let activeTab = 'inspector';
    let settingsSub = 'world';
    const scrollMem = {}; // per-subtab scroll memory (r30)

    function addTab(tab) {
      const btn = document.createElement('button');
      btn.className = 'tab-btn'; btn.dataset.tab = tab.id;
      btn.innerHTML = `${tab.icon ? tab.icon + '&nbsp;' : ''}<span>${tab.title}</span>`;
      btn.onclick = () => {
        // r63: the empty inspector read as a broken toggle — the panel slid
        // away without a word. the click teaches the pick (the r61 medicine).
        if (tab.id === 'inspector' && !input.selected)
          ctx.emit('ui:toast', { message: '🔍 inspect — click a creature with the 👆 look tool; the panel awaits your pick' });
        activate(tab.id);
      };
      tabsEl.appendChild(btn);
      const el = document.createElement('div');
      el.className = 'pane'; el.dataset.pane = tab.id;
      el.style.display = 'none';
      panelEl.appendChild(el);
      panes.set(tab.id, { el, tab, btn });
      if (tab.mount) tab.mount(el, api);
      return el;
    }
    function activate(id) {
      const prev = activeTab;
      activeTab = id;
      for (const [tid, { el, btn }] of panes) {
        el.style.display = tid === id ? '' : 'none';
        btn.classList.toggle('active', tid === id);
      }
      if (id === 'settings') renderSettings();
      if (prev !== id) ctx.emit('ui:pane', { id }); // r119: the assistant's screen-sense — glia narrates the panel flip
      syncPanel();
    }

    // -- toast: one pill of feedback for game-side actions (audit #9) ------------
    const toastEl = document.createElement('div');
    toastEl.id = 'game-toast';
    document.body.appendChild(toastEl);
    let toastT;
    const toast = (message) => {
      toastEl.textContent = message;
      toastEl.classList.add('show');
      clearTimeout(toastT);
      toastT = setTimeout(() => toastEl.classList.remove('show'), 2400);
    };
    ctx.on('ui:toast', (e) => toast(String(e.message ?? e)));

    // -- fullscreen overlay (#11/#13): one modal, rgba backdrop, esc/X/backdrop --
    let ov = null; // {root, frames[], onClose}
    function overlay({ title, mount, onClose }) {
      closeOverlay();
      const root = document.createElement('div');
      root.id = 'overlay';
      root.innerHTML = `<div class="ov-card"><div class="ov-head"><b></b><button class="ov-close" data-tip="close (esc)">✕</button></div><div class="ov-body"></div></div>`;
      root.querySelector('.ov-head b').textContent = title;
      document.body.appendChild(root);
      ov = { root, frames: [], onClose };
      const body = root.querySelector('.ov-body');
      const ovApi = {
        close: closeOverlay,
        onFrame: (fn) => ov?.frames.push(fn),
        /** Backing store = displayed px × dpr — labels stay ≥11px effective. */
        dprFit(cv, w, h) {
          const d = Math.min(2, globalThis.devicePixelRatio || 1);
          cv.style.width = `${w}px`; cv.style.height = `${h}px`;
          cv.width = Math.round(w * d); cv.height = Math.round(h * d);
          return cv;
        },
      };
      root.querySelector('.ov-close').onclick = closeOverlay;
      root.onpointerdown = (e) => { if (e.target === root) closeOverlay(); };
      if (mount) mount(body, ovApi);
      return ovApi;
    }
    function closeOverlay() {
      if (!ov) return;
      const o = ov; ov = null;
      o.onClose?.();
      o.root.remove();
    }
    // the esc stack (r29): overlay -> doom card -> chrome menus -> (input.js)
    // selection. one press, one layer — the r28 lesson generalized. the stop is
    // the law's teeth: later listeners (mainmenu r37) re-query the dom and
    // would see the just-closed layer as absent — one press folded TWO layers
    // (rooster #7). the doom card joined as a first-class layer: ESC on it is
    // "no, resume" via the card's own no — never pause+menu over an armed,
    // paused world (cr2 P1-4).
    ctx.listen(globalThis, 'keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (ov) { closeOverlay(); e.stopImmediatePropagation(); return; }
      const doom = document.getElementById('doom-ask');
      if (doom) { doom.querySelector('[data-a=no]')?.click(); e.stopImmediatePropagation(); return; }
      const menus = document.querySelectorAll('.tb-pop-wrap.open, .hud-pop-wrap.open');
      if (menus.length) {
        menus.forEach((w) => { w.classList.remove('open'); w._float?.remove?.(); });
        closeMore();
        e.stopImmediatePropagation();
      }
    });

    const refresh = () => { if (activeTab === 'settings') renderSettings(); };
    const api = { activate, refresh, toast, overlay, mountSettings: (el, { sub } = {}) => { if (sub) { settingsSub = sub; } renderSettingsInto(el); } };
    ctx.provide(api);

    // rebuild tabs when plugins register/unregister them
    const rebuild = () => {
      for (const t of kernel.registry('panelTabs').values()) if (!panes.has(t.id)) addTab(t);
      // canonical order — chrome tabs last, plugins first.
      // r35: llm/jev moved UNDER settings › minds (the user's chrome diet);
      // their panes still exist and mount there.
      // r39: settings RETIRES from the top bar — the dials live in the main
      // menu now (fullscreen, pause-safe; the 🧩 chip still opens system).
      for (const id of ['inspector', 'evolution', 'logs']) {
        const p = panes.get(id);
        if (p) tabsEl.appendChild(p.btn);
      }
      // r35: llm/jev live under settings › minds — their top buttons retire
      for (const id of ['llm', 'jev', 'settings']) {
        const p = panes.get(id);
        if (p) p.btn.style.display = 'none';
      }
      activate(panes.has(activeTab) ? activeTab : 'inspector');
    };
    ctx.on('registry:panelTabs', rebuild);
    ctx.on('registry:panelTabs:removed', ({ id }) => {
      const p = panes.get(id);
      if (p) { p.el.remove(); p.btn.remove(); panes.delete(id); }
    });

    // ui's own tabs — everything else is a plugin pane. #15: plugins live
    // under Settings › system; r35: the ledger lives under Logs, llm/jev
    // panes mount under Settings › minds.
    addTab({ id: 'settings', title: 'Settings', icon: '⚙︎', mount() {} });
    addTab({
      id: 'logs', title: 'Logs', icon: '📜', mount(el) {
        el.innerHTML = `<h3>📜 Logs</h3>`;
        const mile = document.createElement('div');
        mile.className = 'milestones';
        el.appendChild(mile);
        const log = document.createElement('div');
        el.appendChild(log);
        const redraw = () => {
          mile.innerHTML = '';
          const ms = kernel.get('milestones');
          if (ms) ms.render(mile);
          renderLogInto(log);
        };
        // deferred: mount runs mid-setup, the log formatters below aren't
        // live yet (the safeJson TDZ that killed the whole chrome once)
        setTimeout(redraw, 0);
        el._logsRefresh = () => { if (el.isConnected) { mile.innerHTML = ''; kernel.get('milestones')?.render?.(mile); renderLogInto(log); } };
      },
    });
    rebuild();

    // -- HUD --------------------------------------------------------------------
    // -- top-right: the r8i data strip — layers x-ray + plugin count ----------
    const hudRight = document.createElement('div');
    hudRight.id = 'hud-right';
    const lr = document.createElement('div');
    lr.className = 'hud-pop-wrap';
    const lrBtn = document.createElement('button');
    lrBtn.className = 'chip link'; lrBtn.id = 'hud-layers-btn'; lrBtn.type = 'button';
    const syncLayersBtn = () => {
      const n = kernel.get('render')?.layers?.().length ?? 0;
      lrBtn.innerHTML = `🗺 layers${n ? ` ·<b>${n}</b>` : ''}`;
    };
    lrBtn.onclick = () => lr.classList.toggle('open');
    const lrMenu = document.createElement('div');
    lrMenu.className = 'hud-pop';
    for (const [id, label] of Object.entries(kernel.get('render')?.layerLabels?.() ?? {})) {
      const row = document.createElement('label');
      row.className = 'hud-pop-row';
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.dataset.layer = id;
      cb.checked = kernel.get('render')?.layers?.().includes(id) ?? false;
      cb.onchange = () => { kernel.get('render')?.toggleLayer?.(id); syncLayersBtn(); };
      row.append(cb, document.createTextNode(' ' + label));
      lrMenu.append(row);
    }
    const lrNote = document.createElement('div');
    lrNote.className = 'hud-pop-note';
    lrNote.textContent = 'filters draw over a dimmed map — uncheck for the plain world';
    lrMenu.append(lrNote);
    lr.append(lrBtn, lrMenu);
    // r39: the 🧩 plugin chip retired from the hud — the registry lives in
    // the main menu now (🧩 plugins & system); the pane survives for
    // activate('settings') callers and the menu's preset.
    hudRight.append(lr);
    document.body.appendChild(hudRight);
    const placeRight = () => {
      const w = document.getElementById('tabs')?.offsetWidth ?? 0;
      hudRight.style.right = `${16 + w + 12}px`;
    };
    hudRO = new ResizeObserver(placeRight);
    hudRO.observe(document.getElementById('tabs'));
    placeRight();
    const rightSync = () => { syncLayersBtn(); if (activeTab === 'logs') panes.get('logs')?.el?._logsRefresh?.(); };
    rightSyncTimer = setInterval(rightSync, 500);
    rightSync();

    hud.innerHTML = `
      <div class="hud-title">🧠 <img src="src/img/brrrains_typo_transparent_white.png" alt="brrrains" style="height:13px;vertical-align:-2px"></div>
      <div class="hud-chips">
        <span class="chip" id="chip-pop">🐾 0</span>
        <span class="chip" id="chip-species" data-tip="living species / ever existed">🧬 0</span>
        <span class="chip" id="chip-food" data-tip="plants in the world">🌿 0</span>
        <span class="chip" id="chip-day">☀</span>
        <span class="chip" id="chip-fps">60 fps</span>
        <a class="chip link" href="${SANCTUARY_URL}" target="_blank" aria-label="sanctuary — rankings, creature pages, accounts" data-tip="sanctuary — rankings, creature pages, accounts">🏛</a>
      </div>`;
    const chip = (id) => hud.querySelector('#chip-' + id);
    // the on-canvas layer legend (r11): what the colors mean, glanceable
    // while playing — the checkbox popover is the control, this is the key.
    // pointer-none, sits above the minimap, rebuilds only on toggle.
    const legend = document.createElement('div');
    legend.id = 'layer-legend';
    legend.style.display = 'none';
    document.body.appendChild(legend);
    let legendKey = null;
    ctx.every('frame', () => {
      const world = kernel.get('world');
      if (!world) return;
      chip('pop').textContent = `🐾 ${world.count('creature')}`;
      const eco = kernel.get('ecology');
      chip('species').textContent = `🧬 ${eco ? `${eco.living().length}/${eco.species.length}` : 0}`;
      // r35: 🌿 plants read 0 forever — the world grows TREES (flora v3.1
      // has no plant kind); the chip counts the orchard, fruit included
      let fruitN = 0;
      for (const it of world.all('item')) if (it.type === 'fruit') fruitN++;
      chip('food').textContent = `🌳 ${world.count('tree')}·${fruitN}fruited`;
      chip('food').dataset.tip = 'trees · fruit on the ground';
      const d = time.daylight;
      const phase = d > 0.66 ? '☀' : d > 0.33 ? '◐' : '☾'; // plain glyphs — no emoji variation-selector fallbacks
      chip('day').textContent = `${phase} day ${time.day} · ${String(Math.round(d * 100)).padStart(2, '0')}%`;
      chip('day').dataset.tip = `day ${time.day}, ${Math.round(d * 100)}% daylight`;
      chip('fps').textContent = time.running ? `${Math.round(time.fps)} fps` : '⏸ paused';
      // the legend: rebuild on layer-set change only (string compare ~free)
      const R = kernel.get('render');
      const act = R?.layers?.() ?? [];
      const key = act.join(',');
      if (key !== legendKey) {
        legendKey = key;
        const sw = R?.layerSwatches?.() ?? {};
        const lb = R?.layerLabels?.() ?? {};
        legend.innerHTML = act.map((id) => `${sw[id] ? `<i style="background:${sw[id]}"></i>` : ''}<span>${lb[id] ?? id}</span>`).join('');
        legend.style.display = act.length ? 'flex' : 'none';
        const w0 = kernel.get('world');
        if (w0) {
          const mh = Math.round(180 * w0.height / w0.width);
          const lift = kernel.get('render-iso')?.active ? 78 : 14;
          legend.style.bottom = `${lift + mh + 16}px`;
        }
      }
    });

    // -- camera: one animator for fit (#19) and minimap drag-zoom (#20) ----------
    let camAnim = null;
    function animateCam(to, ms = 300) {
      input.cam.follow = null;
      camAnim = { t0: performance.now(), ms, from: { x: input.cam.x, y: input.cam.y, zoom: input.cam.zoom }, to };
    }
    const fitWorld = () => {
      const w = kernel.get('world');
      if (!w) return;
      animateCam({
        x: w.width / 2, y: w.height / 2,
        zoom: Math.min(input.cam.w / w.width, input.cam.h / w.height) * 0.92,
      });
    };
    for (const ev of ['wheel', 'pointerdown']) {
      ctx.listen(document.getElementById('stage'), ev, () => { camAnim = null; }, { passive: true });
    }

    // -- #12 champion reselect: crown passes on death of the selected ------------
    let crownT = null;
    const fitness = championScore; // the 👱 champion ruler — core/fitness.js (was hand-mirrored, audit)
    // r35 GAME OVER: no valves, no magic — the last death shows the screen
    ctx.on('eco:wiped', ({ since }) => {
      if (time.running) time.toggle(); // a silent world shouldn't tick
      const eco2 = kernel.get('ecology');
      const stats2 = kernel.get('stats')?.summary?.() ?? {};
      overlay({
        title: '☠ the world fell silent',
        mount(body) {
          body.innerHTML = `
            <div class="gameover">
              <p>Every creature is gone. ${since ? `The last one died at tick ${since}.` : ''}</p>
              <div class="go-stats">
                <span>day ${time.day}</span><span>tick ${time.tick}</span>
                <span>species ${eco2?.species?.length ?? 0} ever</span>
                <span>births ${stats2.births ?? '–'}</span><span>deaths ${stats2.deaths ?? '–'}</span>
              </div>
              <p class="muted">Immigration valves are off — extinction is final, evolution earned.</p>
              <div class="go-actions">
                <button class="mini" data-a="load">↺ load last save</button>
                <button class="mini" data-a="new" style="border-color:var(--accent);color:var(--accent)">⟲ new world</button>
                <button class="mini" data-a="close">wander the empty world</button>
              </div>
            </div>`;
          const unwind = () => kernel.get('cataclysm')?.restoreFinale?.(); // cr2 P3: give the devoured chrome back — the finale's transforms/cam/fin-state unwrap
          body.querySelector('[data-a=close]').onclick = () => { unwind(); closeOverlay(); };
          body.querySelector('[data-a=load]').onclick = () => {
            unwind();
            const ok = kernel.get('persistence')?.restoreNow?.();
            closeOverlay();
            if (ok) kernel.get('time')?.resume?.(); // mirror mainmenu.loadRun — a restored world is a LIVING world (error-paths IMP1)
            else toast('↺ no save found — reseed from the ⟲ button');
          };
          body.querySelector('[data-a=new]').onclick = () => { closeOverlay(); kernel.get('persistence')?.reset?.(); };
        },
      });
    });

    ctx.on('fa:death', ({ creature: dead }) => {
      const sel = input.selected;
      if (!sel || (dead !== sel && dead.id !== sel.id)) return;
      clearTimeout(crownT);
      crownT = setTimeout(() => { // debounced: meteor kills many; crown once
        if (input.selected && !input.selected.dead) return;
        let best = null;
        for (const c of kernel.get('world')?.all('creature') ?? []) {
          if (!best || fitness(c) > fitness(best)) best = c;
        }
        if (best) {
          input.select(best);
          input.cam.follow = best.id;
          toast(`👑 crown passes to ${best.name ?? best.species?.name ?? best.id}`);
        }
      }, 1000);
    });

    // -- #14 panel autohide: inspector + no selection → slide out -----------------
    function syncPanel() {
      document.body.classList.toggle('panel-away', activeTab === 'inspector' && !input.selected);
    }
    ctx.on('ui:selection', syncPanel);

    // -- toolbar: semantic groups, never split across rows (#16) ------------------
    //    [⏸ speeds ⤢] | [look·seed·herbivore·predator] | [meteor·plague·blooming·energize·drone] | [smite·champion] | [⋯] | [plugins]
    // r8i chrome: look stays bare; everything else files under menus.
    // spawn = creators, world = mass effects, nav = creature finding, game = state.
    const GROUPS = {
      life: ['tool.inspect'],
      spawn: ['tool.food', 'tool.herb', 'tool.pred', 'tool.instinct', 'tool.llm', 'tool.jev'],
      world: ['tool.meteor', 'tool.nuke', 'tool.hole', 'act.plague', 'act.plants', 'act.energize', 'tool.bolt'],
      nav: ['act.follow-best', 'act.visit-random'],
      game: ['act.share', 'act.reset'],
    };
    let morePop = null;
    const closeMore = () => { morePop?.remove(); morePop = null; };
    ctx.listen(globalThis, 'pointerdown', (e) => {
      if (morePop && !morePop.parentElement.contains(e.target)) closeMore();
      for (const w of document.querySelectorAll('.tb-pop-wrap.open')) {
        const pop = w._float;
        if (!w.contains(e.target) && !(pop && pop.contains(e.target))) {
          w.classList.remove('open');
          pop?.remove();
        }
      }
      document.querySelectorAll('.hud-pop-wrap.open').forEach((w) => {
        if (!w.contains(e.target)) w.classList.remove('open');
      });
    }, true);

    const toolBtns = [];
    const escapeHtml = (s) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])); // hoisted — the toolbar's boot-time render escapes too (CR)
    const renderToolbar = () => {
      document.querySelectorAll('.tb-menu.tb-float').forEach((n) => n.remove());
      toolBtns.length = 0;
      closeMore();
      toolbar.innerHTML = '';
      const group = () => { const d = document.createElement('div'); d.className = 'tb-group'; toolbar.appendChild(d); return d; };

      // ── run & view: pause · stepped slider · fit ──────────────────────────
      const g1 = group();
      const pause = mkBtn(g1, time.running ? '⏸' : '▶', () => { time.toggle(); pause.textContent = time.running ? '⏸' : '▶'; }, 'pause (space)');
      pause.id = 'btn-pause';
      const SPEEDS = TIME_SPEEDS; // one ladder (r8m) — time.js owns it
      const sWrap = document.createElement('div');
      sWrap.className = 'tb-slider-wrap';
      const slider = document.createElement('input');
      slider.type = 'range'; slider.min = 0; slider.max = SPEEDS.length - 1; slider.step = 1;
      slider.className = 'tb-range'; slider.title = 'simulation speed — hotkeys 1..5';
      slider.setAttribute('aria-label', 'simulation speed');
      const sReadout = document.createElement('span');
      sReadout.className = 'tb-range-val';
      const syncSlider = () => {
        const idx = Math.max(0, SPEEDS.indexOf(time.speed));
        slider.value = idx;
        const pct = Math.round((idx / (SPEEDS.length - 1)) * 100);
        slider.style.background = `linear-gradient(to right, rgba(123,216,143,0.85) ${pct}%, rgba(219,231,238,0.16) ${pct}%)`;
        sReadout.textContent = `${time.speed}×`;
      };
      slider.oninput = () => time.setSpeed(SPEEDS[+slider.value]);
      sWrap.append(slider, sReadout);
      g1.append(sWrap);
      ctx.on('time:speed', syncSlider);
      ctx.on('time:paused', syncSlider);
      syncSlider();
      mkBtn(g1, '⤢', fitWorld, 'fit world to view');

      const cmds = [...kernel.registry('commands').values()];
      const byId = new Map(cmds.map((c) => [c.id, c]));
      const mkCmd = (c, parent) => {
        const b = mkBtn(parent, `${c.icon ?? ''}&nbsp;<span>${c.label}</span>`, () => {
          if (c.tool) {
            input.tool(c.tool);
            toolbar.querySelectorAll('.tb-btn.active').forEach((x) => x.classList.remove('active'));
            b.classList.add('active');
          } else {
            closeMore();
          }
          c.run?.({ input, kernel, time });
        }, c.tip ?? c.label);
        if (c.tool) { b.dataset.tool = c.tool; toolBtns.push(b); }
        if (c.tool === 'inspect') b.classList.add('active');
        return b;
      };

      // ── look, bare — the primary verb stays one click away ────────────────
      const gl = group();
      for (const id of GROUPS.life ?? []) { const c = byId.get(id); if (c) mkCmd(c, gl); }

      // ── filed groups: hover/click popovers (r8j) ──────────────────────────
      const MENUS = [
        { key: 'spawn', label: 'spawn', icon: '🥚', hover: true },
        { key: 'world', label: 'world', icon: '🌍', hover: true },
        { key: 'game', label: 'game', icon: '💾', hover: true }, // r8j: uniform hover; click still toggles
      ];
      // r8j fix: popovers live on <body>, fixed-positioned from the anchor —
      // the toolbar is an overflow-x scroller and CLIPS absolute children
      // (the cross-axis follows); no menu survives inside it.
      const mkPop = (parent, meta, items) => {
        const wrap = document.createElement('div');
        wrap.className = 'tb-pop-wrap';
        wrap._float = document.createElement('div');
        wrap._float.className = 'tb-menu tb-float';
        wrap._float.setAttribute('role', 'menu');
        wrap._float.setAttribute('aria-label', meta.label);
        const pop = wrap._float;
        let closeT = null;
        const place = () => {
          const r = wrap.getBoundingClientRect();
          const w = 230;
          pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`;
          pop.style.top = `${Math.max(8, r.top - 8)}px`;
          pop.style.transform = 'translateY(-100%)';
        };
        const isOpen = () => wrap.classList.contains('open') && pop.isConnected;
        const open = () => {
          clearTimeout(closeT);
          // menus are exclusive: opening one shuts the others — two floating
          // panels tangled over the toolbar read as a rendering bug
          document.querySelectorAll('.tb-pop-wrap.open').forEach((w2) => {
            if (w2 !== wrap) { w2.classList.remove('open'); w2._float?.remove?.(); }
          });
          if (!pop.isConnected) document.body.appendChild(pop);
          // cr2 P1-3 (4): the armed truth re-applies on EVERY open — the rows'
          // .active dies with the detached float, and a stale highlight is the
          // same lie as none. custom rows re-arm on the record name.
          pop.querySelectorAll('.tb-menu-row[data-tool]').forEach((r) => r.classList.toggle('active', r.dataset.tool === input.mouse?.tool && (r.dataset.tool !== 'custom' || input.mouse?.toolData?.name === r.querySelector('span')?.textContent?.trim())));
          place();
          wrap.classList.add('open');
        };
        const shut = () => { closeT = setTimeout(() => { wrap.classList.remove('open'); pop.remove(); }, 160); };
        const b = mkBtn(wrap, `${meta.icon}&nbsp;<small>${meta.label}</small>&nbsp;<span class="tb-caret">▴</span>`, () => (isOpen() ? shutNow() : open()), `${meta.label} — ${items.length} tools${meta.hover ? ' (hover)' : ''}`);
        const shutNow = () => { clearTimeout(closeT); wrap.classList.remove('open'); pop.remove(); };
        b.onclick = () => (isOpen() ? shutNow() : open());
        if (meta.hover) {
          wrap.onmouseenter = open;
          wrap.onmouseleave = shut;
          pop.onmouseenter = () => clearTimeout(closeT);
          pop.onmouseleave = shut;
        }
        for (const c of items) {
          const row = document.createElement('button');
          row.className = 'tb-menu-row'; row.type = 'button';
          row.innerHTML = `${c.icon ?? ''}&nbsp;<span>${c.label}</span>`;
          row.title = c.tool ? `${c.tip} — tool` : c.tip ?? '';
          if (c.tool != null) row.dataset.tool = c.tool;
          if (c.tool != null && c.tool === input.mouse?.tool) row.classList.add('active');
          row.onclick = () => {
            if (c.tool) input.tool(c.tool);
            c.run?.({ input, kernel, time });
            shutNow();
            renderToolbarSafe();
          };
          pop.appendChild(row);
        }
        // r35: the menagerie — creatures saved from the creator spawn here,
        // arming the 'custom' placement tool with their genome
        const saved = kernel.get('mainmenu')?.list?.() ?? [];
        if (saved.length && meta.key === 'spawn') {
          const hd = document.createElement('div');
          hd.className = 'tb-menu-hd';
          hd.textContent = 'created creatures';
          pop.appendChild(hd);
          const wrapEl = document.createElement('div');
          wrapEl.className = 'tb-menu-scroll';
          for (const s of saved) {
            const row = document.createElement('button');
            row.className = 'tb-menu-row'; row.type = 'button';
            row.dataset.tool = 'custom';
            if (input.mouse?.tool === 'custom' && input.mouse?.toolData?.name === s.name) row.classList.add('active');
            row.innerHTML = `${s.icon ?? '🧬'}&nbsp;<span>${escapeHtml(String(s.name ?? ''))}</span>`; // names are user text — the ledger's escaper, same law (CR)
            row.title = `spawn ${s.name} — your saved genome`;
            row.onclick = () => {
              input.tool('custom', s);
              shutNow();
            };
            wrapEl.appendChild(row);
          }
          pop.appendChild(wrapEl);
        }
        parent.append(wrap);
      };
      for (const meta of MENUS) {
        const items = (GROUPS[meta.key] ?? []).map((id) => byId.get(id)).filter(Boolean);
        if (items.length) mkPop(group(), meta, items);
      }

      // ── creature navigation, bare — reaching the herd is a primary verb ───
      const gn = group();
      for (const id of GROUPS.nav ?? []) { const c = byId.get(id); if (c) mkCmd(c, gn); }

      // ── strays → ⋯ more (the plugin escape hatch) ─────────────────────────
      const placed = new Set([...(GROUPS.life ?? []), ...(GROUPS.nav ?? []), ...MENUS.flatMap((m) => GROUPS[m.key] ?? [])]);
      const rest = cmds.filter((c) => !placed.has(c.id));
      if (rest.length) {
        const gm = group();
        gm.classList.add('has-pop');
        mkBtn(gm, '⋯', (e) => {
          if (morePop) return closeMore();
          morePop = document.createElement('div');
          morePop.className = 'more-pop';
          for (const c of rest) mkCmd(c, morePop);
          e.currentTarget.parentElement.appendChild(morePop);
        }, 'more tools');
      }
    };
    function mkBtn(parent, html, onClick, tip) {
      const b = document.createElement('button');
      b.className = 'tb-btn'; b.innerHTML = html;
      if (tip) { b.dataset.tip = tip; b.setAttribute('aria-label', typeof tip === 'string' ? tip.replace(/<[^>]*>/g, '').trim() : 'tool'); }
      b.onclick = onClick; parent.appendChild(b);
      return b;
    }
    const syncPause = () => {
      document.body.classList.toggle('paused', !time.running); // CSS banner — pause must be visible (audit #3)
      document.body.classList.toggle('glass-off', !(kernel.get('settings')?.get?.('ui.glass') ?? true)); // r114b the cheap composite
      const b = document.getElementById('btn-pause');
      if (b) b.textContent = time.running ? '⏸' : '▶';
    };
    ctx.on('time:paused', syncPause);
    ctx.on('time:resumed', syncPause);
    ctx.on('settings:changed', ({ id }) => { if (id === 'ui.glass') syncPause(); }); // r114b live restyle
    syncPause();
    ctx.on('registry:commands', renderToolbar);
    ctx.on('registry:commands:removed', renderToolbarSafe);
    ctx.on('mm:menagerie', renderToolbarSafe); // r35: a menagerie save re-arms the 🥚 float
    ctx.on('ui:tool', ({ tool }) => { // external tool switches (hotkeys, possess) keep the strip honest
      toolbar.querySelectorAll('.tb-btn.active').forEach((x) => x.classList.remove('active'));
      for (const b of toolBtns) if (b.dataset.tool === tool) b.classList.add('active');
      // r35: the spawn MENU rows carry the same state — arming 'herbivore'
      // must light its row and dim 'look', or the arm reads as nothing
      document.querySelectorAll('.tb-menu-row[data-tool]').forEach((r) => r.classList.toggle('active', r.dataset.tool === tool));
    });
    renderToolbar();

    // -- #20 minimap hot-zone: transparent drag-rect → camera, render.js untouched
    const world0 = kernel.get('world');
    if (world0) {
      const MW = 180, MH = Math.round(180 * world0.height / world0.width); // render.js paints 180px wide, 14px from the left/bottom
      const hit = document.createElement('div');
      hit.id = 'mini-hit';
      hit.style.width = `${MW}px`; hit.style.height = `${MH}px`;
      hit.dataset.tip = 'drag a box to zoom · click to recentre';
      const rect = document.createElement('div');
      rect.id = 'mini-rect';
      hit.appendChild(rect);
      document.body.appendChild(hit);
      // track the plate: the 2D eye parks it 14px above the bottom, the iso
      // eye lifts it over the toolbar (my = h − mh − 78, +3px frame) — a
      // misaligned hit-zone swallowed clicks in iso (the drag still caught
      // the corner by accident). re-aim on resize too.
      const posHit = () => {
        const lift = kernel.get('render-iso')?.active ? 78 : 14;
        hit.style.left = '11px';
        hit.style.bottom = `${lift - 3}px`;
        hit.style.height = `${MH + 6}px`;
      };
      posHit();
      ctx.listen(window, 'resize', posHit);
      let drag = null;
      ctx.listen(hit, 'pointerdown', (e) => {
        hit.setPointerCapture(e.pointerId);
        drag = { x0: e.offsetX, y0: e.offsetY };
      });
      ctx.listen(hit, 'pointermove', (e) => {
        if (!drag) return;
        const x = Math.min(drag.x0, e.offsetX), y = Math.min(drag.y0, e.offsetY);
        const w = Math.abs(e.offsetX - drag.x0), h = Math.abs(e.offsetY - drag.y0);
        rect.style.cssText = `display:block;left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
        drag.w = w; drag.h = h;
      });
      const finish = (e) => {
        if (!drag) return;
        const w = kernel.get('world');
        const d = drag; drag = null; rect.style.cssText = '';
        if (!w) return;
        const sx = w.width / MW, sy = w.height / MH;
        if ((d.w ?? 0) < 5) { // a click — recentre, keep zoom
          animateCam({ x: d.x0 * sx, y: d.y0 * sy, zoom: input.cam.zoom });
          return;
        }
        const wx = Math.min(d.x0, d.x0 + d.w) * sx, wy = Math.min(d.y0, d.y0 + d.h) * sy;
        const ww = Math.max(20, d.w * sx), wh = Math.max(20, d.h * sy);
        animateCam({
          x: wx + ww / 2, y: wy + wh / 2,
          zoom: Math.min(6, Math.max(0.12, Math.min(input.cam.w / ww, input.cam.h / wh))),
        });
      };
      ctx.listen(hit, 'pointerup', finish);
      ctx.listen(hit, 'pointercancel', () => { drag = null; rect.style.cssText = ''; });
    }

    // -- per-frame: cam easing + overlay redraw bus --------------------------------
    ctx.every('frame', () => {
      if (camAnim) {
        const k = Math.min(1, (performance.now() - camAnim.t0) / camAnim.ms);
        const e = 1 - (1 - k) ** 3;
        const c = input.cam;
        c.x = lerp(camAnim.from.x, camAnim.to.x, e);
        c.y = lerp(camAnim.from.y, camAnim.to.y, e);
        c.zoom = lerp(camAnim.from.zoom, camAnim.to.zoom, e);
        if (k >= 1) camAnim = null;
      }
      if (ov) for (const f of [...ov.frames]) f(performance.now());
    });

    // -- settings: sub-tabs world·evolution·minds·run·system (#15) -----------------
    // legacy plugin tabs fold into the five; system hosts the plugin manager +
    // ledger — machinery, not simulation.
    const SUBTABS = [
      ['world', 'terrain, flora, daylight, physics of the arena'],
      ['creatures', 'bodies, brains, actions — the animals themselves'],
      ['evolution', 'mutation, speciation, selection pressure'],
      ['minds', 'mind behavior — the dials of the decision minds'],
      ['ai', 'the AI endpoints — llm & jev: base, key, the LIVE model list, the test'],
      ['run', 'dev mode, persistence, autosave'],
      ['plugins', 'the machinery itself — the plugin manager'],
    ];
    const SUBREMAP = { llm: 'minds', jev: 'minds', sanctuary: 'run', sound: 'plugins' };
    const modelCache = new Map(); // r112: the endpoint's live model-lists, per-side — the select's memory between visits

    // r36 the SECTION map: tabs render as grouped panels now — a pile of
    // forty sliders read as one wall; sections give each dial a country.
    // explicit s.section wins; the prefix map is the fallback.
    const SECTION_OF = (id) => {
      const p = String(id).split('.')[0];
      return {
        world: 'Arena & physics', terrain: 'Arena & physics', walls: 'Arena & physics', time: 'Clock & seasons', climate: 'Clock & seasons',
        grove: 'Orchard & food', ecology: 'Population & ecology', eco: 'Population & ecology', fauna: 'Population & immigration',
        body: 'Bodies & metabolism', sense: 'Senses', brain: 'Brains & cognition',
        evolution: 'Evolution dials', run: 'Runs & persistence', persistence: 'Runs & persistence',
        llm: 'LLM endpoint', jev: 'JEV endpoint', sanctuary: 'Sanctuary', sound: 'Audio', ui: 'Interface', render: 'Rendering', debug: 'Debug',
      }[p] ?? 'General';
    };

    // r39: the renderer is HOST-AGNOSTIC — the side pane AND the main-menu
    // fullscreen both mount it. `sub` presets the segment (the menu's 🧩
    // lands on system); the scroller is whoever owns `el` (scroll memory
    // keys off the sub either way).
    function renderSettingsInto(el) {
      if (!el) return;
      el.innerHTML = '';
      const groups = new Map();
      for (const s of kernel.registry('settings').values()) {
        if (s.hidden) continue;
        const tab = SUBREMAP[s.tab ?? 'world'] ?? s.tab ?? 'world';
        if (!groups.has(tab)) groups.set(tab, []);
        groups.get(tab).push(s);
      }
      if (settingsSub !== 'plugins' && !groups.has(settingsSub)) settingsSub = 'world';
      const bar = document.createElement('div');
      bar.className = 'seg-row';
      for (const [id, tip] of SUBTABS) {
        if (id !== 'plugins' && !groups.has(id)) continue;
        const b = document.createElement('button');
        b.className = 'seg' + (id === settingsSub ? ' active' : '');
        b.textContent = id; b.dataset.tip = tip; b.classList.add('tip-below');
        // scroll memory (r30): the wipe resets 1200px tabs to the top —
        // leaving for one tab and returning should land where you stood.
        // the scroller is #panel (the shared side pane), not this el.
        b.onclick = () => {
          const sc = flow ?? el.closest('#panel') ?? el;
          scrollMem[settingsSub] = sc.scrollTop;
          const restore = scrollMem[id] ?? 0;
          settingsSub = id;
          renderSettingsInto(el);
          sc.scrollTop = restore;
        };
        bar.appendChild(b);
      }
      el.appendChild(bar);
      // r113 (user): the row owns NO scroll overlap — the flow div is the
      // scroller, born BELOW the bar; content scrolls in its own lane and
      // never passes under the tabs.
      const flow = document.createElement('div');
      flow.className = 'settings-flow';
      el.appendChild(flow);
      const body = document.createElement('div');
      flow.appendChild(body);
      if (settingsSub === 'plugins') {
        const plug = document.createElement('div'); body.appendChild(plug);
        renderPlugins(plug);
      } else if (settingsSub === 'ai') {
        // r112 (user): the AI-tab — the endpoints OUT of minds. The model is a
        // LIVE dropdown fed by the endpoint's own /models; disabled until a
        // connection answers. The test button is the gate AND the refetch.
        const load = async (prefix, sel, status, btn) => {
          btn.disabled = true; btn.textContent = '…'; status.textContent = '';
          try {
            const base = String(kernel.get('settings').get(prefix + '.baseUrl') ?? '').trim().replace(/\/$/, '');
            if (!base) throw new Error('no base url — fill it above');
            const key = String(kernel.get('settings').get(prefix + '.apiKey') ?? '').trim();
            const headers = { 'Content-Type': 'application/json' };
            if (key) headers.Authorization = `Bearer ${key}`;
            const resp = await fetch(`${base}/models`, { headers });
            if (!resp.ok) throw new Error('http ' + resp.status);
            const j = await resp.json();
            const ids = (j.data ?? []).map((m) => m.id).filter(Boolean);
            if (!ids.length) throw new Error('the endpoint listed no models');
            sel.innerHTML = '';
            for (const id of ids) { const o = document.createElement('option'); o.value = id; o.textContent = id; sel.appendChild(o); }
            const cur = String(kernel.get('settings').get(prefix + '.model') ?? '');
            sel.value = ids.includes(cur) ? cur : ids[0];
            if (sel.value) kernel.get('settings').set(prefix + '.model', sel.value);
            sel.disabled = false;
            modelCache.set(prefix, ids);
            status.textContent = ` — ${ids.length} models live`;
          } catch (e) {
            status.textContent = ` — ${String(e.message ?? e).slice(0, 70)}`;
            sel.disabled = true;
          } finally {
            btn.disabled = false; btn.textContent = '🔌 test connection & load models';
          }
        };
        for (const [prefix, title] of [['llm', '🛰️ llm — the OpenAI-protocol endpoint'], ['jev', '⚖️ jev — the decision endpoint']]) {
          const card = document.createElement('div'); card.className = 'set-card';
          const h = document.createElement('h4'); h.textContent = title; card.appendChild(h);
          const rows = groups.get('ai') ?? [];
          for (const s of rows) {
            if (!s.id.startsWith(prefix + '.') || /\.model$/.test(s.id)) continue;
            const row = controlFor(s);
            row.querySelector('input,select')?.addEventListener('change', () => { /* the url/key changed — the cached list may be stale */ });
            card.appendChild(row);
          }
          const mrow = document.createElement('label'); mrow.className = 'set-row';
          const mspec = rows.find((s) => s.id === prefix + '.model');
          mrow.innerHTML = `<span>${mspec?.label ?? 'Model'} <span class="muted">(live from the endpoint)</span></span>`;
          const sel = document.createElement('select'); sel.className = 'mini-select'; sel.disabled = true;
          sel.onchange = () => kernel.get('settings').set(prefix + '.model', sel.value);
          mrow.appendChild(sel); card.appendChild(mrow);
          const testRow = document.createElement('div'); testRow.className = 'set-row';
          const btn = document.createElement('button'); btn.className = 'mini'; btn.type = 'button'; btn.textContent = '🔌 test connection & load models';
          const status = document.createElement('span'); status.className = 'muted';
          testRow.append(btn, status); card.appendChild(testRow);
          btn.onclick = () => load(prefix, sel, status, btn);
          const cached = modelCache.get(prefix);
          if (cached) {
            sel.innerHTML = '';
            for (const id of cached) { const o = document.createElement('option'); o.value = id; o.textContent = id; sel.appendChild(o); }
            const cur = String(kernel.get('settings').get(prefix + '.model') ?? '');
            sel.value = cached.includes(cur) ? cur : cached[0];
            sel.disabled = false;
            status.textContent = ` — ${cached.length} known (re-test to refresh)`;
          } else {
            load(prefix, sel, status, btn); // the silent first-load at the paint
          }
          body.appendChild(card);
        }
        const note = document.createElement('p');
        note.className = 'muted';
        note.textContent = 'the minds\' behavior dials (enabled, cadence, temperature) live under Minds; this tab is the wire — where, the key, and which model.';
        body.prepend(note);
      } else {
        // r36: sectioned — group the tab's settings, h4 headers between
        const secs = new Map();
        for (const s of groups.get(settingsSub) ?? []) {
          const sec = s.section ?? SECTION_OF(s.id);
          if (!secs.has(sec)) secs.set(sec, []);
          secs.get(sec).push(s);
        }
        for (const [sec, rows] of secs) {
          const card = document.createElement('div'); card.className = 'set-card'; // r112: the section IS the card
          const h = document.createElement('h4');
          h.textContent = sec;
          card.appendChild(h);
          for (const s of rows) card.appendChild(controlFor(s));
          body.appendChild(card);
        }
        const reset = document.createElement('button');
        reset.className = 'mini'; reset.textContent = 'reset all';
        reset.style.marginTop = '10px';
        reset.onclick = () => { kernel.get('settings').reset(); renderSettingsInto(el); };
        body.appendChild(reset);
      }
    }
    function renderSettings() {
      const el = panes.get('settings')?.el;
      if (el) renderSettingsInto(el);
    }
    function controlFor(s) {
      const settings = kernel.get('settings');
      const val = settings.get(s.id);
      // r116: ranges render through the shared atom (ui/atoms.js) — the
      // settings panel wears the creator's dial skin; tip grafts onto the row.
      if (s.type === 'range') {
        const d = dial(s.label, val, s.min, s.max, s.step ?? 0.01, (v) => settings.set(s.id, v), fmt);
        if (s.hint) { d.row.dataset.tip = s.hint; d.row.classList.add('has-tip'); }
        else d.row.title = s.id; // fallback: hover = which setting this is (audit #12)
        d.val.id = `v-${s.id}`; // the external-sync handle, as before
        return d.row;
      }
      const row = document.createElement('label');
      row.className = 'set-row';
      if (s.hint) { row.dataset.tip = s.hint; row.classList.add('has-tip'); }
      else row.title = s.id; // fallback: hover = which setting this is (audit #12)
      if (s.type === 'bool') {
        row.innerHTML = `<span>${s.label}</span>`;
        const inp = document.createElement('input');
        inp.type = 'checkbox'; inp.checked = !!val;
        inp.onchange = () => settings.set(s.id, inp.checked);
        row.appendChild(inp);
      } else if (s.type === 'select') {
        row.innerHTML = `<span>${s.label}</span>`;
        const sel = document.createElement('select');
        for (const o of s.options ?? []) { const op = document.createElement('option'); op.value = o.value; op.textContent = o.label; sel.appendChild(op); }
        sel.value = val;
        sel.onchange = () => settings.set(s.id, sel.value);
        row.appendChild(sel);
      } else if (s.type === 'action') {
        row.style.gridTemplateColumns = '1fr auto';
        const b = document.createElement('button');
        b.className = 'mini';
        b.textContent = s.label ?? s.id;
        b.onclick = () => kernel.get('persistence')?.[s.action]?.();
        row.appendChild(b);
      } else {
        row.innerHTML = `<span>${s.label}</span>`;
        const inp = document.createElement('input');
        inp.type = s.type === 'secret' ? 'password' : 'text';
        inp.setAttribute('aria-label', s.label); // r124 a11y residue: the row label is a span, not a <label>
        if (s.placeholder) inp.placeholder = s.placeholder;
        inp.value = val ?? '';
        let t; inp.onchange = () => { clearTimeout(t); t = setTimeout(() => settings.set(s.id, inp.value), 400); };
        row.appendChild(inp);
      }
      return row;
    }
    const fmt = (v) => typeof v === 'number' ? +v.toFixed(2) + '' : String(v);
    ctx.on('settings:changed', (e) => { if (e.id === '*') renderSettings(); });

    // -- plugin manager (verbatim body; now renders into Settings › system) -------
    function renderPlugins(el) {
      el.innerHTML = `<h3>🧩 Everything is a plugin</h3>
        <p class="muted">The kernel owns nothing but lifecycle, dependency order and the event ledger.
        Unload any subsystem below — the graph reshapes, dependents come down with it, effects are reversed.</p>`;
      for (const p of kernel.listPlugins()) {
        const row = document.createElement('div');
        row.className = 'plugin-row' + (p.status === 'live' ? '' : ' dim');
        const deps = p.requires.length ? `<span class="deps">needs ${p.requires.join(', ')}</span>` : '';
        row.innerHTML = `<span class="dot ${p.status}"></span><b>${p.id}</b> ${deps}
          <button class="mini">${p.status === 'live' ? 'unload' : 'gone'}</button>`;
        row.querySelector('button').onclick = async () => {
          await kernel.remove(p.id);
          renderToolbarSafe();
          if (activeTab === 'settings' && settingsSub === 'plugins') renderSettings();
        };
        el.appendChild(row);
      }
    }
    function renderToolbarSafe() { try { renderToolbar(); } catch { /* plugins gone */ } }

    // -- ledger log -----------------------------------------------------------------
    /** JSON that survives the cyclic creature graphs (sight→kin→…) — audit #1. */
    const safeJson = (o) => {
      try {
        const seen = new WeakSet();
        return JSON.stringify(o, (k, v) => {
          if (typeof v === 'object' && v !== null) {
            if (seen.has(v)) return '[…]';
            seen.add(v);
          }
          return typeof v === 'bigint' ? Number(v) : v;
        }) ?? 'null';
      } catch { return String(o); }
    };
    function renderLogInto(el) {
      const rows = kernel.ledger.slice(-160).reverse();
      el.innerHTML = `<h4>event ledger</h4><p class="muted">Append-only. What the sim saw, it logged.</p>`;
      const list = document.createElement('div');
      list.className = 'ledger';
      if (!rows.length) {
        list.innerHTML = `<div class="ledger-empty">no events yet — the world has nothing to say (tick 0 or a fresh page)</div>`;
      }
      for (const e of rows) {
        const row = document.createElement('div');
        row.className = 'ledger-row';
        const t = new Date(e.t).toLocaleTimeString([], { hour12: false });
        const data = e.evt === 'log' ? e.data?.message ?? '' : safeJson(e.data ?? {}).slice(0, 90);
        row.innerHTML = `<span class="lt">${t}</span><span class="lv ${levelClass(e)}">${e.evt}</span><span class="ls">${escapeHtml(String(e.src))}</span><span class="ld">${escapeHtml(String(data))}</span>`;
        list.appendChild(row);
      }
      el.appendChild(list);
    }
    const levelClass = (e) => e.evt === 'log' ? 'l-' + (e.data?.level ?? 'info') : '';

    // live-log tickler while the system tab is open
    ctx.on('time:slow', () => { if (activeTab === 'settings' && settingsSub === 'plugins') renderSettings(); });

    // -- the React HUD bridge ---------------------------------------------------
    // The chrome splits: kernel logic stays HERE (vanilla, testable), the pixels
    // become React. This object is the ENTIRE contract — immutable snapshots at
    // 4Hz, one command door. React sets <body data-hud="react"> on mount; until
    // then the vanilla chrome above remains the live fallback. (objective #6)
    const hudRing = []; // recent toasts for the React layer
    const hudToast = toast;
    const hudSnap = { v: 0, toasts: [] };
    const hudListeners = new Set();
    const worldSvc = () => kernel.get('world');
    const hudPublish = () => {
      if (!hudListeners.size) return; // no react view subscribed — build nothing (CR M6)
      const world = worldSvc();
      const cmds = [...kernel.registry('commands').values()].map((c) => ({
        id: c.id, icon: c.icon ?? null, label: c.label ?? c.id,
        tip: c.tip ?? c.label, tool: c.tool ?? null,
        group: Object.entries(GROUPS).find(([, ids]) => ids.includes(c.id))?.[0] ?? null,
      }));
      const eco = kernel.get('ecology');
      const next = {
        v: hudSnap.v + 1,
        running: time.running, speed: time.speed,
        tick: time.tick, day: time.day, phase: time.dayPhase, daylight: time.daylight,
        pop: world.count('creature'), plants: world.count('tree') + world.count('shrub'), corpses: world.count('corpse'), // r8: trees ARE the flora — `plant` kind is restore-only, counts 0 in vivo (dbg)
        species: eco ? `${eco.living().length}/${eco.species.length}` : '0/0',
        fps: document.getElementById('chip-fps')?.textContent ?? '',
        tool: input.mouse.tool, hasSelected: !!input.selected,
        possess: !!input.human?.creature,
        plugins: kernel.listPlugins().filter((p) => p.status === 'live').length,
        layers: kernel.get('render')?.layers?.() ?? [],
        commands: cmds, groups: { ...GROUPS },
        toasts: hudRing.slice(-3),
      };
      hudSnap.v = next.v;
      Object.assign(hudSnap, next);
      hudSnap.stamp = next; // immutable-ish: React reads `.stamp` identity
      for (const l of hudListeners) { try { l(); } catch { /* a dead view must not kill the loop */ } }
    };
    const hudToastHook = (message) => {
      hudRing.push({ msg: String(message), t: Date.now() });
      if (hudRing.length > 6) hudRing.shift();
      hudPublish();
      hudToast(message);
    };
    ctx.on('ui:toast', (e) => hudToastHook(String(e.message ?? e))); // dual-publish: vanilla + React
    ctx.on('time:paused', hudPublish);
    ctx.on('time:resumed', hudPublish);
    ctx.on('time:speed', hudPublish);
    ctx.on('ui:tool', hudPublish);
    ctx.on('ui:selection', hudPublish);
    ctx.on('ui:possess', hudPublish);
    ctx.listen(globalThis, 'beforeunload', () => { if (hudTimer) clearInterval(hudTimer); });

    // the heartbeat is LAZY (CR M6 endgame): born on the first React
    // subscribe, buried on the last unsubscribe — no React layer, no timer.
    let hudUnsub = null;
    window.brrrainsUI = {
      version: 1,
      subscribe: (cb) => {
        hudListeners.add(cb);
        if (!hudTimer) hudTimer = setInterval(hudPublish, 400);
        hudPublish(); // the subscriber sees state immediately, not in 400ms
        return () => {
          hudListeners.delete(cb);
          if (!hudListeners.size && hudTimer) { clearInterval(hudTimer); hudTimer = null; } // no watchers — no pulse
        };
      },
      getSnapshot: () => hudSnap.stamp ?? hudSnap,
      /** The one command door — names mirror the vanilla toolbar's verbs. */
      cmd(name, arg) {
        const cmd = (v) => {
          if (v === 'toggle') return time.toggle();
          if (v === 'fit') return fitWorld();
          if (typeof v === 'number') return time.setSpeed(v);
          return undefined;
        };
        switch (name) {
          case 'toggle': return cmd('toggle');
          case 'speed': return cmd(+arg);
          case 'fit': return cmd('fit');
          case 'tool': return input.tool(arg);
          case 'plugins': settingsSub = 'plugins'; activate('settings'); return undefined;
          case 'layer': return kernel.get('render')?.toggleLayer?.(arg) ?? undefined; // r8h map layers
          case 'command': {
            const c = kernel.registry('commands').get(arg);
            if (!c) return false;
            if (c.tool) input.tool(c.tool);
            c.run?.({ input, kernel, time });
            hudPublish();
            return true;
          }
          default: return undefined;
        }
      },
      /** One-shot introspection for the React dev console. */
      inspect: () => ({ selected: input.selected?.id ?? null, plugins: [...kernel.registry('commands').keys()] }),
    };
    hudPublish();

    activate('inspector');
    syncPanel();
    ctx.log('info', 'ui chrome ready (react bridge live)', 'ui');
  },

  teardown(ctx) {
    // no debris: the chrome is ours, so is its cleanup (CR — plugin manager advertises this)
    document.getElementById('hud')?.replaceChildren();
    document.getElementById('toolbar')?.replaceChildren();
    document.getElementById('tabs')?.replaceChildren();
    document.getElementById('panel')?.replaceChildren();
    document.getElementById('game-toast')?.remove();
    document.getElementById('overlay')?.remove();
    document.getElementById('mini-hit')?.remove();
    document.body.classList.remove('paused', 'panel-away');
    clearInterval(hudTimer); clearInterval(rightSyncTimer); hudRO?.disconnect(); // r10h: all three, not just one
    hudTimer = rightSyncTimer = null; hudRO = null;
    delete window.brrrainsUI;
  },
};
