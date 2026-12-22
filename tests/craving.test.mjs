// CRAVING: two per person per session, and they come first when picking places.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RESTAURANTS, DEMO_REGION } from '../js/data/restaurants.js';
import { rankRestaurants } from '../js/engine/match.js';
import { cravingsLeft, mealDate, localDay } from '../js/session.js';

const prof = () => ({ prefs: {}, allergies: [], diet: 'none', drinks: [], excludedRestaurants: [], favoriteRestaurants: [] });
const ctx = (A, B) => ({
  restaurants: RESTAURANTS, people: ['A', 'B'], now: new Date('2026-11-04T18:30:00'),
  profiles: { A: prof(), B: prof() },
  rounds: { A: { mode: 'swipe', answers: A }, B: { mode: 'swipe', answers: B } },
  vibes: { A: ['casual'], B: ['casual'] },
  settings: { budget: null, time: { kind: 'asap' }, radius: 25, location: DEMO_REGION },
  group: { sharedExclusions: [] }, history: {}, sessionRejected: [],
});

test('Two CRAVINGs max; changing one of them doesn’t count against itself', () => {
  assert.equal(cravingsLeft({ answers: {} }), 2);
  assert.equal(cravingsLeft({ answers: { a: 'really', b: 'yes' } }), 1);
  assert.equal(cravingsLeft({ answers: { a: 'really', b: 'really' } }), 0);
  assert.equal(cravingsLeft({ answers: { a: 'really', b: 'really' } }, 'a'), 1);
});

test('A place serving both cravings beats places that only serve plain yeses', () => {
  // Both say yes to burgers; A craves wings, B craves steak. r01/r06/r15 have burgers + wings + steak.
  const c = ctx({ burger: 'yes', wings: 'really' }, { burger: 'yes', steak: 'really' });
  const top = rankRestaurants(c)[0];
  const foods = top.picks.map((p) => p.item.foods);
  assert.ok(foods[0].includes('wings') && foods[1].includes('steak'), `${top.r.name}: ${JSON.stringify(foods)}`);
  assert.ok(top.picks.every((p) => p.craving));
});

test('A craving wins over a yes for the same person’s dish', () => {
  const c = ctx({ burger: 'yes', steak: 'really' }, { burger: 'yes' });
  for (const x of rankRestaurants(c).slice(0, 3)) {
    if (x.r.menu.some((m) => m.foods.includes('steak'))) assert.ok(x.picks[0].item.foods.includes('steak'), x.r.name);
  }
});

test('Meal day: today by default; a future day is judged on that day', () => {
  const now = new Date('2026-11-04T18:30:00');
  assert.equal(mealDate({}, now), now);
  assert.equal(mealDate({ date: '2026-11-01' }, now), now, 'a stale past day counts as today');
  const d = mealDate({ date: '2026-11-07' }, now);
  assert.equal(localDay(d), '2026-11-07');
  assert.equal(d.getDay(), 6); // Saturday hours apply
});

test('Final Three spreads across cuisines when it can', async () => {
  const { spreadCuisines } = await import('../js/engine/match.js');
  const restaurants = [
    { id: 'a', cuisineKey: 'pizza' }, { id: 'b', cuisineKey: 'pizza' }, { id: 'c', cuisineKey: 'pizza' },
    { id: 'd', cuisineKey: 'mexican' }, { id: 'e', cuisineKey: 'sushi' },
  ];
  assert.deepEqual(spreadCuisines(['a', 'b', 'c', 'd', 'e'], { restaurants }), ['a', 'd', 'e']);
  assert.deepEqual(spreadCuisines(['a', 'b', 'c'], { restaurants }), ['a', 'b', 'c'], 'fills with same cuisine if nothing else fits');
});

test('Hours read from a website: parsed, or ignored if anything looks off', async () => {
  const { weekHoursOf } = await import('../js/data/restaurants.js');
  const w = weekHoursOf({ Sun: 'closed', Mon: '11:00-22:00', Tue: '11-22', Wed: '11:00-22:00', Thu: '11:00-22:00', Fri: '11:00-01:00', Sat: '10:30-01:00' });
  assert.equal(w[0], null);
  assert.deepEqual(w[1], [11, 22]);
  assert.deepEqual(w[5], [11, 25]);
  assert.deepEqual(w[6], [10.5, 25]);
  assert.equal(weekHoursOf({ Mon: 'call us' }), null);
  assert.equal(weekHoursOf(null), null);
});
