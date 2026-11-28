// src/plugins/sanctuary.js — the bridge to the Sanctuary server (server.js):
// publish any creature at ANY point of its evolution, archive full JSON, and
// optionally auto-publish on death so the rankings fill themselves. Auth is a
// session cookie (set via /account); without it creatures publish anonymously.

// r55 FIX: the publish path threw 'serialize is not defined' — the import
// was lost in some past refactor and every publish died silently (a warn
// log only). the serde lives in core/neural (the one truth, r10h).
import { serialize } from '../core/neural.js';

export const sanctuaryPlugin = {
    id: 'sanctuary',
    version: '1.0.0',
    requires: ['settings', 'time'],
    setup(ctx) {
        const S = ctx.deps.settings;
        for (const spec of [
            { id: 'sanctuary.enabled', label: 'Sanctuary publishing', type: 'bool', default: true, tab: 'sanctuary' },
            { id: 'sanctuary.autoPublish', label: 'Auto-publish on death', type: 'bool', default: false, tab: 'sanctuary' },
            { id: 'sanctuary.base', label: 'Sanctuary URL (blank = same origin)', type: 'string', default: '', tab: 'sanctuary', placeholder: 'https://brrrains.example' },
            { id: 'sanctuary.name', label: 'Name your creatures', type: 'string', default: '', tab: 'sanctuary', placeholder: 'prefix, e.g. mies-' },
        ]) ctx.addSetting(spec);

        let lastPublish = 0;
        let published = 0, failed = 0;

        const base = () => (S.get('sanctuary.base') || '').replace(/\/$/, '');

        /** Snapshot a creature at its CURRENT state of evolution. */
        const payloadOf = (c, kind) => ({
            name: (S.get('sanctuary.name') || '') + (c.name ?? c.id),
            mindId: c.mindId === 'human+' ? 'human' : c.mindId,
            speciesName: c.species?.name ?? null,
            hue: c.species?.hue ?? c.pheno.hue,
            generation: c.generation,
            genes: [...c.genes],
            // r10h: v4 serde — the legacy flat w1/w2/w3 DROPPED W[2..] (a
            // 3-hidden brain reimported scrambled); serialize is the one truth
            brain: c.brain ? { ...serialize(c.brain), state: [...c.brain.state ?? []] } : null,
            brainComplexity: c.brainComplexity ?? 0,
            stats: { age: Math.round(c.age), kills: c.kills, children: c.children, meals: c.meals, dist: Math.round(c.dist ?? 0) },
            tick: ctx.deps.time.tick,
            seed: kind,
        });

        const publish = async (c, kind = 'manual', snap = null) => {
            if (!S.get('sanctuary.enabled')) return null;
            const now = performance.now();
            if (now - lastPublish < 250) {
                // throttled: auto-death publishes retry shortly instead of being lost (CR);
                // the payload freezes NOW — the SoA slot under c may be reused by then
                if (kind === 'auto-death') {
                    const s = snap ?? payloadOf(c, kind);
                    setTimeout(() => publish(null, kind, s), 300);
                }
                return null;
            }
            lastPublish = now;
            const payload = snap ?? payloadOf(c, kind);
            try {
                const resp = await fetch(`${base()}/api/creatures`, {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
                if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${(await resp.text()).slice(0, 120)}`);
                const { creature } = await resp.json();
                published++;
                if (c) c.publishedId = creature.id;
                ctx.emit('sanctuary:published', { creature: c ?? payload, id: creature.id, kind });
                ctx.emit('ui:toast', { message: `🏛 published #${creature.id} — sanctuary/c/${creature.id}` });
                ctx.log('info', `🏛 published #${creature.id} — /c/${creature.id} (${kind})`, 'sanctuary');
                return creature;
            } catch (err) {
                failed++;
                ctx.emit('ui:toast', { message: `sanctuary publish failed — ${err.message?.slice(0, 80) ?? err}` });
                ctx.log('warn', `sanctuary publish failed: ${err.message}`, 'sanctuary');
                return null;
            }
        };

        /** Full offline archive (genes + brain + lineage), browser download. */
        const archive = (c) => {
            const data = JSON.stringify({
                kind: 'brrrains-creature', version: 2,
                name: c.name ?? null, species: c.species?.name ?? null, mindId: c.mindId,
                generation: c.generation, genes: [...c.genes],
                // v2: the N-layer truth (W/B/h) — the pre-r10 w1/w2/w3 spread
                // threw on undefined and archived nothing but crashes (the
                // creature-page bridge bug's sibling, third instance)
                brain: c.brain ? {
                    h: [...c.brain.h], obs: c.brain.obs, mem: c.brain.mem,
                    W: c.brain.W.map((w) => [...w]),
                    B: c.brain.B.map((x) => [...x]),
                    memW: [...c.brain.memW],
                    etaR: c.brain.etaR ? [...c.brain.etaR] : null,
                } : null,
                stats: { age: Math.round(c.age), kills: c.kills, children: c.children, meals: c.meals, dist: c.dist },
                tick: ctx.deps.time.tick,
            }, null, 2);
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
            a.download = `brrrains-${c.species?.name ?? 'wildling'}-${c.id}.json`;
            a.click();
        };

        const api = {
            publish, archive,
            payloadOf,
            get stats() { return { published, failed }; },
        };
        ctx.provide(api);

        // auto-publish the departed (throttled to 1/s inside publish)
        ctx.on('fa:death', ({ creature: c }) => {
            // auto-publish only meaningful lives — newborn blips would flood the registry
            if (S.get('sanctuary.autoPublish') && S.get('sanctuary.enabled') && c.age >= 300) publish(c, 'auto-death');
        });

        ctx.log('info', 'sanctuary link ready', 'sanctuary');
    },
};
