# Minds

A mind is **any function from observations to actions**: `create(creature) →
{ decide(obs) → action }`. That is the whole contract — minds are plugins, they
degrade gracefully (fall back to instinct, never throw), and the registry
(`minds.js`) lets any creature carry any of them. Six ship in the box:

| Mind | Essence |
|---|---|
| **neural** (`mind.neural`) | *the hero*: a recurrent MLP whose **architecture is itself genetic** — layer sizes live in the genome, so evolution shapes bodies *and* brains. ≤ ~2 k synapses, hand-rolled forward pass, lifetime plasticity |
| **instinct** (`mind.instinct`) | a hand-written competent policy — the control group. Drop evolved creatures beside it and watch selection happen; also the graceful fallback everywhere |
| **random** (`mind.random`) | pure noise. The stats baseline. Genuinely funny |
| **human** (`mind.human`) | *you*: possession. Your keys override the mind; the population evolves around the possessed one |
| **llm** (`mind.llm`) | a hosted LLM plays the creature over the OpenAI protocol — OpenAI, Azure, **Ollama** (`http://localhost:11434/v1`), any compatible gateway. `llm.*` settings, per-creature prompts |
| **jev** (`mind.jev`) | structured-decision dialects (`core/decision.js`): vLLM Structured Decisions / TypeSafe System One / OpenAI Decisions API — the creature *decides* in validated JSON, nothing bundled, spoken over HTTP |

![the picker — any creature carries any of them; the fallback is always instinct](img/brrrains_posses.jpg)

## The 14 outputs

`turn · thrust · eat · attack · mate · mood · share · beg · grab · drop ·
dig · call · sleep · mod`

The last one, **`mod`, is the creature's own neuromodulator** — a gain the
brain emits to gate its own plasticity. Learning how to learn is literally an
output channel.

## Plasticity (the inheritance of learning)

Weights are not the whole story: **evolved neuromodulated Hebbian plasticity**
runs during life. The dials are themselves genetic — `brain.hebbTilt`,
`brain.hebbDepth`, `brain.hebbRest`, `brain.rowEtaHeritable` — the Miconi /
Backpropamine lineage (see the repo wiki's research briefs for the verified
arXiv anchors). Baldwin-effect experiments fall out of this naturally:
plasticity buys lifetime adaptation; the genes then absorb what worked.

## Design vs evolve

The **creature creator** (menu) lets you *design* a body & brain by hand —
it spawns from an egg and enters the gene pool like anyone else. Your
creations persist in the local menagerie, travel in `#dna=` URLs, and can be
published to the Sanctuary. Breeding your champion against the wild is a
legitimate endgame.

![the studio's brain tab — the architecture as sliders: hidden widths, memory cells, the live net](img/brrrains_genome_studio_brain_neural_network.jpg)

---

Deep-dives: **[the evolved mind](mind-neural.md)** · **[hosted minds
(LLM/JEV)](mind-hosted.md)**.

Embodiment: [life & evolution](life-and-evolution.md) · the machinery:
[architecture](ARCHITECTURE.md).
