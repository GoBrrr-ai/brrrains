// src/plugins/resources.js — the hands. Items on the ground, holes, walls,
// stockpiles: the substrate of husbandry. Creatures grab/drop/dig; walls rise
// from stone piles (3 high = solid — corridors, nurseries, traps); holes take
// seeds (flora plants trees in them); canals are terrain's water CA. Every
// action costs energy — landscaping is a strategy, not a freebie.
import { simRandom } from '../core/util.js'; // r10dr: the rain, seeded

export const resourcesPlugin = {
  id: 'resources',
  version: '1.0.0',
  requires: ['world', 'terrain', 'creature', 'settings'],
  setup(ctx) {
    const world = ctx.deps.world;
    const terrain = () => ctx.kernel.get('terrain');
    const S = ctx.deps.settings;

    const cols = () => terrain()?.cols ?? 1;
    const rows = () => terrain()?.rows ?? 1;
    const idx = (x, y) => {
      const tz = terrain();
      if (!tz) return -1;
      if (tz.cellAt) return tz.cellAt(x, y); // the terrain's own floor-keyed truth (r4)
      const cx = Math.min(tz.cols - 1, Math.max(0, Math.round(x / tz.CELL)));
      const cy = Math.min(tz.rows - 1, Math.max(0, Math.round(y / tz.CELL)));
      return cy * tz.cols + cx;
    };

    const walls = new Map();   // idx -> height 1..3
    const holes = new Map();   // idx -> {x, y, dug}
    const MAX_ITEMS = 600;

    const api = {
      wallAt: (x, y) => (walls.size ? walls.get(idx(x, y)) ?? 0 : 0),
      holeAt: (x, y) => holes.has(idx(x, y)),
      wallsCount: () => walls.size,
      holesCount: () => holes.size,
      holeCells: () => [...holes.keys()], // r134: the CELL indexes — the ground bake darkens the square itself (the blocky grid), no decal
      itemsCount: () => world.count('item'),

      /** GRAB: take the nearest touching item; else strip fruit from a tree. */
      grab(c) {
        if (c.carry) return false;
        if ((c._bplan?.arms ?? 2) < 2) return false; // no arms, no carry (user) — the goods need a hand
        const hit = world.nearest(c.x, c.y, c.pheno.size + 6, 'item');
        if (hit) {
          c.carry = hit.e.type;
          world.remove(hit.e);
          ctx.emit('res:grab', { creature: c, type: c.carry });
          return true;
        }
        const tree = world.nearest(c.x, c.y, c.pheno.size + 8, 'tree', (t) => t.fruit > 0);
        if (tree) {
          tree.fruit--;
          c.carry = 'fruit';
          ctx.emit('res:grab', { creature: c, type: 'fruit', from: 'tree' });
          return true;
        }
        return false;
      },

      /** DROP: the whole economy of building hangs on where things land. */
      drop(c) {
        if (!c.carry) return false;
        const type = c.carry;
        const i = idx(c.x, c.y);
        const tz = terrain();
        // seed/fruit into a hole → planting (flora v2 grows it)
        if (holes.has(i) && (type === 'seed' || type === 'fruit')) {
          holes.delete(i);
          c.carry = null;
          ctx.kernel.get('flora')?.plantTree?.(c.x, c.y);
          ctx.emit('res:planted', { x: c.x, y: c.y, by: c.id });
          c.reward?.(1); // planting is the crown of farming — biggest ping (r6j)
          return true;
        }
        // stone onto a pile raises the wall
        if (type === 'stone') {
          const h = walls.get(i) ?? 0;
          if (tz && !tz.waterAt?.(c.x, c.y)) {
            walls.set(i, Math.min(3, h + 1));
            c.carry = null;
            c.reward?.(0.5); // r11o: building finally pings -- it was the ONE structure act with no reward (unbuild out-pinged it .2 v 0)
            ctx.emit('res:built', { x: c.x, y: c.y, h: Math.min(3, h + 1), by: c.id });
            return true;
          }
        }
        // else: it lies there — goods on the ground, kin can take them
        if (type === 'stone' || world.count('item') < MAX_ITEMS) { // r11l: stones bypass the fruit flood -- a carried stone vanishing on drop kills the walls chain
          world.add({ kind: 'item', type, x: c.x, y: c.y, r: 2 });
        }
        c.carry = null;
        return true;
      },

      /** DIG: dismantle walls > carve canals next to water > excavate holes. */
      dig(c) {
        if (c.energy < 2) return false;
        const i = idx(c.x, c.y);
        const tz = terrain();
        if (!tz) return false;
        if ((walls.get(i) ?? 0) > 0 && (walls.get(i) ?? 0) < 3) { // unbuilding is digging too -- r11p: h3 is a MONUMENT, permanent (walls churned to 0 med: the 0.2-ping dismantle ate every wall, pens never possible)
          const h = walls.get(i) - 1;
          if (h <= 0) walls.delete(i); else walls.set(i, h);
          tz.noteDig?.(c.x, c.y);
          world.add({ kind: 'item', type: 'stone', x: c.x, y: c.y, r: 2 }); // r11-final CR I3: the salvaged stone ALWAYS lands -- the cap-drown ate dismantles at 4k items, the structure gone for nothing (mirrors the drop-path r11l bypass)
          c.energy -= 1.2;
          c.reward?.(0.2); // salvaging is work (r6j)
          return true;
        }
        if (tz.digCanal?.(c.x, c.y)) { // canal: bites only on loosened soil near water — see terrain
          c.energy -= 1.6;
          c.reward?.(0.3); // earthworks reinforced — the farming chain (r6j)
          ctx.emit('res:dug', { x: c.x, y: c.y, canal: true, by: c.id });
          return true;
        }
        if (!holes.has(i) && !tz.waterAt?.(c.x, c.y)) {
          // two-stage earthworks (user r6c): virgin ground must be turned
          // before it holds a hole — the whole world was hole+canal spam
          if ((tz.digsAt?.(c.x, c.y) ?? 0) === 0) {
            tz.noteDig?.(c.x, c.y);
            c.energy -= 0.8;
            c.reward?.(0.1);
            ctx.emit('res:dug', { x: c.x, y: c.y, stage: 'turned', by: c.id });
            return true;
          }
          holes.set(i, { x: c.x, y: c.y, dug: 0 });
          holes.get(i).dug = ctx.kernel.get('time')?.tick ?? 0;
          tz.noteDig?.(c.x, c.y);
          c.energy -= 1.2;
          c.reward?.(0.5); // a finished hole — the farming milestone (r6j)
          // r11l: primordial stones -- the stone economy was a closed loop
          // (walls->dig->stone->walls, no source): NO first wall was possible.
          // any excavation surfaces one, p .12 (CR N4: the ground-type gate
          // starved -- the grass world digs 100 percent).
          let sn = 0; for (const it of world.all('item')) if (it.type === 'stone') sn++; // r11l: own budget -- the fruit flood (4k items) starves the 600-cap, stones never spawned
          if (simRandom() < 0.12 && sn < 80) {
            world.add({ kind: 'item', type: 'stone', x: c.x, y: c.y, r: 2 });
            ctx.emit('res:stone', { x: c.x, y: c.y, by: c.id });
          }
          ctx.emit('res:dug', { x: c.x, y: c.y, by: c.id });
          return true;
        }
        return false;
      },

      /** God tools: rain on a region; materialize materials for scenarios. */
      rain(x, y, r) { terrain()?.rain?.(x, y, r ?? 140, 0.9); },
      seedItems(n = 12, center = null) {
        for (let i = 0; i < n; i++) {
          const a = simRandom() * Math.PI * 2, rr = simRandom() * 160; // r10dr seeded
          const x = (center?.x ?? world.width / 2) + Math.cos(a) * rr;
          const y = (center?.y ?? world.height / 2) + Math.sin(a) * rr;
          const type = ['fruit', 'stone', 'seed'][(simRandom() * 3) | 0];
          world.add({ kind: 'item', type, x: ((x % world.width) + world.width) % world.width, y: ((y % world.height) + world.height) % world.height, r: 2 });
        }
      },

      snapshot: () => ({
        walls: [...walls.entries()],
        holes: [...holes.entries()].map(([i, h]) => [i, h.x, h.y, h.dug ?? 0]), // coords + age; the sweeper needs both (CR P2)
      }),
      hydrate(snap) {
        if (!snap) return;
        const now = ctx.kernel.get('time')?.tick ?? 0;
        if (snap.walls) for (const [i, h] of snap.walls) walls.set(i, h);
        if (snap.holes) for (const [i, x, y, dug] of snap.holes) holes.set(i, { x, y, dug: Math.min(dug, now) });
      },
      /** dirty flag for the painter when walls/holes change the ground truth */
    };
    ctx.provide(api);

    // the ground heals: abandoned holes fill in, walls crumble — only tended
    // works persist (and stone walls slowest: ruins, not erasure)
    const HOLE_LIFE = 2400;
    ctx.every('tick:cleanup', () => {
      const now = ctx.kernel.get('time')?.tick ?? 0;
      let swept = 0;
      for (const [i, h] of holes) {
        if (now - (h.dug ?? 0) > HOLE_LIFE) { holes.delete(i); swept++; ctx.kernel.get('terrain')?.invalidate?.(); if (swept > 12) break; } // r134-cr L4: the expiry dirties — no day-long ghost squares
      }
      if (walls.size && simRandom() < 0.02) {
        const wk = [...walls.keys()];
        const i = wk[(simRandom() * wk.length) | 0]; // r10dr // random ruin, not always-first-key (r6c hygiene)
        const h = walls.get(i) - 0.02;
        if (h <= 0.05) walls.delete(i); else walls.set(i, h);
      }
    });

    ctx.log('info', 'resources ready — hands, walls, holes', 'resources');
  },
};
