# Contributing to Brrrains

Thanks for helping the creatures evolve. The bar for a contribution:

> **It's a plugin. It reverses cleanly. It's tested.**

If removing your feature mid-run leaves no debris, you're done. Everything else is
style.

## The rules of the house

1. **Zero runtime dependencies.** The src runs from ES modules and two canvases; the
   server is `node:http` + `node:sqlite`. If your idea needs a package manager, it
   needs a better idea (browser built-ins or a tiny `core/` module).
2. **Features are plugins.** New behavior = a manifest (`id`, `requires`, `setup`)
   registered in `src/main.js`. Every `ctx.*` registration must be revocable — the
   kernel disposes in reverse order; the plugin-unload tab will prove it.
3. **Pure logic lives in `src/core/`** — DOM-free, node-testable. If it's math, it
   gets a test; the headless ecosystem test (`tests/browser/life.test.js`) must still
   pass with your tuning: no extinctions inside 3 000 ticks.
4. **The sim's constants are settings**, not literals — anything a player could tune
   belongs in `src/plugins/defaults.js` via `ctx.addSetting`.
5. **The ledger is truth.** Events you emit are visible in the 📜 tab; don't log what
   you wouldn't publish.

## The loop

```sh
npm run check            # syntax-check every module
npm test                 # node --test: kernel, life, features, server API
node server.js           # the whole thing on :8123 — src, sanctuary, pages
```

PRs: small, one concern, describe the player-visible behavior. Screenshots beat
prose. If you tuned the evolution balance, include the population curve.

## Non-negotiables

- No build step. No framework. No `any`-typed JS in `core/` (JSDoc types welcome).
- The browser src is the only implementation — no porting the old Python ancestor
  back in; new logic extends the plugin system.
- `brrrains.db*` never gets committed.

## Agent contributors

If you're an AI agent working this repo: read [`AGENTS.md`](../AGENTS.md) first —
it's the same document humans give you anyway.
