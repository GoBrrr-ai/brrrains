# Data model — for modders, toolsmiths and agents

Everything below is readable at runtime: `window.brrrains` (the kernel),
`kernel.get(...)` the services, the ledger for the event stream. **Read
freely; write only through the sanctioned doors** — see
[architecture](ARCHITECTURE.md) for why.

## Entities

`world.js` owns the arrays. Entities are plain objects tagged `kind`:

| kind | notes |
|---|---|
| `creature` | the actor — see the SoA store below |
| `plant` | fruit/food token (grower: `flora.js`) |
| `corpse` | energy pool recycle (ecology) |
| `item` | the hands' tokens (walls/stockpile goods) |
| `tree` | the canopy; fruit grows on it, phenology-gated |
| `decoy` | scenario props |

Spatial queries go through the world service's index — never scan
`world.all(kind)` in hot paths.

## Creatures: the SoA store (why it's fast)

`creature.js` keeps hot scalars in **typed-array columns indexed by slot**
(`core/soa.js`), with a dense list for iteration and a facade prototype so
`creature.energy` still *reads* like an object — one hidden class, monomorphic
sites, zero per-tick allocation:

```
x y heading vel energy maxEnergy age dist
mateCool attackCool careCool callCool digCool sniffCool damageFlash
mood ePrev            // last-sensed energy — the dot channel
actTurn actThrust actShare actBeg
size speed metabolism visionSpan longevity legs mass brainComplexity nurtured
kills meals children
flags actBits snph carryI            // u8: state masks & the last action
sightP sightK sightF                 // ids: plant/kin/foe in sight
```

Slot lifecycle: **death releases the slot immediately** — the dying tick's
handlers still read live values (corpse spawn, hall-of-fame snapshot), the
sweep lands in the same phase. Values stay readable until reuse; never cache
a column reference across a grow (`store.cols` rebinds).

## The genome — all 43, grouped

A genome is 43 floats in `[0,1]` — the classic 37 plus the 6-gene skin block
(r43); phenotype is a pure function of it
(`core/genome.js` — the table below mirrors `GENE_NAMES` + comments):

| group | genes |
|---|---|
| body | `size speed metabolism longevity gait limbs limbLen mass*` |
| senses | `vision visionSpan eyeSize` |
| temperament | `diet aggression fear libido care beg share` |
| appearance | `hue pattern finSize spikes` |
| voice | `loud` — call power; heard further, paid in energy (honest signal) |
| cognition | `mem` (Elman units 2..6), `hidden1…hidden12` — layer widths, `0 = absent`, contiguous collapse (depth = count of non-zero) |
| plasticity | `rowEtaGain rowEtaTilt` — the lineage's per-row learning-rate geography |
| skin (r43) | `width lobes arms armLen fissure eyes` — the studio's body-dials, unit-scaled |

\* `mass` derives; the *stored* set is exactly `GENE_NAMES.length = 43`
(37 classic + 6 skin).
Species = clusters in this 43-space (`evolution.speciesThreshold`); the
creator writes genomes into the same space, so designed and evolved creatures
are the same kind of object.

## The ledger — the event vocabulary

The kernel ring (600) carries every `emit`; the stable prefixes:

`fa:` births/deaths/intents · `eco:` population events · `flora:` grazes ·
`res:` hands · `terrain:` ground truth · `time:` clock · `ui:` chrome ·
`sfx:` audio · `voice:` calls · `settings:changed` · `plugin:*` lifecycle.

Subcribe via `ctx.on(...)` in a plugin — see the contract in
[architecture](ARCHITECTURE.md). The inspector, charts, milestones and
`dbg.mjs` are just subscribers; yours can be too.

## Extending (the short version)

1. **a setting** — `ctx.addSetting({id: 'mine.x', ...})` in your plugin's
   setup; the UI renders it, persistence saves it
2. **a mind** — `create(creature) → {decide(obs) → action} | null`, register
   in `minds.js`; degrade to instinct, never throw
3. **a command/tool** — `ctx.addCommand(...)`; it appears in the toolbar and
   the hud bridge's `cmd()` door
4. **a panel tab** — `ui` renders whatever registers; see `inspector.js`
5. **a new column** — add to the `makeStore` schema and the facade acc list;
   bump nothing else (growth is handled)

Rules of the house: zero runtime deps, revocable everything, pure sim law in
`src/core/` — the full contract:
[architecture](ARCHITECTURE.md) · community rules:
[CONTRIBUTING](../.github/CONTRIBUTING.md).
