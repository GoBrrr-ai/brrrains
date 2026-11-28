# Life & evolution

## A creature

A genome of **43 floats in [0,1]**; every visual and physical trait is a *pure
function* of those genes — size, hue, speed, senses, litter, and the brain's
shape. Nothing is rolled at runtime, so **evolution is directly visible**: herds
darken, predator lines grow spikes, fast genes spread. Species are clusters in
gene-space that bud off parents — a cheap, honest phylogeny, no pedigree
bookkeeping.

## Energy is the only currency

- every tick burns (`body.burn`), every action costs (`body.actionCost`) —
  including *thinking*: the brain's synapse count is part of the metabolic bill
- income is ecological: fruit (seasonal, `grove.*`), predation, corpses
  recycled back into the pool
- reproduction is an *investment*: gestation fraction of body energy
  (`ecology.gestationFrac`) becomes a child's endowment
- **there is no fitness function.** The economics select; extinction and boom
  are emergent bookkeeping. (The Sanctuary's *ranking* laws are a separate,
  honest ruler — `src/core/fitness.js`, stated once.)

## The loop of the generations

1. **intents** — a body emits `fa:mate / fa:fission / fa:death` desires
2. **ecology disposes** — crossover + mutation (`evolution.mutationRate`,
   `evolution.mutationAmount`), species budding on gene-distance
   (`evolution.speciesThreshold`), corpses, extinctions — all on the ledger
3. **pressure** — the soft cap (`ecology.softCap`) throttles booms; the
   rescue dials (`eco.immigrate*`) re-seed near-ghost towns so the show goes
   on (tunable, because sometimes you *want* the quiet)

## Trees, not pellets

All food grows on **trees** (grove v3.1): fruit sets in the canopy by climate
phenology, falls as windfall, rots on `grove.ttl`. Orchards are
*infrastructure* — plant them, fence them, husband them. Grazing the shrub
layer exists but the canopy is the economy's spine; winters are the tax
collector.

## The senses (what a creature knows)

**43 observed floats**: vision cones, touch, energy/maturity/mood
interoception, omniscient cheap channels — the full table is `OBS_LABELS` in
`src/core/neural.js`, *documented channel by channel* (the inspector's
retina view labels them live). `brain.obsMask` ablates channels for
sensory-deprivation experiments. The ears have a chapter too —
[voices & sound](voices-and-sound.md): `call` emits into a physical field,
and `heard.amp` is an observation the generations can evolve semantics into.

## What kills, what saves

Predation is symmetric mechanics — `attack` spends stamina, corpses carry
energy, `flee` is a choice your genes learn. Herding, ambush and follow are
not coded: they are **strategies the ledger watches appear** (the
milestones shelf trophies the first of many).

---

Continue to [minds](minds.md) — who writes the behaviour — or back to the
[world](the-world.md).
