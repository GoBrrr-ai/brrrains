<p align="center">
  <img src="docs/img/glia_hello.gif" alt="glia waves hello — hi! i'm glia, and this is brrrains!">
</p>

<h1 align="center">🧠 BRRRAINS</h1>

<p align="center">
  <a href="https://github.com/GoBrrr-ai/brrrains/actions/workflows/ci.yml"><img src="https://github.com/GoBrrr-ai/brrrains/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A522.5-339933" alt="Node ≥ 22.5">
  <img src="https://img.shields.io/badge/runtime%20deps-0-success" alt="0 runtime dependencies">
  <img src="https://img.shields.io/badge/tests-113 passing-brightgreen" alt="113 tests passing">
  <img src="https://img.shields.io/badge/coverage-73%25-yellow" alt="coverage 73%">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT">
</p>

<p align="center">
  ⭐ Star us on GitHub — the creatures can do it, so can you
</p>

<p align="center">
  <b><em>Brrrains</em></b> — <em>a browser evolution-sandbox: tiny neural-network
  creatures that eat, hunt and reproduce under <b>energy economics</b>, watched
  by two pixel-painting renderers, shaped by god-tools and
  <b>everything, literally everything, is a plugin</b>.</em>
</p>

<p align="center">
  <a href="#-the-evolution-simulation">The evolution simulation</a> •
  <a href="#-the-showcase">Features</a> •
  <a href="#-the-science-behind-it">The science</a> •
  <a href="#quickstart">Quickstart</a> •
  <a href="docs/README.md">Documentation</a> •
  <a href="#contributing">Contributing</a>
</p>

## 🧬 The Evolution Simulation

> *Thirty-seven genes and six studio dials. A little recurrent brain. A neuromodulator that fires
> whenever something matters. Nothing else is given — the herds, the songs
> and the funerals all emerge.*

**Brrrains** is a browser evolution-sandbox. Its creatures — bodies *and*
brains written in genes — eat, hunt, starve, sing, mate, build walls and dig
canals, and raise children slightly better at being alive than their
parents. Nobody grades them. **Hunger is the judge, winter is the editor**,
and the event ledger remembers every birth, kill and betrayal.

You play god, hands-on. Sculpt the land before the first birth. Smite.
Bless. Seed storms. Or possess a creature — and learn how brutal the same
law feels from inside. When you leave, the Sanctuary keeps the lineage; a
genome travels as a URL.

The small print, for the scientists: every mechanism here is pinned to the
literature — the plasticity is
[Backpropamine-shaped](https://arxiv.org/abs/2002.10585), the extinctions
are final, and the maps cite their papers in
[the simulation, cited](docs/simulation.md). Zero dependencies; the whole
world is a folder of plugins.

In the corner, the pink one waving — that's **Glia**, the assistant. Click
her: the help system answers, wired to the same ledger.

<!-- 📸 TODO(marketing): a wide world strip for the body — dusk, herd, weather -->
<p align="center"><img src="" alt="" width="80%"></p>

Under the hood, for the curious:

<details>
<summary>The numbers, verified in code (not memory)</summary>

- genome **43 floats** (37 classic + the 6-gene skin block) · observations **43** · actions **14** (the 14th, `mod`,
  is the creature's own neuromodulator gain — learning-to-learn as an output)
- recurrent MLP ≤ ~2 k synapses; hidden topology is genetic
- ledger: 600 events, in-ring · 38 manifest plugins · 0 runtime dependencies
- full schema + contract receipts: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)

</details>

## ✨ The showcase

<table>
  <tr>
    <td width="33%" valign="top"><h3>🧬 Life, written in genes</h3>
      <a href="docs/img/brrrains_genome_studio_genome.jpg" target="_new" align="center">
        <img src="docs/img/brrrains_genome_studio_genome.jpg" alt="" width="100%">
      </a>
      <p>Forty-three genes shape each creature — body, coat, senses, and the
      very architecture of its brain. No two individuals match; lineages
      drift, herds darken, and the fossil ledger remembers everyone.</p>
    </td>
    <td width="33%" valign="top"><h3>🔥 Hunger is the game</h3>
      <a href="docs/img/brrrains_world_map.jpg" target="_new" align="center">
        <img src="docs/img/brrrains_world_map.jpg" alt="" width="100%">
      </a>
      <p>Every calorie is billed — moving, mating, and thinking itself. There
      is no fitness function and no quest log: survival is the only grade,
      winter is the examiner, and the food web ripens by the season.</p>
    </td>
    <td width="33%" valign="top"><h3>🧠 Learning that evolves</h3>
      <a href="docs/img/brrrains_brain_neural_network.jpg" target="_new" align="center">
        <img src="docs/img/brrrains_brain_neural_network.jpg" alt="" width="100%">
      </a>
      <p>Brains are recurrent neural nets whose <em>learning rules are
      inherited</em> — each creature even emits its own neuromodulator, the
      little chemical “pay attention now”. Good learners raise good learners.</p>
    </td>
  </tr>
  <tr>
    <td valign="top"><h3>🌍 A world with seasons</h3>
      <a href="docs/img/brrrains_winter_season.jpg" target="_new" align="center">
        <img src="docs/img/brrrains_winter_season.jpg" alt="" width="100%">
      </a>
      <p>Dimetric pixel-art over one honest terrain truth: rivers you can dig,
      fruit that ripens by phenology, day/night, and a winter that culls the
      fat. The map craters, floods and heals — scars included.</p>
    </td>
    <td valign="top"><h3>👄 Hands, not scripts</h3>
      <a href="docs/img/brrrains_the_first_monument.jpg" target="_new" align="center">
        <img src="docs/img/brrrains_the_first_monument.jpg" alt="" width="100%">
      </a>
      <p>Creatures can grab, dig canals, hoard stones into walls, and plant —
      husbandry is learnable, never hard-coded. The terrain remembers every
      excavation as a blocky, honest square of dirt.</p>
    </td>
    <td valign="top"><h3>🔮 Glia, your creature-guide</h3>
      <a href="docs/img/brrrains_glia.jpg" target="_new" align="center">
        <img src="docs/img/brrrains_glia.jpg" alt="" width="100%">
      </a>
      <p>A pink brain-creature lives on your desktop: she narrates the world,
      reacts to your edits, and — if you wire an LLM endpoint — improvises
      every line in character. Kill her mic and she still quips.</p>
    </td>
  </tr>
  <tr>
    <td valign="top"><h3>🖐 Possession</h3>
      <a href="docs/img/brrrains_new_game_rooster.jpg" target="_new" align="center">
        <img src="docs/img/brrrains_new_game_rooster.jpg" alt="" width="100%">
      </a>
      <p>Take the wheel of any creature: WASD to live, E/F/M to eat, drink and
      sing. Evolution continues around you — your grandchildren’s genes are
      the only report card you get.</p>
    </td>
    <td valign="top"><h3>🏛 The Sanctuary</h3>
      <a href="docs/img/brrrains_sanctuary_compare_brains.jpg" target="_new" align="center">
        <img src="docs/img/brrrains_sanctuary_compare_brains.jpg" alt="" width="100%">
      </a>
      <p>Accounts, rankings and creature pages. Champions travel as
      <code>#dna=</code> URLs — paste a genome, and a lineage outlives its
      god entirely.</p>
    </td>
    <td valign="top"><h3>🛠 Everything is a plugin</h3>
      <a href="docs/img/brrrains_everything_is_a_plugin.jpg" target="_new" align="center">
        <img src="docs/img/brrrains_everything_is_a_plugin.jpg" alt="" width="100%">
      </a>
      <p>38 manifest plugins, every registration revocable, the event ledger
      as the one truth. God-tools, minds, renderers — all the same shape. The
      modding surface <em>is</em> the game.</p>
    </td>
  </tr>
</table>

<!-- 📸 TODO(marketing): a wide “the world” hero strip — dusk, herd, volcano weather -->
<p align="center"><img src="" alt="" width="100%"></p>

## 🔬 The science behind it

The simulator is a love letter to the literature — every mechanism is pinned
to papers in the field, from neuromodulated Hebbian plasticity to
consumer–resource phenology. The full map, mechanism by mechanism:

**[docs/simulation.md](docs/simulation.md) — the simulation, cited.**

Highlights: the plasticity kernel follows the Miconi line
([Backpropamine](https://arxiv.org/abs/2002.10585),
[differentiable plasticity](https://arxiv.org/abs/1804.02464)); speciation
leans on novelty-search and quality-diversity thinking
([Doncieux](https://arxiv.org/abs/2005.06224),
[MAP-Elites](https://arxiv.org/abs/1504.04909)); and the seasons that bite are
consumer–resource forcing with pulsed niches
([the phenology spine](https://arxiv.org/abs/2406.15016)).

## Quickstart

```sh
node server.js            # → http://localhost:8123   (game + sanctuary + API)
```

That's the install. Then:

1. **🌱 new game** — genesis: founders, orchard, the clock starts
2. **click a creature** — the inspector shows its body, energy… and its
   literal neurons firing
3. **space** pauses, **1–5** set the sim speed, **drag/wheel** the camera

Possession: select → 🖐 possess → **WASD + E/F/M + G/X/C + V/B** — you are now
a genome. Full tour in **[docs/quickstart.md](docs/quickstart.md)**.

Headless, for the scientists:

```sh
node dbg.mjs sim --ticks 3000 --seed 7   # a world in the terminal, no browser
npm run test:coverage                    # 113 tests + the coverage report; the eco test IS the balance oracle
```

## 🗺 The territories of the docs

| Chapter | You will learn |
|---|---|
| [The world](docs/the-world.md) | biomes, seasons, the clock, why rivers are chase geometry |
| [Life & evolution](docs/life-and-evolution.md) | genomes, energy, death, speciation — the machinery of natural selection |
| [The simulation, cited](docs/simulation.md) | every mechanic paired with the paper it borrows from |
| [Minds](docs/minds.md) | the six minds, plasticity, `mod`, design-vs-evolve |
| [God tools](docs/god-tools.md) | every documented power — and one undocumented secret |
| [Sanctuary](docs/sanctuary.md) | accounts, the ark, `#dna=` travel, self-hosting |
| [Observability](docs/observability.md) | ledger, neuron view, `dbg.mjs`, profiler, the tests |
| [Architecture](docs/ARCHITECTURE.md) | the plugin contract, the guarantees, the zero-dep religion |

## Contributing

The bar: **it's a plugin, it reverses cleanly, it's tested.**
Everything else is style — see
[CONTRIBUTING](.github/CONTRIBUTING.md) and the
[architecture contract](docs/ARCHITECTURE.md). AI agents: read
[AGENTS.md](AGENTS.md) first; it's the same document humans get.

## Citation

If Brrrains (or its evolution-harness patterns) helps your work:

```bibtex
@software{brrrains2026,
  title  = {Brrrains — a plugin-everything evolution sandbox},
  author = {{the Brrrains contributors}},
  year   = {2026},
  url    = {https://github.com/GoBrrr-ai/brrrains}
}
```

([CITATION.cff](CITATION.cff) carries the machine-readable version; the
gratitude ledger — the ideas we built on — lives in [NOTICE](NOTICE).)

## License

[MIT](LICENSE) — the creatures belong to everyone. The emoji are Unicode; no
mascot was harmed.

<p align="center">
<sub>© 2026 Mieszko Syty · Brrrains contributors — private beta: the world is
stable, the metadata is fresh; report anything odd to the issues.</sub>
<!-- copyright line: the voice/casing above is brand copy — route through
     Marketing review before any print or store listing; the name, the tagline
     (“the cold of selection”) and the mascot voice are brand assets. -->
</p>
