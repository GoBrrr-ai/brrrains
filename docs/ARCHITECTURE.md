# Architecture

**The src *is* a plugin list.** `src/main.js` declares the manifest; the
kernel installs it; the simulation is the consequence. Swap a line and the
world reshapes — that is the entire design.

```mermaid
flowchart TD
    A["src/main.js — the MANIFEST (38 plugins, order = the graph)"]
    A -->|"kernel.use(plugin)"| B["src/kernel.js — lifecycle · dependency graph · event ledger · capability contexts"]
    B --> C["src/plugins/* — every feature: world, flora, bodies, minds, renderers, UI, server bridges"]
    C --> D["src/core/* — PURE law: genome, neural, biomes, fitness, decision, iso, soa, util, color (DOM-free · node-testable · CI-pinned)"]
    B --> E["server.js — the Sanctuary (node:http + node:sqlite, zero runtime deps)"]
    E --- F["pages/ — the Sanctuary SPA"]
```

## The plugin contract

```js
export const myPlugin = {
  id: 'mine', version: '1.0.0',
  requires: ['time', 'world'],        // declared, enforced, topo-sorted
  setup(ctx) {
    const disposers = [
      ctx.every('tick', () => {}),    // sim beat
      ctx.every('frame', () => {}),   // render beat
      ctx.on('eco:death', (e) => {}), // the ledger is the bus
      ctx.listen(el, 'click', h),     // DOM, tracked
      ctx.provide({ api() {} }),      // a service: kernel.get('mine')
      ctx.addSetting({ id: 'mine.x', /* typed, auto-UI */ }),
    ];
    return disposers;                 // or register-and-return per call
  },
  teardown() { /* DOM/interval/observer cleanup — no debris */ },
};
```

The guarantees, enforced *structurally* by `src/kernel.js`:

1. **Everything revocable.** Every `ctx.*` registration returns a disposer;
   `kernel.remove(id)` unwinds in reverse order and pulls transitive
   dependents first. The plugin manager proves it live.
2. **The graph is declared.** `requires` is checked and topo-sorted; hidden
   ordering coupling is a reviewable offence (the last audit found exactly
   one; it was fixed same-day).
3. **The ledger is the bus.** Cross-plugin talk is events (`fa:`, `eco:`,
   `ui:`, `sfx:`…) or explicit services (`kernel.get(id)`) — never reaching
   into another plugin's internals. Removal-safe registry reads emit
   `registry:*:removed` so the UI rebuilds.
4. **DOM listeners go through `ctx.listen`.** The kernel sees every listener;
   teardown has no ghosts. (The four raw `addEventListener` sites are on
   plugin-created, plugin-destroyed nodes — sanctioned.)
5. **`src/core/` is pure.** No DOM, no window — the same modules run the
   headless tests *and* the browser sim. One brain, two stages.
6. **Failure atomicity.** A throwing `setup` has its partial registrations
   disposed; the boot log names the culprit.

## The two renderers, one truth

`render.js` (classic top-down painter) and `render-iso.js` (2:1 dimetric
**pixel** painter, the default eye) both read the same cell table and entity
state. The ground is a pre-baked canvas repaired by the **honest rebake** —
terrain damage coalesces and repaints the full tile field on a 400 ms
throttle (the partial-repair path retired r127b: a boxed composite can
never reproduce the global paint-order occlusion). A catastrophe's cost:
one full bake per 400 ms, only while it barrages.

## Data flow, one tick

```
time.tick → creature.sense→decide→act (intents)
         → ecology  (birth/death/speciation, the ledger grows)
         → flora/resources/world housekeeping
         → stats samples → charts/inspector/milestones read
frame    → render layers → input → ui chrome
```

Phases are explicit (`boot:populate`, `tick`, `frame`) — plugins subscribe,
never poll each other.

The community rules live in [CONTRIBUTING](../.github/CONTRIBUTING.md);
the data itself — entities, columns, genes, events — in
[data model](data-model.md).

## Zero dependencies, on purpose

The game runs from ES modules and two canvases; the server from `node:http`
+ `node:sqlite` (Node ≥ 22.5). The sanctuary SPA's React layer is built once
to `pages/dist/` (committed; CI fails on drift). No runtime `node_modules`
exists — `npm install` is only for developing the sanctuary or running the
test deps… which are also none: the suite is `node --test`.
