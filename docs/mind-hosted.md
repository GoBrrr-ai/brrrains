# Hosted minds — LLM & JEV (the operational contract)

Two minds run on *hosted* intelligence: the creature thinks over HTTP, you
own the endpoint. Both degrade to the **instinct mind on any failure** (the
house law: fallback, never throw) — pull the network cable mid-run and the
show continues.

## 🬂 `mind.llm` — creatures prompted as chat

Any OpenAI-protocol endpoint. Defaults are Ollama-shaped; the settings UI is
*menu → settings → minds → llm*:

| setting | default | note |
|---|---|---|
| `llm.enabled` | on | master switch |
| `llm.baseUrl` | `http://localhost:11434/v1` | Ollama's OpenAI shim; or `https://api.openai.com/v1`, Azure gateways, anything compatible |
| `llm.apiKey` | — | **stored locally** in the player's localStorage, never synced |
| `llm.model` | `gpt-4o-mini` | any identifier the endpoint serves |
| `llm.temperature` | 0.4 | |
| `llm.interval` | 20 ticks | decisions are batched — the body coasts on instinct between them |
| `llm.concurrency` | 3 | in-flight call cap: a population of LLM creatures is a rate-limit problem |

Failure handling: per-creature error budget with expiry; while degraded, the
instinct mind drives.

The prompt is **a curated semantic JSON, not raw floats**: energy against
max, age, size/diet/aggression phenotype, attack/mate readiness, crowd — and
a *sight object* per neighbor class (plant / kin / foe: species, distance,
bearing, energy), daylight, and the creature's last action (so the model can
keep a policy across calls). The system prompt **teaches the action verbs
with their house semantics** ("call: shout — amplitude is your loud gene;
sleep at night, you age slower"). Replies are lenient-parsed
(first `{…}` JSON wins) and mapped onto the 14-output action vector; garbage
in, instinct out.

## ⚙ `mind.jev` — structured decisions, validated

The JEV line (JEV = the structured-decision ecosystem; codecs in
`core/decision.js`, pure + tested): the model must answer in a *validated
decision schema* — no free-text mush.

| setting | default | note |
|---|---|---|
| `jev.baseUrl` | `http://localhost:8000` | a vLLM / decision server |
| `jev.mode` | `auto` | dialect negotiation: `decision` (OpenAI `/v1/decision(s)`) or `systemone` (JEV `/v1/systemone`) |
| `jev.model` | `vllm-sr/d3-mini` | |
| `jev.minConfidence` | 0 | **answers scoring below this fall back to instinct** — trust dial |
| `jev.interval` / `concurrency` | 30 / 2 | same batching economics as llm |

Nothing is bundled: the wire dialects are spoken, not imported. A creature
running JEV is a live integration test for your decision server.

## Economics & etiquette

- hosted minds carry no synapses, so their metabolic *complexity* bill is
  nominal — the real cost is the **decision cadence**: tune
  `interval/concurrency` before pointing a 60-strong population at a laptop
  Ollama
- both minds are species-assignable like any other: seed a few
  (*toolbar → llm / jev spawn*) and A/B them against the evolved locals —
  the [evolution tab](observability.md) referees
- keys live in `localStorage` on the player's machine; the server never sees
  them (see [Sanctuary](sanctuary.md) for what it does see)

---

The homegrown champion: [the evolved mind](mind-neural.md). The registry:
[minds](minds.md).
