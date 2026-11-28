// tests/browser/climate.test.js — r8: the year turns. Temp is a pure function
// of the clock (stateless => persistence-free); seasons march in order; the
// cold burns and winter gates growth. The calendar is physics, not weather.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kernel } from '../../src/kernel.js';
import { settingsPlugin } from '../../src/plugins/settings.js';
import { timePlugin } from '../../src/plugins/time.js';
import { climatePlugin } from '../../src/plugins/climate.js';

const boot = async () => {
  const k = new Kernel();
  for (const p of [settingsPlugin, timePlugin, climatePlugin]) k.use(p);
  await k.boot();
  return k;
};

test('climate: temp sinusoid, season march, no state', async () => {
  const k = await boot();
  const c = k.get('climate'), t = k.get('time');
  const year = c.yearTicks;
  assert.equal(year, 6 * t.dayLength, 'year = yearDays x dayLength');

  // r134: the year opens at HIGH SUMMER (the birth phase .375 — the user's
  // decree; the old day-0 deep-winter open read as snow on every genesis)
  t.advance(1);
  const hotT = c.temp;
  assert.ok(hotT > 0.8, `year dawns in summer, got ${hotT}`);
  assert.equal(c.seasonName, 'summer');
  assert.equal(+c.yearPhase.toFixed(3), 0.375, 'r134: the BIRTH_PHASE constant, pinned — the world is born at high summer');

  // the cold dawn still exists — five-eighths around the wheel
  t.advance(Math.floor(year * 0.6));
  const coldT = c.temp;
  assert.ok(coldT < 0.1, `the year's cold hours come, got ${coldT}`);
  assert.equal(c.seasonName, 'winter', 'the cold hours read as winter, the label law holds');

  // the next high summer blazes as before — the wheel just starts turned
  t.advance(Math.floor(year * 0.4) - 1);
  assert.ok(c.temp > 0.85, `high summer, got ${c.temp}`);
  assert.equal(c.seasonName, 'summer');

  // the full march hits all four seasons in order
  const seen = new Set([c.seasonName]);
  for (let i = 0; i < 4; i++) { t.advance(Math.ceil(year / 4)); seen.add(c.seasonName); }
  assert.deepEqual([...seen].sort(), ['autumn', 'spring', 'summer', 'winter']);

  // and the next year is the same year — pure function, no drift
  const year2start = (() => { while (t.tick % year !== 0) t.advance(1); t.advance(1); return c.temp; })();
  assert.ok(Math.abs(year2start - hotT) < 0.02, 'the calendar does not drift (r134: the wrap returns to the summer birth)');
});

test('climate: cold burns, winter gates growth', async () => {
  const k = await boot();
  const c = k.get('climate'), t = k.get('time'), S = k.get('settings');
  t.advance(Math.floor(c.yearTicks * 0.6)); // the year's cold hours (r134: past the summer birth)
  const coldBurn = c.burnFactor();
  assert.ok(coldBurn > 1.1, `winter surcharge, got ${coldBurn}`);
  assert.equal(c.growth(), 0, 'nothing grows in the cold');

  t.advance(Math.floor(c.yearTicks / 2)); // peak summer
    assert.ok(c.burnFactor() < 1.02, 'summer is free');
  assert.ok(c.growth() > 0.95, 'summer grows everything');

  // the dial obeys
  S.set('climate.coldBurn', 0);
  assert.equal(c.burnFactor(), 1);
});

test('the climate api contract — the shape the painters bind (r133-cr C1)', async () => {
  const { Kernel } = await import('../../src/kernel.js');
  const { climatePlugin } = await import('../../src/plugins/climate.js');
  const { settingsPlugin } = await import('../../src/plugins/settings.js');
  const { timePlugin } = await import('../../src/plugins/time.js');
    const k = new Kernel();
  k.use(settingsPlugin);
  k.use(timePlugin);
  k.use(climatePlugin);
  await k.boot();
  const cl = k.get('climate');
  assert.equal(typeof cl.yearPhase, 'number', 'yearPhase is a GETTER value — the painters bind it, never call it');
  assert.equal(typeof cl.temp, 'number');
  assert.equal(typeof cl.seasonName, 'string');
  assert.ok(cl.yearPhase >= 0 && cl.yearPhase < 1, 'the phase is a unit interval');
});
