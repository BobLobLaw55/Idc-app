// Guards for the real-data switch: any restaurant file the import pipeline produces must pass these
// checks, so bad data fails in CI instead of breaking the app on someone's phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RESTAURANTS } from '../js/data/restaurants.js';
import { FOOD_BY_ID } from '../js/data/foods.js';
import { openAt, hoursOn } from '../js/engine/match.js';
import { load } from '../js/store.js';

const LEVELS = new Set(['dish', 'category', 'unverified']);

test('Every restaurant has the fields the app needs', () => {
  const ids = new Set();
  for (const r of RESTAURANTS) {
    assert.ok(r.id && !ids.has(r.id), `unique id: ${r.id}`); ids.add(r.id);
    assert.ok(r.name, `${r.id} name`);
    assert.ok(Number.isFinite(r.lat) && Number.isFinite(r.lng), `${r.id} coordinates`);
    assert.ok(Number.isFinite(r.price) && r.price > 0, `${r.id} price`);
    assert.ok(Array.isArray(r.atmosphere) && r.atmosphere.length, `${r.id} atmosphere`);
    assert.ok(r.services && ['dinein', 'pickup', 'delivery'].some((k) => r.services[k]), `${r.id} offers some service`);
    assert.ok(r.hours || r.weekHours, `${r.id} has hours (unknown hours must be left out, not guessed)`);
    if (r.weekHours) assert.equal(r.weekHours.length, 7, `${r.id} weekHours is Sun..Sat`);
    for (const h of [r.hours, ...(r.weekHours || [])].filter(Boolean)) assert.ok(h[0] < h[1] && h[1] <= 30, `${r.id} hours ${h}`);
    assert.ok(r.menu.length, `${r.id} has a menu`);
    for (const m of r.menu) {
      assert.ok(LEVELS.has(m.verification), `${m.id} verification level`);
      for (const f of m.foods) assert.ok(FOOD_BY_ID[f], `${m.id} food "${f}" exists in foods.js`);
    }
  }
});

test('Weekly hours: closed days and different hours by weekday', () => {
  const r = { id: 'x', hours: null, weekHours: [null, [11, 22], [11, 22], [11, 22], [11, 22], [11, 24], [12, 24]] };
  const sun = new Date('2026-11-01T19:00:00'); // Sunday
  const fri = new Date('2026-11-06T23:00:00');
  const satLate = new Date('2026-11-08T00:30:00'); // after midnight Sat night → counts as Saturday
  assert.equal(hoursOn(r, 19, sun), null);
  assert.equal(openAt(r, 19, 'dinein', sun), false, 'closed Sunday');
  assert.equal(openAt(r, 19, 'dinein', new Date('2026-11-02T19:00:00')), true, 'open Monday');
  assert.equal(openAt(r, 23, 'dinein', fri), true, 'Friday late');
  assert.equal(openAt(r, 0.5, 'pickup', satLate), false, 'Saturday closes at midnight');
  const old = { id: 'y', hours: [11, 22] };
  assert.equal(openAt(old, 19, 'dinein', sun), true, 'same-every-day hours still work');
});

test('Old saved data gets new fields filled in instead of crashing', () => {
  const old = { version: 2, profiles: { A: { name: 'Tyler', prefs: { steak: 'love' } } }, session: null };
  globalThis.localStorage = { getItem: () => JSON.stringify(old), setItem() {}, removeItem() {} };
  const s = load();
  delete globalThis.localStorage;
  assert.equal(s.profiles.A.name, 'Tyler');
  assert.equal(s.profiles.A.prefs.steak, 'love');
  assert.deepEqual(s.profiles.A.favoriteRestaurants, []);
  assert.ok(s.profiles.B && Array.isArray(s.profiles.B.allergies));
  assert.ok(Array.isArray(s.history.decisions) && Array.isArray(s.group.sharedExclusions));
});
