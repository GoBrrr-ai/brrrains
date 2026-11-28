// src/plugins/charts.js — the evolution tab: population stacking, trait
// drift, the living species table. Canvas, no chart lib, redraw throttled.
// Every chart is clickable (#13): same pixels, fullscreen, with series
// toggles and a time-range — one overlay, borrowed from the ui service.

const COLORS = ['#7bd88f', '#69b7ff', '#e5c07b', '#c678dd', '#ff9d76', '#56c8d8', '#9fa8b3'];

export const chartsPlugin = {
  id: 'charts',
  version: '2.0.0',
  requires: ['stats', 'ecology', 'ui'],
  setup(ctx) {
    const stats = ctx.deps.stats;
    const ecology = ctx.deps.ecology;
    const kernel = ctx.kernel;
    let popCv, geneCv, treeCv, hallEl, tableEl, summaryEl, frame = 0;

    ctx.addPanelTab({
      id: 'evolution',
      title: 'Evolution',
      icon: '📈',
      plugin: 'charts',
      mount(el) {
        el.innerHTML = `
          <h3>📈 Evolution</h3>
          <div class="summary" id="e-summary"></div>
          <label class="chart-label">population by species</label>
          <canvas id="e-pop" width="560" height="180" class="zoomable" data-tip="🔎 click — fullscreen + series filters"></canvas>
          <label class="chart-label">mean genome drift <span class="muted">(normalised)</span></label>
          <canvas id="e-genes" width="560" height="150" class="zoomable" data-tip="🔎 click — fullscreen + trait filters"></canvas>
          <label class="chart-label">phylogeny — species buds <span class="muted">(x: birth tick, hue: lineage)</span></label>
          <canvas id="e-tree" width="560" height="130" class="zoomable" data-tip="🔎 click — fullscreen"></canvas>
          <label class="chart-label">hall of fame <span class="muted">(all time — click to follow)</span></label>
          <div id="e-hall" class="hall"></div>
          <label class="chart-label">living species</label>
          <div id="e-species" class="species-table"></div>`;
        popCv = el.querySelector('#e-pop');
        geneCv = el.querySelector('#e-genes');
        treeCv = el.querySelector('#e-tree');
        hallEl = el.querySelector('#e-hall');
        tableEl = el.querySelector('#e-species');
        summaryEl = el.querySelector('#e-summary');
        popCv.onclick = () => openPop('pop');
        geneCv.onclick = () => openPop('gene');
        treeCv.onclick = () => openPop('tree');
        // #24 — hall of fame: the past is clickable
        hallEl.onclick = (e) => {
          const row = e.target.closest('[data-id]');
          if (!row) return;
          const c = [...(kernel.get('world')?.all('creature') ?? [])].find((k) => k.id === row.dataset.id);
          const input = kernel.get('input');
          if (c && input) {
            input.select(c);
            input.cam.follow = c.id;
            input.cam.zoom = Math.max(input.cam.zoom, 1.8);
            kernel.get('ui')?.toast(`👑 ${c.name ?? c.species?.name ?? c.id} — following`);
          } else {
            kernel.get('ui')?.toast('🪦 fallen — the ledger remembers');
          }
        };
      },
    });

    const pane = () => document.querySelector('[data-pane="evolution"]');

    ctx.every('frame', () => {
      if (++frame % 12 !== 0) return;
      if (!popCv || !pane()?.isConnected) return;
      if (document.querySelector('[data-pane="evolution"]')?.hidden) return;
      drawPopulation();
      drawGenes();
      drawTree();
      drawHall();
      drawSpecies();
    });

    function prep(cv) {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const W = cv.clientWidth || cv.width / dpr, H = cv.clientHeight || cv.height / dpr;
      cv.width = W * dpr; cv.height = H * dpr;
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.fillStyle = 'rgba(8,12,16,0.5)';
      g.beginPath(); g.roundRect(0.5, 0.5, W - 1, H - 1, 8); g.fill();
      return { g, W, H };
    }

    /** history sliced to the overlay's time-range (ticks); `all` → everything */
    const slice = (rangeTicks) => {
      const hist = stats.history();
      if (!rangeTicks) return hist;
      const t1 = hist[hist.length - 1]?.t ?? 0;
      return hist.filter((h) => h.t >= t1 - rangeTicks);
    };

    // ── #13: the fullscreen chart. one overlay, per-chart state -----------------
    const POP_TITLES = {
      pop: '📈 population by species',
      gene: '🧬 mean genome drift (normalised)',
      tree: '🌳 phylogeny — species buds',
    };
    function openPop(kind) {
      const ui = kernel.get('ui');
      if (!ui?.overlay) return;
      const off = new Set();   // series muted by the player
      let range = 0;           // 0 = all ticks
      ui.overlay({
        title: POP_TITLES[kind],
        mount(body, ovApi) {
          const controls = document.createElement('div');
          controls.className = 'ov-controls';
          const chips = document.createElement('div');
          chips.className = 'ov-chips';
          const rangeSel = document.createElement('select');
          rangeSel.className = 'mini-select';
          for (const [v, label] of [[0, 'all time'], [1000, 'last 1k ticks'], [5000, 'last 5k ticks']]) {
            const o = document.createElement('option');
            o.value = String(v); o.textContent = label;
            rangeSel.appendChild(o);
          }
          rangeSel.onchange = () => { range = +rangeSel.value; redraw(); };
          controls.append(chips, rangeSel);
          const cv2 = document.createElement('canvas');
          ovApi.dprFit(cv2, Math.min(innerWidth * 0.9, 1280), innerHeight * 0.72);
          cv2.className = 'ov-canvas';
          body.append(controls, cv2);
          // r35: the in-canvas legend is the filter — click a label to SOLO it,
          // click anywhere else to show all. hit boxes recorded per redraw.
          cv2.onclick = (e) => {
            const rect = cv2.getBoundingClientRect();
            const mx = (e.clientX - rect.left) * (cv2.width / devicePixelRatio) / rect.width;
            const my = (e.clientY - rect.top) * (cv2.height / devicePixelRatio) / rect.height;
            const hit = (cv2.__legend ?? []).find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y - 4 && my <= b.y + 8);
            if (hit) {
              off.clear();
              for (const name of hit.all) if (name !== hit.name) off.add(name); // solo
            } else off.clear(); // anywhere else: everything back
            redraw();
          };

          const seriesRow = (entries) => { // entries: [name, color?]
            chips.innerHTML = '';
            for (const [name, color] of entries) {
              const b = document.createElement('button');
              b.className = 'lg-chip' + (off.has(name) ? ' off' : '');
              b.innerHTML = color ? `<i style="background:${color}"></i>${name}` : name;
              b.onclick = () => { off.has(name) ? off.delete(name) : off.add(name); redraw(); };
              chips.appendChild(b);
            }
            chips.style.display = entries.length ? '' : 'none';
          };

          const redraw = () => {
            const { g, W, H } = prep(cv2);
            const hist = slice(range);
            const BIG = true; // the fullscreen read: heavier lines, bigger type
            if (kind === 'pop') {
              const top = topSpecies(hist);
              seriesRow(top.map((name, i) => [name, COLORS[i % COLORS.length]]));
              drawPopulationInto(g, W, H, hist, off, top, BIG, cv2);
            } else if (kind === 'gene') {
              seriesRow(TRAITS.map((t) => [t[0], t[1]]));
              drawGenesInto(g, W, H, hist, off, BIG, cv2);
            } else {
              chips.style.display = 'none';
              drawTreeInto(g, W, H, range, BIG);
            }
          };
          redraw();
          let fc = 0;
          ovApi.onFrame(() => { if (++fc % 10 === 0) redraw(); }); // live, throttled like the pane
        },
      });
    }

    const topSpecies = (hist) => {
      const species = [];
      for (const h of hist) for (const [name] of h.perSpecies) if (!species.includes(name)) species.push(name);
      return species.slice(0, 6);
    };

    function drawPopulation() {
      const { g, W, H } = prep(popCv);
      drawPopulationInto(g, W, H, stats.history(), null, topSpecies(stats.history()));
    }
    function drawPopulationInto(g, W, H, hist, off, top, big = false, hitCv = null) {
      if (hist.length < 2 || !top?.length) return;
      const maxPop = Math.max(10, ...hist.map((h) => h.pop));
      const visible = (name) => !off?.has(name); // muted series flatten, colors stay put
      const X = (i) => (i / (hist.length - 1)) * (W - 16) + 8;
      const Y = (v) => H - 10 - (v / maxPop) * (H - 22);
      const LW = big ? 2.2 : 1;
      const FS = big ? 13 : 11;

      // stacked areas — colors keyed to the full top list so muting never reshuffles
      const stacks = top.map(() => new Array(hist.length));
      for (let i = 0; i < hist.length; i++) {
        let acc = 0;
        const map = new Map(hist[i].perSpecies);
        for (let s = 0; s < top.length; s++) {
          acc += visible(top[s]) ? map.get(top[s]) ?? 0 : 0;
          stacks[s][i] = acc;
        }
      }
      for (let s = 0; s < top.length; s++) {
        if (!visible(top[s])) continue;
        g.beginPath();
        g.moveTo(X(0), Y(0));
        for (let i = 0; i < hist.length; i++) g.lineTo(X(i), Y(stacks[s][i] ?? 0));
        g.lineTo(X(hist.length - 1), Y(0));
        g.closePath();
        g.fillStyle = COLORS[s % COLORS.length] + '44';
        g.fill();
        g.strokeStyle = COLORS[s % COLORS.length];
        g.lineWidth = LW;
        g.stroke();
      }
      // total line + labels
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 1;
      g.beginPath();
      hist.forEach((h, i) => i ? g.lineTo(X(i), Y(h.pop)) : g.moveTo(X(0), Y(h.pop)));
      g.stroke();
      g.fillStyle = 'rgba(200,220,240,0.5)';
      g.font = FS + 'px ui-monospace';
      g.fillText(`max ${maxPop}`, 10, 14);
      g.textAlign = 'right';
      g.fillText(`now ${hist[hist.length - 1].pop}`, W - 10, 14);
      g.textAlign = 'left';
      drawLegendRow(g, W, H, top.map((name, i) => [name, COLORS[i % COLORS.length]]), off, big, hitCv);
    }

    /** r35 the in-canvas legend — clickable. solo on a label, all on nothing.
     * hit boxes land on hitCv.__legend for the overlay's click handler. */
    function drawLegendRow(g, W, H, entries, off, big, hitCv) {
      const fs = big ? 13 : 10;
      g.font = fs + 'px ui-monospace';
      const y = H - (big ? 16 : 12);
      let x = 10;
      const boxes = [];
      for (const [name, color] of entries) {
        const w = g.measureText(name).width + 16;
        if (x + w > W - 8) break;
        g.fillStyle = off?.has(name) ? 'rgba(150,170,190,0.35)' : (color ?? 'rgba(200,220,240,0.8)');
        g.fillRect(x, y - 7, 8, 3);
        g.fillStyle = off?.has(name) ? 'rgba(150,170,190,0.5)' : 'rgba(220,235,245,0.85)';
        g.fillText(name, x + 12, y - 2);
        boxes.push({ x, y: y - 2, w, name, all: entries.map((e) => e[0]) });
        x += w + 10;
      }
      if (hitCv) hitCv.__legend = boxes;
      if (off?.size) {
        g.fillStyle = 'rgba(160,190,210,0.4)';
        g.fillText('click a label to solo · click elsewhere for all', W - 10 - g.measureText('click a label to solo · click elsewhere for all').width, y - 2);
      }
    }

    const TRAITS = [
      ['size', '#c88fd1'], ['speed', '#7ab8ff'], ['diet', '#9fdc7a'],
      ['aggression', '#e5c07b'], ['vision', '#56c8d8'], ['brain', '#ff9d76'],
    ];
    function drawGenes() {
      const { g, W, H } = prep(geneCv);
      drawGenesInto(g, W, H, stats.history(), null);
    }
    function drawGenesInto(g, W, H, hist, off, big = false, hitCv = null) {
      if (hist.length < 2) return;
      const LW = big ? 2.4 : 1.6;
      // normalise each trait to its observed min/max for shape-reading
      for (const [key, color] of TRAITS) {
        if (off?.has(key)) continue;
        const vals = hist.map((h) => h.avg[key] ?? 0);
        const lo = Math.min(...vals), hi = Math.max(...vals) || 1;
        g.strokeStyle = color; g.lineWidth = LW;
        g.beginPath();
        vals.forEach((v, i) => {
          const x = (i / (vals.length - 1)) * (W - 16) + 8;
            // r47: the plot reserves the legend strip (bottom ~28px) — the
            // lines' old H-10 floor ran the troughs through the label text
            const y = H - 28 - ((v - lo) / (hi - lo || 1)) * (H - 44);
          i ? g.lineTo(x, y) : g.moveTo(x, y);
        });
        g.stroke();
      }
      // r35: the legend ALWAYS draws now — it is the filter, not a caption
      drawLegendRow(g, W, H, TRAITS, off, big, hitCv);
    }

    function drawSpecies() {
      const living = ecology.living().sort((a, b) => b.count - a.count).slice(0, 14);
      const sum = stats.summary();
      if (sum) {
        summaryEl.innerHTML =
          chip('🐾 population', sum.pop) + chip('↑ peak', sum.peakPop) +
          chip('🧬 species', `${sum.species}/${sum.speciesEver}`) +
          chip('🪦 extinctions', sum.extinctions) +
          chip('🐣 births', sum.births) + chip('⚰ deaths', sum.deaths);
      }
      tableEl.innerHTML = living.map((sp) => `
        <div class="sp-row">
          <span class="sp-dot" style="background:hsl(${sp.hue},70%,55%)"></span>
          <b>${sp.name}</b>
          <span class="muted">${sp.parent ? 'bud of ' + sp.parent : 'genesis'} · tick ${sp.born}</span>
          <span class="sp-count">${sp.count}</span>
        </div>`).join('') || '<span class="muted">extinction watch…</span>';
    }
    const chip = (k, v) => `<span class="chip big">${k} <b>${v}</b></span>`;

    // -- phylogeny: species buds as a tree. x = birth, y = lineage depth. --------
    function drawTree() {
      const { g, W, H } = prep(treeCv);
      drawTreeInto(g, W, H, 0);
    }
    function drawTreeInto(g, W, H, rangeTicks, big = false) {
      const species = ecology.species;
      if (!species.length) return;
      const t1 = Math.max(species.reduce((m, s) => Math.max(m, s.born), 0), ctx.kernel.get('time')?.tick ?? 1, 1);
      const t0 = rangeTicks ? Math.max(0, t1 - rangeTicks) : species.reduce((m, s) => Math.min(m, s.born), Infinity);
      const shown = species.filter((s) => s.born >= t0 || s.count > 0 || !s.extinct);
      if (!shown.length) return;
      const depthOf = (sp) => {
        let d = 0, s = sp, guard = 0;
        while (s?.parent && guard++ < 32) {
          s = species.find((x) => x.name === s.parent);
          if (!s) break;
          d++;
        }
        return d;
      };
      const maxDepth = Math.max(1, ...shown.map(depthOf));
      const X = (t) => 8 + ((t - t0) / (t1 - t0 || 1)) * (W - 20);
      const Y = (d) => 14 + (d / maxDepth) * (H - 30);
      const byName = new Map(species.map((s) => [s.name, s]));
      const placed = []; // label boxes: [x0, yBaseline, x1] — same-tick buds collide else (r27)

      // edges parent → child
      for (const sp of shown) {
        if (!sp.parent) continue;
        const par = byName.get(sp.parent);
        if (!par || !shown.includes(par)) continue;
        g.strokeStyle = 'rgba(150,180,200,0.25)';
        g.lineWidth = 1;
        g.beginPath();
        const x1 = X(par.born), y1 = Y(depthOf(par)), x2 = X(sp.born), y2 = Y(depthOf(sp));
        // elbow connector: birth of parent → rise → birth of child
        g.moveTo(x1, y1); g.lineTo(x2 - 6, y1); g.lineTo(x2, y2 - 3);
        g.stroke();
      }
      // nodes: dot sized by peak population; hollow when extinct
      for (const sp of shown) {
        const x = X(sp.born), y = Y(depthOf(sp));
        const r = 2.5 + Math.min(6, Math.sqrt(sp.peak ?? sp.count ?? 1));
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
        if (sp.extinct) {
          g.strokeStyle = `hsl(${sp.hue},70%,55%)`; g.lineWidth = 1.2; g.stroke();
        } else {
          g.fillStyle = `hsl(${sp.hue},70%,55%)`; g.fill();
        }
        if (sp.count > 0 || sp === shown[shown.length - 1]) {
          g.fillStyle = 'rgba(220,235,245,0.75)';
          g.font = (big ? 12 : 10) + 'px ui-monospace';
          g.textAlign = 'left';
          // collision pass: genesis buds share tick 0 AND depth 0 - the
          // r27 mash. walk the label down until its box is free.
          const lx = x + r + 2, lw = g.measureText(sp.name).width;
          let ly = y + 2.5;
          for (let guard2 = 0; guard2 < 6; guard2++) {
            const hit = placed.some(([bx0, by, bx1]) => lx < bx1 && lx + lw > bx0 && Math.abs(ly - by) < 10);
            if (!hit) break;
            ly += 11;
          }
          placed.push([lx, ly, lx + lw]);
          g.fillText(sp.name, lx, ly);
        }
      }
      g.fillStyle = 'rgba(160,190,210,0.4)';
      g.font = '10px ui-monospace';
      g.fillText(`tick ${Math.round(t0)}`, 8, H - 3);
      g.textAlign = 'right';
      g.fillText(`tick ${t1}`, W - 8, H - 3);
      g.textAlign = 'left';
    }

    // -- hall of fame ------------------------------------------------------------
    function drawHall() {
      const hall = ecology.hall?.() ?? {};
      const rows = [
        ['👵 eldest', hall.oldest, (c) => `${c.species?.name ?? '?'} · age ${Math.floor(c.age)}`],
        ['⚔️ top killer', hall.killer, (c) => `${c.species?.name ?? '?'} · ${c.kills} kills`],
        ['🌸 prolific mother', hall.mother, (c) => `${c.species?.name ?? '?'} · ${c.children} children`],
      ];
      hallEl.innerHTML = rows.map(([k, c, f]) =>
        `<div class="hall-row" ${c?.id ? `data-id="${c.id}" data-tip="click — follow ${c.id}"` : ''}><span class="hk">${k}</span><span class="hv">${c ? `<b>${c.id ?? c.name ?? 'champion'}</b> · ${f(c)}` : '<span class="muted">the stage awaits</span>'}</span></div>`
      ).join('');
    }

    ctx.log('info', 'charts ready', 'charts');
  },
};
