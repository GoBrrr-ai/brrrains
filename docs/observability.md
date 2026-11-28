# Observability

*The ledger is the UI's data source — and yours.* The house doctrine is
**visible = logged**: if the sim did it, you can see it did.

## In the browser

- **The event ledger** (`📜 Logs` tab) — every `fa:/eco:/ui:/sfx:/time:`
  event, ring-buffered (600). Births, kills, extinctions, tool use, drama
  beats, settings changes. The plugins *only* communicate through it; reading
  it is reading the simulation's diary.
- **The inspector** — click a creature: body, energy budget, lineage… and the
  **literal neural activation snapshot** of the last tick — node brightness =
  |activation|, hue = sign, edge width = weight. Hover any node for its
  documented meaning; the **retina strip** docks the creature's exact vision
  cone.
- **The evolution tab** — population stacks, trait drift, the living species
  table; every chart goes fullscreen on click. How to *read* them:
  [the evolution tab chapter](evolution-tab.md). If your tuning extincted
  everyone, this is where it shows.
- **Milestones** — the trophy shelf: first kill, first wall, first catastrophe, first
  canal, first species, first extinction, first birth… the run's semantic
  CV, built by watching the ledger.
- **Sound is data too** — the audio layer is a synth over real events; silence
  means nothing happened.

## The shell

```sh
node dbg.mjs status                 # the world at a glance (last snapshot)
node dbg.mjs ls --sort en           # creatures by energy
node dbg.mjs creature 7 --brain     # one creature, deep — weights included
node dbg.mjs events --eco --last 30 # the ledger tail, filtered
node dbg.mjs history --n 120        # population/time series
node dbg.mjs watch                  # live; --json for NDJSON pipes
node dbg.mjs sim --ticks 3000 --seed 7   # a headless world, no browser
```

(`npm run dbg -- …` if you prefer npm plumbing.) The bridge is a plugin
(`debug.js`) pushing snapshots over HTTP — `src/debug/query.js` is the
read-only query layer. **No browser needed to study the sim.**

## The profiler

`?probe=SECONDS` — frames/s plus **per-phase cost histograms**, printed every
5 s. It's a plugin subscribing to the kernel's dispatch — not a kernel patch —
so what it measures is what runs.

## In CI (the honest oracle)

```sh
npm run check   # syntax-gate every module
npm test        # 74 tests — kernel composability, headless ecosystem,
                #   features, server API, persistence round-trips
```

The crown jewel: the **headless ecosystem test** — 3 000 ticks of life, death
and taxes with **no browser**. If a tuning extincts the population, the meta
is wrong; the test says so. Determinism comes from `?seed` — the same seed,
the same world, the same tragedy.

```sh
node dbg.mjs sim --ticks 3000 --seed 7   # reproduce any run's bones
```

---

The machinery behind all of it: [architecture](ARCHITECTURE.md).
