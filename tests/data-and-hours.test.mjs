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

import { applyFreshness, freshnessOf } from '../js/engine/fresh.js';
import { activeSpecials, rankRestaurants } from '../js/engine/match.js';
import { buildDeck } from '../js/engine/deck.js';
import { DEMO_REGION } from '../js/data/restaurants.js';

test('12-month rule: stale menus count as categories, very old ones are not used', () => {
  const now = new Date('2026-12-01T19:00:00');
  const mk = (date) => ({ id: 'z', menuDate: date, menu: [{ id: 'z-1', foods: ['burger'], verification: 'dish' }] });
  assert.equal(freshnessOf(mk('2026-06-01'), now), 'fresh');
  assert.equal(freshnessOf(mk('2025-06-01'), now), 'stale');
  assert.equal(freshnessOf(mk('2024-06-01'), now), 'expired');
  assert.equal(freshnessOf({ id: 'demo', menu: [] }, now), 'unknown');
  const [fresh, stale, dead] = applyFreshness([mk('2026-06-01'), mk('2025-06-01'), mk('2024-06-01')], now);
  assert.equal(fresh.menu[0].verification, 'dish');
  assert.equal(stale.menu[0].verification, 'category');
  assert.equal(dead.menu[0].verification, 'unverified');
  assert.equal(applyFreshness(RESTAURANTS, now)[0], RESTAURANTS[0], 'demo data untouched');
});

const dealCtx = (now, answers = {}) => ({
  restaurants: RESTAURANTS, now,
  profiles: { A: { prefs: {}, allergies: [], excludedRestaurants: [], favoriteRestaurants: [] }, B: { prefs: {}, allergies: [], excludedRestaurants: [], favoriteRestaurants: [] } },
  rounds: { A: { mode: 'swipe', answers }, B: { mode: 'swipe', answers } },
  vibes: { A: ['casual'], B: ['casual'] },
  settings: { budget: null, time: { kind: 'asap' }, radius: 25, location: DEMO_REGION },
  group: { sharedExclusions: [] }, history: {}, sessionRejected: [],
});

test('Specials: only on their day and time', () => {
  const tacoPlace = RESTAURANTS.find((r) => r.specials.some((sp) => sp.foods.includes('tacos')));
  assert.equal(activeSpecials(tacoPlace, dealCtx(new Date('2026-11-03T19:00:00'))).length, 1, 'Tuesday');
  assert.equal(activeSpecials(tacoPlace, dealCtx(new Date('2026-11-04T19:00:00'))).length, 0, 'Wednesday');
  const wingPlace = RESTAURANTS.find((r) => r.specials.some((sp) => sp.foods.includes('wings')));
  assert.equal(activeSpecials(wingPlace, dealCtx(new Date('2026-11-04T19:00:00'))).length, 1, 'Wednesday 7pm');
  assert.equal(activeSpecials(wingPlace, dealCtx(new Date('2026-11-04T22:00:00'))).length, 0, 'after 9pm');
});

test('Specials: a deal on something you both want ranks the place higher, but never creates a match', () => {
  const tacoPlace = RESTAURANTS.find((r) => r.specials.some((sp) => sp.foods.includes('tacos')));
  const answers = { tacos: 'yes', burger: 'yes', pizza: 'yes' };
  const tue = rankRestaurants(dealCtx(new Date('2026-11-03T19:00:00'), answers));
  const wed = rankRestaurants(dealCtx(new Date('2026-11-04T19:00:00'), answers));
  const rank = (list) => list.findIndex((x) => x.id === tacoPlace.id);
  assert.ok(rank(tue) >= 0 && rank(wed) >= 0);
  assert.ok(rank(tue) <= rank(wed), 'Taco Tuesday helps');
  assert.ok(tue.find((x) => x.id === tacoPlace.id).specials.length === 1);
  const noTacos = rankRestaurants(dealCtx(new Date('2026-11-03T19:00:00'), { tacos: 'no', pizza: 'yes' }));
  for (const x of noTacos) assert.ok(x.picks.every((p) => !p.item.foods.includes('tacos') || p.item.foods.length > 1), 'a deal never brings back a food you said Nah to');
});

test('Specials: deal foods get a card in the deck on deal night', () => {
  const ctx = dealCtx(new Date('2026-11-03T19:00:00'));
  const { deck, buckets } = buildDeck(ctx, 'A', { seed: 7 });
  assert.ok(deck.includes('tacos') && buckets.tacos === 'special');
});

import { convert, parseRange } from '../tools/build_real_data.mjs';
import { readFileSync } from 'node:fs';

test('Real-data builder: example converts cleanly; bad entries are refused with plain reasons', () => {
  assert.deepEqual(parseRange('11:00-22:00'), [11, 22]);
  assert.deepEqual(parseRange('17:00-01:30'), [17, 25.5]);
  assert.equal(parseRange('closed'), null);
  const example = JSON.parse(readFileSync(new URL('../data/real/example.json', import.meta.url), 'utf8'));
  const { restaurants, errors } = convert(example);
  assert.deepEqual(errors, []);
  const r = restaurants[0];
  assert.equal(r.weekHours[1], null, 'closed Monday');
  assert.deepEqual(r.specials[0].days, [2]);
  assert.equal(openAt(r, 19, 'dinein', new Date('2026-11-02T19:00:00')), false, 'Monday closed');
  const bad = convert([{ name: 'Bad Place', lat: 'x', price: 0, menu: [{ name: 'Mystery', foods: ['unicorn'] }] }]);
  assert.ok(bad.errors.some((e) => /unicorn/.test(e)) && bad.errors.some((e) => /hours missing/.test(e)) && bad.errors.some((e) => /lat\/lng/.test(e)));
});
