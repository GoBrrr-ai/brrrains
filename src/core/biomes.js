// src/core/biomes.js — the biome contract. The id band, the barrier edges and
// the per-biome physics lived in terrain.js while creature/flora imported them
// ACROSS plugins — coupling the dependency graph cannot see (the
// everything-is-a-plugin audit). Pure data: terrain owns the generator, the
// world owns the names.

export const T = { DEEP: 0, WATER: 1, SHORE: 2, SAND: 3, GRASS: 4, FOREST: 5, ROCK: 6, SNOW: 7, VOID: 8 };
export const T_WATER_MAX = 1, T_ROCK_MIN = 6; // DEEP..WATER; ROCK..SNOW — the impassable band (objective 2)

export const BIOME_PHYS = {
  [T.DEEP]: { drag: 3.0, solid: false, fertile: 0.1 },
  [T.WATER]: { drag: 2.6, solid: false, fertile: 0.15 },
  [T.SHORE]: { drag: 1.6, solid: false, fertile: 0.5 },
  [T.SAND]: { drag: 1.15, solid: false, fertile: 0.3 },
  [T.GRASS]: { drag: 1.0, solid: false, fertile: 1.0 },
  [T.FOREST]: { drag: 1.35, solid: false, fertile: 1.3 },
  [T.ROCK]: { drag: 1.6, solid: false, fertile: 0.12 },
  [T.SNOW]: { drag: 1.9, solid: true, fertile: 0.05 },
  [T.VOID]: { drag: 1.2, solid: true, fertile: 0 }, // r61: the cataclysm's hole — not water, not land; the world's missing tile
};
