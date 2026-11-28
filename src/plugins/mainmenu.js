// src/plugins/mainmenu.js — the front door. A launch overlay (Continue / Save /
// Load / Creature creator / New world) and the ☰ re-open chip; plus the
// MENAGERIE: creatures designed in the creator persist to localStorage and
// spawn from the 🥚 menu (ui reads menagerie.list(); the 'custom' tool carries
// the genome — scenario places it). The creator edits GENES, so everything
// downstream (phenotype, species, inheritance) stays on the one path.
//
// Body preview: an honest parametric glyph from the live genes (hue/size/legs/
// spikes/fins/eyes/gait) — the genome made visible, not the in-game sprite.
// Brain tab: hidden-width slots + memory, previewed by the real connectome
// renderer on a freshly minted brain of that shape.

import { RANGES, N_GENES, GENE_NAMES, randomGenome } from '../core/genome.js';
import { createBrain, complexity } from '../core/neural.js';
import { renderBrainInto } from '../ui/brainview.js';
import { dial, mini } from '../ui/atoms.js'; // r116 the atom dedup
import { brainsprite as B } from '../ui/brainsprite.js'; // the Creature Studio stage — the skin, the game's own render path
import { planFromGenes, geneSeed, FOUNDER_VISUAL } from '../core/brainplan.js'; // genome → skin plan, the same bridge the world runs
import { clamp, makeRng } from '../core/util.js';
import { SANCTUARY_URL } from '../core/links.js'; // the universal href (cr2 P2-11)
import { makeFieldSampler, bandOf, bandRGB, T2BAND, CELL_SIZE } from './terrain.js'; // the terrain math — the preview = the game's own generator, the game's own grid
import pkg from '../../package.json' with { type: 'json' };
import { RUN_KEY, HIST_KEY } from './persistence.js'; // the keys' single source (CR M5)

const LS_KEY = 'brrrains.creatures.v1';
const hasLS = typeof localStorage !== 'undefined';

/** THE DIAL — the one slider component: the label and the value on the head
 *  line (left / right), the full-width track under. The set-row anatomy the
 *  settings screen owns, shared verbatim by the Creature Studio and the
 *  genesis screen — one look, one behavior, everywhere a number is shaped.
 *  Returns { row, head, inp, val, set(v) }; `fmt` renders the value. */
// the gene index map — GENE_NAMES order is the contract (core/genome.js)
export const GENE_IDX = {
  size: 0, speed: 1, vision: 2, diet: 3, aggression: 4, metabolism: 5, libido: 6,
  fear: 7, longevity: 8, hue: 9, pattern: 10, finSize: 11, spikes: 12, eyeSize: 13,
  hidden1: 14, hidden2: 15, visionSpan: 16, care: 17, beg: 18, share: 19, gait: 20,
  limbs: 21, limbLen: 22, loud: 23, mem: 24, hidden3: 25, hidden4: 26, hidden5: 27,
  hidden6: 30, hidden7: 31, hidden8: 32, hidden9: 33, hidden10: 34, hidden11: 35, hidden12: 36, // r42: 28/29 rowEta between
  width: 37, lobes: 38, arms: 39, armLen: 40, fissure: 41, eyes: 42, // r43 the skin block (the audit §5); r44 the count
};
const BODY_GENES = [
  // no `size` — the hairline-baseline law (user): the corpus mass is the genome's business, age/adult in game
  // no spikes/finSize — the teeth law reads the genes; no dial (the audit's verdict, user-ok)
  ['hue', 'hue'], ['pattern', 'pattern (the skin folds)'], ['width', 'width (the mass)'],
  ['lobes', 'lobe baseline'], ['fissure', 'fissure (the hemispheres)'], ['eyeSize', 'eye size'], ['eyes', 'eye count'],
  ['gait', 'speed'], ['limbs', 'leg pairs'], ['limbLen', 'leg length'], ['arms', 'arm pairs'], ['armLen', 'arm length'],
  ['diet', 'diet (herbivore ↔ carnivore)'], ['aggression', 'aggression'], ['metabolism', 'metabolism'],
  ['libido', 'libido'], ['vision', 'vision (range)'], ['visionSpan', 'vision arc'],
];
// r42: the genome carries TWELVE width slots (indexes 30+ appended past the
// hard-coded pheno/rowEta core) — the creator's ceiling tracks it.
export const HIDDEN_KEYS = ['hidden1', 'hidden2', 'hidden3', 'hidden4', 'hidden5', 'hidden6', 'hidden7', 'hidden8', 'hidden9', 'hidden10', 'hidden11', 'hidden12'];
const rangeOf = (key) => RANGES[key] ?? [0, 1];
export const geneToUnit = (key, v) => { const [lo, hi] = rangeOf(key); return Math.min(1, Math.max(0, (v - lo) / ((hi - lo) || 1))); };
export const unitToGene = (key, u) => { const [lo, hi] = rangeOf(key); return lo + (hi - lo) * u; };

// THE SHARED SCREEN CHROME (user): one head, one foot — every nested screen
// (the studio, the map editor, ...) wears the same layout: the tight title, the
// optional corner x, the bottom toolbar with uniformly padded buttons. the
// padding/the geometry live HERE, never per-view.
function mmHead(titleText, onClose) {
  const head = document.createElement('div');
  head.className = 'cc-head';
  const h = document.createElement('h3');
  h.textContent = titleText;
  head.appendChild(h);
  if (onClose) {
    const x = document.createElement('button');
    x.className = 'mini mm-x'; x.textContent = '✕'; x.type = 'button';
    x.title = 'back to the main menu';
    x.onclick = onClose;
    head.appendChild(x);
  }
  return { head, title: h };
}
function mmFoot(...left) {
  const foot = document.createElement('div');
  foot.className = 'cs-foot';
  const right = document.createElement('div');
  right.className = 'cc-actions';
  foot.append(...left.filter(Boolean), right);
  return { foot, right };
}

export const mainMenuPlugin = {
  id: 'mainmenu',
  version: '1.0.0',
  requires: ['ui', 'time'],
  setup(ctx) {
    const kernel = ctx.kernel;
    if (!hasLS || typeof document === 'undefined') return;

    // ── the menagerie: the creator's saves, the spawn menu's stock ──────────
    const loadAll = () => { try { return JSON.parse((localStorage.getItem(LS_KEY) ?? localStorage.getItem('emojai.creatures.v1')) ?? '[]'); } catch { return []; } } // ?? legacy: the menagerie survives
    const store = (a) => localStorage.setItem(LS_KEY, JSON.stringify(a));
    const menagerie = {
      list: () => loadAll(),
      save(rec) {
        const all = loadAll().filter((r) => r.id !== rec.id);
        all.push(rec); store(all);
        ctx.emit('ui:toast', { message: `🧬 ${rec.name} saved to the menagerie` });
        ctx.emit('mm:menagerie', {}); // the spawn menu re-renders on the ping
      },
      remove: (id) => store(loadAll().filter((r) => r.id !== id)),
      exportJson: (rec) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(rec, null, 2)], { type: 'application/json' }));
        a.download = `brrrains-creature-${(rec.name ?? 'creature').replace(/\W+/g, '-')}.json`;
        a.click();
      },
      importJson: (text) => {
        try {
          const parsed = JSON.parse(text);
          // r42: legacy 30-gene records pad — the deep slots default absent
          if (!Array.isArray(parsed.genes) || !parsed.genes.length || parsed.genes.length > N_GENES) return null;
          const padded = new Float32Array(N_GENES); padded.set(parsed.genes);
          const rec = { ...parsed, genes: [...padded] };
          rec.id ??= 'c' + Date.now().toString(36);
          rec.name = String(rec.name ?? '').trim().slice(0, 24) || 'imported'; // the creator's clamp — the spawn row innerHTMLes it (CR)
          const sN = Number(rec.seed); rec.seed = Number.isFinite(sN) && sN > 0 ? Math.min(999999, Math.round(sN)) : undefined; // r115j: the seed round-trips clean
          menagerie.save(rec);
          return rec;
        } catch { return null; }
      },
    };

    ctx.provide(menagerie);

    // ── creator state ──────────────────────────────────────────────────────────
    const rand = Math.random;
    // the size law (user): NO studio dial — the corpus mass is the genome's
    // business (age/adult in game). the studio pins the sane founder baseline
    // with hairline jitter only; the slider list never offers it.
    const SIZE_BASE = 0.4444, SIZE_HAIRLINE = 0.04; // founder pheno 5.67 → plan 1.0 ±7%
    // THE DEFAULT DESIGN (user): the studio OPENS on it — no randomisation at
    // load. the best visual human: the plan0 pink biped — 1 leg pair, 1 arm
    // pair, 1 eye pair, the sane mass/lengths — everything untyped at the
    // balanced mid. the randomise body is the only roller, and it is SEEDED.
    const DEFAULT_GENES = (() => {
      const g = new Array(N_GENES).fill(0.5);
      // the pins — RAW genes, and the dial now reads raw too (the identity
      // pair): the r45 defaults (user) sit ON THE DIALS — lobe baseline 85,
      // leg length 25, arm length 25, 2 eyeballs of 6; the ur-biped + pink
      const pin = { size: 0.4444, hue: 350 / 360, pattern: 0.7733, eyeSize: 1, eyes: 0.2, lobes: 0.85, limbs: 0.1, limbLen: 0.25, arms: 0.1, armLen: 0.25, visionSpan: 0.3, mem: 0.25 };
      for (const [k, v] of Object.entries(pin)) g[GENE_IDX[k]] = v;
      return g;
    })();
    const baseGenes = () => DEFAULT_GENES.slice();
    // the seeded roller (user): the same seed, the same body — the map creator's law
    const freshGenes = (seed) => {
      const rng = seed == null ? rand : (() => { let s = (seed | 0) || 1; return () => ((s = Math.imul(s ^ s >>> 15, s | 1) + 0x6D2B79F5 | 0), ((s ^ s >>> 7) >>> 0) / 4294967296); })();
      const g = Array.from({ length: N_GENES }, () => 0.1 + rng() * 0.8);
      g[GENE_IDX.size] = SIZE_BASE + (rng() * 2 - 1) * SIZE_HAIRLINE;
      return g;
    };
    let genes = baseGenes();
    let name = 'crafted-' + rand().toString(36).slice(2, 6);
    let layers = [12, 8]; // the designer's hidden stack — genes 14/15/25..
    let mem = 3;

    const genesWithBrain = () => {
      const g = [...genes];
      // r42 FIX: store the UNIT (geneToUnit) — the r35 code fed the raw width
      // to unitToGene and every spawned brain decoded width²·range wide
      // (4884-neuron layers). geneToUnit clamps; legacy records heal on re-save.
      layers.forEach((w, k) => { const key = HIDDEN_KEYS[k]; if (key) g[GENE_IDX[key]] = geneToUnit(key, Math.round(w)); });
      // r42: zero EVERY trailing slot (the old code forced hidden2 only —
      // a shortened stack kept stale deeper widths and the collapse law
      // never saw them). contiguous zeros = the genome's own law.
      for (let k = layers.length; k < HIDDEN_KEYS.length; k++) g[GENE_IDX[HIDDEN_KEYS[k]]] = 0;
      g[GENE_IDX.mem] = geneToUnit('mem', mem);
      return g;
    };
    const layersFromGenes = (g) => {
      const widths = HIDDEN_KEYS.map((key) => lerpRange(key, g[GENE_IDX[key]] ?? 0));
      const out = [];
      for (const w of widths) { if (!w) break; out.push(w); } // 0 collapses — the genome's law
      return out.length ? out : [8];
    };
    const lerpRange = (key, g) => { const [lo, hi] = rangeOf(key); return Math.round(lo + (hi - lo) * g); };


    /** THE CREATURE STAGE — the genome through the same bridge the world runs
     * (planFromGenes → sprite+live): the honest skin, four sides, walking.
     * Retires the parametric glyph — the preview IS the game's creature now. */
    let stagePlan = null, stageKey = '';
    let isleCv = null; // the pedestal — ONE static isle: the map painter's own render of a tiny grass world. no gene reads — slider-proof (the user's law)
    function theIsle() {
      if (isleCv) return isleCv;
      const cv = document.createElement('canvas');
      cv.width = 340; cv.height = 230;
      // the painted-miniature base (user): a ROUND plateau through the SAME
      // engine — the radial dome falls to a sea ring, the beach reads as the
      // base's sand rim; tall enough to show the pedestal's sides
      const dome = (u, v) => {
        const d = Math.hypot((u - 0.5) * 1.05, (v - 0.5) * 1.2);
        return 0.3 + 0.5 * Math.max(0, 1 - d / 0.6) ** 1.2; // the wide plateau — the sea only traces the rim
      };
      paintTerrain(cv, { elev: dome, moist: () => 0.92 }, 0.22, 0, 0.5, 16 * 20, 11 * 20, 1, 0, 0, 0.35);
      isleCv = cv;
      return cv;
    }
    function paintStage(cv, t) {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const bw = cv.clientWidth, bh = cv.clientHeight; // the box is the truth — the flexed slot's, per frame
      if (bw && bh && (Math.abs(cv.width - bw * dpr) > 2 || Math.abs(cv.height - bh * dpr) > 2)) {
        cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr);
      }
      const W = cv.width / dpr, H = cv.height / dpr;
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H); // no dark slab — the panel's own surface carries the stage (user)
      const key = `${genes.join(',')}|${layers}|${mem}`; // the brain shape rides the key — the folds follow the designed mind
      if (key !== stageKey) {
        try {
          stagePlan = planFromGenes([...genes], {
            mass: 1.2, // the founder body's mass — the studio stops previewing the slim mass-1 lie (the audit §5)
            complexity: (() => { try { return complexity(brainPreview) || 9; } catch { return 9; } })(), // the DESIGNED mind's own folds law
          });
        } catch { stagePlan = null; }
        stageKey = key;
      }
      if (!stagePlan) return;
      const gaitU = genes[GENE_IDX.gait] ?? 0.5;
      const gaitPh = RANGES.gait[0] + (RANGES.gait[1] - RANGES.gait[0]) * gaitU; // the phenotype's own lerp — the stride the gene buys
      const f = Math.floor(t / (130 * 1.45 / gaitPh)) % B.FRAMES; // the user's pace, founder-anchored, now GAIT-scaled (the gene strides; the game cadences by effort — the audit's note)
      const cw = W / 4, ch = H, k = Math.min(cw / 190, ch / 205); // ONE row of four (user): smaller, inline — the whole turn in a glance
      for (let v = 0; v < 4; v++) {
        const cx = cw / 2 + v * cw, cy = ch / 2 + 8;
        // the isle — the painter's own tiny grass world, static underfoot; the hue reads the CREATURE, never the ground (user)
        const iv = theIsle(), iw = 150 * k, ih = (iv.height * iw) / iv.width;
        g.save(); g.beginPath(); g.ellipse(cx, cy + 9 * k, iw / 2, ih / 2, 0, 0, 6.2832); g.clip(); // the ROUND base — no dark canvas corners (the square-kill, user)
        g.drawImage(iv, cx - iw / 2, cy + 9 * k - ih / 2, iw, ih);
        g.restore();
        // the vision cone — the ground-projected sensor wedge in the game's own
        // iso projection (render-iso's vx/vy), the retinovue geometry, alpha
        // (the user's ask): the range sets the reach, the arc the spread; the
        // back views wear it honestly — the blind side shows.
        const vU = genes[GENE_IDX.vision] ?? 0.5, spU = genes[GENE_IDX.visionSpan] ?? 0.5;
        const vN = clamp(vU, 0, 1), spN = clamp(spU, 0, 1); // the raw unit, belt-clamped — the dial stores raw now (the identity pair)
        const vis = RANGES.vision[0] + (RANGES.vision[1] - RANGES.vision[0]) * vN;
        const span = RANGES.visionSpan[0] + (RANGES.visionSpan[1] - RANGES.visionSpan[0]) * spN;
        const cr = Math.max(12, (vis / RANGES.vision[1]) * 82) * k; // the reach IS the radius: 70..260 → 22..82·k, a 3.7× sweep the eye sees (was 14+20·vN — the dial's half-life)
        const th = [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2][v]; // the view quadrant's bisector — viewOf's own law (SE/SW/NW/NE), the wedge == the nose, proven not squinted
        g.save(); g.translate(cx, cy + 2 * k);
        g.beginPath(); g.moveTo(0, 0);
        for (let tt = -span / 2; tt <= span / 2 + 1e-4; tt += Math.max(0.04, span / 24)) {
          const a = th + tt;
          g.lineTo((Math.cos(a) - Math.sin(a)) * cr, ((Math.cos(a) + Math.sin(a)) * cr) / 2);
        }
        g.closePath();
        g.fillStyle = 'rgba(140,200,255,.10)'; g.fill();
        g.strokeStyle = 'rgba(140,200,255,.4)'; g.lineWidth = 1; g.stroke();
        g.restore();
        const spr = B.sprite(stagePlan, v, f, 1, 1);
        const ssc = stagePlan.size ?? 1; // the game's K law — the box scales the MASS (size was res-only here: the invisible-dial lie, user)
        g.fillStyle = 'rgba(128,128,128,.16)'; g.beginPath(); g.ellipse(cx, cy, 30 * k * ssc, 10 * k * ssc, 0, 0, 6.2832); g.fill();
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; // the smooth downscale — the pixelation was the nearest-neighbor flag (user)
        g.drawImage(spr, cx - 85 * k * ssc, cy - 140 * k * ssc, 170 * k * ssc, 160 * k * ssc);
        const A = B.anchors(stagePlan, v, 1, f);
        const bt = (t / 1000 + v * 1.31) % 3.9; // the blink clock — phase-offset per view, a 160ms close-reopen every ~3.9s (user: the studio blinks)
        const blink = bt < 0.16 ? Math.sin((bt / 0.16) * Math.PI) : 0;
        g.save(); g.translate(cx, cy); g.scale(k * ssc, k * ssc); // the live marks ride the mass-scaled box — the mouth lands on the face
        B.live(g, stagePlan, A, { mood: .35, blink }, 1);
        g.restore();
      }
      g.textAlign = 'left';
    }

    let brainPreview = null;
    const remintBrain = () => { try { brainPreview = createBrain({ h: layers.map((w) => Math.max(1, Math.round(w))), mem }, rand); } catch { /* never */ } };

    // ── the overlay shell ───────────────────────────────────────────────────────
    // r37 THE FLOW LAW: the simulation does not exist until the user starts
    // it. `gameLive()` is DERIVED (clock moved or life exists) — no flag to
    // desync with ?nomenu boots or restores. The menu is the pause screen.
    const gameLive = () => {
      const t = kernel.get('time'), w = kernel.get('world');
      return (t?.tick ?? 0) > 0 || (w?.count('creature') ?? 0) > 0;
    };
    /** fresh genesis in place: clear the entity planes, run the populate
     *  phase (ecology founders + flora orchard/understory + share dna), zero
     *  the clock, run. The booted terrain stays — the menu previewed it. */
    const prepareWorld = () => {
      kernel.get('persistence')?.remember?.('superseded'); // r49: a lived world ends here — the library remembers it
      const world = kernel.get('world');
      kernel.get('creature')?.releaseAll?.(); // the SoA drains BEFORE the index clear — no ghost populations (error-paths IMP2 twin)
      for (const k2 of ['creature', 'corpse', 'item', 'tree', 'shrub', 'plant']) world.clear(k2);
      kernel.get('ecology')?.hydrate?.({ species: [], stats: {}, genealogy: [] }); // a new tree of life
      kernel.get('time')?.reset?.(); // BEFORE the populate — life is born on the reset's ph=0 classify, not the previous session's wave (r57.13)
      kernel.get('time')?.pause?.(); // r114f: NOTHING runs between Next and Start — the clock waits on the roster's button (the user: no background game)
    };
    /** r114c the two-stage genesis: the map bakes at NEXT, the population
     *  lands at START — the roster screen owns the species between them. */
    const beginRun = (kind) => {
      kernel.runPhase('boot:populate');
      kernel.get('time')?.resume?.();
      ctx.emit('ui:toast', { message: kind ? `🌱 a ${kind} genesis` : '🌱 a new genesis' });
    };
    const startNew = (kind) => { prepareWorld(); beginRun(kind); }; // the one-shot path
    const resumeRun = () => kernel.get('time')?.resume?.();
    const loadRun = () => {
      const ok = kernel.get('persistence')?.restoreNow?.();
      if (ok) kernel.get('time')?.resume?.();
      return !!ok;
    };

    // ── r114c/e the founding roster — the HoMM war-table ───────────────────
    // Stage two of the new game: the map baked at Next; this screen is the
    // roster table — one row per founding species (#, live sprite preview,
    // name, founder seed, brain shape), ✕ strikes a row, and under the table
    // the two levers: pull from the menagerie, or forge in the Studio (its
    // save returns HERE, as a row). Back re-opens the map; Start hands the
    // table to ecology and populates the world from it.
    let rosterRows = [], rosterSeq = 0, rosterTouched = false, rosterAuto = null, pendingKind = '';
    let pendingWorld = null; // r114g: the map intent — NOTHING bakes until the roster's Start (the user: no world before the button)
    let creatorFrom = null; // r114f: the esc layer reads it — the forge folds to the table, one layer
    const ROSTER_MAX = 6;
    const nextKey = (p) => p + ++rosterSeq;
    const defaultRow = () => ({ key: nextKey('d'), kind: 'default', name: 'default genes', genes: null, seed: '', pop: 20 });
    const rowFromRec = (rec) => ({ key: nextKey('m'), kind: 'menagerie', recId: rec.id, name: rec.name ?? 'kin', genes: rec.genes ?? [], seed: String(rec.seed ?? geneSeed(rec.genes ?? [])), pop: 20 }); // r115h: the record's own creation seed — the studio's, not a new hash
    /** the founder face for the default row: the plan0 skin, fixed seed — a
     *  representative of what 'evolved per founder' means. */
    let founderFace = null;
    const founderFaceOf = () => founderFace ?? (founderFace = randomGenome(makeRng(20260121), FOUNDER_VISUAL));
    /** the brain-shape line: hidden widths from the genome, the mem gene read. */
    const brainLine = (genes) => {
      const w = layersFromGenes(genes ?? []);
      const mem = 2 + Math.round((genes?.[GENE_IDX.mem] ?? 0.5) * 4); // RANGES.mem 2..6
      return w.length ? `${w.length} hidden · ${w.join('/')} · mem ${mem}` : 'the dense default';
    };
    const hueOf = (genes) => `hsl(${Math.round((genes?.[9] ?? 0.55) * 360)},70%,60%)`;
    const seedNum = (v) => { const n = Math.round(+v); return Number.isFinite(n) && n > 0 ? Math.min(999999, n) : null; }; // r115j: the table's coercion, clamped
    const capToast = () => ctx.emit('ui:toast', { message: '🧺 the roster holds six — strike one first' });
    function rosterView(opts = {}) {
      if (opts.kind) pendingKind = opts.kind;
      if (rosterAuto) { // the Studio return: the forge lands as a row
        const rec = menagerie.list().find((r) => r.id === rosterAuto);
        if (rec && rosterRows.length < ROSTER_MAX && !rosterRows.some((r) => r.recId === rec.id)) { const row = rowFromRec(rec); row.fresh = true; rosterRows.push(row); } // r115h: fresh from the forge — its seed unlocked
        rosterAuto = null;
      }
      if (!rosterTouched) { rosterRows.push(defaultRow()); rosterTouched = true; } // the sane first visit
      bodyRef.innerHTML = `
        <div class="mm-hero">
          <div class="mm-logo">🧬 the founding roster</div>
          <div class="mm-sub">who begins the world — up to six species; the map and the clock wait for start</div>
        </div>
        <div class="roster-scroll">
          <div class="roster-table" id="rosterTable">
            <div class="rt-head"><span>#</span><span>species</span><span>name</span><span>founder seed</span><span>brain nn</span><span>pop</span><span></span></div>
          </div>
        </div>
        <div class="roster-add">
          <button type="button" class="add-btn" id="rosterAddM">🧺 add from menagerie ▾</button>
          <button type="button" class="add-btn" id="rosterAddNew">✨ create new species</button>
        </div>`;
      const table = bodyRef.querySelector('#rosterTable');
      const addM = bodyRef.querySelector('#rosterAddM');
      const addN = bodyRef.querySelector('#rosterAddNew');
      const popSlot = document.createElement('div'); popSlot.className = 'rt-pop-slot'; // r115h: the anchor cell — NOT the panel (the old name-collision made the slot absolute itself)
      const pop = document.createElement('div'); pop.className = 'rt-pop'; pop.hidden = true; popSlot.appendChild(pop);
      addM.appendChild(popSlot);
      const count = document.createElement('span'); count.className = 'roster-count';
      const startBtn = document.createElement('button'); startBtn.type = 'button';
      startBtn.className = 'mm-btn primary'; startBtn.textContent = '▶ start';
      startBtn.title = 'seed the table’s species and begin';
      const backBtn = document.createElement('button'); backBtn.type = 'button';
      backBtn.className = 'mini'; backBtn.textContent = '← map';
      backBtn.title = 're-shape the world'; backBtn.onclick = () => show('newgame', { restore: 1 }); // the draft rides along — nothing lost
      const syncCount = () => {
        count.textContent = `${rosterRows.length} / ${ROSTER_MAX} species`;
        count.classList.toggle('full', rosterRows.length >= ROSTER_MAX);
      };
      const drawFace = (cv, genes) => {
        try {
          const plan = planFromGenes(genes);
          const g2 = cv.getContext('2d');
          g2.clearRect(0, 0, 56, 56);
          const spr = B.sprite(plan, 1, 0, 1, 1); // side view, frame 0 — the game's own render path
          g2.imageSmoothingEnabled = true; g2.imageSmoothingQuality = 'high';
          g2.drawImage(spr, 28 - 85 * 0.34, 50 - 140 * 0.34, 170 * 0.34, 160 * 0.34); // the feet-anchor box, cell-tight
        } catch { /* a face less, never a crash */ }
      };
      const rowEl = (row, i) => {
        const tr = document.createElement('div'); tr.className = 'rt-row'; tr.dataset.key = row.key;
        const mode = row.kind === 'default' ? 'default' : row.fresh ? 'fresh' : 'locked'; // r115j: the herds seed themselves, the forge may reroll, the loaded kin are frozen
        tr.style.borderLeftColor = row.genes ? hueOf(row.genes) : 'var(--line, #2a3138)'; // the HoMM banner, the hue gene's own color
        const idx = document.createElement('span'); idx.className = 'rt-idx'; idx.textContent = String(i + 1);
        const cv = document.createElement('canvas'); cv.className = 'rt-cv'; cv.width = 56; cv.height = 56;
        cv.dataset.key = row.key; cv.title = 'the founder skin — the game’s own render';
        const name = document.createElement('input'); name.className = 'rt-name'; name.value = row.name; name.setAttribute('aria-label', 'species name'); // r119-cr N5: the voice's edit-label and the a11y debt, one attr
        name.maxLength = 24; name.spellcheck = false; name.setAttribute('aria-label', 'species name');
        if (row.kind !== 'default') { name.readOnly = true; name.title = 'from the menagerie — the name travels with the genome'; } // r114f: menagerie rows are the saved truth, not editable
        name.oninput = () => { row.name = name.value; };
        const seedWrap = document.createElement('div'); seedWrap.className = 'rt-seed';
        const seed = document.createElement('input'); seed.className = 'rt-seed-in'; seed.type = 'number';
        seed.min = 0; seed.max = 999999; seed.placeholder = 'auto'; seed.value = row.seed;
        seed.setAttribute('aria-label', 'founder seed, blank is random'); seed.title = 'the founders’ variation seed — blank rolls free';
        if (mode === 'default') { seed.disabled = true; seed.title = 'the classic herds seed themselves'; } // r115j
        if (mode === 'locked') { seed.readOnly = true; seed.title = 'the whole-genome hash — locked with the creature'; }
        seed.oninput = () => { row.seed = seed.value; };
        const dice = document.createElement('button'); dice.type = 'button'; dice.className = 'rt-dice';
        dice.textContent = '🎲'; dice.title = 'reroll the founder seed';
        if (mode === 'default') { dice.disabled = true; dice.title = 'the classic herds seed themselves'; } // r115j
        if (mode === 'locked') { dice.disabled = true; dice.title = 'locked — the menagerie genome seeds itself'; }
        if (mode === 'fresh') dice.title = 'variation for THIS genesis — the menagerie record keeps its own hash'; // r115j
        dice.onclick = () => { row.seed = String(1 + ((Math.random() * 999999) | 0)); seed.value = row.seed; };
        seedWrap.append(seed, dice);
        const popWrap = document.createElement('div'); popWrap.className = 'rt-pop-cell';
        const pop = document.createElement('input'); pop.type = 'range'; pop.min = 2; pop.max = 60; pop.step = 1;
        pop.value = row.pop ?? 20; pop.setAttribute('aria-label', 'founding population');
        pop.title = 'how many of this species the genesis births';
        const popVal = document.createElement('span'); popVal.className = 'rt-pop-val'; popVal.textContent = String(pop.value);
        pop.oninput = () => { row.pop = Number(pop.value); popVal.textContent = pop.value; };
        popWrap.append(pop, popVal);
        const brain = document.createElement('span'); brain.className = 'rt-brain';
        brain.textContent = row.kind === 'default' ? 'evolved per founder — the classic herds' : brainLine(row.genes);
        brain.title = brain.textContent; // r115k-cr: the full width list on hover — the cell ellipsizes at 12 slots
        const x = document.createElement('button'); x.type = 'button'; x.className = 'rt-x';
        x.textContent = '✕'; x.title = 'strike this species';
        x.onclick = () => { rosterRows = rosterRows.filter((r) => r.key !== row.key); renderRows(); };
        tr.append(idx, cv, name, seedWrap, brain, popWrap, x);
        return tr;
      };
      const renderRows = () => {
        for (const el of [...table.querySelectorAll('.rt-row, .rt-empty')]) el.remove();
        rosterRows.forEach((row, i) => table.appendChild(rowEl(row, i)));
        if (!rosterRows.length) {
          const e = document.createElement('div'); e.className = 'rt-empty';
          e.textContent = 'an empty table begins the classic herds — add a species, or press start';
          table.appendChild(e);
        }
        for (const cv of table.querySelectorAll('canvas.rt-cv')) {
          const row = rosterRows.find((r) => r.key === cv.dataset.key);
          if (row) drawFace(cv, row.genes ?? founderFaceOf());
        }
        syncCount();
      };
      const fillPop = () => {
        pop.innerHTML = '';
        const list = menagerie.list();
        if (!list.length) {
          const e = document.createElement('div'); e.className = 'rt-pop-empty';
          e.textContent = 'the menagerie is empty — forge one below';
          pop.appendChild(e); return;
        }
        for (const rec of list) {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'rt-pop-row';
          const d = document.createElement('span'); d.className = 'roster-dot';
          if (Number.isFinite(rec.genes?.[9])) d.style.background = `hsl(${Math.round(rec.genes[9] * 360)},70%,60%)`;
          b.append(d, document.createTextNode(`${rec.name} · ${rec.genes?.length ?? 0} loci`));
          const added = rosterRows.some((r) => r.recId === rec.id);
          if (added) { b.classList.add('added'); b.title = 'already on the table'; }
          b.onclick = () => {
            if (added) return;
            if (rosterRows.length >= ROSTER_MAX) { capToast(); pop.hidden = true; return; }
            rosterRows.push(rowFromRec(rec)); pop.hidden = true; renderRows();
          };
          pop.appendChild(b);
        }
      };
      addM.onclick = (e) => {
        if (e.target?.closest?.('.rt-pop')) return; // r114f: the pop's own clicks bubble here and re-toggle it open — the collapse bug
        if (rosterRows.length >= ROSTER_MAX) { capToast(); return; }
        fillPop(); pop.hidden = !pop.hidden;
      };
      popSlot.onclick = (e) => { if (e.target === popSlot) pop.hidden = true; }; // r115h: a stray slot click folds it too
      addN.onclick = () => show('creator', { from: 'roster' });
      startBtn.onclick = () => {
        startBtn.disabled = true; backBtn.disabled = true; // r115j: the journey is committed — no double genesis, no mid-belt back
        const picked = rosterRows.map((r) => r.kind === 'default'
          ? { kind: 'default', pop: Math.max(2, Math.min(200, r.pop ?? 20)) }
          : { kind: 'menagerie', name: r.name, genes: r.genes, seed: seedNum(r.seed), pop: Math.max(2, Math.min(200, r.pop ?? 20)) });
        if (!picked.length) picked.push({ kind: 'default' }); // the floor — a world never begins empty
        kernel.get('ecology')?.setRoster?.(picked);
        const kind = pendingKind; pendingKind = '';
        // r114g the deferred genesis: the map intent applies HERE — settings,
        // then the rebuild coalesce (the r57 law: populate reads NEW plates,
        // the event is the truth, the belt catches pathology), then drain,
        // populate, resume. Until this click, no world was harmed.
        const eff = pendingWorld; pendingWorld = null;
        if (eff) {
          const S = kernel.get('settings');
          if (S) {
            for (const [k, v] of Object.entries(eff.dials ?? {})) S.set(k, v);
            S.set('terrain.seed', eff.seed);
            S.set('world.width', eff.w); S.set('world.height', eff.h);
            S.set('grove.treeRatio', eff.tree); S.set('grove.shrubRatio', eff.shrub);
          }
        }
        let landed = false, started = false;
        const go = () => {
          if (started) return;
          started = true; clearTimeout(belt); offRebuilt();
          rosterRows = []; rosterTouched = false; // the table empties — the next new game begins clean
          prepareWorld(); // drain + reset + the waiting pause
          beginRun(kind); // populate + resume — the only life this journey births
          close();
        };
        const offRebuilt = ctx.on('terrain:rebuilt', () => { landed = true; go(); });
        const belt = setTimeout(() => { if (!landed) go(); }, 600);
      };
      const { foot, right: footRight } = mmFoot(backBtn);
      const wrap = document.createElement('span'); wrap.className = 'cc-actions'; // the foot's right flex — count hugs start
      wrap.append(count, startBtn);
      footRight.append(wrap);
      bodyRef.appendChild(foot);
      const prevPD = root.onpointerdown; // r115h: a click anywhere outside the pop folds it — the menu law of popovers
      root.onpointerdown = (e) => {
        if (!pop.hidden && !pop.contains(e.target) && e.target !== addM && !addM.contains(e.target)) pop.hidden = true;
        prevPD?.(e);
      };
      renderRows();
    }

    const ovFrames = []; // the creator's live previews; cleared per view
    let root = null, bodyRef = null;
    // silent mode: the teardown inside show() — the successor pings for itself,
    // a phantom no-menu ping here would stamp the assistant's screen-sense
    // 'game' and burn its cooldown before the REAL view's greet (r119-cr1)
    const close = (silent = false) => { ovFrames.length = 0; root?.remove(); root = null; bodyRef = null; if (!silent) ctx.emit('mm:ctx', { id: null }); syncHome(); };
    /** the front-door gate: the game chrome (hud, toolbar, panel, minimap)
     *  renders ONLY while a run lives. the pre-game menus sit on a bare,
     *  blurred world — no dead UI behind the glass. */
    const syncHome = () => document.body.classList.toggle('menu-home', !!(document.getElementById('mainmenu') || document.getElementById('boot')) && !gameLive()); // r115: the boot overlay counts as the front door — the hud (minimap too) stays hidden through the fade
    const show = (view, opts = {}) => {
      close(true); // r119-cr1: silent — the ping below is the transition's one voice
      root = document.createElement('div');
      root.id = 'mainmenu';
      if (view !== 'menu') root.classList.add('mm-full');
      root.innerHTML = `<div class="mm-card"></div>`;
      root.dataset.view = view;
      document.body.appendChild(root);
      ctx.emit('mm:ctx', { id: null }); // AFTER the attach — the derivation reads this very root
      syncHome();
      // the backdrop dismisses only a PAUSE menu (the game waits, ⏸ chip
      // visible); a fresh front door is sticky — no locked-out state
      root.onpointerdown = (e) => { if (e.target === root && gameLive()) close(); };
      bodyRef = root.querySelector('.mm-card');
      if (view === 'creator') {
        // the DEFAULT DESIGN on EVERY entry (user): no last-session memory —
        // the ur-biped genome, a fresh name and seed, the plain brain. the
        // menagerie tab re-loads designs explicitly; the scratch state dies
        // at the door.
        genes = baseGenes();
        name = 'crafted-' + rand().toString(36).slice(2, 6);
        layers = [12, 8]; mem = 3;
        creatorView(opts);
      }
      else if (view === 'newgame') newgameView(opts);
      else if (view === 'roster') rosterView(opts);
      else if (view === 'settings') settingsView(opts);
      else if (view === 'histories') historiesView();
      else menuView();
    };

    // r113 the programmatic menu-bridge: the in-game surfaces (the chat, the
    // ✨ weaver) pause the world and land the user on the asked screen — the
    // menu-law (the world waits, paused) applies to descendants too. setup-
    // level, NOT menuView: ?nomenu boots never render the menu, and the
    // first chat-send must already redirect (the view-scope reg was silent).
    ctx.on('mm:goto', ({ view, sub }) => {
      kernel.get('time')?.pause?.();
      show(view, sub ? { sub } : {});
    });

    // r49 the run library: the epitaphs persistence keeps — worlds that
    // lived and ended, read-only (the latest save alone restores)
    function historiesView() {
      const back = document.createElement('button');
      back.className = 'mini'; back.textContent = '← menu';
      back.onclick = () => show('menu');
      const head = document.createElement('div');
      head.className = 'cc-head';
      const title = document.createElement('h3');
      title.textContent = '🕯 the run library';
      head.append(back, title);
      const rows = document.createElement('div');
      rows.className = 'hh-rows';
      const hist = kernel.get('persistence')?.history?.() ?? [];
      rows.innerHTML = hist.length ? hist.map((h) => {
        const d = new Date(h.at);
        const when = d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
        const how = h.how === 'extinct' ? '☠ the last breath — extinction' : '🌱 superseded by a new genesis';
        return `<div class="hh-row"><b>${when}</b><span>${how}</span><span>tick ${h.tick}</span><span>🐾 ${h.pop}</span><span>🧬 ${h.speciesEver}</span><span>🐣${h.births} ⚰${h.deaths}</span><span class="muted">seed ${h.seed ?? '—'}</span></div>`;
      }).join('') : '<p class="muted" style="padding:18px">no worlds yet — the library fills as runs end.</p>';
      const foot = document.createElement('p');
      foot.className = 'muted hh-foot';
      foot.textContent = 'the library remembers; only the latest save restores. 💾 save simulation keeps the living world.';
      bodyRef.append(head, rows, foot);
    }

    // r39 the settings studio: the ui renderer mounts host-agnostic — the
    // SAME registry/sections/subtabs as the old side pane, fullscreen and
    // pause-safe (structural dials want a paused world). `sub` presets the
    // segment — the 🧩 row lands on the plugin inspector.
    function settingsView({ sub } = {}) {
      const back = document.createElement('button');
      back.className = 'mini'; back.textContent = '← menu';
      back.onclick = () => show('menu');
      const head = document.createElement('div');
      head.className = 'cc-head';
      const title = document.createElement('h3');
      title.textContent = '⚙ settings';
      head.append(back, title);
      const host = document.createElement('div');
      host.className = 'settings-host';
      bodyRef.append(head, host);
      kernel.get('ui')?.mountSettings?.(host, { sub });
    }

    // r50 the genesis screen: the world's shape, chosen not launched. The five
    // dial-bundles pin (the dials apply on START, the view is side-effect-free);
    // 🎲 random rolls kind+seed a-fresh per click. Back bottom-left, Start
    // bottom-right — both inline, per the menu law: options never pad the
    // main list, they get a screen with an exit.
    function newgameView(opts = {}) {
      // the preset = [name, tag, dials, seed] — the SIGNATURE seed makes each
      // face a recognizable world (the same map every pick; the deltas read
      // pure; 🎲 random and the seed row vary from there). the params lean
      // hard into each character — the timid spreads all read alike (user).
      const WORLDS = [
        ['standard', 'the balanced default', { sea: 0.29, mtn: 0.12, rich: 0.5, flat: 0.45 }, 12345],
        ['archipelago', 'scattered isles, straits', { sea: 0.48, mtn: 0.1, rich: 0.55, flat: 0.3 }, 2401],
        ['highlands', 'towering rock, narrow vales', { sea: 0.18, mtn: 0.3, rich: 0.45, flat: 0.1 }, 777],
        ['dunes', 'the dry sands, rolling', { sea: 0.24, mtn: 0.04, rich: 0.05, flat: 0.85 }, 7],
        ['lush', 'dense canopy, wet ground', { sea: 0.34, mtn: 0.06, rich: 0.8, flat: 0.4 }, 5555],
      ];
      const EMOJI = ['🌍', '🏝', '⛰', '🏜', '🌿', '🎲']; // the preset faces — the cards wear them at build
      const S = kernel.get('settings');
      let pinned = 0; // the highlighted preset — the dials it wrote are the standing truth
      // r57: the creator births a NEW world — the seed is FRESH per visit (the
      // stale stored seed made the preview describe the LAST world); the pins
      // re-roll on click. the presets pin the SANE size; the dials own custom.
      // r62 one roller, hoisted: every 🎲 site shares the never-0 sentinel
      // (cr2 P2-7 — the raw 1e6 rolls could emit 0, the silent fallback).
      const rollSeed = () => 1 + ((Math.random() * 999999) | 0);
      let curSeed = rollSeed(); // never 0 — the roll-fresh sentinel (the CR)
      const DEF_W = 1800, DEF_H = 1800; // the registry's defaults — the square law (r57.8)
      const DIMS = { w: DEF_W, h: DEF_H };
      // r57.7 the defaults, frozen — the reset's baseline and the slates' seed
      const CUSTOM_DEF = { sea: 0.29, mtn: 0.12, rich: 0.5, flat: 0.45 }; // the slate's own calm start — the registry default stays 0 for the legacy restores (the CR r57.12)
      const custom = { ...CUSTOM_DEF }; // the shape dials' truth — presets write it, the sliders hold it
      const FLORA_DEF = { tree: 0.026, shrub: 0.014 }; // the registry's grove.*Ratio defaults
      const FLORA = { ...FLORA_DEF }; // the plantable-share ratios
      // ── the draft restoration (user): the roster's ←map returns to the
      // world AS SHAPED — the pending intent rebecomes the dials' truth. The
      // fresh path (🌱 new game) clears pendingWorld, so this stays quiet.
      if (opts?.restore && pendingWorld) {
        const d = pendingWorld.dials ?? {};
        custom.sea = d['terrain.sea'] ?? custom.sea;
        custom.mtn = d['terrain.mountains'] ?? custom.mtn;
        custom.rich = d['terrain.richness'] ?? custom.rich;
        custom.flat = d['terrain.flatness'] ?? custom.flat;
        if (Number.isFinite(pendingWorld.w)) DIMS.w = pendingWorld.w;
        if (Number.isFinite(pendingWorld.h)) DIMS.h = pendingWorld.h;
        if (Number.isFinite(pendingWorld.tree)) FLORA.tree = pendingWorld.tree;
        if (Number.isFinite(pendingWorld.shrub)) FLORA.shrub = pendingWorld.shrub;
        if (Number.isFinite(pendingWorld.seed) && pendingWorld.seed >= 1) curSeed = pendingWorld.seed % 1000000 || 1;
      } else if (!opts?.restore) {
        // a fresh visit keeps the LAST draft only when it was not superseded —
        // the menu-door new game already wiped it; nothing to do here.
      }
      // ── the reset: rendered ONLY while the standing values leave the
      // defaults — dims/flora on either tab, the custom dials on theirs.
      // the seed is fate: a reset never re-rolls it.
      const resetBtn = document.createElement('button');
      resetBtn.className = 'mini';
      resetBtn.textContent = '⟲ reset';
      resetBtn.title = 'restore the default shape, size and life density';
      resetBtn.style.display = 'none';
      const near = (a, b) => Math.abs(a - b) < 1e-6;
      const isDirty = () =>
        !(near(DIMS.w, DEF_W) && near(DIMS.h, DEF_H) && near(FLORA.tree, FLORA_DEF.tree) && near(FLORA.shrub, FLORA_DEF.shrub)) ||
        !(near(custom.sea, CUSTOM_DEF.sea) && near(custom.mtn, CUSTOM_DEF.mtn) && near(custom.rich, CUSTOM_DEF.rich) && near(custom.flat, CUSTOM_DEF.flat));
      const syncReset = () => { resetBtn.style.display = isDirty() ? '' : 'none'; };
      resetBtn.onclick = () => {
        Object.assign(DIMS, { w: DEF_W, h: DEF_H });
        Object.assign(FLORA, FLORA_DEF);
        Object.assign(custom, CUSTOM_DEF);
        const vals = { w: DEF_W, h: DEF_H, tree: FLORA_DEF.tree, shrub: FLORA_DEF.shrub, ...custom };
        for (const { key, d } of allDials) d.set(vals[key]);
        pinned = 0; syncCards();
        render(); // the repaint carries the reset's own visibility
      };
      // the sampler cache — one closure per seed; the preview IS the game's
      // generator now (makeFieldSampler), not a lookalike (the e2e law).
      let sampCache = null, sampKey = null;
      const samplerFor = (seed, mtn = 0, flat = 0) => {
        const key = `${seed}:${mtn}:${flat}`;
        if (sampKey !== key || !sampCache) { sampCache = makeFieldSampler(seed, mtn, flat); sampKey = key; }
        return sampCache;
      };
      const { head } = mmHead('🌱 new game — shape the world', () => show('menu')); // the shared chrome + the corner ✕

      // the hero: the seed's terrain, honest iso — the same diamonds the world
      // wears, miniature. re-renders on every pin / roll / slider move.
      const duo = document.createElement('div');
      duo.className = 'cs-duo';
      const prevWrap = document.createElement('div');
      prevWrap.className = 'cs-stage';
      const prevCv = document.createElement('canvas');
      prevCv.width = 960; prevCv.height = 640; prevCv.className = 'cc-canvas ng-canvas';
      prevWrap.appendChild(prevCv);
      const right = document.createElement('div');
      right.className = 'cs-right';
      // the genesis rework (user): NO tabs — the presets live under the map,
      // EVERY dial sits right in named cards. the drag spins the WORLD's
      // GEOMETRY about its vertical (the painter's yaw — heights stay up, the
      // silhouette turns); the rAF coalesce carries it, the data never moves.
      let rot = 0; // the view yaw, radians — a camera orbit, not an edit
      let dragging = false, dragX = 0;
      prevCv.style.cursor = 'grab'; prevCv.style.touchAction = 'none';
      prevCv.addEventListener('pointerdown', (e) => { dragging = true; dragX = e.clientX; prevCv.setPointerCapture?.(e.pointerId); prevCv.style.cursor = 'grabbing'; });
      prevCv.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        rot += (e.clientX - dragX) * 0.006;
        dragX = e.clientX;
        render(); // the yaw is in the paint — geometry turns, occlusion honest
      });
      const endDrag = () => { dragging = false; prevCv.style.cursor = 'grab'; };
      prevCv.addEventListener('pointerup', endDrag);
      prevCv.addEventListener('pointercancel', endDrag);
      const list = document.createElement('div');
      list.className = 'ng-list ng-presets';
      const cards = [];
      const mkCard = (i, name, desc) => {
        const b = document.createElement('button');
        b.className = 'ng-card'; b.type = 'button'; b.dataset.i = i;
        b.innerHTML = `<b>${EMOJI[i] ?? '🗺'} ${name}</b><span>${desc}</span>`;
        b.onclick = () => {
          if (i === 5) {
            // the whole roll EXCEPT the frame (user): the size dials stand as
            // the sliders hold them — random shapes the world, never the map
            for (const [key, , mn, mx, apply] of DIAL_DEFS) {
              if (key === 'w' || key === 'h') continue;
              const v = mn + Math.random() * (mx - mn);
              apply(v); dmap[key].set(v);
            }
            curSeed = rollSeed();
          } else {
            Object.assign(custom, WORLDS[i][2]); // the preset IS the dials — one truth, no tab (short keys = custom's own)
            for (const [k, v] of Object.entries(WORLDS[i][2])) dmap[k]?.set(v);
            curSeed = WORLDS[i][3]; // the signature world — the same map every pick (the sliders/🎲 vary from here)
          }
          pinned = i;
          syncCards(); syncReset(); render();
        };
        return b;
      };
      WORLDS.forEach(([name, desc], i) => list.appendChild(mkCard(i, i === 0 ? 'standard' : name, desc)));
      list.appendChild(mkCard(5, 'random', 'every dial and the seed, rerolled'));
      prevWrap.appendChild(list);
      // ── the right column: EVERY dial, two-up, no tab in sight (user). the
      // presets write into the same `custom` truth — one source, always visible.
      const DIAL_DEFS = [
        ['w', 'map width', 600, 6000, (v) => { DIMS.w = Math.round(v); }, (v) => `${Math.round(v)} u`],
        ['h', 'map depth', 500, 6000, (v) => { DIMS.h = Math.round(v); }, (v) => `${Math.round(v)} u`],
        ['sea', 'sea level', 0, 0.6, (v) => { custom.sea = v; }, (v) => v.toFixed(2)],
        ['mtn', 'highlands', 0, 0.3, (v) => { custom.mtn = v; }, (v) => v.toFixed(2)],
        ['flat', 'flatness (the hill variance)', 0, 1, (v) => { custom.flat = v; }, (v) => v.toFixed(2)],
        ['rich', 'richness', 0, 0.8, (v) => { custom.rich = v; }, (v) => v.toFixed(2)],
        ['tree', 'tree density', 0, 0.12, (v) => { FLORA.tree = v; }, (v) => `${(v * 100).toFixed(1)}%`],
        ['shrub', 'shrub density', 0, 0.08, (v) => { FLORA.shrub = v; }, (v) => `${(v * 100).toFixed(1)}%`],
      ];
      const dmap = {}, allDials = [];
      for (const [key, label, mn, mx, apply, fmt] of DIAL_DEFS) {
        const v0 = key === 'w' ? DIMS.w : key === 'h' ? DIMS.h : key === 'tree' ? FLORA.tree : key === 'shrub' ? FLORA.shrub : custom[key];
        const step = key === 'w' || key === 'h' ? 50 : key === 'tree' || key === 'shrub' ? 0.002 : 0.01;
        const d = dial(label, v0, mn, mx, step, (v) => { apply(v); syncReset(); render(); }, fmt);
        dmap[key] = d; allDials.push({ key, mn, mx, d, apply });
      }
      // ── the seed row: the world's identity, typeable and rerollable — the
      // same closure effDials bakes at start; the input doubles as the copy
      // source (the canvas caption never was selectable) (rooster #4)
      const seedRow = document.createElement('div');
      seedRow.className = 'ng-seed';
      const seedLab = document.createElement('span');
      seedLab.textContent = 'seed';
      const seedInput = document.createElement('input');
      seedInput.type = 'number'; seedInput.min = '1'; seedInput.max = '999999'; seedInput.step = '1';
      seedInput.setAttribute('aria-label', 'world seed'); // r124 a11y residue: the shaper's seed names itself
      seedInput.title = 'the world\u2019s content — the sliders shape it, the 🎲 rerolls it; neither edits the other';
      seedInput.value = curSeed;
      seedInput.onchange = () => {
        const v = Math.round(+seedInput.value);
        if (Number.isFinite(v) && v > 0) curSeed = v % 1e6 || 1; // the roll domain, 1..1e6−1
        seedInput.value = curSeed; // the truth, even after junk
        render();
      };
      const seedRoll = document.createElement('button');
      seedRoll.className = 'mini'; seedRoll.type = 'button';
      seedRoll.textContent = '🎲';
      seedRoll.title = 'a fresh world — the same roll every preset and randomise does';
      seedRoll.onclick = () => { curSeed = rollSeed(); seedInput.value = curSeed; render(); };
      seedRow.append(seedLab, seedInput, seedRoll);
      // ── the two cards: the world's shape vs its life (user) — named, bordered,
      // the dials regrouped. terrain owns the frame and the relief; flora the green.
      const mkGroup = (title, emoji, keys) => {
        const d = document.createElement('div'); d.className = 'ng-group';
        const h = document.createElement('div'); h.className = 'ng-group-h'; h.textContent = `${emoji} ${title}`;
        d.appendChild(h);
        for (const key of keys) d.appendChild(dmap[key].row);
        return d;
      };
      const groups = document.createElement('div');
      groups.className = 'ng-groups';
      groups.append(
        mkGroup('terrain', '🏔', ['w', 'h', 'sea', 'mtn', 'flat', 'rich']),
        mkGroup('flora', '🌿', ['tree', 'shrub']),
      );
      right.append(groups, seedRow); // the seed sinks below the cards (user)
      const syncSeedInput = () => { if (document.activeElement !== seedInput) seedInput.value = curSeed; };

      const back = document.createElement('button');
      back.className = 'mini'; back.textContent = '← menu';
      back.onclick = () => show('menu');
      const start = document.createElement('button');
      start.className = 'mm-btn primary'; start.textContent = 'Next ▶'; // r114c stage one of two — the roster owns Start now
      start.title = 'note the shape, then choose the founders';
      start.onclick = () => {
        const eff = effDials();
        // r114g: PURE INTENT — no settings write, no bake, no drain here. The
        // world the user shaped waits in pendingWorld; the roster's Start
        // applies it, waits the rebuild, and only then populates. The backdrop
        // behind the menus stays whatever the boot blurred.
        pendingWorld = { dials: eff.dials, seed: eff.seed, w: eff.w, h: eff.h, tree: FLORA.tree, shrub: FLORA.shrub };
        show('roster', { kind: eff.name });
      };
      const run = document.createElement('div');
      run.className = 'cc-actions'; // the foot's right flex — the reset hugs the start
      run.append(resetBtn, start);
      const { foot, right: footRight } = mmFoot(back);
      footRight.append(run); // the reset hugs the start — the shared chrome's right flex

      // ── the state → dials/seed, and the honest miniature ──────────────────
      const effDials = () => ({
        name: pinned === 5 ? 'random' : WORLDS[pinned][0],
        seed: curSeed, w: DIMS.w, h: DIMS.h, // the sliders are the truth, always visible (r57.6) — the presets merely write them
        dials: { 'terrain.sea': custom.sea, 'terrain.mountains': custom.mtn, 'terrain.richness': custom.rich, 'terrain.flatness': custom.flat },
      });
      const syncCards = () => {
        list.querySelectorAll('.ng-card').forEach((x) => x.classList.toggle('active', +x.dataset.i === pinned));
      };
      let rafPend = 0;
      function render() { // the rAF coalesce — one paint per frame through the drag (the CR P2#5); the 6k² preview is 90k cells
        if (rafPend) return;
        rafPend = requestAnimationFrame(() => { rafPend = 0; renderNow(); });
      }
      function renderNow() {
        syncSeedInput(); // the seed row mirrors the closure — presets/randomise roll too
        sizeCanvases(); // the bitmap tracks the box — the black fills whatever the layout gives (user)
        const { seed, dials, w, h } = effDials();
        const mtn = dials['terrain.mountains'] ?? .12;
        const flat = dials['terrain.flatness'] ?? .45;
        paintTerrain(prevCv, samplerFor(seed, mtn, flat), dials['terrain.sea'] ?? .3, mtn, dials['terrain.richness'] ?? .5, w, h, seed, FLORA.tree, FLORA.shrub, flat, rot);
        syncReset();
      }
      function sizeCanvases() { // the bitmap = the laid-out box, never a stale 960 — no squash, no gap
        const w = Math.max(320, prevCv.clientWidth | 0), h = Math.max(200, prevCv.clientHeight | 0);
        if (prevCv.width !== w) prevCv.width = w;
        if (prevCv.height !== h) prevCv.height = h;
      }
      // the assistant's map handle — the dials AS tools, the intent AS snapshot
      ctx.emit('mm:ctx', {
        id: 'map',
        snapshot: () => JSON.stringify({ ...custom, ...FLORA, w: DIMS.w, h: DIMS.h, seed: curSeed }),
        tools: [
          {
            name: 'set_parameter',
            description: 'Set one genesis dial. keys: ' + allDials.map((e) => e.key).join(', ') + '. value clamped to the dial range.',
            parameters: { type: 'object', properties: { key: { type: 'string' }, value: { type: 'number' } }, required: ['key', 'value'] },
            run: (K2, a) => {
              const e = allDials.find((x) => x.key === a.key);
              if (!e) return 'no dial ' + a.key + ' — have: ' + allDials.map((x) => x.key).join(', ');
              const v = Math.min(e.mx, Math.max(e.mn, +a.value));
              e.d.set(v); e.apply(v); syncReset(); render();
              return e.key + ' = ' + v;
            },
          },
          {
            name: 'set_seed',
            description: 'Set the world seed (1..999999) — the same seed, the same land.',
            parameters: { type: 'object', properties: { seed: { type: 'integer' } }, required: ['seed'] },
            run: (K2, a) => {
              const s = Math.floor(+a.seed);
              if (!(s >= 1)) return 'seed must be a positive integer';
              curSeed = s % 1000000 || 1;
              seedInput.value = curSeed;
              render();
              return 'seed ' + curSeed;
            },
          },
          {
            name: 'randomize',
            description: 'Reroll every dial (size excepted) and the seed — the random card.',
            parameters: { type: 'object', properties: {} },
            run: () => {
              for (const [key, , mn, mx, apply] of DIAL_DEFS) {
                if (key === 'w' || key === 'h') continue;
                const v = mn + Math.random() * (mx - mn);
                apply(v); dmap[key].set(v);
              }
              curSeed = rollSeed(); pinned = 5;
              syncCards(); syncReset(); render();
              return 'the land rerolled — seed ' + curSeed;
            },
          },
          {
            name: 'read_map',
            description: 'Read the genesis intent: preset name, every dial, the seed.',
            parameters: { type: 'object', properties: {} },
            run: () => JSON.stringify({ preset: pinned === 5 ? 'random' : WORLDS[pinned][0], ...custom, ...FLORA, w: DIMS.w, h: DIMS.h, seed: curSeed }),
          },
        ],
      });
      bodyRef.append(head, duo, foot);
      duo.append(prevWrap, right);
      syncCards();
      render();
      // the world's own seed dial may change the preview — rerender on show is enough
    }

    /** the terrain preview v3 — the GAME'S OWN PIPELINE at the game's own cell
     density: the grid the world boots (ceil(dim/CELL)+1), the same [1,2,1]²
     blur, the same band law, the same terraced relief and wall/light rules.
     the blur was the killer: on a coarse preview grid the kernel spans a
     different world-radius and the lakes classify elsewhere (the user's
     870206 A/B). the preview is literally the game zoomed out — the lakes,
     the biomes and the relief are the same tiles, only fewer px each. */
    function paintTerrain(cv, sampler, sea, mtn, rich, w, h, seedNo, treeR = 0, shrubR = 0, flat = 0, yaw = 0) {
      const g = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      const cols = Math.ceil(w / CELL_SIZE) + 1, rows = Math.ceil(h / CELL_SIZE) + 1;
      const N = cols * rows;
      const E = new Float32Array(N), M = new Float32Array(N);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const i = y * cols + x, u = x / (cols - 1), v = y / (rows - 1);
        E[i] = sampler.elev(u, v);
        M[i] = clamp(sampler.moist(u, v) * 0.7 + rich * 0.5 - 0.1, 0, 1); // the build law
      }
      const blur2 = (F) => { // the game's [1,2,1]² — the SAME world-radius now
        for (let p = 0; p < 2; p++) {
          let A = Float32Array.from(F);
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            const i = y * cols + x, l = x > 0 ? A[i - 1] : A[i], r = x < cols - 1 ? A[i + 1] : A[i];
            F[i] = (l + 2 * A[i] + r) / 4;
          }
          A = Float32Array.from(F);
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            const i = y * cols + x, up = y > 0 ? A[i - cols] : A[i], dn = y < rows - 1 ? A[i + cols] : A[i];
            F[i] = (up + 2 * A[i] + dn) / 4;
          }
        }
      };
      const ER = Float32Array.from(E); // the RAW elevation — the relief's truth; the blur dresses the classify only (the game reliefs raw — r57.11 the z-law mirror)
      blur2(E); blur2(M);
      // r57.10 the game's boot-state passes, verbatim — the identity the e2e caught:
      // the seasonal drift's spatial wave at the birth phase 0 (the meff law, the
      // x-space tide ±.13) and the 3x3 coherence snap (the confetti the majority
      // absorbs). without them the preview classifies a world the game never built.
      const BAND_T = [0, 1, 2, 7, 6, 3, 5, 4]; // band→T, the game's classify table
      const MW = Float32Array.from(M);
      for (let x = 0; x < cols; x++) {
        const wv = Math.sin((x * CELL_SIZE / 900) * Math.PI * 2) * 0.13;
        for (let y = 0; y < rows; y++) { const i = y * cols + x; MW[i] = clamp(M[i] + wv, 0, 1); }
      }
      const TA = new Uint8Array(N);
      for (let i = 0; i < N; i++) TA[i] = BAND_T[bandOf(E[i], MW[i], sea, mtn)];
      const TS = Uint8Array.from(TA); // the 3x3 majority — the game's coherence pass
      {
        const counts = new Uint16Array(8);
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          counts.fill(0);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) counts[TA[ny * cols + nx]]++;
          }
          let best = 0, bestN = 0;
          for (let t = 0; t < 8; t++) if (counts[t] > bestN) { best = t; bestN = counts[t]; }
          TS[y * cols + x] = best;
        }
      }
      let eMax = 0.0001; for (let i = 0; i < N; i++) if (ER[i] > eMax) eMax = ER[i];
      const relief = (e) => Math.round(Math.pow(Math.min(1, e / eMax), 1.5) * 18) / 18; // the game's terrace
      // the YAW — the view turns the WORLD about its vertical (the user's axis):
      // every cell's x,y rotates BEFORE the projection, the height stays z. the
      // geometry, the silhouette and the walls turn; no picture-plane spin.
      const csR = Math.cos(yaw), snR = Math.sin(yaw);
      const RX = new Float32Array(N), RY = new Float32Array(N), DS = new Float32Array(N);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const i = y * cols + x, dx = x - (cols - 1) / 2, dy = y - (rows - 1) / 2;
        RX[i] = dx * csR - dy * snR; RY[i] = dx * snR + dy * csR; DS[i] = RX[i] + RY[i];
      }
      // the layout — the diamond bounding ∝ (cols+rows); the tile px from the
      // width fit; the height scale and the sea inset ride the tile (the game's
      // own proportions: HS≈5.5 tile-heights, the inset ~1/7). the ROTATED
      // footprint drives the fit — the corners swing wide as the world turns.
      const sum = cols + rows;
      let sMin = 1e9, sMax = -1e9, dMax = -1e9;
      for (const ci of [0, cols - 1, (rows - 1) * cols, N - 1]) {
        const s = RX[ci] - RY[ci];
        if (s < sMin) sMin = s;
        if (s > sMax) sMax = s;
        if (DS[ci] > dMax) dMax = DS[ci];
      }
      const tw = Math.min((W * 0.96) / ((sMax - sMin) / 2 + 1.5), 13);
      const th = tw / 2, HS = tw * 5.5 * (1 - 0.65 * flat), INSET = Math.max(1, tw * 0.15); // the amplitude — the whole-map flatness, the game's own law (r57.10)
      const bandA = new Uint8Array(N), zA = new Float32Array(N), zDep = new Float32Array(N);
      let minY = 1e9; const maxY = (dMax * th) / 2 + th;
      for (let i = 0; i < N; i++) {
        const b = T2BAND[TS[i]]; // the snapped type back to its band — the game's own truth
        let z = relief(ER[i]) * HS;
        zDep[i] = z;
        if (b <= 1) z = Math.max(z, sea * HS - INSET); // the water plane — the bed from the shore's height
        bandA[i] = b; zA[i] = z;
        const sy0 = (DS[i] * th) / 2 - z;
        if (sy0 < minY) minY = sy0;
      }
      const ox = W / 2 - ((sMin + sMax) * tw) / 4; // the x-mid of the base diamond
      const oy = H / 2 - (minY + maxY) / 2; // the y-mid of the PAINTED mass
      const hash = (x, y, s = 0) => { const v = Math.sin(x * 12.9898 + y * 78.233 + s * 0.618) * 43758.5453; return v - Math.floor(v); };
      const shade = (t, l) => `rgb(${t.map((v) => Math.min(255, Math.round(v * l))).join(',')})`;
      const mixT = (a, b, t) => a.map((v, k) => Math.round(v + (b[k] - v) * Math.max(0, Math.min(1, t))));
      const qWall = (fill, x1, y1, x2, y2, drop) => { // the wall — the top edge straight down, the occlusion the rest
        g.fillStyle = fill; g.beginPath();
        g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x2, y2 + drop); g.lineTo(x1, y1 + drop);
        g.closePath(); g.fill();
      };
      g.fillStyle = '#14171c'; g.fillRect(0, 0, W, H);
      const hw = tw / 2, hh = th;
      const paintCell = (i, x, y) => {
        const e = E[i], m = MW[i], b = bandA[i];
        const sx = ox + ((RX[i] - RY[i]) * tw) / 2, sy = oy + (DS[i] * th) / 2;
        const z = zA[i], yTop = sy - z;
        const rgb = bandRGB(b, e, m, rich, sea, mtn);
        const isWater = b <= 1; // the beach law — the shore band paints dry sand
        const lit = isWater ? 1 - 0.55 * Math.min(1, Math.max(0, sea - zDep[i] / HS) / 0.22)
                            : (0.86 + 0.28 * (z / HS)) * (0.94 + hash(x, y) * 0.12);
        const top = isWater ? `rgb(${mixT(rgb, [14, 28, 52], 1 - (lit - 0.45) / 0.55).join(',')})` : shade(rgb, lit);
        if (!isWater) { // the walls to the floor — the later tiles' tops occlude
          qWall(shade(rgb, 0.84), sx + hw, yTop + hh, sx, yTop + 2 * hh, z); // the SE — the lit
          qWall(shade(rgb, 0.70), sx - hw, yTop + hh, sx, yTop + 2 * hh, z); // the SW — the deep
        } else { // r50 the water mass — the rim columns show their side, the game's own law (surface→floor, lit .8/shade .55)
          if (x === cols - 1) qWall('rgb(51,94,126)', sx + hw, yTop + hh, sx, yTop + 2 * hh, z);
          if (y === rows - 1) qWall('rgb(35,65,87)', sx - hw, yTop + hh, sx, yTop + 2 * hh, z);
        }
        g.fillStyle = top; g.beginPath();
        g.moveTo(sx, yTop); g.lineTo(sx + hw, yTop + hh); g.lineTo(sx, yTop + 2 * hh); g.lineTo(sx - hw, yTop + hh);
        g.closePath(); g.fill();
        if (b === 6) { // the canopy — the game's own cap
          g.fillStyle = 'rgba(20,40,16,.18)'; g.beginPath();
          g.moveTo(sx, yTop); g.lineTo(sx + hw, yTop + hh); g.lineTo(sx, yTop + 2 * hh); g.lineTo(sx - hw, yTop + hh);
          g.closePath(); g.fill();
        }
        if (b >= 6) { // the flora ghosts — bands 6/7 = FOREST/GRASS, the game's plantable pair; the density dials' verdict at the share law: per-cell hashes thresholded (monotone — a dial adds, never reshuffles)
          const jx = (hash(x, y, seedNo + 7) - 0.5) * tw * 0.5, jy = (hash(x, y, seedNo + 13) - 0.5) * hh;
          if (hash(x, y, seedNo) < treeR) { // the tree — the dark crown
            g.fillStyle = '#25401d';
            g.beginPath(); g.arc(sx + jx, yTop + hh + jy - tw * 0.1, tw * 0.2, 0, 7); g.fill();
          }
          if (hash(x, y, seedNo + 1) < shrubR) { // the shrub — the smaller olive, offset
            g.fillStyle = 'rgba(110,124,60,.9)';
            g.beginPath(); g.arc(sx + jx + tw * 0.16, yTop + hh + jy + tw * 0.12, tw * 0.11, 0, 7); g.fill();
          }
        }
      };
      if (yaw) { // the yawed paint — painter's order = the rotated diagonal (near-last); the silhouette turns honestly
        const ord = Array.from({ length: N }, (_, i) => i).sort((a, b) => DS[a] - DS[b]);
        for (const i of ord) paintCell(i, i % cols, (i / cols) | 0);
      } else {
        for (let s = 0; s < sum - 1; s++) for (let x = 0; x < cols; x++) {
          const y = s - x; if (y < 0 || y >= rows) continue;
          paintCell(y * cols + x, x, y);
        }
      }
    }

    function menuView() {
      const savedN = menagerie.list().length;
      const hasSave = !!localStorage.getItem(RUN_KEY);
      const histN = (() => { try { return (JSON.parse(localStorage.getItem(HIST_KEY) ?? localStorage.getItem('emojai.runhist.v1')) ?? []).length; } catch { return 0; } })();
      const live = gameLive();
      // r41 the menu discipline: every action renders ALWAYS, gated by
      // state — resume/save DISABLE until a run exists (the user's law);
      // labels centred; the footer too; exit at the foot of the list.
      const dis = (cond) => cond ? '' : 'disabled';
      bodyRef.innerHTML = `
        <div class="mm-hero">
          <div class="mm-logo"><img src="src/img/brrrains_typo_transparent_white.png" alt="brrrains" style="height:28px;vertical-align:middle"></div>
          <div class="mm-sub">${live ? 'the world waits, paused' : 'an evolution sandbox — everything is a plugin'}</div>
        </div>
        <div class="mm-grid">
          <button class="mm-btn primary" data-m="resume" ${dis(live)} title="${live ? 'The clock runs again' : 'No run yet — start or load one'}">▶ resume</button>
          <button class="mm-btn ${live ? '' : 'primary'}" data-m="new" title="Shape the world first — terrain, then life. A fresh genesis: founders, orchard, the clock starts">🌱 new game</button>
          <button class="mm-btn" data-m="load" ${dis(hasSave)} title="${hasSave ? 'Resume the saved world' : 'No save yet — a run remembers itself on 💾'}">📂 load simulation</button>
          <button class="mm-btn" data-m="hist" ${dis(histN)} title="${histN ? `${histN} past world${histN === 1 ? '' : 's'} — the library of what lived` : 'No ended runs yet — the library fills when a world breathes its last or is superseded'}">🕯 run history${histN ? ` · ${histN}` : ''}</button>
          <button class="mm-btn" data-m="save" ${dis(live)} title="Checkpoint this run — nothing to save yet if the world never lived">💾 save simulation</button>
          <button class="mm-btn" data-m="creator" title="${savedN ? `${savedN} in the menagerie` : 'Design body, brain and skin'} — creatures spawn from 🥚">🧬 genome studio</button>
          <button class="mm-btn" data-m="settings" title="The world's dials — sectioned, pause-safe, live. Plugins & system live here too">⚙ settings</button>
          <a class="mm-btn" data-m="sanctuary" href="${SANCTUARY_URL}" target="_blank" rel="noopener" title="Rankings & creature pages — opens beside this world">🏛 the sanctuary</a>
        </div>
        <div class="mm-foot mm-foot-meta">
          <a href="https://github.com/GoBrrr-ai/brrrains" target="_blank" rel="noopener">github — GoBrrr-ai/brrrains</a>
          <span>v${pkg.version}</span>
          <span>© ${new Date().getFullYear()} Mieszko Syty</span>
        </div>`;
      const q = (s) => bodyRef.querySelector(s);
      q('[data-m=resume]')?.addEventListener('click', () => { if (!live) return; resumeRun(); close(); });
      q('[data-m=new]').onclick = () => { pendingWorld = null; show('newgame'); }; // the fresh path — no draft inheritance
      q('[data-m=load]').onclick = () => {
        const ok = loadRun();
        close();
        // cr2 P2-9: the voice is restore's — success is its rich resume-toast,
        // refusals name their reason (corrupt/vN/empty). this else only catches
        // the plain no-save (the btn is disabled-gated, so a stale-race).
        if (!ok) {
          let raw = null; try { raw = localStorage.getItem('brrrains.run.v3'); } catch { /* private */ }
          if (!raw) ctx.emit('ui:toast', { message: '↺ no save found — 💾 save simulation keeps the living world' });
        }
      };
      q('[data-m=hist]')?.addEventListener('click', () => show('histories'));
      q('[data-m=save]').onclick = () => {
        if (!live) return;
        const ok = kernel.get('persistence')?.saveNow?.(true);
        ctx.emit('ui:toast', { message: ok ? '⬇ run saved' : '⬇ save failed — see the console' });
        if (ok) close();
      };
      // r46: no Exit row — a browser tab closes itself; the leave-save rides
      // visibilitychange in persistence, an X button next to the tab is noise
      q('[data-m=creator]').onclick = () => show('creator');
      q('[data-m=settings]').onclick = () => show('settings');
    }

    function creatorView(opts = {}) {
      creatorFrom = opts?.from ?? null; // r114f the esc layer's fold target
      let sliderEls = [];
      let layerEls = () => {};
      let memIn = null, memD = null, nameIn = null, shelfEl = null;
      // the genome panes — the hero stage lives in the duo's left column and
      // SWAPS with the tab: the creature stage on body&skin, the connectome
      // hero on brain. the right column is controls only, both tabs.
      const brainCv = document.createElement('canvas');
      brainCv.width = 960; brainCv.height = 720; brainCv.className = 'cc-canvas cc-brain'; brainCv.hidden = true; // the abs-fill: the box = the SLOT's, the hit space = the draw space

      const syncSliders = () => {
        for (const { d, key } of sliderEls) {
          d.set(clamp(genes[GENE_IDX[key]] ?? 0.5, 0, 1)); // the raw unit, as stored
        }
        drawDna(); // the chain re-reads the genome on every bulk load (roll/import/shelf)
        syncSeedChip(); // r115i: the chip IS the live whole-genome hash — it moves as you sculpt
      };
      // r115k ONE seed: the row's text field IS it — the live whole-genome hash,
      // the number the save stores, the roster mirrors, the ecology spends. It
      // moves as you sculpt; the 🎲 rolls a fresh body beneath it.
      const syncSeedChip = () => { try { seedIn.value = String(geneSeed(genesWithBrain())); } catch { /* the field, not yet born */ } };
      const syncBrainUI = () => {
        layers = layersFromGenes(genes);
        layerEls();
        mem = lerpRange('mem', genes[GENE_IDX.mem] ?? 0.5);
        if (memD) { memD.set(mem); memIn && (memIn.value = mem); }
        remintBrain();
      };

      // r38 THE TWO STUDIOS: the name is the creature's identity — its own
      // bar ABOVE the tabs, always visible. BODY edits the genome, BRAIN the
      // architecture; both panes stay mounted (the frame hooks keep painting,
      // nothing remints on a tab flip) — tabs only flip visibility.
      const nameRow = document.createElement('label');
      nameRow.className = 'cc-namebar';
      nameRow.innerHTML = `<span>name</span>`;
      nameIn = document.createElement('input');
      nameIn.type = 'text'; nameIn.value = name; nameIn.className = 'cc-name'; nameIn.maxLength = 24; nameIn.setAttribute('aria-label', 'creature name'); // r116 a11y
      nameIn.oninput = () => { name = nameIn.value.trim() || 'unnamed'; };
      nameRow.appendChild(nameIn);
      const randBtn = document.createElement('button');
      randBtn.className = 'mini'; randBtn.textContent = '🎲';
      randBtn.title = 'a fresh body — a fresh roll; the seed field follows the new genome'; // r115k-cr: the old copy implied the seed stays put
      // the seeded roll (user, the map creator's law): the same seed, the same
      // body. ONE row, full width — seed input + 🎲; the typed seed rebuilds on
      // enter, the die rolls fresh. no second randomise button (the dedupe).
      let bodySeed = 1 + ((rand() * 999999) | 0);
      const seedIn = document.createElement('input');
      seedIn.type = 'number'; seedIn.readOnly = true; seedIn.min = '1'; seedIn.max = '999999'; seedIn.step = '1';
      seedIn.title = 'the whole-genome hash — body, skin and brain; it moves as you sculpt, the 🎲 rolls a fresh body beneath it'; // r115k: THE seed, no second display
      seedIn.setAttribute('aria-label', 'creature seed (live hash, readonly)'); // r116 a11y
      const roll = () => { genes = freshGenes(bodySeed); dnaSeed = bodySeed; syncSliders(); syncBrainUI(); syncSeedChip(); }; // r115k: the chip last — the layers re-derived first
      randBtn.onclick = () => { bodySeed = 1 + ((rand() * 999999) | 0); roll(); };
      const seedRow = document.createElement('div');
      seedRow.className = 'ng-seed';
      const seedLab = document.createElement('span');
      seedLab.textContent = 'seed';
      seedRow.append(seedLab, seedIn, randBtn);
      // the clusters — the map editor's card grammar (user): named groups,
      // the dials two-up inside. body = the corpus's bones; skin = the coat;
      // behavior & senses = the conduct and the sensors.
      const BODY_GROUPS = [
        ['🧬', 'body', ['width', 'lobes', 'fissure', 'eyeSize', 'eyes', 'limbs', 'limbLen', 'arms', 'armLen']],
        ['🎨', 'skin', ['hue', 'pattern']],
        ['⚡', 'behavior & senses', ['gait', 'diet', 'aggression', 'metabolism', 'libido', 'vision', 'visionSpan']], // no speed dial (user): the sim gene stays balanced; the gait IS the visible pace, labeled speed
      ];
      const LABELS = Object.fromEntries(BODY_GENES);
      const GENE_FMT = { limbs: (v) => `${1 + Math.round(v * 3)} pr`, arms: (v) => `${1 + Math.round(v * 2)} pr`, eyes: (v) => `${1 + Math.round(5 * v)}` }; // the pairs, the floors baked; the count 1..6, bare (user: no emoji on the val)
      const slWrap = document.createElement('div');
      slWrap.className = 'cc-scroll ng-groups';
      for (const [emo, title, keys] of BODY_GROUPS) {
        const grp = document.createElement('div');
        grp.className = 'ng-group';
        const head = document.createElement('div');
        head.className = 'ng-group-h';
        head.textContent = `${emo} ${title}`;
        grp.appendChild(head);
        for (const key of keys) {
          const v0 = clamp(genes[GENE_IDX[key]] ?? 0.5, 0, 1);
          const d = dial(LABELS[key], v0, 0, 1, 0.01, (v) => {
            genes[GENE_IDX[key]] = clamp(v, 0, 1); // the dial IS the normalized genome — identity, no pheno double-map (the schism, resolved at the pair)
            dnaHi = GENE_IDX[key]; drawDna(); // the chain lights the touched gene (user)
          }, GENE_FMT[key] ?? ((v) => `${(v * 100) | 0}`));
          d.inp.addEventListener('focus', () => { dnaHi = GENE_IDX[key]; dnaHold = true; drawDna(); });
          d.inp.addEventListener('blur', () => { dnaHold = false; });
          sliderEls.push({ d, key });
          grp.appendChild(d.row);
        }
        slWrap.appendChild(grp);
      }
      const paneBody = document.createElement('div');
      paneBody.className = 'cc-pane';
      paneBody.append(slWrap);

      // the brain studio — two named sections (user): the counter on the title
      // line, the description nested under it, the controls under that.
      const sect = (title) => {
        const w = document.createElement('section');
        w.className = 'cc-sec';
        const h = document.createElement('div');
        h.className = 'cc-sec-h';
        const b = document.createElement('b'); b.textContent = title;
        const count = document.createElement('span'); count.className = 'cc-sec-count muted';
        h.append(b, count);
        w.append(h);
        return { w, count };
      };
      const paneBrain = document.createElement('div');
      paneBrain.className = 'cc-pane';
      const secHid = sect('hidden layers');
      const noteHid = document.createElement('p');
      noteHid.className = 'muted'; noteHid.style.fontSize = '11px';
      noteHid.textContent = 'width per slot — a 0/removed slot collapses the tail (the genome\u2019s own law).';
      secHid.w.appendChild(noteHid);
      const layerRow = document.createElement('div');
      layerRow.className = 'cc-layers';
      layerEls = () => {
        layerRow.innerHTML = '';
        if (secHid.count.isConnected) secHid.count.textContent = `${layers.length}/12`;
        layers.forEach((w, k) => {
          const [hLo, hHi] = RANGES[HIDDEN_KEYS[k]] ?? [1, 32]; // r115k: the dial's domain IS the gene's range — no promise-then-clamp
          const d = dial(`hidden ${k + 1}`, w, Math.max(1, hLo), hHi, 1, (v) => {
            layers[k] = Math.round(v); remintBrain();
            dnaHi = GENE_IDX[HIDDEN_KEYS[k]] ?? -1; drawDna(); // the chain lights the slot's gene
          }, (v) => `${Math.round(v)}`);
          d.inp?.addEventListener?.('focus', () => { dnaHi = GENE_IDX[HIDDEN_KEYS[k]] ?? -1; dnaHold = true; drawDna(); });
          d.inp?.addEventListener?.('blur', () => { dnaHold = false; });
          const del = document.createElement('button');
          del.className = 'mini'; del.textContent = '✕'; del.title = 'remove this layer';
          del.onclick = () => { layers.splice(k, 1); if (!layers.length) layers = [8]; layerEls(); remintBrain(); syncSeedChip(); }; // r115j: click-paths bypass the input delegate
          d.head.appendChild(del);
          layerRow.appendChild(d.row);
        });
      };
      layerEls();
      const addL = document.createElement('button');
      addL.className = 'mini cc-addlayer'; addL.textContent = '+ layer';
      addL.title = 'append a hidden slot (max 12)';
      addL.onclick = () => { if (layers.length < 12) { layers.push(6); layerEls(); remintBrain(); syncSeedChip(); } };
      secHid.w.append(layerRow, addL);
      const secMem = sect('memory cells');
      const noteMem = document.createElement('p');
      noteMem.className = 'muted'; noteMem.style.fontSize = '11px';
      noteMem.textContent = 'recurrent units — they feed back each tick; the working-memory width.';
      secMem.w.appendChild(noteMem);
      const memDial = dial('memory cells', mem, 2, 6, 1, (vv) => { mem = Math.round(vv); remintBrain(); syncSeedChip(); dnaHi = GENE_IDX.mem; drawDna(); }, (vv) => `${Math.round(vv)}`);
      memDial.inp?.addEventListener?.('focus', () => { dnaHi = GENE_IDX.mem; dnaHold = true; drawDna(); });
      memDial.inp?.addEventListener?.('blur', () => { dnaHold = false; });
      memDial.set(mem);
      secMem.w.appendChild(memDial.row);
      memD = memDial; memIn = memDial.inp;
      // the brain's own dice — the architecture rolled, the hero remints
      const randBrain = document.createElement('button');
      randBrain.className = 'mini'; randBrain.textContent = '🎲 randomise brain';
      randBrain.title = 'roll the architecture — layer count, widths and memory, fresh';
      randBrain.onclick = () => {
        const n = 1 + ((Math.random() * 3) | 0);
        layers = Array.from({ length: n }, () => 2 + ((Math.random() * 13) | 0));
        mem = 2 + ((Math.random() * 5) | 0);
        layerEls(); remintBrain(); syncSeedChip(); memDial.set(mem);
      };
      paneBrain.append(secHid.w, secMem.w, randBrain);

      // actions
      const actions = document.createElement('div');
      actions.className = 'cc-actions';
            // actions — r114f: in roster-forge mode the ceremony collapses to ONE
      // Create: it saves exactly like 💾 (menagerie, background — no export/
      // import side-dishes) and folds back to the table.
      if (opts?.from === 'roster') {
        actions.append(mini('✚ create species', () => {
          const rec = { id: 'c' + Date.now().toString(36), name, genes: genesWithBrain(), seed: geneSeed(genesWithBrain()), ts: Date.now() }; // r115i: the seed IS the whole genome — body, skin and brain hashed
          menagerie.save(rec);
          rosterAuto = rec.id; show('roster');
        }, 'save to the menagerie and return to the founding roster'));
      } else {
      actions.append(
        mini('💾 save', () => {
          const rec = { id: 'c' + Date.now().toString(36), name, genes: genesWithBrain(), seed: geneSeed(genesWithBrain()), ts: Date.now() }; // r115i: the whole genome, hashed — the user's law
          menagerie.save(rec);
          // r114c the roster forge: saved → menagerie → straight back to the
          // founding roster, the new species pre-selected for the genesis
          if (opts?.from === 'roster') { rosterAuto = rec.id; show('roster'); }
        }, 'store in the menagerie — it appears under 🥚 spawn'),
        mini('⬇ export', () => menagerie.exportJson({ name, genes: genesWithBrain(), seed: geneSeed(genesWithBrain()), ts: Date.now() }), 'download the genome'),
      );
      const file = document.createElement('input');
      file.type = 'file'; file.accept = 'application/json,.json'; file.hidden = true;
      file.onchange = () => {
        const f = file.files?.[0];
        if (!f) return;
        f.text().then((t) => {
          const r = menagerie.importJson(t);
          if (!r) return ctx.emit('ui:toast', { message: '⬆ not a creature genome' });
          genes = [...r.genes]; name = r.name; nameIn.value = name;
          dnaSeed = Number(r.seed) || geneSeed(genes); // r115i: the record's whole-genome seed, the hash for legacy
          syncSliders(); syncBrainUI(); syncSeedChip(); // the chip LAST — the layers re-derived first
          renderShelf();
        });
      };
      actions.append(mini('⬆ import', () => file.click(), 'load a creature json'), file);
      } // r114f the roster-mode else — the menu-side ceremony end
      syncSeedChip(); // r115k: the field's first truth
      bodyRef.addEventListener('input', () => syncSeedChip()); // every dial path, one listener — the hash never lags the sculpt

      // the shelf
      const shelf = document.createElement('div');
      shelf.className = 'cc-shelf';
      const renderShelf = () => {
        const all = menagerie.list();
        shelf.innerHTML = `<h4>🗂 menagerie — ${all.length} saved</h4>`;
        for (const rec of [...all].reverse()) {
          const row = document.createElement('div');
          row.className = 'cc-shelf-row';
          const nm = document.createElement('b'); nm.textContent = rec.name ?? '?';
          const meta = document.createElement('span'); meta.className = 'muted';
          meta.textContent = new Date(rec.ts ?? Date.now()).toLocaleDateString();
          const bLoad = mini('load', () => {
            genes = [...rec.genes]; name = rec.name ?? name; nameIn.value = name;
            dnaSeed = Number(rec.seed) || geneSeed(genes); // r115i: the stored whole-genome seed, the hash for legacy recs
            syncSliders(); syncBrainUI(); syncSeedChip(); // the chip LAST — the layers re-derived before the hash
          });
          const bX = mini('⬇', () => menagerie.exportJson(rec));
          const bDel = mini('✕', () => { menagerie.remove(rec.id); renderShelf(); });
          row.append(nm, meta, bLoad, bX, bDel);
          shelf.appendChild(row);
        }
      };
      renderShelf();

      const back = mini(opts?.from === 'roster' ? '← roster' : '← menu', () => show(opts?.from ?? 'menu'));
      back.title = 'back to the main menu';
      const { head } = mmHead('🧬 Genome Studio', () => show('menu')); // the name + the corner ✕ (user)

      // r51 the Creature Studio: the hero stage left — the creature from four
      // sides, walking, the skin the game actually renders (genome → bridge
      // plan → sprite+live; the old parametric glyph retired) — and the
      // dense panes right. Two columns, neither the window's width.
      const duo = document.createElement('div');
      duo.className = 'cs-duo';
      const stageWrap = document.createElement('div');
      stageWrap.className = 'cs-stage';
      const stageSlot = document.createElement('div'); // the hero slot — the brain's abs-fill bounds, the dna OUTSIDE it (the overlap fix)
      stageSlot.className = 'cc-slot';
      stageWrap.appendChild(stageSlot);
      const stageCv = document.createElement('canvas');
      stageCv.width = 960; stageCv.height = 720; stageCv.className = 'cc-canvas';
      stageSlot.appendChild(stageCv);
      stageSlot.appendChild(brainCv); // the connectome hero — INSIDE the slot, never over the dna

      // ── the DNA chain card (user): the genome as the helix — a TRUE 3d
      // weave: backbones and rungs are ONE depth-sorted primitive list, the
      // near strand passes OVER the rungs, the far under — the weave emerges
      // from the z sort. The SHAPE seed is dnaSeed (the studio's body seed;
      // rolls and loads reseed it — EDITS NEVER DO): the geometry holds still
      // while you drag, only the rung colors breathe. One rung per gene at
      // its FIXED index; the touched dial lights it — guide line, marker,
      // pill tag — unmissable at any drag speed.
      const dnaCv = document.createElement('canvas');
      dnaCv.width = 1440; dnaCv.height = 380; dnaCv.className = 'cc-dna-cv';
      dnaCv.title = 'the chain — one rung per gene, left to right in genome order; touch a dial to light its rung';
      stageWrap.appendChild(dnaCv);
      const HID_XI = new Map(HIDDEN_KEYS.map((k, ix) => [GENE_IDX[k], ix]));
      const dnaVal = (i) => { // the LIVE value — the hidden widths/mem from the dials' state, the body from the genome
        const xi = HID_XI.get(i);
        if (xi !== undefined) return { u: geneToUnit(HIDDEN_KEYS[xi], layers[xi] ?? 8), raw: String(Math.round(layers[xi] ?? 8)) };
        if (i === GENE_IDX.mem) return { u: geneToUnit('mem', mem), raw: String(Math.round(mem)) };
        return { u: clamp(genes[i] ?? 0.5, 0, 1), raw: String(Math.round(clamp(genes[i] ?? 0.5, 0, 1) * 100)) };
      };
      let dnaHi = -1; // the lit rung — the last touched/focused dial's gene, sticky
      let dnaSeed = bodySeed || 1; // the SHAPE seed — roll provenance only; the chip and the saves carry the content hash
      let dnaSpin = 0; // the IDLE turn — frozen to the exact pose while a dial holds the edit (the precision law)
      let dnaHold = false; // a dial owns the edit; the drift lives only unfocused (user)
      const DNA_PAL = [[122, 201, 126], [181, 123, 221], [111, 143, 216], [224, 132, 176]]; // the classic rungs, rgb for the lerp
      const mixC = (a, b, t) => `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
      function drawDna() {
        const g = dnaCv.getContext('2d');
        const W = dnaCv.width, H = dnaCv.height;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, W, H);
        let s = (dnaSeed | 0) || 7;
        const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 1) + 0x2c1b3c6d) | 0), ((s ^ (s >>> 7)) >>> 0) / 4294967296);
        const m = 56, cy = H / 2, R = H * 0.31, turns = 3.1 + (Math.abs(s) % 5) * 0.12;
        const om = (Math.PI * 2 * turns) / (W - m * 2);
        const ph0 = rnd() * 6.28;
        // the EDIT law: dnaSpin is FROZEN while a dial holds the focus — the
        // pose is exact, drag 0→100→0 lands pixel-true (the repro law). the
        // IDLE law: unfocused, the helix turns — alive, never during work.
        const theta = (x) => x * om + ph0 + dnaSpin * Math.PI * 2;
        // the TRUE 3d: a yawed projection — the 3/4 view tilts every rung out
        // of the vertical, leans the axis, and the z-sort weaves the near
        // strand OVER the rungs, the far under. the rungs are chords through
        // the axis in 3d, not breathing verticals.
        // HORIZONTAL, per the user: the strands are pure sinusoids — the x is
        // the param, no yaw, no lens skew; the 3d lives in the DEPTH (the z
        // sort's weave, the width and the shade), never in a bent silhouette.
        const proj = (x, a) => ({ x, y: cy + Math.sin(a) * R, z: Math.cos(a) * R });
        const prims = [];
        const seg = 6;
        for (const o of [0, Math.PI]) for (let x = m; x < W - m; x += seg) {
          const v1 = proj(x, theta(x) + o), v2 = proj(x + seg, theta(x + seg) + o);
          prims.push({ k: 's', v1, v2, shade: (Math.cos(theta(x + seg / 2) + o) + 1) / 2, z: (v1.z + v2.z) / 2 });
        }
        const n = genes.length, stp = (W - m * 2) / (n - 1);
        const TWIST = 13; // the grooves' stagger — the rung ends attach δ apart along the backbone, so the rung is a slanted chord that VISIBLY rotates with the phase (the user: the vertical parts must turn too)
        const rungV = [];
        for (let i = 0; i < n; i++) {
          const x = m + i * stp;
          // the END CLAMP (user): the stagger reaches δ past the strands' domain —
          // the first/last rungs' far legs hung OFF the ribbon (the touch bug).
          // clamped to the strand's own span, the end legs land ON the ribbon.
          const xA = Math.max(m, x - TWIST), xB = Math.min(W - m, x + TWIST);
          const vA = proj(xA, theta(xA)); // the A end, staggered back
          const vB = proj(xB, theta(xB) + Math.PI); // the B end, forward — the sweep IS the rotation
          rungV[i] = { vA, vB, x };
          prims.push({ k: 'r', i, vA, vB, shA: (Math.cos(theta(xA)) + 1) / 2, shB: (Math.cos(theta(xB) + Math.PI) + 1) / 2, z: (vA.z + vB.z) / 2 });
        }
        prims.sort((a, b) => a.z - b.z); // the TRUE depth — the yaw included; far first
        // THE READ (user): the rung's hue IS the gene's value — one continuous
        // slide per gene (no buckets, the values differ visibly), rotated by
        // the seed so the whole palette is seedable; the index keeps the identity.
        const hueOf = (i) => (((i * 47 + dnaSeed * 137) % 360) + 360) % 360;
        for (const p of prims) {
          if (p.k === 's') {
            const dep = p.shade; // the twist's own depth — near bold, far slim, silhouette level
            g.beginPath();
            g.moveTo(p.v1.x, p.v1.y); g.lineTo(p.v2.x, p.v2.y);
            g.lineCap = 'round';
            g.lineWidth = 7 + 13 * dep; // the taper carries the twist — HARD
            g.globalAlpha = 0.62 + 0.38 * dep; // the aerial: the far sweep hazes into the dark
            g.strokeStyle = `hsl(38 47% ${30 + 40 * dep}%)`; // the far side HALF-dark: the depth contrast the user asks
            g.stroke();
            g.globalAlpha = 1;
          } else {
            const i = p.i, lit = i === dnaHi, v = dnaVal(i).u;
            const { vA, vB } = p;
            const mx = (vA.x + vB.x) / 2, my = (vA.y + vB.y) / 2;
            if (lit) { g.shadowColor = '#fff'; g.shadowBlur = 18; }
            g.lineCap = 'round';
            // the CYLINDER, camera-true AND progressive (user): the z lerps from
            // the junction to the axis, and EVERYTHING follows it per sub-stroke —
            // the width slims, the lightness sinks, the alpha hazes (the aerial
            // perspective) — the closest pixel boldest, the farthest a whisper.
            // NO uniform halves; the gradient IS the geometry, sampled.
            const hueA = (hueOf(i) + (v - 0.5) * 84 + 360) % 360;
            const hueB = (hueA + 168) % 360; // the COMPLEMENT half — the base pair: two substances, one bond
            const SUB = 8;
            const half = (vE, hue) => {
              const dAt = (t) => { const z = vE.z * (1 - t); return Math.min(1, Math.max(0, (z / R) / 2 + 0.5)); };
              // the color and the alpha as ONE smooth gradient (the rgba stops —
              // the aerial haze baked in); only the WIDTH is sub-stroked, the
              // progressive slim the steps cannot fake.
              const d0 = dAt(0.02);
              const gr = g.createLinearGradient(vE.x, vE.y, mx, my);
              for (const tt of [0, 0.5, 1]) {
                const d = dAt(tt === 0 ? 0.02 : tt === 1 ? 0.98 : 0.5);
                gr.addColorStop(tt, `hsla(${hue} ${lit ? 86 : 64}% ${Math.min(74, 26 + 44 * d + (lit ? 9 : 2))}% / ${lit ? 1 : 0.26 + 0.74 * d})`);
              }
              g.strokeStyle = gr;
              let px = vE.x, py = vE.y;
              for (let k = 1; k <= SUB; k++) {
                const t = k / SUB;
                const d = dAt((k - 0.5) / SUB);
                const x2 = vE.x + (mx - vE.x) * t, y2 = vE.y + (my - vE.y) * t;
                g.globalAlpha = 1;
                g.lineWidth = lit ? 11 : 3.5 + 9.5 * d; // the PROGRESSIVE slim: the closest boldest
                g.beginPath(); g.moveTo(px, py); g.lineTo(x2, y2); g.stroke();
                px = x2; py = y2;
              }
            };
            half(vA, hueA);
            half(vB, hueB);
            g.shadowBlur = 0; g.globalAlpha = 1;
          }
        }
        if (dnaHi >= 0 && dnaHi < n) { // the index TRACK — drawn last, over the weave: guide, marker, pill
          const { vA, vB, x } = rungV[dnaHi], v = clamp(genes[dnaHi] ?? 0.5, 0, 1);
          const xm = (vA.x + vB.x) / 2; // the projected mid — the guide tracks the tilted rung
          g.strokeStyle = 'rgba(234,242,255,.3)'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(xm, 10); g.lineTo(xm, H - 12); g.stroke();
          g.fillStyle = '#eaf2ff';
          g.beginPath(); g.moveTo(xm - 10, 8); g.lineTo(xm + 10, 8); g.lineTo(xm, 21); g.closePath(); g.fill();
          const label = `${dnaHi} ${GENE_NAMES[dnaHi] ?? ''} · ${dnaVal(dnaHi).raw}`;
          g.font = '600 27px ui-monospace,monospace';
          const tw = g.measureText(label).width;
          const right = xm > W * 0.72;
          const bx = right ? xm - tw - 40 : xm + 16;
          g.fillStyle = 'rgba(6,10,16,.8)';
          g.beginPath(); g.roundRect(bx, 14, tw + 22, 44, 10); g.fill();
          g.strokeStyle = 'rgba(234,242,255,.55)'; g.lineWidth = 1.5; g.stroke();
          g.fillStyle = '#eaf2ff'; g.textAlign = 'left';
          g.fillText(label, bx + 11, 44);
        }
      }
      const right = document.createElement('div');
      right.className = 'cs-right';

      // r38 the studios' tabs — now in the SETTINGS screen's segmented style
      // (the user's call): pills in one rounded row, no weld, no seam.
      const tabsRow = document.createElement('div');
      tabsRow.className = 'seg-row';
      const tabBody = document.createElement('button');
      tabBody.className = 'seg'; tabBody.type = 'button';
      tabBody.textContent = `🧬 body & skin`;
      tabBody.title = 'the genome, worn — the body dials are the visual genes';
      const tabBrain = document.createElement('button');
      tabBrain.className = 'seg'; tabBrain.type = 'button';
      tabBrain.textContent = `🕸 brain`;
      tabBrain.title = 'the architecture — hidden widths, memory, the connectome';
      const tabMen = document.createElement('button');
      tabMen.className = 'seg'; tabMen.type = 'button';
      tabMen.textContent = `🗂 menagerie`;
      tabMen.title = 'the library — the saved, the spawned; persists in this browser, the 🥚 menu reads it';
      tabsRow.append(tabBody, tabBrain, tabMen);
      const paneMen = document.createElement('div');
      paneMen.className = 'cc-pane';
      const menNote = document.createElement('p');
      menNote.className = 'muted'; menNote.style.fontSize = '11px';
      menNote.textContent = 'the library — the saved creatures, the spawning, the comings and goings. the menagerie persists in this browser; the 🥚 menu reads it.';
      paneMen.appendChild(menNote);
      const setTab = (t) => {
        dnaHi = -1; drawDna(); // the tab switch deselects the chain's gene (user)
        paneBody.hidden = t !== 'body';
        paneBrain.hidden = t !== 'brain';
        paneMen.hidden = t !== 'men';
        stageCv.style.visibility = t === 'brain' ? 'hidden' : 'visible'; // the box held: the slot keeps its height for the abs hero
        brainCv.style.display = t === 'brain' ? '' : 'none';
        for (const [tt, b] of [['body', tabBody], ['brain', tabBrain], ['men', tabMen]]) b.classList.toggle('active', t === tt);
      };
      tabBody.onclick = () => setTab('body');
      tabBrain.onclick = () => setTab('brain');
      tabMen.onclick = () => setTab('men');

      right.append(tabsRow, paneBody, paneBrain, paneMen, seedRow); // the seed pins the column's bottom, under every tab (user)
      paneMen.append(shelf); // the library list alone — the actions live in the foot now (the user's law: controls always visible)
      // the assistant's studio handle — the genome AS tools
      ctx.emit('mm:ctx', {
        id: 'genome',
        snapshot: () => JSON.stringify({
          name,
          genes: Object.fromEntries(GENE_NAMES.map((k2, i) => [k2, +Number(genes?.[i] ?? 0.5).toFixed(3)])),
          layers, mem, seed: dnaSeed,
        }),
        tools: [
          {
            name: 'set_gene',
            description: 'Set one genome gene, 0..1. genes: ' + GENE_NAMES.join(', ') + '. hidden widths and mem re-derive the brain.',
            parameters: { type: 'object', properties: { gene: { type: 'string' }, value: { type: 'number' } }, required: ['gene', 'value'] },
            run: (K2, a) => {
              const idx = GENE_IDX[a.gene];
              if (idx === undefined) return 'no gene ' + a.gene + ' — have: ' + GENE_NAMES.join(', ');
              const v = Math.min(1, Math.max(0, +a.value || 0));
              genes[idx] = v;
              const se = sliderEls.find((s) => s.key === a.gene);
              if (se) se.d.set(v);
              dnaHi = idx; drawDna();
              if (String(a.gene).startsWith('hidden') || a.gene === 'mem') syncBrainUI();
              else syncSeedChip();
              return a.gene + ' = ' + v.toFixed(3);
            },
          },
          {
            name: 'set_hidden_layers',
            description: 'Replace the hidden-layer width list (1..12 entries, each 1..32) — the brain architecture.',
            parameters: { type: 'object', properties: { widths: { type: 'array', items: { type: 'integer' } } }, required: ['widths'] },
            run: (K2, a) => {
              const w2 = (Array.isArray(a.widths) ? a.widths : []).map((x) => Math.min(32, Math.max(1, Math.round(+x || 1)))).slice(0, 12);
              if (!w2.length) return 'widths: a non-empty integer array';
              layers = w2;
              layerEls(); remintBrain(); syncSeedChip();
              return 'layers ' + w2.join('/');
            },
          },
          {
            name: 'rename_creature',
            description: 'Rename the creature being forged (24 chars max).',
            parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
            run: (K2, a) => {
              name = String(a.name ?? '').trim().slice(0, 24) || name;
              if (nameIn) nameIn.value = name;
              return 'named ' + name;
            },
          },
          {
            name: 'reroll',
            description: 'A fresh body — new seed, new genes (the dice).',
            parameters: { type: 'object', properties: {} },
            run: () => { bodySeed = 1 + ((rand() * 999999) | 0); roll(); return 'rerolled — seed ' + bodySeed; },
          },
          {
            name: 'save_creature',
            description: 'Save the creature to the menagerie. From the roster-forge it returns to the table.',
            parameters: { type: 'object', properties: {} },
            run: () => {
              const rec = { id: 'c' + Date.now().toString(36), name, genes: genesWithBrain(), seed: geneSeed(genesWithBrain()), ts: Date.now() };
              menagerie.save(rec);
              if (creatorFrom === 'roster') { rosterAuto = rec.id; show('roster'); }
              return name + ' saved to the menagerie';
            },
          },
        ],
      });
      bodyRef.append(head, nameRow, duo);
      duo.append(stageWrap, right);
      // the toolbar — the nested-screen law: back bottom-left; the studio's
      // primary actions bottom-right, visible on EVERY tab (r38 buried them
      // in the menagerie tab — the user landed on body&skin and saw no save)
      const { foot } = mmFoot(back);
      foot.append(actions); // the cc-actions right block — the shared chrome
      bodyRef.append(foot);
      setTab('body'); // the genome first — the user lands on the body
      remintBrain();
      drawDna(); // the chain, seeded from the default genome
      let dnaLastT = 0;
      ovFrames.push((t) => {
        if (!stageCv.isConnected) return;
        const dt = dnaLastT ? Math.min(100, t - dnaLastT) : 16;
        dnaLastT = t;
        if (!dnaHold) dnaSpin = (dnaSpin + dt * 0.00012) % 1; // the idle turn ONLY — held dials freeze the pose exact (user)
        if (!paneBody.hidden) paintStage(stageCv, t);
        if (!paneBrain.hidden) {
          const bw = brainCv.clientWidth, bh = brainCv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
          if (bw && bh && (Math.abs(brainCv.width - bw * dpr) > 2 || Math.abs(brainCv.height - bh * dpr) > 2)) { // the hero fills its slot EXACTLY — the letterbox lied to the hit-test
            brainCv.width = Math.round(bw * dpr); brainCv.height = Math.round(bh * dpr);
          }
          renderBrainInto(brainCv, brainPreview, t, { emptyText: 'shape the layers…', bare: true }); // no legend, no footnotes (user)
        }
        drawDna();
      });
    }

    // the per-frame driver — previews only, ~30Hz is plenty
    let lastFrame = 0;
    ctx.every('frame', () => {
      const t = performance.now();
      if (t - lastFrame < 33) return;
      lastFrame = t;
      syncHome(); // r115: the front-door class tracks boot/menu/live every beat — no hud flash in the fade windows
      for (const f of [...ovFrames]) f(t);
    });

    // the ☰ chip — ui's hudRight may not exist at our setup (manifest order);
    // retry on frames, it's one element. Opening over a LIVE game pauses
    // first: the menu IS the pause screen (r37).
    let menuBtn = null;
    ctx.every('frame', () => {
      if (menuBtn?.isConnected) return;
      const host = document.getElementById('hud-right');
      if (!host) return;
      menuBtn = document.createElement('button');
      menuBtn.className = 'chip link'; menuBtn.type = 'button';
      menuBtn.dataset.tip = 'the front door — pause · save · create';
      menuBtn.textContent = '☰ menu';
      menuBtn.onclick = () => {
        if (!root && gameLive()) kernel.get('time')?.pause?.();
        show('menu');
      };
      host.prepend(menuBtn);
    });

    // r37 the ESC layer: in-game esc = pause + front door; esc again (or
    // ▶ resume) lifts it. The higher layers own their keys first — ui's
    // modal, the toolbar popups, the 💬 console.
    ctx.listen(globalThis, 'keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (document.getElementById('overlay')) return; // ui's modal layer
      if (document.getElementById('doom-ask')) return; // the doom card — ui's esc stack owns it now (cr2 P1-4; belt: the stop makes this dead, the guard keeps the law readable)
      if (document.querySelector('.tb-pop-wrap.open, .hud-pop-wrap.open')) return; // chrome menus
      const chat = document.getElementById('llm-chat');
      if (chat && !chat.hidden) return; // the console folds itself
      if (root) {
        const view = root.dataset.view;
        if (view === 'creator' && creatorFrom === 'roster') { show('roster'); return; } // r114f: the forge folds one layer — back to the table, not the menu
        if (view && view !== 'menu') { show('menu'); return; } // a studio folds to the menu, one layer per press
        if (gameLive()) { close(); resumeRun(); } // the second esc honours the law: resume
        // fresh front door: nowhere to resume back INTO — stays open
      } else if (gameLive()) {
        kernel.get('time')?.pause?.();
        show('menu');
      } else {
        show('menu'); // no game yet — the front door returns
      }
    });

    // first boot: the front door shows itself once (?nomenu skips — and
    // main.js autostarts the sim for probes)
    if (!new URLSearchParams(location.search).has('nomenu')) {
      const whenReady = () => setTimeout(() => { if (!root) show('menu'); }, 500);
      ctx.on('kernel:ready', whenReady);
    }
    ctx.on('mm:menagerie', () => { /* hook point: ui re-renders toolbars on registry pings */ });

    ctx.log('info', 'the front door is hung — ☰ menu, menagerie live', 'mainmenu');
  },
  teardown() { document.getElementById('mainmenu')?.remove(); },
};
