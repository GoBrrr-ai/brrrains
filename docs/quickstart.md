# Quickstart

## Run it

```sh
node server.js            # the whole thing: game + sanctuary API + pages
# → open http://localhost:8123
```

Requirements: **Node ≥ 22.5** (for the built-in `node:sqlite`). There is
nothing to install — no `npm ci`, no build step for the game. A second
instance: `PORT=8124 node server.js`.

Game only, any static server: the `src/` tree *is* the game; the sanctuary
(accounts, rankings, persistence) is the part that needs `node server.js`.

## First minute

![the front door — the menu over the live terrain; the resident already home](img/brrrains_main_menu.jpg)

1. The **main menu** greets you over a live terrain backdrop
   (`BRRRAINS — an evolution sandbox — everything is a plugin`).
2. Hit **🌱 new game** — genesis: founders, orchard, the clock starts.
3. Watch. Things eat, hunt, sing, reproduce, die. The **HUD** (top) carries
   population, day, and the pause/speed state; the **toolbar** (bottom) is your
   god-hand; the right panel tabs are the run's organs (evolution charts,
   inspector, logs, settings…).
4. **Click any creature** — the inspector shows its body, energy, lineage and
   its *literal neurons* firing.

![step two — the world before the world: the terrain dials, the presets, the seed](img/brrrains_map_editor.jpg)

## The controls

| Input | Effect |
|---|---|
| **Space** | pause / resume |
 **1–5** | simulation speed (the clock scales, the drama stays real-time) |
| **drag / wheel** | pan / zoom the world |
| **click** | select (inspect) · **Esc** release / deselect |
| **Arrows / WASD** | *possessed* creature: turn & thrust (S brakes) |
| **E / F / M** | possessed: eat / attack / mate |
| **G / X / C** | possessed: grab / drop / dig |
| **V / B** | possessed: call / sleep |

Possession: select a creature → the 🖐 *possess* tool. Your keys override its
mind; **evolution continues around you** — you are now one genome among many.

## The URL dial (before the menu)

| Param | Meaning |
|---|---|
| `?seed=N` | reproducible world (the terrain lottery, pinned); `?seed=rand` rolls one |
| `?tiny` | unbiased experiment mode — no save restore, population 14 herbivores / 4 predators, tight cap |
| `?iso=0` | the classic top-down painter (the 2:1 dimetric **pixel** renderer is the default eye) |
| `?probe=S` | dev instrument: fps + per-phase histograms every 5 s |

## Save / load / share

- **Autosave** — the whole living state (creatures *with brains*, plants,
  species tree, counters, tick) persists locally and resumes on boot.
- **💾 save simulation** in the menu exports the same as a file.
- **🧬 creature creator** — design a body & brain; it spawns from an egg; your
  designs persist in the local menagerie.
- **Champion DNA as a URL** — the share tool encodes a genome into `#dna=…`;
  anyone opening it seeds that creature into a fresh world.

## Talk to it

The **💬 chip** (top-right) opens a console to the *configured* LLM about the
live run — set `llm.baseUrl` under *menu → settings → minds* (any
OpenAI-compatible endpoint, Ollama included). Creatures themselves can carry
LLM or structured-decision minds; see [Minds](minds.md).

![the console mid-command — the tool call, its result, the run behind the glass](img/brrrains_glia_chat.jpg)

---

Deep dives: the [world](the-world.md) · [life](life-and-evolution.md) ·
[minds](minds.md) · [god tools](god-tools.md) ·
[sanctuary](sanctuary.md) · [observability](observability.md).
