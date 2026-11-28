# Voices & sound — the heard world

Two layers, often confused: **voices** are *gameplay* — a physical sound
field the creatures evolve to use; **audio** is *presentation* — a synth
that lets *you* hear the same events.

## The field (voices.js) — communication as physics

A creature's `call` emits into a field where **amplitude IS the message**
(pulse-amplitude modulation, per the r2-biology note: evolved repertoires
converge on amplitude codes *before* anything fancier). The physics:

- attenuation ≈ `1/(1+(d/d0)²)` — a near field with a long tail
- the **`loud` gene is the power budget** — shouting is a genome decision
  with metabolic consequences
- calls live **6 ticks**: long enough to hear, short enough to stay honest
  about here-and-now
 hearers get `heard.amp` (the loudest nearby voice) as an observation —
 **the channel a language can evolve in**. Watch for lineages that call
 only when food, or only when raided: that is semantics budding, and the
 [phylogeny view](evolution-tab.md) dates it.

Engineering receipts (because scale): the voice pool is a ring buffer (no
shift-churn at herd size) and `hear` **stride-samples, ≤ 48 voices** — the
exhaustive scan measured 20 % of *all* CPU at 5 k creatures; the ambient
channel tolerates a sampled loudest. The sim worker consumes it zero-copy.

## The synth (audio.js) — the same events, audible

Pure WebAudio oscillators, **no audio assets**; volume is a setting; the
context wakes on your first gesture (autoplay policies). Creature calls,
births, bites and the great dramas all tone-map from the same ledger events
you can read in 📜 — silence means nothing happened. Their cues carry names
in the sfx registry — armings, hums, collapses, falls — plus `voice:call`
for the creatures'. When the world changes state, you'll hear it.

## Tuning your ears

- *menu → settings → sound*: master volume
- the sfx are events — muting the game never mutes the *data*; the ledger
  and [dbg](observability.md) stay verbose

---

The observers' floor: [observability](observability.md) · the bodies that
shout: [life & evolution](life-and-evolution.md).
