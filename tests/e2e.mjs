// Two-partner end-to-end test: two tabs in one browser = two partners (Phase 1 local sync).
// Usage: node tests/e2e.mjs [baseUrl] [screenshotDir]
//   baseUrl defaults to http://localhost:8765/ (python3 -m http.server 8765)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // local or global (NODE_PATH) install
import assert from 'node:assert/strict';

const BASE = process.argv[2] || 'http://localhost:8765/?demo';
const SHOTS = process.argv[3] || null;
const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); }
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.clock.setFixedTime(new Date('2026-11-04T18:30:00')); // dinner time, so demo places are open
const errors = [];
const open = async () => {
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(BASE);
  return p;
};
const shot = async (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png` });
const text = (p) => p.locator('main').innerText();
const state = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('idc.v2.state')));

const A = await open();
await A.evaluate(() => localStorage.clear());
await A.reload();
await shot(A, '01-seat');
await A.getByRole('button', { name: /I’m You/ }).click();

await check('Up for: pick any mix, even ones that don’t go together', async () => {
  await A.getByRole('button', { name: /Dress to Impress/ }).click();
  await A.getByRole('button', { name: /Stay In, Babe/ }).click();
  await A.getByRole('button', { name: /Just Us, No Fuss/ }).click();
  assert.equal(await A.locator('.choice[aria-pressed="true"]').count(), 3);
  await A.getByRole('button', { name: /Stay In, Babe/ }).click(); // change of heart
  assert.equal(await A.locator('.choice[aria-pressed="true"]').count(), 2);
  await A.getByRole('button', { name: /With lube/ }).click();
  assert.equal(await A.locator('.choice.lube[aria-pressed="true"]').count(), 1);
  await A.getByRole('button', { name: /With lube/ }).click(); // not tonight
  assert.equal(await A.locator('.choice.lube[aria-pressed="true"]').count(), 0);
  await shot(A, '02-vibes');
});

await A.getByRole('button', { name: /Keep going/ }).click();

await check('Setup: no “how are we eating” or drinks question (drinks live on the first screen)', async () => {
  const t = await text(A);
  assert.ok(!/How are we eating/.test(t));
  assert.ok(!/Cocktails too/.test(t));
});

await check('Back from setup → vibes preserves my picks', async () => {
  await A.getByRole('button', { name: '← Back', exact: true }).click();
  assert.equal(await A.locator('.choice[aria-pressed="true"]').count(), 2);
  await A.getByRole('button', { name: /Keep going/ }).click();
});
await A.getByRole('button', { name: '$25' }).click();
await check('Use my location sets the search center from the phone', async () => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 29.7938, longitude: -82.496 });
  await A.getByRole('button', { name: /Use my location/ }).click();
  await A.waitForFunction(() => JSON.parse(localStorage.getItem('idc.v2.state')).session.settings.location.gps === true);
  assert.match(await text(A), /Using your phone’s location/);
});
await shot(A, '03-setup');
await check('When: today by default, a week of days to pick from, times in a dropdown', async () => {
  const days = A.locator('.chips.days .chip');
  assert.equal(await days.count(), 7);
  assert.equal(await days.first().getAttribute('aria-pressed'), 'true');
  assert.equal(await days.first().innerText(), 'Today');
  const when = A.locator('#when');
  assert.equal(await when.inputValue(), 'asap');
  const todayTimes = await when.locator('option').allInnerTexts();
  assert.ok(!todayTimes.includes('6pm'), 'times already past today are hidden');
  assert.ok(todayTimes.includes('7pm'));
  await A.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  assert.equal(await when.inputValue(), '19:00', 'a future day starts at 7pm, not ASAP');
  assert.ok(!(await when.locator('option').allInnerTexts()).includes('ASAP'));
  await when.selectOption('18:30');
  let st = (await state(A)).session.settings;
  assert.equal(st.date, '2026-11-05');
  assert.deepEqual(st.time, { kind: 'at', at: '18:30' });
  // the input fits inside its panel (it used to overflow)
  const [w, p] = await Promise.all([when.boundingBox(), A.locator('main .panel').first().boundingBox()]);
  assert.ok(w.x + w.width <= p.x + p.width + 1);
  await A.getByRole('button', { name: 'Today', exact: true }).click();
  st = (await state(A)).session.settings;
  assert.equal(st.date, null);
  assert.equal(st.time.kind, 'asap', '6:30pm already passed today, so it goes back to ASAP');
});

await A.getByRole('button', { name: /Lock in the plan/ }).click();

// Partner opens a second tab and privately picks their own styles.
const B = await open();
await B.getByRole('button', { name: /I’m Partner/ }).click();
await check('Partner picks their own styles privately, then joins', async () => {
  assert.match(await text(B), /What are you up for/);
  assert.equal(await B.locator('.choice[aria-pressed="true"]').count(), 0, 'A’s picks must not be pre-selected or shown');
  await B.getByRole('button', { name: /Just Us, No Fuss/ }).click();
  await B.getByRole('button', { name: /A Quickie/ }).click();
  await B.getByRole('button', { name: /Keep going/ }).click();
  assert.match(await text(B), /Make your move/);
  assert.match(await text(B), /Waiting for partner|Not started/);
  assert.ok(!/Dress to Impress/.test(await text(B)), 'B must not see A’s styles');
});

await A.getByRole('button', { name: /Start swiping/ }).click();
await shot(A, '04-swipe');

await check('Test 7: Undo restores the exact card', async () => {
  const first = await A.locator('.card.top .name').innerText();
  await A.getByRole('button', { name: 'No', exact: true }).click();
  const second = await A.locator('.card.top .name').innerText();
  assert.notEqual(first, second);
  await A.getByRole('button', { name: /Undo/ }).click();
  assert.equal(await A.locator('.card.top .name').innerText(), first);
  const s = await state(A);
  assert.equal(s.session.rounds.A.answers[s.session.rounds.A.deck[0]], undefined);
});

await check('Partner sees progress, not picks', async () => {
  await A.getByRole('button', { name: 'Yes', exact: true }).click();
  await B.waitForTimeout(150);
  assert.match(await text(B), /You is choosing/);
  const s = await state(A);
  const aYes = Object.keys(s.session.rounds.A.answers);
  const bText = await text(B);
  assert.ok(!/CRAVING/.test(bText));
  assert.ok(aYes.length === 1);
});

await check('Swipe gesture (drag right) answers Yes', async () => {
  const box = await A.locator('.card.top').boundingBox();
  const before = (await state(A)).session.rounds.A.pos;
  await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await A.mouse.down();
  await A.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, { steps: 8 });
  await A.mouse.up();
  await A.waitForTimeout(400);
  const s = await state(A);
  assert.equal(s.session.rounds.A.pos, before + 1);
  assert.equal(s.session.rounds.A.answers[s.session.rounds.A.deck[before]], 'yes');
});

await check('Add as fave: saves the food as Love without answering the card', async () => {
  const name = await A.locator('.card.top .name').innerText();
  const before = (await state(A)).session.rounds.A.pos;
  await A.locator('.card.top .fave').click();
  let s = await state(A);
  const id = s.session.rounds.A.deck[s.session.rounds.A.pos];
  assert.equal(s.profiles.A.prefs[id], 'love');
  assert.equal(s.session.rounds.A.pos, before, 'card not answered');
  assert.equal(await A.locator('.card.top .name').innerText(), name);
  assert.equal(await A.locator('.card.top .fave').getAttribute('aria-pressed'), 'true');
  await A.locator('.card.top .fave').click(); // undo the fave
  s = await state(A);
  assert.equal(s.profiles.A.prefs[id], undefined);
});

await check('Add to never: saves Never and counts tonight’s card as No', async () => {
  let s = await state(A);
  const pos = s.session.rounds.A.pos;
  const id = s.session.rounds.A.deck[pos];
  await A.locator('.card.top .never').click();
  s = await state(A);
  assert.equal(s.profiles.A.prefs[id], 'never');
  assert.equal(s.session.rounds.A.answers[id], 'no');
  assert.equal(s.session.rounds.A.pos, pos + 1);
  await A.getByRole('button', { name: /Undo/ }).click();
  await A.evaluate((f) => { const st = JSON.parse(localStorage.getItem('idc.v2.state')); delete st.profiles.A.prefs[f]; localStorage.setItem('idc.v2.state', JSON.stringify(st)); }, id);
  await A.reload();
  assert.equal((await state(A)).profiles.A.prefs[id], undefined);
});

await check('A No tonight leaves the saved Love alone', async () => {
  let s = await state(A);
  const id = s.session.rounds.A.deck[s.session.rounds.A.pos];
  await A.locator('.card.top .fave').click();
  await A.getByRole('button', { name: 'No', exact: true }).click();
  s = await state(A);
  assert.equal(s.session.rounds.A.answers[id], 'no');
  assert.equal(s.profiles.A.prefs[id], 'love');
  await A.getByRole('button', { name: /Undo/ }).click();
  await A.locator('.card.top .fave').click();
});

await check('CRAVING: two per person, third is blocked; card text is white with an outline', async () => {
  const color = await A.locator('.card.top .name').evaluate((el) => getComputedStyle(el).color);
  assert.equal(color, 'rgb(255, 255, 255)');
  const crave = A.locator('[data-act="answer"][data-arg="really"]');
  assert.match(await crave.innerText(), /2 left/);
  await crave.click();
  await crave.click();
  assert.ok(await crave.isDisabled(), 'third CRAVING is blocked');
  assert.match(await crave.innerText(), /used up/);
  await A.keyboard.press('ArrowUp'); // keys can't sneak a third one in either
  const s = await state(A);
  assert.equal(Object.values(s.session.rounds.A.answers).filter((v) => v === 'really').length, 2);
  await A.getByRole('button', { name: /Undo/ }).click();
  await A.getByRole('button', { name: /Undo/ }).click();
  assert.match(await crave.innerText(), /2 left/);
});

await check('Test 6: after every card, no skip offer + completion copy', async () => {
  const pattern = ['yes', 'no', 'yes', 'yes', 'no'];
  let i = 0;
  while (await A.locator('.card.top').count()) {
    const v = pattern[i++ % pattern.length];
    await A.locator(`[data-act="answer"][data-arg="${v}"]`).click();
  }
  const t = await text(A);
  assert.match(t, /Cravings locked in\. Your work here is done\./);
  assert.ok(!/idc\. You Know Me|Skip the rest|remaining/.test(t));
  await shot(A, '05-done');
});

await check('Review & edit own picks before submitting', async () => {
  await A.getByRole('button', { name: 'Review picks' }).click();
  const sel = A.locator('select[data-change="review"]').first();
  await sel.selectOption('really');
  const s = await state(A);
  assert.equal(s.session.rounds.A.answers[s.session.rounds.A.deck[0]], 'really');
  await A.getByRole('button', { name: /Back to swiping/ }).click();
});
await A.getByRole('button', { name: /Submit my cravings/ }).click();

await check('Results hidden until both are ready', async () => {
  assert.equal(await A.getByRole('button', { name: 'Where Are We Going?!' }).count(), 0);
  assert.match(await text(A), /Your better half is still deciding/);
});

await check('Partner-aware: B’s deck adapted after A finished', async () => {
  await B.getByRole('button', { name: /Start swiping/ }).click();
  const s = await state(B);
  assert.equal(s.session.rounds.B.adapted, true);
  const partnerCards = Object.values(s.session.rounds.B.buckets).filter((x) => x === 'partner').length;
  assert.ok(partnerCards >= 1 && partnerCards <= Math.ceil(s.session.rounds.B.deck.length * 0.3) + 1, `partner cards ${partnerCards}`);
});

await check('Test 5: skip midway preserves answers', async () => {
  await B.getByRole('button', { name: 'No', exact: true }).click();
  await B.getByRole('button', { name: 'idc. You Know Me.' }).click();
  const s = await state(B);
  assert.equal(s.session.rounds.B.status, 'ready');
  assert.equal(s.session.rounds.B.mode, 'skip');
  assert.equal(Object.keys(s.session.rounds.B.answers).length, 1);
});

let names;
await check('Test 14 (two tabs): both see the same Final Three', async () => {
  await A.waitForTimeout(200);
  await A.getByRole('button', { name: 'Where Are We Going?!' }).click();
  await B.getByRole('button', { name: 'Where Are We Going?!' }).click();
  const nA = await A.locator('.venue h3').allInnerTexts();
  const nB = await B.locator('.venue h3').allInnerTexts();
  assert.equal(nA.length, 3);
  assert.deepEqual(nA, nB);
  names = nA;
  assert.equal(await A.locator('.venue .fits').count(), 3, 'each place says how it fits both of you');
  await shot(A, '06-final-three');
});

await check('Back to details and back to The Final Three', async () => {
  await A.getByRole('button', { name: 'Details' }).first().click();
  assert.match(await text(A), /Menu \(demo\)/);
  await shot(A, '07-details');
  await A.getByRole('button', { name: '← Back', exact: true }).click();
  assert.match(await text(A), /The Final Three/);
});

await check('Final Three is private: only your own matches, never your partner’s', async () => {
  for (const pg of [A, B]) {
    const t = await text(pg);
    assert.match(t, /What you picked that they have|Your favorites they have/i);
    assert.ok(!/For Partner|For You|You both wanted|Split this|Meets you in the middle/i.test(t), t.slice(0, 300));
  }
  const s = await state(A);
  // B's screen must not list A's tonight-only cravings unless B also wanted them
  const aYes = Object.entries(s.session.rounds.A.answers).filter(([, v]) => v === 'yes' || v === 'really').map(([k]) => k);
  const bYes = Object.entries(s.session.rounds.B.answers).filter(([, v]) => v === 'yes' || v === 'really').map(([k]) => k);
  assert.ok(aYes.length && !bYes.length);
});

await check('Votes private + Test 9: different vetoes → third wins', async () => {
  await A.getByRole('button', { name: `Eliminate ${names[0]}` }).click();
  // confirm appears ON THE SAME TILE, and the other choices are hidden while confirming
  const tile = A.locator('.venue').first();
  assert.match(await tile.innerText(), /Locked once you submit/);
  assert.equal(await A.getByRole('button', { name: /^Really want / }).count(), 0);
  await tile.getByRole('button', { name: 'Yes, eliminate it' }).click();
  assert.equal(await A.getByRole('button', { name: /^Really want |^Eliminate / }).count(), 0, 'one move only');
  await B.waitForTimeout(150);
  const bT = await text(B);
  assert.ok(!/veto is locked/.test(bT), 'B must not see A’s veto');
  assert.equal(await B.locator('.venue.vetoed').count(), 0);
  await B.getByRole('button', { name: `Eliminate ${names[1]}` }).click();
  await B.locator('.venue').nth(1).getByRole('button', { name: 'Yes, eliminate it' }).click();
  await A.waitForTimeout(300);
  assert.equal(await A.locator('.winner h1').innerText(), names[2]);
  assert.equal(await B.locator('.winner h1').innerText(), names[2]);
  const s = await state(A);
  assert.equal(s.history.decisions.length, 1, 'decision recorded exactly once');
  const rt = await text(A);
  assert.match(rt, /What you picked that they have/i);
  assert.ok(!/Why this one/i.test(rt));
  assert.match(await A.locator('a.maps').getAttribute('href'), /maps\.apple\.com|google\.com\/maps/);
  assert.ok(!/No starters|No alcohol/i.test(rt), 'missing extras are simply not mentioned');
  assert.equal(await A.getByRole('button', { name: 'Share the plan' }).count(), 1);
  await shot(A, '08-result');
});

await check('Votes are exactly-once (no re-vote after submit)', async () => {
  const s = await state(A);
  assert.deepEqual(s.session.votes.A, { type: 'veto', id: s.session.candidates[0] });
  assert.equal(await A.locator('[data-act="vote"]').count(), 0);
});

await check('Test 12: replacement needs both approvals and avoids rejected places', async () => {
  await A.locator('#why').selectOption('closed');
  await A.getByRole('button', { name: 'Offer a Replacement' }).click();
  assert.match(await text(A), /Waiting for Partner to approve/);
  await B.waitForTimeout(150);
  await B.getByRole('button', { name: 'Approve' }).click();
  await A.waitForTimeout(200);
  const w = await A.locator('.winner h1').innerText();
  assert.ok(!names.includes(w), `replacement ${w} should not be a rejected/previous pick`);
});

await check('Test 15 (local): profile changes and session persist after reload', async () => {
  await A.getByRole('button', { name: 'My food', exact: true }).click();
  await A.locator('details.group').first().evaluate((d) => (d.open = true));
  await A.locator('select[aria-label="Burgers preference"]').selectOption('never');
  await A.reload();
  const s = await state(A);
  assert.equal(s.profiles.A.prefs.burger, 'never');
  assert.equal(await A.locator('select[aria-label="Burgers preference"]').inputValue(), 'never');
});

await check('Bottom tabs: History lists tonight’s pick, Tonight returns to the result', async () => {
  await A.getByRole('button', { name: 'History', exact: true }).click();
  const s = await state(A);
  const winner = s.session?.result?.winner;
  assert.ok(winner, 'a result exists');
  assert.match(await text(A), /Where you’ve ended up/);
  assert.equal(await A.locator('.tab[aria-current="page"]').innerText(), 'History');
  await A.getByRole('button', { name: 'Tonight', exact: true }).click();
  await A.getByText(/Tonight you’re going to/i).first().waitFor({ timeout: 5000 });
});

await check('Shared block requires both partners', async () => {
  await A.getByRole('button', { name: 'Us', exact: true }).click();
  await A.locator('#propose').selectOption({ label: names[0] });
  let s = await state(A);
  assert.ok(!s.group.sharedExclusions.length);
  await B.getByRole('button', { name: 'Us', exact: true }).click();
  await B.getByRole('button', { name: 'Agree' }).click();
  s = await state(A);
  assert.equal(s.group.sharedExclusions.length, 1);
});

await check('Pass-the-phone handoff hides the screen', async () => {
  await A.getByRole('button', { name: /Switch/ }).click();
  assert.equal(await A.locator('main').count(), 0);
  assert.match(await A.innerText('body'), /Pass it to Partner/);
});

await check('No uncaught page errors', async () => assert.deepEqual(errors, []));

await browser.close();
for (const r of results) console.log(r.join(' | '));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
