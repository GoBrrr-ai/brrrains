# The evolved mind — `mind.neural` in depth

The hero. A tiny recurrent MLP whose **shape is a phenotype**: the genome
carries hidden-layer *widths* (`hidden1…hidden12`, `0 = layer absent, values
contiguous — the depth collapses to the last non-zero slot), so
natural selection acts on architecture, not just weights. Elman recurrence
closes the loop: **last tick's hidden state returns as input** (`memW`
projection) — the bridge across ticks, the reason a brain this small can
hold a gradient of intent.

```mermaid
flowchart LR
    O["obs 43"] --> H1["h1"]
    M["mem n"] --> H1
    H1 --> H2["h2"]
    H2 --> HN["… h12? — every width genetic"]
    HN --> OUT["14 outs"]
    HN -.->|"Elman, one tick"| H2
```

## What the 43 observations are

Documented channel-by-channel in `OBS_LABELS` (`core/neural.js`) — the
inspector's retina view labels them live. The shape:

- **7 interoceptors** — bias, energy, age, speed, heading (sin/cos), daylight
- **a 21-cell retinotopic patch** — 3 bearings (L/A/R) × range rings: the far
  ring carries *ground gradient* per bearing (`gFar.*`), and 3×3 cells of
  **food** and **body** channel pairs — a spatial map of the visible field,
  *not* a feature list (trimmed to 21 cells on measured within-bearing
  redundancy)
- **the world underfoot** — pheromone food/alarm traces (stigmergy: the
  ground remembers), contact (food/body), mood
- plus the tail channels of `OBS_LABELS` — the honest list is the array; the
  UI's (?) tips mirror `OBS_HELP`

`brain.obsMask` ablates any channel set — sensory-deprivation experiments
without touching code.

## The 14 outputs, and the one that matters

`turn thrust eat attack mate mood share beg grab drop dig call sleep mod`

One body act per tick. The last — **`mod`** — is the creature's own
neuromodulator: the third factor that gates its plasticity. **Learning how
hard to learn is an evolvable output.**

## Plasticity: reward-gated Hebb, energy-paid

During life (`plasticityTick`, `core/neural.js`):

- η — `neural.plasticity` (default 0.03, range to 0.2) — is the *global* gain…
- …**gated by the `mod` output and reward**, applied over `brain.hebbDepth`
  layers (the output head stays fixed — semantic readout, r10bt/bx; deeper
  projections learn on the event too)
- `brain.hebbTilt` biases sign (negative η = anti-hebb, bounded),
  `brain.hebbRest` pulls toward a resting weight — forgetting as a feature
- `brain.rowEtaHeritable` — per-row learning rates as genes
- the reward *valve is paid in energy* (the falsifier's clause, mind.neural:
  bonus > 0 ⇒ `energy -= 0.0002`): **no free lunch** — a brain that floods
  itself with reward starves

This is the Miconi / Backpropamine lineage made playable — the canonical
citation ids live in the project's research notes.

## Intelligence vs metabolism — the central tension

`complexity(brain)` = every weight + bias + the memory projection. It is
part of the metabolic bill (`mind.neural` energy accounting): **big brains
must earn their keep**. Evolution therefore walks a real tradeoff —
the inspector's energy tab shows the bill line by line.

## Watch it think

![the inspector — the live mind-graph, the energy ledger, the lineage: rozen e1280](img/brrrains_winter_season.jpg)

Select any creature → the inspector renders the true activation snapshot of
the last simulated tick: node brightness = |a|, hue = sign, edge = weight.
Inputs are *labeled* (the obs table above), the footer counts
`mem · senses · hidden… · action` and total synapses; the chips row reads
the 14 outputs live; below: energy, age vs lifespan, the genes, kills/meals/
children, lineage. The retina strip shows the 21-cell patch *as the creature
sees it*. Hover anything for its documented meaning.

---

The registry and the five siblings: [minds](minds.md). The body these
neurons rent: [life & evolution](life-and-evolution.md).
