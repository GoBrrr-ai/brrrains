// src/core/fitness.js — the ranking laws, stated ONCE. The audit's breach: the
// sanctuary rule lived in server.js (host-private — a game rule the plugin
// graph could never see or swap) while the chrome mirrored a SECOND ruler by
// hand (ui.js, scenario.js). Both rulers live here now; the drift between them
// is a visible one-file decision instead of a coincidence.

/** The sanctuary rank: server-enforced, ledger truth. */
export const sanctuaryFitness = (s) =>
  +(s.children * 3 + s.kills * 2 + s.meals / 10 + s.age / 100 + Math.min(20, (s.brainComplexity ?? 0) / 50)).toFixed(2);

/** The camera's champion: the leaner historical ruler — no meals/complexity
 * term, age on the /500 scale. Deliberately cheaper; revisit deliberately. */
export const championScore = (c) => c.children * 3 + c.kills * 2 + c.age / 500;
