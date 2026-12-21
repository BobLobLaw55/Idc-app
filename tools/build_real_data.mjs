// Turns the hand-checked restaurant file (data/real/restaurants.json) into js/data/real-restaurants.js,
// which the app loads. Refuses to write anything if a single entry is wrong, and says what to fix.
//   node tools/build_real_data.mjs            → validate + write
//   node tools/build_real_data.mjs --check    → validate only
// Input format: docs/REAL_DATA.md
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { FOOD_BY_ID } from '../js/data/foods.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ATMOS = new Set(['casual', 'quick', 'romantic', 'upscale']);
const LEVELS = new Set(['dish', 'category', 'unverified']);
const DRINKS = new Set(['beer', 'wine', 'cocktails']);
const SERVICES = new Set(['dinein', 'pickup', 'delivery']);

const toHour = (t) => { const [h, m = '0'] = String(t).split(':'); return Number(h) + Number(m) / 60; };

/** "11:00-22:00" → [11, 22]; "17:00-01:30" → [17, 25.5]; null/"closed" → null */
export function parseRange(v) {
  if (v == null || /^closed$/i.test(String(v).trim())) return null;
  const m = String(v).trim().match(/^(\d{1,2}(?::\d{2})?)\s*-\s*(\d{1,2}(?::\d{2})?)$/);
  if (!m) throw new Error(`hours "${v}" should look like 11:00-22:00`);
  const open = toHour(m[1]);
  let close = toHour(m[2]);
  if (close <= open) close += 24;
  return [open, close];
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export function convert(list) {
  const errors = [];
  const out = [];
  const ids = new Set();
  list.forEach((x, i) => {
    const where = `#${i + 1} ${x?.name || '(no name)'}`;
    const err = (m) => errors.push(`${where}: ${m}`);
    if (!x?.name) return err('missing name');
    const id = x.placeId ? `g_${x.placeId}` : `x_${slug(x.name)}`;
    if (ids.has(id)) err(`duplicate (same placeId or name as an earlier entry)`);
    ids.add(id);
    if (!Number.isFinite(x.lat) || !Number.isFinite(x.lng)) err('lat/lng must be numbers');
    if (!Number.isFinite(x.price) || x.price <= 0) err('price must be a typical $ per person, like 18');
    const atmosphere = x.atmosphere || [];
    if (!atmosphere.length || atmosphere.some((a) => !ATMOS.has(a))) err(`atmosphere must be some of ${[...ATMOS].join(', ')}`);
    const svc = x.services || [];
    if (!svc.length || svc.some((s) => !SERVICES.has(s))) err(`services must be some of ${[...SERVICES].join(', ')}`);
    const bar = x.bar || [];
    if (bar.some((b) => !DRINKS.has(b))) err(`bar must be some of ${[...DRINKS].join(', ')}`);
    let weekHours = null;
    try {
      if (!x.hours) throw new Error('hours missing (leave the place out rather than guess)');
      weekHours = DAYS.map((d) => parseRange(x.hours[d]));
      if (weekHours.every((h) => !h)) throw new Error('closed every day?');
    } catch (e) { err(e.message); }
    if (!x.menuDate || !/^\d{4}-\d{2}-\d{2}$/.test(x.menuDate)) err('menuDate must be YYYY-MM-DD (when the menu was checked)');
    if (!x.source) err('source missing (where the menu came from)');
    const menu = (x.menu || []).map((m, j) => {
      if (!m.name) err(`menu item ${j + 1}: name missing`);
      const foods = m.foods || [];
      if (!foods.length) err(`menu item "${m.name}": foods missing`);
      for (const f of foods) if (!FOOD_BY_ID[f]) err(`menu item "${m.name}": "${f}" isn't a food in js/data/foods.js`);
      const verification = m.verification || 'dish';
      if (!LEVELS.has(verification)) err(`menu item "${m.name}": verification must be dish, category or unverified`);
      return { id: `${id}-m${j + 1}`, name: m.name, foods, price: Number.isFinite(m.price) ? m.price : null, verification, veg: !!m.veg };
    });
    if (!menu.length) err('menu is empty');
    const specials = (x.specials || []).map((sp) => {
      const days = (sp.days || []).map((d) => DAYS.indexOf(d));
      if (!days.length || days.some((d) => d < 0)) err(`special "${sp.text}": days must be like ["Tue"]`);
      for (const f of sp.foods || []) if (!FOOD_BY_ID[f]) err(`special "${sp.text}": "${f}" isn't a food`);
      return { days, text: sp.text, foods: sp.foods || [], ...(sp.from ? { from: toHour(sp.from) } : {}), ...(sp.to ? { to: toHour(sp.to) } : {}), ...(sp.checked ? { checked: sp.checked } : {}) };
    });
    out.push({
      id, placeId: x.placeId || null, name: x.name, demo: false, cuisine: x.cuisine || 'Restaurant', atmosphere,
      price: x.price, lat: x.lat, lng: x.lng, bar,
      services: { dinein: svc.includes('dinein'), pickup: svc.includes('pickup'), delivery: svc.includes('delivery') },
      deliveryRadius: x.deliveryRadius || 0, hours: null, weekHours, menuDate: x.menuDate, verifiedOn: x.menuDate,
      source: x.source, specials, menu,
    });
  });
  return { restaurants: out, errors };
}

if (process.argv[1]?.endsWith('build_real_data.mjs')) {
  const file = 'data/real/restaurants.json';
  if (!existsSync(file)) { console.log(`No ${file} yet. See docs/REAL_DATA.md.`); process.exit(0); }
  const { restaurants, errors } = convert(JSON.parse(readFileSync(file, 'utf8')));
  if (errors.length) { console.log(`Fix these ${errors.length} problem(s), nothing was written:\n- ${errors.join('\n- ')}`); process.exit(1); }
  console.log(`${restaurants.length} restaurants OK.`);
  if (process.argv.includes('--check')) process.exit(0);
  const head = readFileSync('js/data/real-restaurants.js', 'utf8').split('export const REAL_RESTAURANTS')[0];
  writeFileSync('js/data/real-restaurants.js', `${head}export const REAL_RESTAURANTS = ${JSON.stringify(restaurants, null, 1)};\n`);
  console.log('Wrote js/data/real-restaurants.js. Run the tests, then push.');
}
