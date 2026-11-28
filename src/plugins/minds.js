// src/plugins/minds.js — the mind registry service. A mind is ANY strategy
// that maps observations → actions: an evolved neural net, a hand-written
// heuristic, a human at the keyboard, or an LLM behind an OpenAI-compatible
// endpoint. All are plugins; none are privileged.
//
// Registry entry shape (via ctx.addMind):
//   { id, label, icon, create(creature) -> {decide(obs, creature) -> action}|null }

export const mindsPlugin = {
  id: 'minds',
  version: '1.0.0',
  setup(ctx) {
    const api = {
      all: () => [...ctx.kernel.registry('minds').values()],
      get: (id) => ctx.kernel.registry('minds').get(id) ?? null,
      describe: () => api.all().map((m) => ({ id: m.id, label: m.label, plugin: m.plugin })),
    };
    ctx.provide(api);
    ctx.log('info', 'mind registry ready — everything is a plugin', 'minds');
  },
};
