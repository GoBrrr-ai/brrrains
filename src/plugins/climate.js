// src/plugins/climate.js — the year. Temperature and seasons as a PURE
// function of the clock: no state, nothing to persist, nothing to drift.
// A year is climate.yearDays days; four equal seasons; temp 0..1 winter→
// summer. Everything alive reads this — flora fruits by it, bodies burn by
// it, terrain rains by it. The r8 doctrine: the world has a calendar and
// the calendar is lean (scarcity windows are the selection pressure).
//
//     temp(t) = 0.5 + 0.5·sin(2π·yearPhase − π/2)   (0 = deep winter)

export const climatePlugin = {
  id: 'climate',
  version: '1.0.0',
  requires: ['time', 'settings'],
  setup(ctx) {
    const time = ctx.deps.time;
    const S = ctx.deps.settings;

    const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
    let lastSeason = -1; // r116-cr3: reset with the clock — a load into a different season must not 'transition' (phantom first-winter medals)
    ctx.on?.('time:reset', () => { lastSeason = -1; });

    for (const spec of [
      { id: 'climate.yearDays', label: 'Days per year (4 seasons)', type: 'range', min: 2, max: 20, step: 1, default: 6, tab: 'world' }, // r8 research: year 4-15x generation time
      { id: 'climate.coldBurn', label: 'Winter cold, extra burn', type: 'range', min: 0, max: 0.6, step: 0.05, default: 0.3, tab: 'world' }, // r8: the winter ledger; r11c flip .15->.3 -- the graze-confirm: harsher winters cull the fat-belly parkers, the standing stock releases, fin x2.81 6/6 seeds 2rep, the lock breaks (sat .82 pc .91; lab-emergence 3b)
    ]) ctx.addSetting(spec);

    const yearDays = () => S.get('climate.yearDays') ?? 4;
    const yearTicks = () => Math.max(1, yearDays()) * (ctx.kernel.get('time')?.dayLength ?? 1800);
    // r134 the genesis season: the world is BORN at high summer (phase .375 —
    // the year's hot quarter, per the user's decree; day 0 was deep winter and
    // every new game opened under snow). the sinusoid and the season names keep
    // their law — the calendar merely starts mid-year; the cert histories'
    // phase origins shift by the same constant.
    const BIRTH_PHASE = 0.375;
    /** 0..1 within the year. */
    const yearPhase = () => (BIRTH_PHASE + (time.tick % yearTicks()) / yearTicks()) % 1;
    /** 0..1 — deep winter .. peak summer, one sinusoid per year. */
    const temp = () => 0.5 + 0.5 * Math.sin(yearPhase() * Math.PI * 2 - Math.PI / 2);
    /** 0..3 — spring summer autumn winter. */
    const season = () => Math.floor(yearPhase() * 4) % 4;

    const api = {
      get yearDay() { return Math.floor(yearPhase() * yearDays()); },
      get yearPhase() { return yearPhase(); },
      get temp() { return temp(); },
      /** Display Celsius — the panel's weather line. */
      get tempC() { return -5 + 35 * temp(); },
      get season() { return season(); },
      get seasonName() { return SEASONS[season()]; },
      get yearTicks() { return yearTicks(); },
      /** Metabolic surcharge: cold bodies burn. 1.0 summer → 1+coldBurn winter. */
      burnFactor: () => 1 + (S.get('climate.coldBurn') ?? 0.25) * (1 - temp()),
      /** Phenology gate: growth needs warmth — nothing fruits in winter. */
      growth: () => Math.max(0, (temp() - 0.15) / 0.85),
    };
    ctx.provide(api);

    // the calendar announcement — four times a year, the world is told
    ctx.every('tick:begin', () => {
      const s = season();
      if (s !== lastSeason) {
        if (lastSeason !== -1) ctx.emit('climate:season', { season: s, name: SEASONS[s], year: Math.floor(time.tick / yearTicks()) });
        lastSeason = s;
      }
    });

    ctx.log('info', 'the year turns — four seasons, one sinusoid, no mercy in winter', 'climate');
  },
};
