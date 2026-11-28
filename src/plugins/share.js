// src/plugins/share.js — champion DNA as URLs. `#dna=…` carries a compact
// gene payload; on boot those genes are seeded into the world, so a friend's
// apex predator can invade your ecosystem. Virality for evolution.

import { N_GENES } from '../core/genome.js';
import { simRandom } from '../core/util.js'; // r10dr

const KEY = 'dna';

export const sharePlugin = {
    id: 'share',
    version: '1.0.0',
    requires: ['input', 'creature', 'time', 'world'], // world: the dna gate counts creatures (CR M1)
    setup(ctx) {
        const input = ctx.deps.input;
        const creature = ctx.deps.creature;

        const encode = (c) => {
            const payload = {
                v: 1,
                g: [...c.genes].map((g) => +g.toFixed(4)),
                m: c.mindId === 'human+' ? 'neural' : c.mindId ?? 'neural',
                n: c.species?.name ?? null,
            };
            return btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/=+$/, '');
        };

        const decode = (str) => {
            try {
                const p = JSON.parse(decodeURIComponent(escape(atob(str))));
                if (!Array.isArray(p.g) || p.g.length < 16 || p.g.length > N_GENES) return null; // r10h: was 24 — the genome grew, every #dna link died
                const genes = new Float32Array(p.g.map((x) => Math.min(1, Math.max(0, +x || 0))));
                return { genes, mindId: typeof p.m === 'string' ? p.m : 'neural', name: p.n ?? null };
            } catch { return null; }
        };

        const api = { encode, decode };
        ctx.provide(api);

        // toolbar: copy share-link for the selected champion
        ctx.addCommand({
            id: 'act.share', label: 'share dna', icon: '🧬', tip: 'copy a seed-link for the selected creature',
            run: () => {
                const c = input.selected;
                if (!c || c.dead) { // r61: the silent click — the log alone read as a broken button (the ui sweep)
                    ctx.emit('ui:toast', { message: '🧬 share dna — select a creature first (the 👆 look tool picks one)' });
                    ctx.log('warn', 'select a creature first', 'share');
                    return;
                }
                const url = `${location.origin}${location.pathname}#dna=${encode(c)}`;
                location.hash = `dna=${encode(c)}`;
                ctx.emit('ui:toast', { message: `🧬 share-link copied — ${c.species?.name ?? 'wildling'} ${c.id}; anyone opening the #dna link seeds its brood` });
                navigator.clipboard?.writeText(url).then(
                    () => ctx.log('info', `share-link copied (${c.species?.name ?? 'wildling'} ${c.id}) → ${url.slice(0, 72)}…`, 'share'),
                    () => ctx.log('warn', 'share-link built; clipboard unavailable', 'share'),
                );
            },
        });

        // boot: spawn the hash dynasty alongside the genesis
        ctx.every('boot:populate', () => {
            const m = location.hash.match(/dna=([A-Za-z0-9\-_]+)/);
            if (!m) return;
            const d = decode(m[1]);
            if (!d) { ctx.log('warn', 'ignoring malformed #dna', 'share'); return; }
            // the genesis moment IS the dna moment: the founders populate
            // earlier in this same phase, so a count gate here rejected EVERY
            // seed — the receive-side was inert since r37. seed always; the
            // mid-run hash-paste case is the user re-genesis-ing anyway.
            const world = ctx.deps.world;
            for (let i = 0; i < 6; i++) {
                const a = simRandom() * Math.PI * 2, r2 = 60 + simRandom() * 120; // r10dr seeded
                creature.spawn({
                    genes: Float32Array.from(d.genes),
                    mindId: d.mindId,
                    x: world.width / 2 + Math.cos(a) * r2,
                    y: world.height / 2 + Math.sin(a) * r2,
                    via: `seeded${d.name ? `:${d.name}` : ''}`,
                });
            }
            // r68: the brood arrived silently — the genesis toast never
            // mentioned the six. the announcement lands after the genesis
            // toast's 2400ms life so both read (the single-pill law).
            const who = d.name ?? 'the linked';
            setTimeout(() => ctx.emit('ui:toast', { message: `🧬 6 of ${who}'s line walk again — seeded from the #dna link` }), 2600);
            ctx.log('info', `seeded dynasty from share-link${d.name ? ` (${d.name})` : ''}`, 'share');
        });

        ctx.log('info', 'share-links ready (#dna=…)', 'share');
    },
};
