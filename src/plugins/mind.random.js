// src/plugins/mind.random.js — the dumbest possible mind. Useful as a
// baseline in the stats and genuinely funny to watch. Every action is noise.
import { simRandom } from '../core/util.js'; // r10dr

export const randomMind = {
  id: 'mind.random',
  version: '1.0.0',
  requires: ['minds'],
  setup(ctx) {
    ctx.addMind({
      id: 'random',
      label: 'Random noise',
      icon: '🎲',
      plugin: 'mind.random',
      create() {
        return {
          decide() {
            return {
              turn: simRandom() * 2 - 1, // r10dr seeded
              thrust: simRandom(),
              eat: simRandom() < 0.4,
              attack: simRandom() < 0.1,
              mate: simRandom() < 0.1,
            };
          },
        };
      },
    });
  },
};
