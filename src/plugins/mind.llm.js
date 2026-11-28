// src/plugins/mind.llm.js — creatures whose minds are hosted LLMs, spoken to
// over the OpenAI protocol (`POST {baseUrl}/chat/completions`). Works with
// OpenAI, Azure OpenAI gateways, Ollama (`http://localhost:11434/v1`), LM
// Studio, vLLM, anything OpenAI-shaped. Decisions are throttled (every N-th
// tick per creature), queued with bounded concurrency, and fall back to the
// instinct policy on any failure — the show must go on offline, too.
//
// The observation is rendered as compact JSON; the model must answer with a
// JSON object: {"turn":-1..1,"thrust":0..1,"eat":bool,"attack":bool,"mate":bool}
// plus optional "why" — a one-liner shown in the inspector. That's the whole
// contract; system prompt included below.

import { clamp1, clamp01 } from '../core/util.js'; // CR M4

const SYSTEM_PROMPT = `You are the brain of a tiny creature in an evolution sandbox.
Each turn you receive sensor readings. Reply with ONLY a JSON object:
{"turn":<-1..1>,"thrust":<0..1>,"eat":<bool>,"attack":<bool>,"mate":<bool>,"mood":<-1..1>,"share":<0..1>,"beg":<0..1>,"grab":<bool>,"drop":<bool>,"dig":<bool>,"call":<bool>,"sleep":<bool>,"why":"<3 words>"}
turn: negative left, positive right. thrust: forward speed 0..1.
eat when touching food; attack smaller creatures if carnivorous; mate when healthy and touching a kin.
mood: your visible signal to kin (+calm/green, -alarm/amber). share: give energy to touching kin (builds alliances).
beg: ask nearby adults for food when young and hungry. Vision is a cone — creatures behind you are invisible; turn to look.
grab/drop: carry items (fruit, stones, seeds); drop a seed in a dug hole to plant a tree; drop stones on stone piles to raise walls.
dig: excavate a hole, or a canal next to water — water flows through dug canals and wet ground grows food faster.
call: shout (amplitude = your loud gene); the heard.amp obs is the loudest nearby voice. sleep at night to save energy (you age slower).
thrust near 0 = resting; sleeping while still is cheaper still. Herd, warn, share, build. No prose, JSON only.`;

let statsTimer = null; // the panel's 1 Hz stats ticker — ONE live instance across re-mounts

export const llmMind = {
  id: 'mind.llm',
  version: '1.0.0',
  requires: ['minds', 'settings', 'ui'],
  setup(ctx) {
    const S = ctx.deps.settings;

    for (const spec of [
      { id: 'llm.baseUrl', label: 'Base URL (OpenAI protocol)', type: 'string', default: 'http://localhost:11434/v1', tab: 'ai', placeholder: 'https://api.openai.com/v1' },
      { id: 'llm.apiKey', label: 'API key (stored locally)', type: 'secret', default: '', tab: 'ai' },
      { id: 'llm.model', label: 'Model (LLM)', type: 'string', default: 'gpt-4o-mini', tab: 'ai' },
      { id: 'llm.temperature', label: 'Temperature (the generation dial)', type: 'range', min: 0, max: 2, step: 0.1, default: 0.4, tab: 'ai' },
      { id: 'llm.weave', label: 'LLM weaver — ✨ chat conjures creatures & worlds (the studio / the map editor)', type: 'bool', default: true, tab: 'ai' },
    ]) ctx.addSetting(spec);

    // the circuit (r25): a dead/unset endpoint answered 501 per decision
    // per creature — console spam and wasted POSTs on the static serve.
    // 6 strikes -> open for a cooldown (15s, x2 to 5min); half-open by
    // expiry; any success resets. the mind degrades to instinct meanwhile
    // (the house law: fallback, never throw).
    const state = { queue: [], inflight: 0, ok: 0, fail: 0, lastError: null, failsRun: 0, openUntil: 0, cool: 15_000 };

    const buildObservation = (c) => ({
      energy: Math.round(c.energy), energyMax: Math.round(c.maxEnergy),
      age: c.age, size: +c.pheno.size.toFixed(1), diet: +c.pheno.diet.toFixed(2),
      aggression: +c.pheno.aggression.toFixed(2),
      attackReady: c.attackCool <= 0, mateReady: c.mateCool <= 0,
      crowd: c.crowd ?? 0,
      food: c.sight.plant && { dist: Math.round(hyp(c, c.sight.plant)), bearing: +bearingTo(c, c.sight.plant).toFixed(2), energy: Math.round(c.sight.plant.energy) },
      kin: c.sight.kin && { species: c.sight.kin.species?.name, dist: Math.round(hyp(c, c.sight.kin)), bearing: +bearingTo(c, c.sight.kin).toFixed(2), energy: Math.round(c.sight.kin.energy) },
      foe: c.sight.foe && { species: c.sight.foe.species?.name, size: +c.sight.foe.pheno.size.toFixed(1), dist: Math.round(hyp(c, c.sight.foe)), bearing: +bearingTo(c, c.sight.foe).toFixed(2) },
      daylight: +c.obs[6].toFixed(2),
      lastAction: c.lastLlmAction ?? null,
    });

    const hyp = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const bearingTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) - a.heading;

const parseLenient = (text) => {
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) return null;
      try { return JSON.parse(match[0]); } catch { return null; }
    };

    const headers = () => {
      const h = { 'Content-Type': 'application/json' };
      const key = S.get('llm.apiKey');
      if (key) h.Authorization = `Bearer ${key}`;
      return h;
    };

    const request = async (c, obsJson, signal) => {
      const body = {
        model: S.get('llm.model'),
        temperature: +S.get('llm.temperature'),
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify(obsJson) },
        ],
      };
      const resp = await fetch(`${String(S.get('llm.baseUrl')).replace(/\/$/, '')}/chat/completions`, {
        method: 'POST', headers: headers(), body: JSON.stringify(body),
        signal: signal ?? AbortSignal.timeout(30_000), // r70: 15s tripped under the 3-way concurrency — the 27B batches slower than solo (the 5.6s single, the measured)
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content ?? '';
      return parseLenient(typeof text === 'string' ? text : JSON.stringify(text));
    };

    const pump = () => {
      if (performance.now() < state.openUntil) return; // circuit open: silence, not spam (r25)
      const max = S.get('llm.concurrency') ?? 3;
      while (state.inflight < max && state.queue.length) {
        const job = state.queue.shift();
        if (job.creature.dead) continue;
        state.inflight++;
        request(job.creature, job.obs, job.signal)
          .then((action) => {
            state.ok++; state.failsRun = 0; state.cool = 15_000;
            // r116-cr3: the facade may have been recycled mid-flight (the
            // r116-cr1 slot-alias class) — the write lands only on the same slot
            const K = ctx.kernel.get('world');
            const same = job.seq == null || K?.bySeq?.(job.seq) === job.creature;
            if (action && job.creature.dead !== true && same) {
              job.creature.llmAction = action;
              job.creature.llmWhy = String(action.why ?? '').slice(0, 24);
            }
          })
          .catch((err) => {
            state.fail++; state.lastError = String(err.message ?? err);
            if (!/aborted/i.test(state.lastError)) {
              state.failsRun++;
              if (state.failsRun >= 6) { // trip: one line, then silence (r25)
                ctx.log('warn', `llm: circuit open ${state.cool / 1000}s — ${state.lastError}`, 'mind.llm');
                state.openUntil = performance.now() + state.cool;
                state.cool = Math.min(300_000, state.cool * 2);
                state.failsRun = 0;
              } else ctx.log('warn', `llm: ${state.lastError}`, 'mind.llm');
            }
          })
          .finally(() => { state.inflight--; pump(); });
      }
    };

    const api = {
      get stats() { const { ok, fail, lastError } = state; return { ok, fail, lastError, queued: state.queue.length, inflight: state.inflight }; },
    };
    /** One-shot connectivity probe used by the settings UI. */
    api.ping = async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const r = await fetch(`${String(S.get('llm.baseUrl')).replace(/\/$/, '')}/chat/completions`, {
          method: 'POST', headers: headers(),
          body: JSON.stringify({ model: S.get('llm.model'), messages: [{ role: 'user', content: 'ping' }], max_tokens: 1 }),
          signal: ctrl.signal,
        });
        return { ok: r.ok, status: r.status };
      } finally { clearTimeout(timer); }
    };
    /** The model roster — GET /models, the chat tier only (the picker's fuel, r69). */
    api.models = async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const r = await fetch(`${String(S.get('llm.baseUrl')).replace(/\/$/, '')}/models`, { headers: headers(), signal: ctrl.signal });
        if (!r.ok) return { ok: false, status: r.status, ids: [] };
        const j = await r.json();
        const ids = (j.data ?? []).filter((m) => !m.mode || m.mode === 'chat').map((m) => m.id);
        return { ok: true, status: r.status, ids };
      } finally { clearTimeout(timer); }
    };
    ctx.provide(api);

    ctx.addMind({
      id: 'llm',
      label: 'LLM (OpenAI protocol)',
      icon: '🛰️',
      plugin: 'mind.llm',
      create(creature) {
        let tickNo = 0;
        let fallback = null;
        const inst = {
          brain: null,
          decide(obs, c) {
            tickNo++;
            const interval = Math.max(5, S.get('llm.interval') ?? 20); // r113: the dial dead — the internal default
            const enabled = true; // r113: hardcoded — the llm-mind drives only the legacy creatures (the dial removed, the new-assignments closed at r99)
            if (enabled && tickNo % interval === 1 && c.energy > 0) {
              // r75 the freshness law: the queue full means the STALE executes
              // and the FRESH drops — the inversion (the 44-deep r71 backlog
              // decided on seconds-old obs). the cap now evicts the oldest
              // to seat the newest; the cap itself a dial, not a const.
              const cap = S.get('llm.queueCap') ?? 24;
              while (state.queue.length >= cap) state.queue.shift();
              if (performance.now() >= state.openUntil) state.queue.push({ creature: c, seq: c.seq, obs: buildObservation(c) }); // r116-cr3: the alias guard's stamp
              pump();
            }
            const a = c.llmAction;
            if (a && (a.turn !== undefined || a.thrust !== undefined)) {
              return {
                turn: clamp1(+a.turn || 0), thrust: clamp01(+a.thrust || 0),
                eat: !!a.eat, attack: !!a.attack, mate: !!a.mate,
                mood: clamp1(+a.mood || 0), share: clamp01(+a.share || 0), beg: clamp01(+a.beg || 0),
                grab: a.grab ? 1 : 0, drop: a.drop ? 1 : 0, dig: a.dig ? 1 : 0,
                call: a.call ? 1 : 0, sleep: a.sleep ? 1 : 0,
              };
            }
            fallback ??= ctx.kernel.registry('minds').get('instinct')?.create(c);
            return fallback?.decide?.(obs, c) ?? { turn: 0, thrust: 0.1, eat: true, attack: false, mate: false };
          },
        };
        return inst;
      },
    });

    ctx.addPanelTab({
      id: 'llm',
      title: 'LLM',
      icon: '🛰️',
      plugin: 'mind.llm',
      mount(el) {
        el.innerHTML = `
          <h3>🛰️ LLM minds</h3>
          <p class="muted">Creatures whose decisions are calls to any <b>OpenAI-protocol</b> endpoint
          (OpenAI, Ollama <code>/v1</code>, LM Studio, vLLM…). Configure in
          <b>Settings → llm</b>: base URL, key (stored locally), model.</p>
          <div class="insp-controls">
            <button id="llm-ping" class="mini">🔌 test connection · fetch models</button>
            <span id="llm-status" class="muted"></span>
          </div>
          <select id="llm-model-pick" class="mini" style="display:none;margin:6px 0;max-width:460px"></select>
          <div class="insp-stats" id="llm-stats"></div>
          <p class="muted">Spawn one with the 🛰️ tool. Decisions are throttled and fall back to
          instinct on failure — the sim never waits on the network.</p>`;
        el.querySelector('#llm-ping').onclick = async () => {
          const st = el.querySelector('#llm-status');
          st.textContent = 'fetching models…';
          try {
            const r = await api.models(); // r69: the test IS the roster — the ping lied by success when the model id was wrong
            if (!r.ok) { st.textContent = `✗ HTTP ${r.status}`; return; }
            const sel = el.querySelector('#llm-model-pick');
            const cur = S.get('llm.model');
            sel.style.display = '';
            sel.innerHTML = `<option value="">— ${r.ids.length} models — pick one to make it the default —</option>` +
              r.ids.map((id) => `<option value="${id}"${id === cur ? ' selected' : ''}>${id}</option>`).join('');
            sel.onchange = () => {
              if (!sel.value) return;
              S.set('llm.model', sel.value);
              st.textContent = `✓ the default model saved: ${sel.value}`;
            };
            st.textContent = `✓ ${r.status} — ${r.ids.length} models live`;
          } catch (err) { st.textContent = `✗ ${err.message}`; }
        };
        if (statsTimer) clearInterval(statsTimer); // re-mount: replace, never accumulate
        statsTimer = setInterval(() => {
          const s = el.querySelector('#llm-stats');
          if (!s || !el.isConnected) return;
          const t = api.stats;
          s.innerHTML = t ? `${t.ok} ok · ${t.fail} failed · ${t.queued} queued · ${t.inflight} in flight${t.lastError ? `<br><span class="muted">last: ${t.lastError}</span>` : ''}` : '';
        }, 1000);
      },
    });

    ctx.log('info', 'llm minds ready (OpenAI protocol)', 'mind.llm');
  },
  teardown() { if (statsTimer) clearInterval(statsTimer); }, // revocability: the ticker dies with the plugin
};

