// Group end-to-end: four people (one tab each), Final Three by ranked vote.
// Usage: node tests/e2e-group.mjs [baseUrl] [screenshotDir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';

const BASE = process.argv[2] || 'http://localhost:8765/?demo';
const SHOTS = process.argv[3] || null;
const results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } };

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.clock.setFixedTime(new Date('2026-11-04T18:30:00'));
const errors = [];
const open = async () => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(BASE); return p; };
const shot = async (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
const text = (p) => p.locator('main').innerText();
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('idc.v2.state')));
const tab = (p, name) => p.locator('.tabbar').getByRole('button', { name, exact: true }).click();

const A = await open();
await A.evaluate(() => localStorage.clear());
await A.reload();
await A.getByRole('button', { name: /I’m You/ }).click();

await check('Us: add people up to the group', async () => {
  await tab(A, 'Us');
  for (const n of ['Sam', 'Jo', 'Max']) { await A.fill('#newname', n); await A.getByRole('button', { name: 'Add', exact: true }).click(); }
  assert.match(await text(A), /Who’s in \(5 of 6\)/);
  assert.deepEqual((await state(A)).members, ['A', 'B', 'C', 'D', 'E']);
});

await check('Us: remove someone; their profile goes with them', async () => {
  await A.getByRole('button', { name: 'Remove Max' }).click();
  const s = await state(A);
  assert.deepEqual(s.members, ['A', 'B', 'C', 'D']);
  assert.equal(s.profiles.E, undefined);
  await shot(A, 'g01-us');
});

await check('Each new person gets their own private food profile', async () => {
  const s = await state(A);
  assert.deepEqual(s.profiles.C.prefs, {});
  assert.deepEqual(s.profiles.C.favoriteRestaurants, []);
});

// Everyone sets one saved love, then skips swiping ("idc. You Know Me.").
const setLove = async (p, food) => {
  await tab(p, 'My food');
  await p.locator(`select[data-arg="${food}"]`).evaluate((el) => { el.closest('details').open = true; });
  await p.selectOption(`select[data-arg="${food}"]`, 'love');
  await tab(p, 'Tonight');
};

await tab(A, 'Tonight');
await A.getByRole('button', { name: /Just Us, No Fuss/ }).click();
await A.getByRole('button', { name: /Keep going/ }).click();
await A.getByRole('button', { name: /Lock in the plan/ }).click();
await A.getByRole('button', { name: 'idc. You Know Me.' }).click();

const seats = { B: 'Partner', C: 'Sam', D: 'Jo' };
const P = {};
for (const [id, name] of Object.entries(seats)) {
  const p = await open();
  await p.getByRole('button', { name: new RegExp(`I’m ${name}`) }).click();
  if (id !== 'B') await setLove(p, 'burger');
  await p.getByRole('button', { name: /Just Us, No Fuss/ }).click();
  await p.getByRole('button', { name: /Keep going/ }).click();
  P[id] = p;
}

await check('Lobby lists all four and waits for everyone', async () => {
  const t = await text(P.B);
  for (const n of ['You', 'Partner', 'Sam', 'Jo']) assert.ok(t.includes(n), n);
  assert.match(t, /4 people, one dinner/i);
  assert.equal(await P.B.getByRole('button', { name: 'Where Are We Going?!' }).count(), 0);
});

for (const id of ['B', 'C', 'D']) await P[id].getByRole('button', { name: 'idc. You Know Me.' }).click();

await check('Results unlock once all four are done', async () => {
  await P.D.getByRole('button', { name: 'Where Are We Going?!' }).click();
  await P.D.waitForSelector('article.venue');
  assert.equal(await P.D.locator('article.venue').count(), 3);
  assert.equal(await P.D.getByRole('button', { name: /Eliminate/ }).count(), 0, 'no veto buttons in groups');
});

await check('Each person still sees only their own picks on the Final Three', async () => {
  const t = await text(P.D);
  assert.ok(!/Partner:|For Partner|Sam:/.test(t));
});

const rank = async (p, first, second) => {
  if (!(await p.locator('article.venue').count())) await p.getByRole('button', { name: /Where Are We Going|See where/ }).first().click();
  await p.waitForSelector('article.venue');
  await p.locator(`#venue-${first}`).getByRole('button', { name: /Make it my 1st/ }).click();
  await p.locator(`#venue-${second}`).getByRole('button', { name: /Make it my 2nd/ }).click();
  await p.getByRole('button', { name: 'Lock in my ranking' }).click();
};

let cands;
await check('Ranking: tap 1st, 2nd; 3rd fills itself; votes hidden until all are in', async () => {
  cands = (await state(A)).session.candidates;
  await rank(P.D, cands[1], cands[0]);
  const t = await text(P.D);
  assert.match(t, /1 of 4 have ranked/);
  const v = (await state(A)).session.votes.D;
  assert.deepEqual(v.order, [cands[1], cands[0], cands[2]]);
  await shot(P.D, 'g02-ranked');
});

await check('Most points wins, runner-up is the backup', async () => {
  await tab(A, 'Tonight');
  await rank(A, cands[1], cands[2]);
  await rank(P.B, cands[0], cands[1]);
  await rank(P.C, cands[1], cands[0]);
  // cands[1]: 3+3+2+3 = 11, cands[0]: 2+1+3+2 = 8, cands[2]: 1+2+1+1 = 5
  const res = (await state(A)).session.result;
  assert.equal(res.winner, cands[1]);
  assert.equal(res.backup, cands[0]);
  await P.C.waitForSelector('.winner');
  assert.match(await text(P.C), /Points:/);
  await shot(P.C, 'g03-result');
});

await check('Result shows a dish for each of the four', async () => {
  const cols = await P.C.locator('.pair.many > div b').allInnerTexts();
  assert.deepEqual(cols.map((x) => x.toUpperCase()), ['YOU', 'PARTNER', 'SAM', 'JO']);
});

await check('Can’t change the group mid-dinner', async () => {
  await tab(A, 'Us');
  assert.equal(await A.locator('#newname').count(), 0);
  assert.match(await text(A), /Finish or start over/);
});

await check('Handoff lets you pick who takes the phone', async () => {
  await A.getByRole('button', { name: /Switch person/ }).click();
  for (const n of ['Partner', 'Sam', 'Jo']) assert.equal(await A.getByRole('button', { name: `I’m ${n}` }).count(), 1, n);
  await A.getByRole('button', { name: 'I’m Sam' }).click();
  assert.equal(await A.evaluate(() => window.__idc.me), 'C');
});

await check('No uncaught page errors', async () => assert.deepEqual(errors, []));

await browser.close();
for (const r of results) console.log(r.join(' | '));
const pass = results.filter((r) => r[0] === 'PASS').length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
