// Turns raw Overture places (data branch `places-data`, data/places/<area>.json) into the app's
// compact real-places file js/data/real-places.js.
//   node tools/places_to_app.mjs <dir with area json files>
// Keeps only places to eat, drops permanently closed ones and duplicates, and guesses a cuisine
// from the category or well-known chain names. Places we can't place in a cuisine are left out.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { CUISINES } from '../js/data/cuisines.js';

const dir = process.argv[2] || 'data/places';
const AREAS = JSON.parse(readFileSync(new URL('./areas.json', import.meta.url)));

// Most specific first.
const TAG_RULES = [
  [/hibachi|teppanyaki/, 'hibachi'], [/sushi/, 'sushi'], [/ramen/, 'ramen'], [/poke/, 'poke'], [/pizza/, 'pizza'],
  [/taco|mexican|texmex|tex_mex/, 'mexican'], [/japanese/, 'japanese'], [/chinese|dim_sum|cantonese|szechuan/, 'chinese'],
  [/thai/, 'thai'], [/vietnamese|pho/, 'vietnamese'], [/korean/, 'korean'], [/indian|south_asian|pakistani|nepalese/, 'indian'],
  [/steakhouse/, 'steakhouse'], [/seafood|oyster|fish_and_chips|crab/, 'seafood'], [/barbecue|bbq|smokehouse/, 'bbq'],
  [/chicken_wings/, 'wings'], [/chicken_restaurant/, 'chicken'], [/burger/, 'burgers'], [/hot_dog/, 'hotdogs'],
  [/italian/, 'italian'], [/greek|mediterranean|middle_eastern|lebanese|turkish|falafel/, 'mediterranean'],
  [/southern|soul_food|cajun|creole|comfort_food/, 'southern'], [/cuban/, 'cuban'], [/caribbean|jamaican|haitian|puerto_rican/, 'caribbean'],
  [/salad|health_food|vegetarian|vegan/, 'healthy'], [/sandwich|delicatessen|deli\b/, 'sandwiches'], [/breakfast|brunch|diner|pancake|waffle/, 'diner'],
  [/sports_bar|bar_and_grill|gastropub|pub\b|irish_pub|tavern/, 'pub'],
  [/asian|east_asian|southeast_asian|fusion/, 'asian'], [/american_restaurant|north_american|meat_restaurant/, 'american'],
];
const NAME_RULES = [
  [/chick-?fil-?a|popeyes|\bkfc\b|kentucky fried|zaxby|raising cane|bojangles|church'?s chicken|pdq|slim chickens/i, 'chicken'],
  [/mcdonald|burger king|wendy'?s|whataburger|five guys|checkers|rally'?s|culver|sonic drive|shake shack|smashburger|burger/i, 'burgers'],
  [/subway|jersey mike|firehouse subs|jimmy john|arby'?s|potbelly|jason'?s deli|\bdeli\b|sandwich|\bsubs?\b/i, 'sandwiches'],
  [/taco bell|chipotle|moe'?s southwest|qdoba|taco|cantina|tacos|mexican|burrito|el \w+|la \w+ mexican/i, 'mexican'],
  [/domino|pizza hut|papa john|little caesar|marco'?s|hungry howie|pizza|pizzeria/i, 'pizza'],
  [/wingstop|buffalo wild|hooters|wing/i, 'wings'], [/panda express|china|chinese|wok|szechuan|hunan/i, 'chinese'],
  [/olive garden|carrabba|bonefish/i, 'italian'], [/outback|longhorn|texas roadhouse|ruth'?s chris|fleming|steak/i, 'steakhouse'],
  [/cracker barrel|ihop|denny'?s|waffle house|first watch|perkins|diner|pancake|bob evans/i, 'diner'],
  [/applebee|chili'?s|ruby tuesday|tgi friday|red robin|ale house|bar & grill|grill/i, 'american'],
  [/hibachi|teppan/i, 'hibachi'], [/sushi/i, 'sushi'], [/ramen/i, 'ramen'], [/\bpho\b/i, 'vietnamese'], [/thai/i, 'thai'], [/poke/i, 'poke'],
  [/bbq|barbecue|smokehouse|sonny'?s|mission bbq/i, 'bbq'], [/seafood|oyster|crab|fish/i, 'seafood'], [/gyro|mediterranean|greek|kebab|cava\b/i, 'mediterranean'],
];
const KEEP_BASIC = new Set(['restaurant', 'casual_eatery', 'fast_food_restaurant', 'food_truck_stand', 'bar', 'lounge', 'brewery']);
const NOT_A_MEAL = /coffee|cafe$|bakery|dessert|ice_cream|frozen_yogurt|donut|bagel|smoothie|juice|bubble_tea|candy|chocolat|cupcake|tea_room|grocery|store|market|liquor|catering|food_bank/;
const BARISH = /sports_bar|bar_and_grill|pub|brewery|gastropub|tavern|cocktail_bar|beer_bar|wine_bar/;

function cuisineOf(p) {
  const tags = (p.tags || []).filter((t) => t !== 'restaurant' && t !== 'food_and_drink' && t !== 'casual_eatery');
  for (const [re, c] of TAG_RULES) if (tags.some((t) => re.test(t))) return c;
  for (const [re, c] of NAME_RULES) if (re.test(p.name || '')) return c;
  if (BARISH.test((p.tags || []).join(' ')) || ['bar', 'lounge', 'brewery'].includes(p.basic)) return null; // a bar with no food info
  return null;
}

const out = [];
const stats = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const raw = JSON.parse(readFileSync(`${dir}/${file}`));
  const area = raw.area;
  const seen = new Set();
  const st = (stats[area] = { raw: raw.places.length, closed: 0, notMeal: 0, lowConfidence: 0, noCuisine: 0, dupes: 0, kept: 0 });
  for (const p of raw.places) {
    if (p.status && p.status !== 'open') { st.closed++; continue; }
    if (!KEEP_BASIC.has(p.basic)) { st.notMeal++; continue; }
    const tags = (p.tags || []).join(' ');
    if (NOT_A_MEAL.test(p.basic) || (NOT_A_MEAL.test(tags) && !/restaurant/.test(tags.replace(/fast_food_restaurant/, '')) && p.basic !== 'restaurant')) { st.notMeal++; continue; }
    if ((p.confidence ?? 0) < 0.6) { st.lowConfidence++; continue; }
    const c = cuisineOf(p);
    if (!c) { st.noCuisine++; continue; }
    const key = `${(p.name || '').toLowerCase().replace(/[^a-z0-9]/g, '')}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`;
    if (seen.has(key)) { st.dupes++; continue; }
    seen.add(key);
    const tagsAll = tags + ' ' + p.basic;
    const bar = BARISH.test(tagsAll) || ['bar', 'lounge', 'brewery'].includes(p.basic) ? 1 : 0;
    const quick = /fast_food|food_truck/.test(tagsAll) ? 1 : 0;
    const truck = /food_truck/.test(tagsAll) ? 1 : 0;
    st.kept++;
    // [overtureId, name, cuisine, lat, lng, flags(bit0 bar, bit1 quick, bit2 truck), city, area]
    out.push([p.id, p.name, c, +p.lat.toFixed(5), +p.lng.toFixed(5), bar | (quick << 1) | (truck << 2), p.city || '', area]);
  }
}
console.log(stats, 'total', out.length);
// Menus read from restaurant websites (tools/read_menus.mjs), if a menus dir was given.
const menusDir = process.argv[3];
const menus = {};
if (menusDir) {
  const keep = new Set(out.map((r) => r[0]));
  for (const f of readdirSync(menusDir).filter((x) => x.endsWith('.json'))) {
    for (const [oid, m] of Object.entries(JSON.parse(readFileSync(`${menusDir}/${f}`)).menus || {})) {
      if (!keep.has(oid)) continue;
      menus[oid] = { d: m.menuDate, s: m.source, h: m.hours || null, b: m.bar || [], v: m.delivery ?? null, m: m.menu.map((x) => [x.name, x.foods.join(' '), x.price]) };
    }
  }
  console.log('menus', Object.keys(menus).length);
}
writeFileSync(new URL('../js/data/real-menus.js', import.meta.url),
  `// GENERATED by tools/places_to_app.mjs from menus read on restaurant websites. Don't edit by hand.\n` +
  `// { overtureId: { d: menuDate, s: source url, h: hours {Sun:'11:00-22:00'}, b: bar, v: delivery, m: [[name, 'food ids', price]] } }\n` +
  `export const REAL_MENUS = ${JSON.stringify(menus)};\n`);

const areas = Object.fromEntries(Object.entries(AREAS).map(([id, a]) => [id, { name: a.name, lat: a.center[0], lng: a.center[1] }]));
writeFileSync(new URL('../js/data/real-places.js', import.meta.url),
  `// GENERATED by tools/places_to_app.mjs from Overture Maps places (open data). Don't edit by hand.\n` +
  `// Row: [overtureId, name, cuisine, lat, lng, flags(1 bar, 2 quick, 4 food truck), city, area]\n` +
  `export const PLACES_DATE = ${JSON.stringify(new Date().toISOString().slice(0, 10))};\n` +
  `export const AREAS = ${JSON.stringify(areas)};\n` +
  `export const PLACES = [\n${out.map((r) => JSON.stringify(r)).join(',\n')}\n];\n`);
