// src/plugins/inspector.js — click a creature, watch it think.
// The neuron view renders the brain's true activation snapshot from the last
// simulated tick: node brightness = |activation|, hue = sign, edge width =
// |weight|, and bright signals grow travelling pulses. Inputs/outputs labelled,
// outputs mirrored as action bars. Pure canvas, zero deps.

import { renderBrainInto } from '../ui/brainview.js';
import { renderRetinaInto } from '../ui/retinoview.js';
import { think, serialize, complexity } from '../core/neural.js';
import { RANGES } from '../core/genome.js';
import { clamp01, lerp } from '../core/util.js'; // CR M4

const rangeNorm = (v, [lo, hi]) => (v - lo) / ((hi - lo) || 1); // single source of gene ranges


export const inspectorPlugin = {
  id: 'inspector',
  version: '1.0.0',
  requires: ['input', 'time', 'ui'],
  setup(ctx) {
    const input = ctx.deps.input;
    const kernel = ctx.kernel;
    let creature = null;
    let cv, g, els = {};

    // worker-owned brains never think main-side, so brain.last froze at birth
    // and the neuron view read a tableau: hidden dim, outputs constant (r7f).
    // A display-only shadow sense+think on the live facade refreshes the
    // snapshot while inspected — the worker's copy stays the truth; the sight
    // columns it touches are re-derived by the worker next tick regardless.
    let shadowAt = 0;
    const shadowThink = (c) => {
      if (!c?.brain || c.dead || c.mindId !== 'neural') return;
      const now = performance.now();
      if (now - shadowAt < 100) return; // 10 Hz — viz cadence, not sim
      // r10j: was gated on the worker bridge ("main path thinks for itself") —
      // without the gate the pane shows live activations on the main path again
      shadowAt = now;
      try { kernel.get('creature')?.sense?.(c, kernel.get('terrain')); } catch { /* viz-only */ }
      try { think(c.brain, c.obs); } catch { /* viz-only */ }
    };

    // the retina DOCK (r10dd): the ego-centric vision strip, docked above
    // the toolbar — no modal. Visible iff the fog overlay is on AND a
    // creature is selected; the fog IS the reveal. Click = the fullscreen
    // version, for the leisurely read. Plugin-scope: the frame hook owns it.
    const dock = document.createElement('div');
    dock.id = 'retina-dock';
    dock.hidden = true;
    dock.title = 'the ego-centric retina — the exact 27 vision inputs, live. click to enlarge';
    const dockCv = document.createElement('canvas');
    const dockW = 660, dockH = 226, dockDpr = Math.min(2, devicePixelRatio || 1);
    dockCv.width = dockW * dockDpr; dockCv.height = dockH * dockDpr;
    dockCv.style.width = dockW + 'px';
    dockCv.style.maxWidth = '92vw';
    dockCv.style.height = 'auto';
    dock.appendChild(dockCv);
    document.body.appendChild(dock);
    dock.onclick = () => {
      if (!creature) return;
      const c = creature;
      kernel.get('ui')?.overlay({
        title: `👁 ${c.species?.name ?? 'wildling'} — retina · vis ${Math.round(c.pheno?.vision ?? 0)}px × span ${(c.pheno?.visionSpan ?? 0).toFixed(2)}rad`,
        mount(body, ovApi) {
          const W = Math.min(innerWidth * 0.92, 1180), H = Math.min(innerHeight * 0.6, 460);
          const big = ovApi.dprFit(document.createElement('canvas'), W, H);
          big.className = 'ov-canvas';
          body.appendChild(big);
          ovApi.onFrame(() => renderRetinaInto(big, c.obs, { emptyText: '…', meta: { vision: c.pheno?.vision, visionSpan: c.pheno?.visionSpan } }));
        },
      });
    };

    ctx.addPanelTab({
      id: 'inspector',
      title: 'Inspect',
      icon: '🔍',
      plugin: 'inspector',
      mount(el) {
        el.innerHTML = `
          <div class="insp-empty">Click any creature to read its mind.<br>
            <span class="muted">drag — pan · wheel — zoom · esc — deselect · space — pause</span><br>
            <span class="muted">on stage: filled wedge — vision · dashed fan — the 9-cell percept · gold halo — you · hue — species</span></div>
          <div class="insp-body" hidden>
            <div class="insp-head">
              <div><b id="i-name">—</b> <span id="i-mind-tag" class="tag"></span></div>
              <div class="muted" id="i-sub"></div>
            </div>
            <canvas id="i-neurons" width="560" height="380" class="zoomable" data-tip="🔎 click — the whole mind, fullscreen"></canvas>
            <div class="insp-actions" id="i-actions"></div>
            <div class="insp-why muted" id="i-why"></div>
            <div class="insp-stats" id="i-stats"></div>
            <div class="insp-pedigree muted" id="i-ped"></div>
            <div class="insp-controls">
              <select id="i-mind" class="mini-select" title="swap this creature's mind — everything is a plugin"></select>
              <button id="i-possess" class="mini">🎮 possess</button>
              <button id="i-follow" class="mini">🎯 follow</button>
              <button id="i-fog" class="mini" title="fog of vision — dim everything this creature cannot see; its vision cone + near field stay lit. also docks the 👁 retina strip above the toolbar: the creature's actual 27 vision inputs, live">🌫 fog</button>
              <button id="i-export" class="mini">⬇ brain</button>
              <button id="i-publish" class="mini" title="publish this exact moment of its evolution to the rankings">🏛 publish</button>
              <button id="i-archive" class="mini" title="download full JSON (genes+brain+lineage)">📦 archive</button>
              <button id="i-kill" class="mini">⚡ smite</button>
            </div>
          </div>`;
        cv = el.querySelector('#i-neurons');
        g = cv.getContext('2d');
        // #11 — fullscreen mind: same renderer, ≥80vmin canvas, sim runs on
        cv.onclick = () => {
          if (!creature?.brain) return;
          const c = creature;
          let focus = null; // the soloed input (r35): click a node, everything else dims
          kernel.get('ui')?.overlay({
            title: `🧠 ${c.species?.name ?? 'wildling'} — mind · click an input to solo it`,
            mount(body, ovApi) {
              const side = Math.round(Math.min(innerWidth, innerHeight) * 0.82);
              const big = ovApi.dprFit(document.createElement('canvas'), side, side);
              big.className = 'ov-canvas';
              body.appendChild(big);
              big.onclick = (e) => {
                const d = big.__reti;
                if (!d) return;
                const rect = big.getBoundingClientRect();
                const sx = d.w / rect.width, sy2 = d.h / rect.height;
                const mx = (e.clientX - rect.left) * sx, my = (e.clientY - rect.top) * sy2;
                const hitR = Math.max(10, d.gap * 0.6);
                let best = -1, bd = hitR * hitR;
                for (let j = 0; j < d.pts.length; j++) {
                  const dx = d.pts[j].x - mx, dy = d.pts[j].y - my;
                  const dist = dx * dx + dy * dy;
                  if (dist < bd) { bd = dist; best = j; }
                }
                focus = best >= 0 && best !== focus ? best : null; // toggle; a node re-click releases
              };
              body.onpointerdown = (e) => { if (e.target === body) focus = null; }; // the backdrop: all back
              ovApi.onFrame((now) => { shadowThink(c); renderBrainInto(big, c.brain, now, { emptyText: '…', focus, scale: 0.72 }); });
            },
          });
        };
        for (const id of ['i-name', 'i-mind-tag', 'i-sub', 'i-actions', 'i-why', 'i-stats', 'i-ped', 'i-mind']) {
          els[id] = el.querySelector('#' + id);
        }
        const btnPossess = el.querySelector('#i-possess');
        btnPossess.onclick = () => {
          if (!creature) return;
          // toggle, not re-wrap (audit #6): possessing twice must not stack the wrapper
          input.human.creature === creature ? input.possess(null) : input.possess(creature);
        };
        const btnFollow = el.querySelector('#i-follow');
        const btnFog = el.querySelector('#i-fog');
        const syncFog = () => { btnFog.style.opacity = kernel.get('settings')?.get?.('ui.visionFog') ? 1 : 0.55; };
        btnFog.onclick = () => {
          const S = kernel.get('settings');
          S.set('ui.visionFog', !S.get('ui.visionFog'));
          syncFog();
        };
        syncFog();
        const btnKill = el.querySelector('#i-kill');
        const btnExport = el.querySelector('#i-export');
        const btnPublish = el.querySelector('#i-publish');
        const btnArchive = el.querySelector('#i-archive');
        btnFollow.onclick = () => {
          if (creature) { input.cam.follow = creature.id; input.cam.zoom = Math.max(input.cam.zoom, 1.5); }
        };
        btnKill.onclick = () => {
          if (!creature) return;
          const name = creature.species?.name ?? creature.id;
          creature && kernel.get('creature')?.death(creature, 'smited');
          kernel.get('ui')?.toast(`⚡ ${name} — smited`);
        };
        btnExport.onclick = () => { exportBrain(); kernel.get('ui')?.toast('⬇ brain json — check your downloads'); };
        btnPublish.onclick = async (e) => {
          if (!creature) return;
          const btn = e.currentTarget;
          btn.textContent = '…';
          const res = await kernel.get('sanctuary')?.publish(creature, 'inspector');
          if (res?.id) syncPane(); // the 🏛#id badge, now — not on the next selection (error-paths follow-up)
          setTimeout(() => { btn.textContent = '🏛 publish'; }, 900);
        };
        btnArchive.onclick = () => { if (creature) { kernel.get('sanctuary')?.archive(creature); kernel.get('ui')?.toast('📦 archive.json — full lineage, check downloads'); } };
        els['i-mind'].onchange = (e) => swapMind(e.target.value);
      },
    });

    const pane = () => document.querySelector('[data-pane="inspector"]');

    function fillMinds() {
      const sel = els['i-mind'];
      sel.innerHTML = '';
      for (const m of kernel.registry('minds').values()) {
        // r99 (user): the llm mind is OUT of the swap-dropdown — the herd-scale
        // llm calls are the perf-death; the spawn-door keeps it (deliberate
        // singles only). jev stays. already-llm creatures keep running, and
        // display as a disabled current (the swap-back door closed with it).
        if (m.id === 'llm' || m.id === 'mind.llm') continue;
        const o = document.createElement('option');
        o.value = m.id;
        o.textContent = `${m.icon ?? ''} ${m.label}`;
        sel.appendChild(o);
      }
      sel.value = creature?.mindId === 'human+' ? 'human' : creature?.mindId ?? '';
    }

    /** Mind swap: dispose the old instance, build the new. Evolution continues. */
    function swapMind(mindId) {
      if (!creature) return;
      const def = kernel.registry('minds').get(mindId);
      if (!def) return;
      input.possess(null);
      try { creature.mindInstance?.dispose?.(); } catch { /* optional */ }
      creature.mindId = def.id;
      creature.mindInstance = def.create(creature) ?? null;
      creature.brain = creature.mindInstance?.brain ?? null;
      creature.brainComplexity = creature.brain ? complexity(creature.brain) : 1; // r10h: alias math double-counted 1-hidden
      
      ctx.emit('fa:brain', { creature });
      kernel.log('info', `mind swap on ${creature.id} → ${def.id}`, 'inspector');
      kernel.get('ui')?.toast(`🧠 mind swapped → ${def.label ?? def.id}`);
      syncPane(); // tag/select/brain pane must match the NEW mind (audit: stale identity)
    }

    function exportBrain() {
      const b = creature?.brain;
      if (!b) return;
      // r10h: v4 serde — the flat w1/w2/w3 dropped middle layers of deep brains
      const data = JSON.stringify({
        species: creature.species?.name ?? null,
        genes: [...creature.genes],
        brain: { ...serialize(b), state: [...b.state ?? []], note: 'v4: h/W/B per layer; hydrateBrain ingests' },
      }, null, 2);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      a.download = `brrrains-brain-${creature.id}.json`;
      a.click();
    }

    ctx.on('ui:selection', ({ creature: c }) => { creature = c; syncPane(); });
    ctx.on('ui:possess', ({ creature: pc }) => {
      const btn = pane().querySelector('#i-possess');
      if (btn) btn.textContent = pc ? '🎮 release (esc)' : '🎮 possess';
      if (pc) kernel.get('ui')?.toast('🎮 you are the fish — W/A/S/D drive · E eat · F attack · M mate · esc release');
      syncPane();
    });

    let inspFrame = 0;
    ctx.every('frame', () => {
      // the retina dock (r10dd): fog-gated and selection-gated; hidden the
      // frame either fails. Rendered at half-rate — values, not gameplay.
      const fogOn = kernel.get('settings')?.get?.('ui.visionFog');
      const wantDock = !!(creature && !creature.dead && fogOn);
      if (dock.hidden !== !wantDock) dock.hidden = !wantDock;
      if (wantDock && inspFrame % 2 === 0) {
        renderRetinaInto(dockCv, creature.obs, { compact: true, emptyText: '…', meta: { vision: creature.pheno?.vision, visionSpan: creature.pheno?.visionSpan } });
      }
      if (!creature) return;
      if (creature.dead) { creature = null; syncPane(); return; }
      const paneEl = pane();
      // draw only when the pane is actually visible (audit #5): the inspector
      // used to rebuild stats innerHTML + neuron canvas per frame even hidden
      if (!paneEl?.isConnected || paneEl.hidden) return;
      inspFrame++;
      if (inspFrame % 10 === 1) drawStats(); // 6 Hz — numbers, not gameplay
      if (inspFrame % 2 === 0) drawNeurons(performance.now()); // 30 fps pulses
    });

    function syncPane() {
      const p = pane();
      p.querySelector('.insp-empty').style.display = creature ? 'none' : '';
      p.querySelector('.insp-body').hidden = !creature;
      if (!creature) return;
      els['i-name'].textContent = creature.species?.name ?? 'wildling';
      els['i-mind-tag'].textContent = creature.mindId;
      els['i-sub'].textContent =
        `gen ${creature.generation} · age ${Math.floor(creature.age)} · ${creature.sex === 'f' ? '♀' : '♂'} · ${creature.id}${creature.publishedId ? ` · 🏛#${creature.publishedId}` : ''}`;
      fillMinds();
    }

    function drawStats() {
      const c = creature;
      els['i-stats'].innerHTML = [
        row('energy', `${c.energy.toFixed(0)} / ${c.maxEnergy.toFixed(0)}`, bar(c.energy / c.maxEnergy, '#8fd14f')),
        row('age', `${Math.floor(c.age)} / ${Math.floor(c.pheno.longevity)}`, bar(c.age / c.pheno.longevity, '#d1b06b')),
        row('size gene', c.pheno.size.toFixed(1), bar(rangeNorm(c.pheno.size, RANGES.size), '#c88fd1')),
        row('speed gene', c.pheno.speed.toFixed(2), bar(rangeNorm(c.pheno.speed, RANGES.speed), '#7ab8ff')),
        row('diet', c.pheno.diet < 0.5 ? '🌿 herbivore' : '🥩 carnivore', bar(rangeNorm(c.pheno.diet, RANGES.diet), '#9fdc7a')),
        row('metabolism', '×' + c.pheno.metabolism.toFixed(2), bar(rangeNorm(c.pheno.metabolism, RANGES.metabolism), '#ff9d76')),
        row('brain', c.brain ? `${c.brain.h.join('×')} hidden · mem ${c.brain.mem} · ${c.brainComplexity} conns` : 'none (mind has no net)', null),
        row('kills / meals / children', `${c.kills} / ${c.meals} / ${c.children}`, null),
      ].join('');
      els['i-ped'].textContent = c.parents
        ? `lineage: ${c.parents.join(' × ')} · species since tick ${c.species?.born ?? '?'}`
        : 'genesis lineage';
      els['i-why'].textContent = c.llmWhy ? `🛰️ “${c.llmWhy}”` : '';

      const a = c.lastAction ?? {};
      // the FULL act repertoire (r9): every output the mind can emit, the
      // executed ones lit. Raw out values ride along when a brain exists —
      // the number IS the neuron; the highlight is the sim's own gate.
      const OUTS = ['turn', 'thrust', 'eat', 'attack', 'mate', 'mood', 'share', 'beg', 'grab', 'drop', 'dig', 'call', 'sleep'];
      const activeOf = (k, v) => k === 'mood' ? Math.abs(v ?? 0) > 0.1
        : k === 'share' || k === 'beg' ? (v ?? 0) > 0.45
        : !!v;
      const out = c.brain?.last?.out ?? null;
      els['i-actions'].innerHTML =
        ['turn', 'thrust'].map((k) => `
          <div class="act"><span>${k}</span>
            <div class="bar"><i style="width:${Math.abs(a[k] ?? 0) * 100}%;${(a[k] ?? 0) < 0 ? 'background:#79c0ff' : ''}"></i></div>
            <b>${(a[k] ?? 0).toFixed(2)}</b></div>`).join('') +
        OUTS.slice(2).map((k, i) => {
          const av = a[k];
          const raw = out ? out[i + 2] : (typeof av === 'number' ? av : null);
        return `<div class="act flag ${activeOf(k, av) ? 'on' : ''}" data-tip="${k} — raw out ${raw != null ? (+raw).toFixed(2) : 'n/a'}">${k}${raw != null ? `<span class="pv">${(+raw).toFixed(2)}</span>` : ''}</div>`;
        }).join('');
    }
    const row = (k, v, barHtml) => `<div class="srow"><span class="sk">${k}</span><span class="sv">${v}</span>${barHtml ?? ''}</div>`;
    const bar = (f, color) => `<div class="bar wide"><i style="width:${clamp01(f) * 100}%;background:${color}"></i></div>`;

    // ── the neurons (renderer shared with the sanctuary pages) ──────────────────
    // Backing store = displayed size × dpr, so labels stay ≥12px effective (audit #5).
    const fitCanvas = () => {
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      const w = cv.clientWidth || 300;
      const h = Math.round(w * 0.92); // taller: 46 inputs demand the room (r9)
      const W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (cv.width !== W || cv.height !== H) {
        cv.width = W; cv.height = H;
        cv.style.height = `${h}px`;
      }
    };
    ctx.listen(globalThis, 'resize', () => fitCanvas());

    function drawNeurons(now) {
      fitCanvas();
      shadowThink(creature);
      renderBrainInto(cv, creature?.brain ?? null, now, { emptyText: creature && !creature.brain ? 'this mind has no network to show' : 'waiting for the first decision…', scale: 0.72 });
    }

    ctx.log('info', 'inspector with live neurons ready', 'inspector');
  },
  teardown() { document.getElementById('retina-dock')?.remove(); }, // no dock ghost (CR M3)
};
