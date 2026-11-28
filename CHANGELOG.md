# Changelog

All notable changes. Format: one heading per released version, newest first;
the past lives in `git log` (lowercase, scoped commits since forever).

## 2.1.0 — the ending cut (2026-11-24)

A week of drama-engineering: the finale restaged, the black hole promoted to
**the world's absolute end**, the ghost-terrace class killed by construction.

- **the finale, restaged**: the UI devours itself into a spiral around the
  hole's live position (every chrome root, 1.25–4 random revolutions), the
  camera dives the ego-perspective, the world holds full-black ≥5 s before
  the game-over; the canvas minimap spirals itself and returns for one
  curtain-call glance as the black lands. `restoreFinale` unwinds all of it
- **the absolute end**: after the black hole's curtain, nothing arms again —
  the map renders as void, the husk unrendered, the minimap gone; only a
  reset or a load restores a living (and armable) world
- **one cataclysm at a time — concurrency, not a lifetime**: the finale's
  tail and the restore-pending husk no longer jail the next arm
- **the honest rebake**: the partial terrain repaint retired — every dirty
  takes the full rebake, throttled to 400 ms; the square ghost-terrace class
  dies by construction (the s-band geometry documented in `task/wiki/`)
- **pinch-zoom**: two-pointer spread/zip on the stage, the wheel's anchor
  law, the survivor-rehome; `touch-action: none` where it belongs
- **the death-sounds retired** (verdict: poor) — the cataclysm's own cinema
  (booms, sirens, hums, the collapse) is the drama; the deaths are silent
- **doom tools are one-shot**: placement tools retire to `inspect` after
  serving; the far-zoom minimap footprint clamps to the world (the stray
  gold chevron dies); the moon leaves the iso night sky; the a11y text
  inputs land
- **the painter pool, proven**: 60 fps dense far-zoom at 504 creatures —
  the CR1 ledger closes with data, no regression, ever
- **the tests**: 97, incl. the 3 000-tick headless ecosystem oracle

## 2.0.0 — private beta (2026-11-17)

The rebrand release: **emojai is now brrrains** —
`github.com/GoBrrr-ai/brrrains`.

- **the simulation**: tiny neural creatures (37-gene genomes, recurrent
  heritable-shape brains, reward-gated Hebbian plasticity with a
  creature-emitted neuromodulator) under strict energy economics; speciation,
  mass extinctions, rescue immigration; seasons, phenology, a fruit economy
- **the drama**: nuke / meteor / black-hole cataclysms with cinematics —
  the hole pulls the UI into orbit and the camera dives in; the world
  repaints by dirty-rectangle (measured: one full bake per apocalypse)
- **the sanctuary**: accounts, rankings, creature pages, `#dna=` champion
  URLs, the ark; zero-dependency `node:http`+`node:sqlite` server
- **two renderers**: classic painter + 2:1 dimetric pixel eye (default)
- **the docs**: player quickstart, per-audience chapters, observability
  guide, modder's data model — link-guarded in CI
- **the tests**: 74, incl. the 3 000-tick headless ecosystem oracle
- legacy `emojai.*` saves/settings/dbs migrate silently
