// src/plugins/mind.jev.js — JEV minds: creatures driven by decision models
// (vLLM Structured Decisions / TypeSafe System One / OpenAI Decisions API).
//
// Instead of free-form chat, a decision model returns typed probability
// distributions — one request scores turn (5 levels), thrust (4 levels) and the
// three act-predicates, with per-answer confidence. Cheap, calibrated, and it
// degrades to the instinct policy on any failure. Endpoints are auto-negotied:
// /v1/decision → /v1/decisions → /v1/systemone, first winner remembered.

import {
    describeState, systemOneRequest, openAiDecisionRequest,
    fromSystemOne, fromOpenAiDecision,
} from '../core/decision.js';

const PATHS = {
    decision: ['/v1/decision', '/v1/decisions'],
    systemone: ['/v1/systemone'],
};
const ALL_PATHS = [...PATHS.decision, ...PATHS.systemone];

let statsTimer = null; // the panel's 1 Hz stats ticker — ONE instance, plugin lifetime (mirrors mind.llm)

export const jevMind = {
    id: 'mind.jev',
    version: '1.0.0',
    requires: ['minds', 'settings', 'ui'],
    setup(ctx) {
        const S = ctx.deps.settings;

        for (const spec of [
            { id: 'jev.enabled', label: 'JEV decision minds enabled', type: 'bool', default: true, tab: 'jev', section: 'The decision gate' },
            { id: 'jev.baseUrl', label: 'Base URL (vLLM / decision server)', type: 'string', default: 'http://localhost:8000', tab: 'ai', placeholder: 'http://localhost:8000' },
            { id: 'jev.apiKey', label: 'API key (optional)', type: 'secret', default: '', tab: 'ai' },
            { id: 'jev.model', label: 'Model (JEV)', type: 'string', default: 'vllm-sr/d3-mini', tab: 'ai' },
            { id: 'jev.mode', label: 'Endpoint dialect', type: 'select', default: 'auto', options: [
                { value: 'auto', label: 'auto-negotiate' },
                { value: 'decision', label: 'OpenAI /v1/decision(s)' },
                { value: 'systemone', label: 'Jev /v1/systemone' },
            ], tab: 'jev', section: 'The decision gate' },
            { id: 'jev.interval', label: 'Decide every N ticks (JEV)', type: 'range', min: 5, max: 120, step: 5, default: 30, tab: 'jev', section: 'Cadence & concurrency' },
            { id: 'jev.concurrency', label: 'Max in-flight calls (JEV)', type: 'range', min: 1, max: 8, step: 1, default: 2, tab: 'jev', section: 'Cadence & concurrency' },
            { id: 'jev.minConfidence', hint: 'answers the model scores below this fall back to the instinct mind', label: 'Below this confidence → instinct (0 = never)', type: 'range', min: 0, max: 1, step: 0.05, default: 0, tab: 'jev', section: 'Confidence fallback' },
        ]) ctx.addSetting(spec);

        // r116-cr3: the r25 breaker, mirrored from mind.llm — a dead endpoint
        // was a warn per creature per interval at population, plus a hanging ping
        const state = { queue: [], inflight: 0, ok: 0, fail: 0, lastError: null, dialect: null, failsRun: 0, openUntil: 0, cool: 15_000 };

        const headers = () => {
            const h = { 'Content-Type': 'application/json' };
            const key = S.get('jev.apiKey');
            if (key) h.Authorization = `Bearer ${key}`;
            return h;
        };
        const base = () => String(S.get('jev.baseUrl')).replace(/\/$/, '').replace(/\/v1$/, '');

        /** One decision attempt. Returns {action, dialect} or throws. */
        const attempt = async (c, signal) => {
            const model = S.get('jev.model');
            const obs = describeState(c);
            const mode = S.get('jev.mode') ?? 'auto';
            const order = mode !== 'auto'
                ? [mode]
                : state.dialect
                    ? [state.dialect, ...Object.keys(PATHS).filter((d) => d !== state.dialect)]
                    : ['decision', 'systemone'];

            let lastErr;
            for (const dialect of order) {
                for (const path of PATHS[dialect]) {
                    const body = dialect === 'decision'
                        ? openAiDecisionRequest(obs, model)
                        : systemOneRequest(obs, model);
                    try {
                        const resp = await fetch(base() + path, { method: 'POST', headers: headers(), body: JSON.stringify(body), signal });
                        if (!resp.ok) { lastErr = new Error(`HTTP ${resp.status} @ ${path}`); continue; }
                        const data = await resp.json();
                        const action = dialect === 'decision' ? fromOpenAiDecision(data) : fromSystemOne(data);
                        if (!action) { lastErr = new Error(`unparseable answer @ ${path}`); continue; }
                        state.dialect = dialect; // remember the winner
                        return { action, dialect };
                    } catch (err) { lastErr = err; }
                }
            }
            throw lastErr ?? new Error('no endpoint');
        };

        const trip = (err) => { // r116-cr3: the r25 shapes — one line, silence, backoff
            state.failsRun++;
            if (state.failsRun >= 6) {
                ctx.log('warn', `jev: circuit open ${state.cool / 1000}s — ${err}`, 'mind.jev');
                state.openUntil = performance.now() + state.cool;
                state.cool = Math.min(300_000, state.cool * 2);
                state.failsRun = 0;
            } else ctx.log('warn', `jev: ${err}`, 'mind.jev');
        };
        const pump = () => {
            if (performance.now() < state.openUntil) return; // circuit open: silence, not spam (r25)
            const max = S.get('jev.concurrency') ?? 2;
            while (state.inflight < max && state.queue.length) {
                const job = state.queue.shift();
                if (!job.creature || job.creature.dead) continue;
                state.inflight++;
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 12000);
                attempt(job.creature, ctrl.signal)
                    .then(({ action }) => {
                        state.ok++;
                        const c = job.creature;
                        const same = job.seq == null || ctx.kernel.get('world')?.bySeq?.(job.seq) === c; // r116-cr3: the slot-alias guard
                        if (c.dead || !same) return;
                        const minConf = S.get('jev.minConfidence') ?? 0;
                        if (action.confidence != null && action.confidence < minConf) return; // leave last action / instinct
                        c.jevAction = action;
                        c.llmWhy = action.why; // inspector reads either
                    })
                    .catch((err) => {
                        state.fail++;
                        state.lastError = String(err?.message ?? err);
                        if (!/abort/i.test(state.lastError)) trip(state.lastError); // r116-cr3: the breaker, not per-creature spam
                    })
                    .finally(() => { clearTimeout(timer); state.inflight--; pump(); });
            }
        };

        const api = {
            get stats() { const { ok, fail, lastError, dialect } = state; return { ok, fail, lastError, dialect, queued: state.queue.length, inflight: state.inflight }; },
            /** The model roster from the decision endpoint (the picker's fuel, r69). */
            models: async () => {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 8000);
                try {
                    const h = {};
                    const k = S.get('jev.apiKey');
                    if (k) h.Authorization = `Bearer ${k}`;
                    const r = await fetch(`${String(S.get('jev.baseUrl')).replace(/\/$/, '')}/models`, { headers: h, signal: ctrl.signal });
                    if (!r.ok) return { ok: false, status: r.status, ids: [] };
                    const j = await r.json();
                    return { ok: true, status: r.status, ids: (j.data ?? []).filter((m) => !m.mode || m.mode === 'chat').map((m) => m.id) };
                } finally { clearTimeout(timer); }
            },
            ping: async () => {
                // probe each dialect with a trivial one-question decision
                for (const dialect of ['decision', 'systemone']) {
                    for (const path of PATHS[dialect]) {
                        try {
                            const body = dialect === 'decision'
                                ? openAiDecisionRequest({ ping: true }, S.get('jev.model'))
                                : systemOneRequest({ ping: true }, S.get('jev.model'));
                            const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 8000); // r116-cr3: the probe hangs no more
                            const r = await fetch(base() + path, { method: 'POST', headers: headers(), body: JSON.stringify(body), signal: ctrl.signal });
                            clearTimeout(timer);
                            if (r.ok) { state.dialect ??= dialect; return { ok: true, status: r.status, path }; }
                        } catch { /* next */ }
                    }
                }
                return { ok: false };
            },
        };
        ctx.provide(api);

        ctx.addMind({
            id: 'jev',
            label: 'JEV decision model',
            icon: '⚖️',
            plugin: 'mind.jev',
            create(creature) {
                let tickNo = 0;
                let fallback = null;
                return {
                    brain: null,
                    decide(obs, c) {
                        tickNo++;
                        const interval = Math.max(5, S.get('jev.interval') ?? 30);
                        if (S.get('jev.enabled') && tickNo % interval === 1 && state.queue.length < 64) {
                            state.queue.push({ creature: c, seq: c.seq }); // r116-cr3: the alias guard's stamp
                            pump();
                        }
                        const a = c.jevAction;
                        if (a) {
                            return { turn: a.turn, thrust: a.thrust, eat: a.eat, attack: a.attack, mate: a.mate, mood: a.mood ?? 0, share: a.share ?? 0, beg: a.beg ?? 0 };
                        }
                        fallback ??= ctx.kernel.registry('minds').get('instinct')?.create(c);
                        return fallback?.decide?.(obs, c) ?? { turn: 0, thrust: 0.1, eat: true, attack: false, mate: false };
                    },
                };
            },
        });

        ctx.addPanelTab({
            id: 'jev',
            title: 'JEV',
            icon: '⚖️',
            plugin: 'mind.jev',
            mount(el) {
                el.innerHTML = `
                    <h3>⚖️ JEV decision minds</h3>
                    <p class="muted">Creatures driven by <b>structured decision models</b> — the Jev ecosystem
                    (TypeSafe System One, vLLM <code>/v1/decision</code>, OpenAI Decisions). One call returns
                    typed probability distributions for steering, thrust and the three drives, with
                    calibrated confidence. Configure endpoint in <b>Settings → jev</b>.</p>
                    <div class="insp-controls">
                        <button id="jev-ping" class="mini">⚖️ negotiate endpoint</button>
                        <button id="jev-models" class="mini">🧾 fetch models</button>
                        <span id="jev-status" class="muted"></span>
                    </div>
                    <select id="jev-model-pick" class="mini" style="display:none;margin:6px 0;max-width:460px"></select>
                    <div class="insp-stats" id="jev-stats"></div>
                    <p class="muted">Dialects tried in order: <code>/v1/decision</code> →
                    <code>/v1/decisions</code> → <code>/v1/systemone</code>. The winner is remembered.
                    Spawn with the ⚖️ tool.</p>`;
                el.querySelector('#jev-ping').onclick = async () => {
                    const st = el.querySelector('#jev-status');
                    st.textContent = 'negotiating…';
                    try {
                        const r = await api.ping();
                        st.textContent = r.ok ? `✓ ${r.path} alive` : '✗ no dialect answered';
                    } catch (err) { st.textContent = `✗ ${err.message}`; }
                };
                el.querySelector('#jev-models').onclick = async () => {
                    const st = el.querySelector('#jev-status');
                    st.textContent = 'fetching models…';
                    try {
                        const r = await api.models(); // r69: the roster feeds the picker; the pick saves the default
                        if (!r.ok) { st.textContent = `✗ HTTP ${r.status}`; return; }
                        const sel = el.querySelector('#jev-model-pick');
                        const cur = S.get('jev.model');
                        sel.style.display = '';
                        sel.innerHTML = `<option value="">— ${r.ids.length} models — pick one to make it the default —</option>` +
                            r.ids.map((id) => `<option value="${id}"${id === cur ? ' selected' : ''}>${id}</option>`).join('');
                        sel.onchange = () => {
                            if (!sel.value) return;
                            S.set('jev.model', sel.value);
                            st.textContent = `✓ the default model saved: ${sel.value}`;
                        };
                        st.textContent = `✓ ${r.status} — ${r.ids.length} models live`;
                    } catch (err) { st.textContent = `✗ ${err.message}`; }
                };
                if (statsTimer) clearInterval(statsTimer); // re-mount: replace, never accumulate
                statsTimer = setInterval(() => {
                    const s = el.querySelector('#jev-stats');
                    if (!s || !el.isConnected) return;
                    const t = api.stats;
                    s.innerHTML = `${t.ok} ok · ${t.fail} failed · ${t.queued} queued · ${t.inflight} in flight`
                        + (t.dialect ? ` · dialect <b>${t.dialect}</b>` : '')
                        + (t.lastError ? `<br><span class="muted">last: ${t.lastError}</span>` : '');
                }, 1000);
            },
        });

        ctx.log('info', 'jev minds ready (decision models, auto-negotiated)', 'mind.jev');
    },

    teardown() { if (statsTimer) clearInterval(statsTimer); }, // revocability: the ticker dies with the plugin
};
