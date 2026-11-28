# The Creature Studio — genome ↔ skin ↔ gameplay map

The complete audit of what every studio dial touches: the gene, the phenotype,
the plan field, the painter consumer, and the gameplay role. Written against
`496cb4c`+the working tree; the studio renderer identity is verified below.

## 1. The renderer is ONE renderer (verified)

The studio stage (`mainmenu.js paintStage`) and the world (`render-iso.js
drawCreature`) both land on **the same pipeline**:

```mermaid
flowchart LR
    A["genes[43]"] -->|"planFromGenes()"| B["plan"]
    B -->|"brainsprite.sprite()"| C["cached canvas"]
    C --> D["drawImage"]
    G["game adds: species hue, brainComplexity, body segments, bodyMass (opts)"] -.->|opts| B
    C -.->|"brainsprite.live(): mood mouth / sleep / carry marks"| D
```

- `render-iso.js:401` → `brainsprite.entitySprite(c, frame, tier)` → `planFromGenes(c.genes, {hue, complexity, segments, mass})` → `sprite(...)` — the same painter, the same LRU, the same `qkey` herd-banding.
- The studio calls `planFromGenes([...genes])` **with no opts** → the defaults
  (`complexity 9, segments 3, mass 1`) stand in for the body/brain the creature
  will grow in-world. Consequence: the studio's **folds (4), lobes (6) and
  width (0.8) are the genome-only look** — in-game the real brain complexity
  thickens the folds, the real body widens the silhouette. The studio previews
  the *genome's* skin; the body and brain dress it further in-world.
- The live layer (`mood/sleep/carry`) is shared by construction
  (`brainsprite.live`) — the studio's smile and the game's are one implementation.

## 2. THE SEED LAW — why every slider used to move the swirls

`paint()` draws the skin marks from **one rng stream seeded by
`plan.seed = geneSeed(genes)` — an FNV-1a hash over ALL 43 gene bytes.**
Every slider change → new hash → the lobe-radius asymmetry AND the fold
placement reshuffle. That is the "everything affects the swirls" impression;
the answer to *is it because the seed?* is **yes**.

**Unpinned this commit:** the folds (the swirls) now stream from their own
rng keyed on the **pattern gene alone** (`plan.pattern`, new plan field) — no
other dial moves them. The lobe radii keep the genome seed (body asymmetry
*should* follow the whole genome). The fold **count** stays `plan.folds` (the
complexity law — in-game it is the brain's, in the studio the constant 4).

## 3. The dial matrix

| studio dial | gene idx | phenotype / plan | painter consumer | gameplay role | verdict |
|---|---|---|---|---|---|
| — (removed) | 0 `size` | `phenotype.size` → `plan.size` 0.6..1.5 | bake res **+ the studio box ×size (the game's K law)** | corpus mass → speed/energy/reach interplay; `K = size·0.029` in-world | was res-only in studio (the invisible-dial lie) — **the dial is gone; hairline baseline 0.4444±0.04 on fresh/randomised genes; age bands the rest (baby 0.9× big-headed, elder 1.04× gray)** |
| speed | 1 | `phenotype.speed` | — (not in plan; the sprite is pose-not-speed) | the velocity cap the movement integrator respects | no silhouette effect is *correct*; **the studio dial removed (r44, user)** — the gene stays at the balanced .5; the gait dial is relabeled `speed` |
| eye count | 42 `eyes` (r44) | `plan.eyes = clamp(round(1+5g),1,6)` | the eyeballs 1..6 — 2 rows over 4 (the painter's own law); default gene .2 → 2 | — (visual anatomy; the span-link retired) | the count dial (user); legacy genomes pad .5 → 4 eyes |
| hue | 9 | `phenotype.hue` → `plan.hue` | skin, dark folds, outline, limb tint (`hue+25`), mouth | species hue overrides it (herd palette) | ✓ correct; the folds *recolor* with the skin (they are drawn in the skin's dark tone) — positions now pattern-locked |
| pattern (the skin folds) | 10 | `plan.sat = 20+75·g` **and** `plan.pattern` → the fold stream | fold count×placement; saturation of every skin pixel | — | ✓ the swirls' home dial (user's pick honored); the limbs/arms keep fixed sat 65 — that is why vividness skipped them |
| fin size | 11 | teeth length ingredient `max(g12, g11·0.8)` | via `plan.teeth` | carried in pheno; **no crest yet — the painter's ⚑** | visual reach = the carnivore's fang length only; a crest/sweep is the future skin pass |
| spikes | 12 | same teeth ingredient | via `plan.teeth` | pheno carrier | **not dead — it arms the teeth**; the body-spike render is the ⚑. Keep until the crest pass decides |
| eye size | 13 | `plan.eyeSize = clamp(g,0.5,1.6)` | the eye radius (baby ×1.3) | — | ✓ correct |
| gait | 20 | `phenotype.gait` 0.5..2.4 | **studio cadence now ∝ gait** (130ms·1.45/gait, founder-anchored) | stride ceiling — **but the sprited game path cadences by effort `(1.1+2.1·vn)` poses/s, gait-blind; only the tier-0 vector fallback's `stridePh` reads it** | the audit flag: gait is near-vestigial on sprites — either the game clock blends it or it dies; the studio at least shows the gene |
| leg pairs | 21 `limbs` | `phenotype.legs = round(g·4)` → `plan.legs = pairs·2`; **`plan.arms = legs>0 ? 2 : 0`** | legs/footing; arms | `C.mass += legs·limbLen·0.06`; wet/dry loco modifiers; the grab gate `legs>0` | scale **1..4 pairs — the FLOOR (user)**: no legless float; the grab gate always true. The arms coupling is the deliberate z-law (legless swim bare) — decoupling needs a gene channel (open) |
| leg length | 22 `limbLen` | `plan.legLen = 0.2+0.9·norm` (capped 1.1, the anti-giraffe law) | leg length `8+legLen·28` | mass term; the vector tier's legLen | ✓ correct; the min 0.2 already reads stubby — shorter needs the painter's floor, not the gene |
| diet (herbivore ↔ carnivore) | 3 | `carn=(g−0.4)·2.2` → `plan.teeth` | fang length ×count | **the trophic wall 0.55** (`DIET_HERBIVORE`): below eats the orchard, above meat only; damage ×(0.6+0.75·diet) | continuous by genome law — a 3-stop snap would fight the mutation operator; the label carries the spectrum. Teeth render ✓ per carnivore |
| aggression | 4 | `legThick=(aggr+metaN)/2`; | leg thickness | attack damage `3+aggr·9` (×size, ×diet) | visual = robustness morphology; the swirl reshuffle was the seed — gone |
| metabolism | 5 | `legThick` blend | leg thickness | the energy burn rate (the metabolism pheno) | no skin of its own — correct; it sculpts legs jointly with aggression |
| libido | 6 | — | — | the reproduction gate (hard mating → the population valve) | no visual channel in the genome; a gravid/breeding badge is the possible future skin |
| vision (range) | 2 | `phenotype.vision` 70..260 px | — (a sense, not skin) | the sight radius; the retina feeds on it | correctly invisible on the body — **the vision-cone overlay on the studio's front views is the right fix (retinovue exists; recommended next)** |
| vision arc | 16 `visionSpan` | `vN` → `plan.eyeGap=0.7+0.6·vN` | eye separation | the cone radians (rear-blind by design); the retina's 3-bearing sweep | ✓ correct — the cone overlay doubles for it; the eye-count link moved to gene 42 (r44) |

The brain pane (layers/memory) feeds `complexity` in-game → **the fold count**:
deeper minds wear denser skins. The studio's constant 4 is the genome-only
preview of that law.

## 4. The /studio prototype gap table

| prototype dial | studio state | the honest mapping |
|---|---|---|
| hue | ✓ dial | same |
| sat | **hidden** inside `pattern` (`sat=20+75·pattern`) | a dedicated sat channel needs a gene — or accept pattern as the vividness×folds pair |
| light | constant 83 (plan0) | no gene; the age bands modulate (elder −3) |
| width | ✓ dial `width (the mass)` — the gene factors the mass (`mass·(0.8+0.4·g)`) | the body's own mass stacks on top in-game; the studio previews at the founder mass 1.2 |
| lobes | ✓ dial `lobe baseline` — `round(1+4·g)+segments`, clamp 5..12 | the gene sets the baseline; the dup/diverge body stacks on top in-game |
| folds | **the pattern dial** (this commit) — count = complexity | the user's unpin, landed |
| eyes (1..6) | `1+(vN≥0.35)` — the vision-arc gate, cap 2 | a count gene would need a slot; the rooster lock pins 1–2 (v1) |
| eyeSize / eyeGap | ✓ eye size / vision arc | mapped |
| legThick | **aggression+metabolism blend** | mapped (the morphology law) |
| arms / armLen | ✓ dials — `arms=2·(1+round(2g))`: **1..3 pairs, the FLOOR (user)**; `armLen=0.4+1.2·g` | the decoupling landed r43; the floor r44 |
| fissure | ✓ dial — `0.2+0.8·g` (.5 = the old .6) | the hemisphere split's depth |
| size | **hairline baseline, no dial** (this commit) | the age bands + genome evolution own the mass |

## 5. Landed in this commit

- the folds' pattern stream (the swirl unpin) — `brainsprite.paint` + `plan.pattern`
- the size dial removed; `freshGenes` hairlines the size gene at 0.4444±0.04
- the studio box/shadow/live scale by `plan.size` (the game's K law, honest)
- leg pairs stays 0..4 (`phenotype.legs ·4`, founder bias .25, the dial reads `N pr`; the 6-pair experiment reverted)
- the studio cadence ∝ gait (founder-anchored 130ms)
- the 🎲 random preset no longer touches the map size (the genesis)
- the r43 skin block: `width/lobes/arms/armLen/fissure/eyes` genes (idx 37..42, N_GENES 43, the pad neutral-.5) + the studio dials; spikes/finSize dials removed (the genes stay on the teeth law)
- the r47 round (user): the stage is ONE ROW of four (smaller, inline; `imageSmoothing high` — the pixelation was the nearest-flag); the DNA CHAIN card under the stage — the helix drawn from brainplan's `geneSeed` (the sprite cache's key: seed-derived, breathes with every edit), ONE rung per gene at its FIXED index; the focused/changed dial (body, hidden, mem) lights its rung white and tags `idx name · value` — the dial↔rung mapping never moves.
- the r46 round (user): the DIAL PAIR is identity — the genome IS the normalized unit; the old geneToUnit/unitToGene dial path pheno-double-mapped every RANGES≠[0,1] key (poked slots fed pheno-space into raw readers: the cone's clamp pinned poked ranges to 260 — the depth dial was dead-on-poke; spawned creatures double-lerped). The cone/gait/plan readers were always raw-correct; the dial now agrees. Eye-size reads 100 at the raw 1; gait's 'speed 0' read healed.
- the BLINK: st.blink 0..1 in the shared live() — a skin lid chord descends over each baked eye, the lash rides the edge; the studio clocks it per-view (3.9s period, 160ms, phase v·1.31), the GAME clocks it per-creature (phase id·0.37) — one painter, two drivers; sleep lids untouched.
- the stage cell labels (SE/SW/…) removed; the studio forgets on every entry (genes/name/seed/brain reset to the default design; the menagerie tab still loads explicitly).
- the r45 studio round (user): the DEFAULT pins read on the dials — lobe baseline 85, leg length 25 (via `unitToGene` — the limbLen range .25..1, the unit/raw schism honored at the pin), arm length 25, 2 eyes; the seed row is ONE full-width `seed [input] 🎲` (typed seed rebuilds on enter, the die rolls fresh — the map's law, the second randomise deleted); the cone `th` = the view quadrant's bisector `[0, π/2, π, 3π/2]` (viewOf's own law — the wedge == the nose, proven not squinted) and `cr = vis/260·82·k` (the range dial owns the radius, 3.5× sweep; the old `14+20·vN` half-lived); the isle clips to its ellipse (no dark canvas corners)
- the r44 stillness law: EVERY decorative stream (the lobe bumps, the folds incl. the radius, the scars) keys on the pattern gene — no slider but pattern reshuffles the body; the pair floors 1 (legs 1..4, arms 1..3)
- the vision-cone overlay; the gait sprite blend; the founder-mass/complexity studio opts

## 6. Open (recommended, unbuilt)

1. the vision-cone overlay on the studio front views (retinovue's math, alpha arc)
2. ~~the gait blend~~ — LANDED: the sprite cadence ×(0.7+0.6·norm(gait)), neutral at the founder pace
3. the fins/spikes crest pass — the dials are gone (user); the genes remain the teeth's length ingredients; a crest would give them a body home
4. ~~the arms gene~~ — LANDED (see the table)
5. ~~the studio opts~~ — LANDED: mass 1.2 (the founder body), complexity = the DESIGNED brain's own unit count — the folds follow the brain tab live
