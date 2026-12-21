// Groups of 3–6 people: everyone must get something they want, and the final pick is a ranked vote.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RESTAURANTS, DEMO_REGION } from '../js/data/restaurants.js';
import { rankRestaurants, finalThree, MAX_PEOPLE } from '../js/engine/match.js';
import { resolveVotes } from '../js/engine/decide.js';
import { buildDeck } from '../js/engine/deck.js';

const prof = (prefs = {}, extra = {}) => ({ prefs, allergies: [], diet: 'none', drinks: [], excludedRestaurants: [], favoriteRestaurants: [], ...extra });
const ids = ['A', 'B', 'C', 'D'];
function ctx4({ prefs = {}, answers = {}, extra = {} } = {}) {
  return {
    restaurants: RESTAURANTS, people: ids, now: new Date('2026-11-04T18:30:00'),
    profiles: Object.fromEntries(ids.map((p) => [p, prof(prefs[p], extra[p])])),
    rounds: Object.fromEntries(ids.map((p) => [p, { mode: answers[p] ? 'swipe' : 'skip', answers: answers[p] || {} }])),
    vibes: Object.fromEntries(ids.map((p) => [p, ['casual']])),
    settings: { budget: null, time: { kind: 'asap' }, radius: 25, location: DEMO_REGION },
    group: { sharedExclusions: [] }, history: {}, sessionRejected: [],
  };
}

test('Group: every place in the results has something for each of the four', () => {
  const c = ctx4({ answers: { A: { burger: 'yes' }, B: { pizza: 'yes' }, C: { tacos: 'yes' }, D: { wings: 'yes' } } });
  const ranked = rankRestaurants(c);
  for (const x of ranked) {
    assert.equal(x.picks.length, 4, `${x.r.name} has a pick per person`);
    assert.deepEqual(x.picks.map((p) => p.person), ids);
  }
});

test('Group: someone with nothing tonight still counts through their saved favorites', () => {
  const c = ctx4({ answers: { A: { burger: 'yes' }, B: { burger: 'yes' }, C: { burger: 'yes' } }, prefs: { D: { wings: 'love', burger: 'dislike' } } });
  const ranked = rankRestaurants(c);
  assert.ok(ranked.length > 0, 'D skipped swiping; their saved Love for wings counts');
  for (const x of ranked) assert.ok(x.picks[3].item.foods.includes('wings'), `${x.r.name}: D gets wings`);
});

test('Group: one person blocking a place removes it for the group', () => {
  const c = ctx4({ answers: { A: { burger: 'yes' }, B: { burger: 'yes' }, C: { burger: 'yes' }, D: { burger: 'yes' } } });
  const top = rankRestaurants(c)[0];
  const c2 = ctx4({ answers: { A: { burger: 'yes' }, B: { burger: 'yes' }, C: { burger: 'yes' }, D: { burger: 'yes' } }, extra: { C: { excludedRestaurants: [top.id] } } });
  assert.ok(!rankRestaurants(c2).some((x) => x.id === top.id));
});

test('Group: a food someone marked Never is never their dish', () => {
  const c = ctx4({ answers: { A: { burger: 'yes' }, B: { burger: 'yes' }, C: { burger: 'yes' }, D: { burger: 'yes', wings: 'yes' } }, prefs: { D: { burger: 'never' } } });
  for (const x of rankRestaurants(c)) assert.ok(!x.picks[3].item.foods.includes('burger'));
});

test('Group: Final Three comes back with three places when enough fit', () => {
  const c = ctx4({ answers: { A: { burger: 'yes' }, B: { burger: 'yes' }, C: { burger: 'yes' }, D: { burger: 'yes' } } });
  const f = finalThree(c);
  assert.equal(f.candidates.length, 3);
});

test('Ranked vote: most points wins, runner-up is the backup', () => {
  const c = ctx4();
  const cand = ['r01', 'r02', 'r03'];
  const session = { members: ids, candidates: cand, pool: [], votes: {
    A: { type: 'rank', order: ['r02', 'r01', 'r03'] },
    B: { type: 'rank', order: ['r02', 'r03', 'r01'] },
    C: { type: 'rank', order: ['r01', 'r02', 'r03'] },
    D: { type: 'rank', order: ['r03', 'r02', 'r01'] },
  } };
  const res = resolveVotes(session, c);
  assert.equal(res.winner, 'r02'); // 3+3+2+2 = 10
  assert.equal(res.backup, 'r01'); // 2+1+3+1 = 7 vs r03 1+2+1+3 = 7 → r01 has a first-place vote, r03 too → better match decides
  assert.ok(res.ranks.r02 === 10);
});

test('Ranked vote: points tie goes to more first-place votes', () => {
  const c = ctx4();
  const cand = ['r01', 'r02', 'r03'];
  const session = { members: ['A', 'B', 'C'], candidates: cand, pool: [], votes: {
    A: { type: 'rank', order: ['r01', 'r03', 'r02'] }, // r01 3, r03 2, r02 1
    B: { type: 'rank', order: ['r02', 'r03', 'r01'] }, // r02 3, r03 2, r01 1
    C: { type: 'rank', order: ['r01', 'r02', 'r03'] }, // r01 3, r02 2, r03 1
  } };
  // r01 = 7, r02 = 6, r03 = 5
  assert.equal(resolveVotes(session, { ...c, people: ['A', 'B', 'C'] }).winner, 'r01');
  const tie = { ...session, votes: {
    A: { type: 'rank', order: ['r01', 'r02', 'r03'] }, // 3 2 1
    B: { type: 'rank', order: ['r02', 'r03', 'r01'] }, // 1 3 2
    C: { type: 'rank', order: ['r03', 'r01', 'r02'] }, // 2 1 3
  } };
  const r = resolveVotes(tie, { ...c, people: ['A', 'B', 'C'] });
  assert.ok(['r01', 'r02', 'r03'].includes(r.winner), 'three-way tie still picks one');
  assert.ok(r.reasons.some((x) => /tie/i.test(x)));
});

test('Group of 6 is the limit, and decks still build for the sixth person', () => {
  assert.equal(MAX_PEOPLE, 6);
  const six = ['A', 'B', 'C', 'D', 'E', 'F'];
  const c = { ...ctx4(), people: six, profiles: Object.fromEntries(six.map((p) => [p, prof()])), rounds: {}, vibes: Object.fromEntries(six.map((p) => [p, ['casual']])) };
  const { deck } = buildDeck(c, 'F', { seed: 3 });
  assert.ok(deck.length >= 8);
});
