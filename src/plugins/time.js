// src/plugins/time.js — the clock. Owns nothing but the beat.
// Emits a fixed-timestep tick; the frame loop maps user speed to ticks/frame.
// The day/night cycle lives here too: light drives photosynthesis and mood.

export const TIME_SPEEDS = [0.25, 1, 2, 4, 8]; // the ladder — ui slider + hotkeys derive; never re-type it

export const timePlugin = {
  id: 'time',
  version: '1.0.0',
  requires: ['settings'],
  setup(ctx) {
    const S = ctx.deps.settings;
    const state = {
      tick: 0,
      running: true,
      speed: 1,               // 0.25 | 1 | 2 | 4 | 8 (ticks per frame at 60fps)
      fps: 60,
      dayLength: 1800,        // ticks per full day
      phase: 0.45,            // 0..1 within day; 0.5=noon (the daylight sin)
      _acc: 0,
      _last: performance.now(),
      _fpsSmooth: 60,
    };

    const api = {
      get tick() { return state.tick; },
      get speed() { return state.speed; },
      get running() { return state.running; },
      get dayPhase() { return state.phase; },
      get dayLength() { return state.dayLength; }, // climate's year ruler (r8)
      /** Whole days elapsed since the world began. */
      get day() { return Math.floor(state.tick / state.dayLength); },
      /** 0..1 — sunlight intensity. */
      get daylight() { return 0.5 + 0.5 * Math.sin((state.phase - 0.25) * Math.PI * 2); },
      get fps() { return state._fpsSmooth; },
      pause() { state.running = false; ctx.emit('time:paused', {}); },
      resume() { state.running = true; ctx.emit('time:resumed', {}); },
      toggle() { state.running ? api.pause() : api.resume(); },
      setSpeed(s) { state.speed = s; ctx.emit('time:speed', { speed: s }); },
      reset() { tick0(); ctx.emit('time:reset', { tick: state.tick }); },
      /** Persistence: adopt a tick count (phase recomputed; kernel mirror kept). */
      hydrate(tick) {
        state.tick = Math.max(0, tick | 0);
        state.phase = (state.tick % state.dayLength) / state.dayLength;
        ctx.kernel.tick = state.tick;
        ctx.emit('time:reset', { tick: state.tick, via: 'hydrate' }); // r116-cr3: a load IS a world transition — season latches/terrain/cataclysm re-arm (the phantom first-winter medal)
      },
      /** Headless/testing: simulate exactly n ticks, bypassing the frame accumulator. */
      advance(n) { for (let i = 0; i < n; i++) { state.tick++; state.phase = (state.tick % state.dayLength) / state.dayLength; ctx.kernel.tick = state.tick; step(); } },
    };
    /** r57: a new world wakes in DAYLIGHT — phase 0.45, morning gold with the
     *  whole arc ahead (the old tick-0 boot recomputed to midnight black on
     *  the first frame: 'day 0 · 02%' darkness at every genesis). */
    const tick0 = () => {
      state.tick = Math.round(state.dayLength * 0.45);
      state.phase = (state.tick % state.dayLength) / state.dayLength;
      ctx.kernel.tick = state.tick;
    };
    ctx.provide(api);

    ctx.every('frame', () => {
      const now = performance.now();
      // dt uncapped to 1s: the 24-tick backlog bound below owns catch-up
      // limiting. The old 100ms cap locked slow frames into a fixed
      // ticks-per-frame attractor (6 @ 139ms measured) that throttled
      // recovery AND silently shed owed sim-time.
      const dt = Math.min(1000, now - state._last);
      state._last = now;
      state._fpsSmooth = state._fpsSmooth * 0.95 + (1000 / Math.max(1, dt)) * 0.05;

      const perSecond = 60 * state.speed * (S.get('time.scale') ?? 1);
      state._acc += (dt / 1000) * perSecond;
      let n = Math.floor(state._acc);
      state._acc -= n;
      n = Math.min(n, 64); // hard sanity ceiling; the r116 cost governor below binds first (<=8) — at <=30Hz displays 8x yields by design
      // r116 the spiral breaker: catch-up bound by COST, not count. At dense
      // populations a 24-tick frame is ~300ms of sim + render — the 1fps
      // boom-transient death. Spend ~24ms of sim per frame (EMA-measured tick),
      // 8-tick ceiling for cheap ticks, 1 floor. Sim-time yields (the r5b
      // law): the sim slows before the frame does.
      const tm = state._tickMs;
      if (tm > 0) n = Math.min(n, Math.max(1, Math.min(8, Math.round(24 / tm))));
      // backlog bound (r5b): no performance governor — speed runs uncapped —
      // but owed time may not pile into multi-hundred-ms catch-up frames
      // either. 24 ticks ≈ two heavy frames; beyond that, sim-time yields.
      state._acc = Math.min(state._acc, 24);
      // (r5b: the frame-budget governor is RETIRED by user direction — speed
      // multiplier runs uncapped; the per-tick cost got cheaper instead:
      // staggered sensing below, bounded probes, sniff rhythm. The 64-tick
      // frame cap remains the sanity ceiling.)
      for (let i = 0; i < n && state.running; i++) {
        state.tick++;
        state.phase = (state.tick % state.dayLength) / state.dayLength;
        ctx.kernel.tick = state.tick;
        step();
      }
    });

    function step() {
      const __t0 = performance.now(); // r116 the spiral breaker's meter
      ctx.kernel.runPhase('tick:begin', state);
      // core phases — order is the ecology: sense → decide → resolve → meta
      for (const phase of ['sense', 'decide', 'resolve', 'metabolism', 'cleanup', 'cleanup:fx', 'endTick']) { // r10h: cleanup:fx FELL out — weather/monsoon never ran
        ctx.kernel.runPhase('tick:' + phase, state);
      }
      if (state.tick % 30 === 0) ctx.emit('time:sample', { tick: state.tick });
      if (state.tick % 300 === 0) ctx.emit('time:slow', { tick: state.tick });
      state._tickMs = state._tickMs ? state._tickMs * 0.9 + (performance.now() - __t0) * 0.1 : performance.now() - __t0;
    }

    // keyboard: space pause, 1..4 speeds — input plugin emits these
    ctx.on('ui:togglePause', () => api.toggle());
    for (const [i, s] of TIME_SPEEDS.entries()) {
      ctx.on('ui:speed:' + i, () => api.setSpeed(s));
    }

    ctx.log('info', 'clock ready — 60 ticks/s nominal', 'time');
  },
};
