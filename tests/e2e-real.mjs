// Real places (open map data) end-to-end: area picker, matching on typical dishes, honest labels.
// Usage: node tests/e2e-real.mjs [baseUrl]   (baseUrl should switch real data on: ...?demo=0)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';

const BASE = process.argv[2] || 'http://localhost:8765/?demo=0';
const results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } };
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.clock.setFixedTime(new Date('2026-11-04T18:30:00'));
const errors = [];
const open = async () => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(BASE); return p; };
const text = (p) => p.locator('main').innerText();
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('idc.v2.state')));

const A = await open();
await A.evaluate(() => { localStorage.clear(); localStorage.setItem('idc.data', 'real'); });
await A.reload();
await A.getByRole('button', { name: /I’m You/ }).click();

await check('Real mode: no demo banner', async () => {
  assert.equal(await A.locator('.demo-banner').count(), 0);
});

await A.getByRole('button', { name: /Just Us, No Fuss/ }).click();
await A.getByRole('button', { name: /Keep going/ }).click();

await check('Searching around: pick one of the four loaded areas', async () => {
  const opts = await A.locator('#loc option').allInnerTexts();
  for (const n of ['Gainesville & Alachua, FL', 'Ocala, FL', 'Jacksonville, FL', 'Rochester, NY']) assert.ok(opts.includes(n), n);
  await A.selectOption('#loc', 'rochester');
  const st = (await state(A)).session.settings.location;
  assert.equal(st.name, 'Rochester, NY');
  assert.ok(Math.abs(st.lat - 43.1566) < 0.01);
  assert.match(await text(A), /Hours aren’t checked yet/);
});

await A.getByRole('button', { name: /Lock in the plan/ }).click();
await A.getByRole('button', { name: 'idc. You Know Me.' }).click();
const B = await open();
await B.getByRole('button', { name: /I’m Partner/ }).click();
await B.getByRole('button', { name: /Just Us, No Fuss/ }).click();
await B.getByRole('button', { name: /Keep going/ }).click();
await B.getByRole('button', { name: 'idc. You Know Me.' }).click();

await check('Final Three are real Rochester places, quickly', async () => {
  const t0 = Date.now();
  await A.getByRole('button', { name: 'Where Are We Going?!' }).click();
  await A.waitForSelector('article.venue', { timeout: 10000 });
  const ms = Date.now() - t0;
  assert.ok(ms < 5000, `took ${ms}ms`);
  const s = await state(A);
  assert.equal(s.session.candidates.length, 3);
  for (const id of s.session.candidates) assert.match(id, /^o_/);
  const t = await text(A);
  assert.match(t, /Hours not checked/);
  assert.match(t, /typical for this kind of place/);
  assert.match(t, /\(est\.\)/);
});

await check('Details: says the dishes are typical, not their menu', async () => {
  await A.getByRole('button', { name: 'Details' }).first().click();
  const t = await text(A);
  assert.match(t, /Typical .* dishes/i);
  assert.match(t, /haven’t read this place’s menu yet/);
});

await check('Us tab: search finds a real place; no giant list', async () => {
  await A.locator('.tabbar').getByRole('button', { name: 'Us', exact: true }).click();
  assert.ok((await A.locator('.pref-row').count()) < 40);
  await A.fill('#psearch', 'pizza');
  await A.locator('#psearch').press('Enter');
  await A.waitForTimeout(200);
  const rows = await A.locator('.pref-row').allInnerTexts();
  assert.ok(rows.some((r) => /pizza/i.test(r)), rows.slice(0, 3).join(' / '));
});

await check('No uncaught page errors', async () => assert.deepEqual(errors, []));
await browser.close();
for (const r of results) console.log(r.join(' | '));
const pass = results.filter((r) => r[0] === 'PASS').length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
