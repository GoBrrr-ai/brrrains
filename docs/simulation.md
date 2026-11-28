# The simulation, cited — every mechanic and its paper

*The player-facing tour lives in [life-and-evolution](life-and-evolution.md)
and [minds](minds.md); this page is the bridge between the two: what each
mechanism **is**, and the literature it is honest to.* The canonical
id→brief index, with every paper verified against its abstract, is
[`task/wiki/bibliography.md`](../task/wiki/bibliography.md) — the repo rule is
that no number or mechanic enters without a paper trail. What follows is the
consumer edition: the load-bearing citations only, each with where it lives in
the code.

> Note on ids: the frequently-cited `arXiv:1708.07087` is **not** Miconi (it
> is solar physics) — the corrected Miconi ids are used throughout, per the
> bibliography's corrections box.

## 1. The energy economy — metabolism is the fitness function

Every action is billed in energy: motion, gestation, injury, and thought
itself (brain mass is metabolism; neurons cost upkeep). There is no
hand-written objective — selection emerges from accounting, in the lineage of
novelty-search and evolvability-over-scores
([Doncieux et al. 2020](https://arxiv.org/abs/2005.06224)) and the
quality-diversity mindset of
[MAP-Elites](https://arxiv.org/abs/1504.04909) (our species table is a
poor-man's archive: niches by genome distance, not by score).

*Code: `src/core/energy` ledger in the creature tick; the species table in
`src/plugins/ecology.js`.*

## 2. Bodies by genome — 43 floats, no slots

A single genome vector shapes morphology (size, limbs, eyes, coat), sensory
parameters and the neural architecture in one shot — the genotype-phenotype
map is continuous, so every mutation is a small nudurable step. This is the
direct-encoding end of the neuroevolution spectrum; the census shows why at
our scale: no module-boundary overhead, all drift available to selection.

*Code: `src/core/genome.js`, the phenotype plan in `src/core/brainplan.js`.*

## 3. Minds — recurrent nets that inherit their learning rules

The brain is a small recurrent MLP (≤ ~2k synapses, hidden topology genetic)
driven by 43 observations and 14 outputs. The load-bearing citation line is
the **Miconi plasticity line**: per-connection plastic coefficients
([differentiable plasticity](https://arxiv.org/abs/1804.02464)), Hebbian
learning differentiable end-to-end
([backprop of plasticity](https://arxiv.org/abs/1609.02228)), and — the
creature's crown — a **neuromodulatory output**: action 14, `mod`, is the
creature's own emitted third factor, gating its own plasticity exactly in the
[Backpropamine](https://arxiv.org/abs/2002.10585) shape. The formal scaffold
is the three-factor review
([Gerstner et al.](https://arxiv.org/abs/1801.05219)); the anti-patterns
(plasticity loss, runaway decay) are guarded by the hebbRest design after
[Soltoggio](https://arxiv.org/abs/1402.0710) and the cautionary
[plasticity-injection](https://arxiv.org/abs/2305.15555) results.

*Code: the plasticity kernel and `ACT.mod` in `src/core/neural.js`; the
hebb* genes in the genome table.*

## 4. Evolution — species, not scores

Speciation is unsupervised: a genome-distance graph buds species when the
crowd thickens (the MAP-Elites/Novelty family above), extinction is real and
final (the immigration valves default off), and the food floor is
census-normalised so boom-bust cycles stay honest. The open-endedness
guardrails — herding vs predation balance, no stagnation-by-metric — follow
the OEE surveys ([Packard et al.](https://arxiv.org/abs/1909.04430),
[Taylor's minimal ingredients](https://arxiv.org/abs/1507.07403)) and the
coevolutionary-collapse lesson of
[Gomes et al.](https://arxiv.org/abs/1407.0576).

*Code: speciation and the valves in `src/plugins/ecology.js`.*

## 5. The world — phenology as the selection pressure

Fruit ripens on a consumer–resource clock with seasonal forcing; the pulse
drives boom-bust niches after
[the consumer–resource regrowth model](https://arxiv.org/abs/2406.15016).
Seasonal mortality (the winter burn) is the ratchet that keeps the fat from
coasting: the graze-lab runs showed harsher winters breaking the
park-in-place equilibrium. Persistence on fragmented terrain leans on the
critical-patch-size results
([1003.0121](https://arxiv.org/abs/1003.0121)).

*Code: `src/plugins/climate.js` (the year), `src/plugins/flora.js` (the
phenology), the winter ledger in the creature tick.*

## 6. Sensing — eyes, ears, and the price of looking

Vision is a retinal fan with a budget; hearing is an amplitude field with
call economics. Energy-per-scan is a first-class debit, per
[active sensing as expenditure](https://arxiv.org/abs/2605.22988); the
attention gate (which senses get amplified) is a soft
[Squeeze-and-Excitation](https://arxiv.org/abs/1709.01507) analog — gating
over deletion. The heavier relational machinery (slot attention, object
files) is deliberately deferred; the census shows our 43 obs cannot pay for
it yet.

*Code: the retinopath in `src/plugins/render.js` / the census in
`src/core/neural.js`; the ear in `src/plugins/voices.js`.*

## 7. The hands — the Umwelt extended

Walls, holes and stockpiles are creature-built state with real physics; the
point is that construction is learnable, not scripted. The design brief is
the extended-physiology argument: the terrain is part of the phenotype. The
economics (a wall's calorie cost vs its defensive yield) are dial-driven and
published in the constants ledger.

*Code: `src/plugins/resources.js`; the dig/canal hydrology in
`src/plugins/terrain.js`.*

## 8. The observability contract

Visible == logged. The 600-slot event ledger, the live neuron viewer, the
retina strip and the 3000-tick headless ecosystem oracle exist because
selection-pressure bugs are invisible in screenshots
([debugging open-ended systems](https://arxiv.org/abs/2006.07495) — control
vs creativity, Ecoffet et al.).

*Code: `src/kernel.js` (the ledger), `src/debug/headless.js` (the oracle).*

---

The player-shaped summary of all eight: **hunger judges, genomes describe,
neurons learn, seasons cull, and the ledger remembers** — every clause above
has a paper behind it and a file you can read.
