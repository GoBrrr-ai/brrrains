// src/plugins/mind.human.js — possess a creature. Your keys override its mind;
// evolution continues around you. The input plugin publishes `human.state`;
// this mind reads it. One creature is "possessed" at a time (input plugin's job
// to manage which) — unpossessed humans-idle creatures just amble.

import { clamp1 } from '../core/util.js'; // CR M4

export const humanMind = {
  id: 'mind.human',
  version: '1.0.0',
  requires: ['minds', 'input'],
  setup(ctx) {
    ctx.addMind({
      id: 'human',
      label: 'You (keyboard)',
      icon: '🎮',
      plugin: 'mind.human',
      create(creature) {
        return {
          decide(obs, c) {
            const input = ctx.kernel.get('input');
            const h = input?.human;
            if (!h || h.creature !== c) {
              // not possessed: gentle idle so the body doesn't starve instantly
              return { turn: Math.sin(c.age * 0.01) * 0.4, thrust: 0.1, eat: true, attack: false, mate: false };
            }
            return {
              turn: clamp1(h.turn),
              thrust: h.sleep ? 0 : clamp1(h.thrust),
              eat: h.eat, attack: h.attack && c.attackCool <= 0, mate: h.mate && c.mateCool <= 0,
              grab: h.grab, drop: h.drop, dig: h.dig, call: h.call, sleep: h.sleep,
            };
          },
        };
      },
    });
    ctx.log('info', 'human mind: possess a creature from the inspector', 'mind.human');
  },
};

