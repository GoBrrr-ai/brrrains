# The world

## Space

The world is a **continuous torus** — walk off the right edge, reappear on the
left. Width/height are settings (`world.width/height`, default 1800×1800 —
the square law, r57.8; the New-Game creator's dials own them, hidden from
the settings menus); `world.wrap` can turn the torus into a box, `world.barriers`
fences the rim. Entities are kind-tagged records (`creature`, `plant`,
`corpse`, `item`, `tree`, `decoy`) in a spatial index — queries are cheap,
the sim stays honest at hundreds of bodies.

## The ground is a cell table — the single truth

Two seeded **fBm fields** (elevation, moisture) are classified **per cell**
into a biome band: deep water → shore → sand → grass → forest → rock → snow,
plus *void* (ground that ceased, courtesy of god-tools). Every renderer, the
collision sampler and the minimap read the same table — the map **is** the
simulation truth, which is why screenshots are evidence.

- `terrain.seed` — the lottery (also `?seed=N`)
- biomes differ physically: friction, water speed, energy yield — the table
  lives in `src/core/biomes.js` (pure, tested)
- the ground *changes*: craters, holes, walls and planted groves deform it,
  and the renderer repairs **only the changed rectangle** — the far map never
  repaints (a full catastrophe measured at one ground bake plus local
  patches)

![the bands in one frame — deep and shallow water, the sand rim, grass and forest, the herds across them](img/brrrains_world_map.jpg)

## The data overlays (the 🌓 layers menu)

The **layers** chip toggles the field layers as map filters — **humidity,
fertility, food scent, alarm scent, temperature** — drawn over a dimmed map.
The two scent layers *are* the pheromone field from
[life & evolution](life-and-evolution.md): the traces creatures lay and read,
made visible. Uncheck everything for the plain world; the filters persist
across sessions.

## The year

Climate is a **pure function of the tick** — no state, nothing to drift:
`climate.yearDays` per year, four equal seasons, temperature sweeping
winter→summer. Consequences are mechanical, not scripted:

- **fruiting is seasonal** — trees rest in winter, fill through the year
  (grove phenology); starvation winters are *supposed* to happen
- temperature feeds comfort into metabolism and mood
- **day/night** rides the same clock: light drives photosynthesis and the
  creatures' sleep — the light tint on world and minimap is the hour hand

Time itself is a fixed-timestep tick; the speed keys (1–5) scale ticks per
frame. Drama timelines run on **sim-seconds**, so a forced 10×
is a real 10×.

## Reading the terrain like a player

- **shorelines** are the fast lanes — food density without forest cover
- **forests** shelter and feed but block sight; predators use them
- **rock/snow** are poor and cold; the herds cross, nobody settles
- rivers/lakes slow bodies — chase geometry is biome geometry

---

Next: who lives on it — [life & evolution](life-and-evolution.md).
