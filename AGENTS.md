# AGENTS.md — Brrrains

Rules for AI agents (and humans who commit like them) working in this repository.
Read before the first edit; the test suite enforces most of this anyway.

## What this repo is

A browser evolution-sandbox: tiny neural-network creatures under energy economics,
**everything a plugin**. Kernel (`src/kernel.js`) owns lifecycle, dependency graph,
event ledger, capability contexts. Two delivery modes:

- `node server.js` — the whole product: src + sanctuary API + pages (zero deps, node ≥ 22.5)
- pure-static (any static server / GH Pages) — the game only; sanctuary features need the server

## Hard rules

1. **Zero runtime dependencies — for the game and the server.** `node:http` +
   `node:sqlite` server-side, platform APIs browser-side, no `npm install` needed to
   play. The sanctuary SPA (`pages/`) is the one exception: React + Tailwind + shadcn,
   built once with Vite to `pages/dist/` (committed) — devDependencies, never runtime.
2. **No build step for the game.** Plain ES modules under `src/`, served raw.
3. **Features are plugins.** New capability = manifest `{id, requires, setup}` in
   `src/main.js`. Every `ctx.*` call that registers something must be revocable —
   the kernel disposes in reverse order. **DOM listeners go through `ctx.listen`,**
   never raw `addEventListener` inside a plugin.
4. **Pure sim logic lives in `src/core/`** — DOM-free, node-testable, JSDoc types.
   Balance constants belong in `src/plugins/defaults.js` as settings, never inline.
5. **Minds are plugins**: `create(creature) → {decide(obs) → action}` and nothing
   else; degrade gracefully (instinct fallback) instead of throwing.
6. **The ledger is the UI's data source** — emit events (`fa:death`, `eco:species`…),
   never reach into other plugins' internals; use `kernel.get(id)` services.
7. **`brrrains.db*` never committed.** `service.json`/local state neither. The pygame
   ancestor is gone — the browser game is the only implementation; don't reintroduce
   a second brain.

## Verify before you claim done

```sh
npm run check    # syntax-gate every module (mirror of CI step 1)
npm test         # 113 tests: kernel composability, headless ecosystem, features,
                 #   persistence round-trips, server API, regression pins
```

The headless ecosystem test is the balance oracle: if your tuning extincts the
population within 3 000 ticks, the meta is wrong — retune, don't weaken the
assert. (The rare full-suite flake is a LOAD artifact — see
`task/wiki/lessons.md`; one clean rerun decides.)

## Commit style

lowercase, imperative, scoped: `feat:`, `fix:`, `perf:`, `docs:`, `chore:`.

## Prior art first — the task/ LLM wiki

`task/wiki/` is the distilled memory of this repo: **[README](task/wiki/README.md)**
(the map + task recipes), **[constants](task/wiki/constants.md)** (every tuned
dial, value, provenance), **[lessons](task/wiki/lessons.md)** (scar tissue — read
before debugging), **[bibliography](task/wiki/bibliography.md)** (every paper,
the corrections box). The wiki is LAYERED: `concepts/`+`entities/` fragments
(the distillate — grep these FIRST), `reference/` standing censuses, 
`assets/` probe runners, `spec/` living contracts. `sources/` is the INBOX:
land raw research there, parse it into fragments in the same session, prune.

**Rule: before changing sim behavior, grep the wiki fragments; before new
research, check `concepts/`+`reference/` for prior coverage. Only then
web/arXiv — land raw notes in `task/wiki/sources/`, split them into
concept/entity fragments + update `constants.md`/`lessons.md` in the same
commit, then prune sources/.** Numbers without a wiki row and a screenshot
are half-done.

## Where things live

the layer cake and the plugin contract: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**;
the data itself (entities, SoA columns, the 43 genes, events):
**[docs/data-model.md](docs/data-model.md)**; player-facing docs: `docs/`.
The authoritative internal spec stays `task/wiki/spec/ARCHITECTURE.md`.
When behavior and docs disagree, fix both in the same commit.
