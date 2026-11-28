# The evolution tab — reading the run's graphs

*(Evolution tab 📈; data from the `stats` sampler on every `time:sample`
into a bounded history — the charts draw the past, the ledger tells why.)*

Four panels, one story:

### 1. Population by species
Stacked areas, one hue per species. This is the *verdict chart*: booms,
crashes, winters, the soft-cap's ceiling, extinctions as hues thinning out.
Overlay your memory of events here — a catastrophe is a cliff, a plague a slope, a
rescue-immigration a step.

### 2. Mean genome drift (normalised)
The genes' central tendency wandering. **Reading it is a skill:**

- a *directional slide* = selection (the environment is editing)
- a *random walk* = drift, small population, no pressure — or your
  mutation rate just noise-limbing
- a *sudden step* = a founder effect: one lineage's buds took over, or you
  seeded a champion

### 3. Phylogeny — species buds
Scatter: x = birth tick, hue = lineage. Healthy runs look like a river
braiding; stagnation is one thick trunk; the radiation after a mass-death is
the point of the whole sandbox.

### 4. Living species
The census table — names, counts, the windowed **births / deaths / kills**
counters beside the curves. Births≫deaths with flat population = the cap
bitting; deaths spike in winter = the phenology working.

![the evolution tab — stacked population, gene drift, the phylogeny, the hall of fame](img/brrrains_evolution_panel.jpg)

Above the panels, the **chips row** summarises the run: population, peak,
species living/ever, **extinctions**, births, deaths. Below, the
**hall of fame** — all-time eldest, top killer, most prolific mother, one
click to follow each champion's life.

## The loop this tab exists for

1. tune a dial (`menu → settings`, or the world tab's physics)
2. watch the response *here*, not in your head
3. confirm across seeds — the **headless oracle** is the same data without
   pixels:

```sh
node dbg.mjs sim --ticks 3000 --seed 7     # then compare curves by eye or jq
```

The house rule: **no balance change without a population curve** —
[CONTRIBUTING](../.github/CONTRIBUTING.md) asks for one in the PR itself.

Every chart fullscreenes on click (same pixels, no chrome). Redraws are
throttled; the tab is cheap to leave open.

---

The minds those genes build: [the evolved mind](mind-neural.md). The raw
sight: [observability](observability.md).
