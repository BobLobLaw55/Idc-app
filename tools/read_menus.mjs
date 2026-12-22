// Reads restaurant menus from each place's own website and sorts dishes into idc.'s food
// categories with the Claude API. Run by .github/workflows/read-menus.yml.
//   AREA=gainesville LIMIT=150 node tools/read_menus.mjs <raw places json> <out json>
// Without ANTHROPIC_API_KEY it only fetches the sites and reports how many have a readable menu
// (a dry run). Never invents dishes: anything not on the page is left out.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { FOODS } from '../js/data/foods.js';

const [inFile, outFile] = process.argv.slice(2);
const LIMIT = Number(process.env.LIMIT || 150);
const KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.MODEL || 'claude-haiku-5-5';
const raw = JSON.parse(readFileSync(inFile));
const prev = existsSync(outFile) ? JSON.parse(readFileSync(outFile)) : { menus: {} };
const center = raw.places.length ? raw.places[0] : null;

const UA = 'Mozilla/5.0 (compatible; idc-menu-reader/1.0; +https://bobloblaw55.github.io/Idc-app/)';
async function get(url, ms = 12000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html' } });
    if (!r.ok || !/text\/html/.test(r.headers.get('content-type') || '')) return null;
    return { url: r.url, html: (await r.text()).slice(0, 600000) };
  } catch { return null; } finally { clearTimeout(t); }
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ')
  .replace(/<br\s*\/?>|<\/(p|li|div|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ')
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
function menuLinks(page) {
  const out = [];
  for (const m of page.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = text(m[2]).toLowerCase();
    if (/menu|food|dinner|lunch|eat/.test(label) || /menu/i.test(m[1])) {
      try { const u = new URL(m[1], page.url); if (/^https?:/.test(u.protocol) && !/\.pdf($|\?)/i.test(u.pathname)) out.push(u.href); } catch { /* skip */ }
    }
  }
  return [...new Set(out)].slice(0, 2);
}
const priceLike = (t) => (t.match(/\$?\b\d{1,3}\.\d{2}\b/g) || []).length;

const FOOD_LIST = FOODS.map((f) => `${f.id}: ${f.name}`).join('\n');
async function classify(place, pageText) {
  const prompt = `Here is text from the website of "${place.name}" (${place.city || ''}). Using ONLY what the text says, return JSON:
{"menu":[{"name":"dish name as written","foods":["food ids"],"price":12.5}],"hours":{"Sun":"11:00-22:00",...},"bar":["beer","wine","cocktails"],"delivery":true|false|null}
Rules: include only dishes actually listed; map each to 1-2 of these food ids, or skip it if none fit:
${FOOD_LIST}
price: number or null. hours: only if the page states them, 24h "HH:MM-HH:MM" or "closed"; else null. bar: only drinks the page shows. delivery: true only if the page says they deliver or links a delivery app.
Reply with the JSON only.

WEBSITE TEXT:
${pageText.slice(0, 14000)}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 2500, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!r.ok) throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  const t = j.content?.[0]?.text || '';
  return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
}

const ids = new Set(FOODS.map((f) => f.id));
const todo = raw.places.filter((p) => p.website && (!p.status || p.status === 'open') && (p.confidence ?? 0) >= 0.6 && !prev.menus[p.id])
  .slice(0, LIMIT);
const stats = { tried: 0, noSite: 0, noMenuText: 0, read: 0, dishes: 0, errors: 0 };
const menus = { ...prev.menus };
for (const p of todo) {
  stats.tried++;
  const home = await get(p.website);
  if (!home) { stats.noSite++; continue; }
  let best = { url: home.url, txt: text(home.html) };
  for (const link of menuLinks(home)) {
    const pg = await get(link);
    if (!pg) continue;
    const txt = text(pg.html);
    if (priceLike(txt) > priceLike(best.txt)) best = { url: pg.url, txt };
  }
  if (priceLike(best.txt) < 5) { stats.noMenuText++; continue; }
  if (!KEY) { stats.read++; continue; } // dry run: count readable menus only
  try {
    const m = await classify(p, best.txt);
    const menu = (m.menu || []).filter((d) => d.name && (d.foods || []).some((f) => ids.has(f)))
      .map((d) => ({ name: String(d.name).slice(0, 60), foods: d.foods.filter((f) => ids.has(f)).slice(0, 2), price: Number.isFinite(d.price) ? d.price : null }));
    if (menu.length < 3) { stats.noMenuText++; continue; }
    menus[p.id] = { source: best.url, menuDate: new Date().toISOString().slice(0, 10), menu: menu.slice(0, 40), hours: m.hours || null, bar: m.bar || [], delivery: m.delivery ?? null };
    stats.read++; stats.dishes += menu.length;
  } catch (e) { stats.errors++; console.log('error', p.name, e.message); }
}
console.log(raw.area, KEY ? 'READ' : 'DRY RUN', stats);
writeFileSync(outFile, JSON.stringify({ area: raw.area, updated: new Date().toISOString(), menus }));
