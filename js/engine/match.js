// Restaurant eligibility + ranking. Fully deterministic: no AI, no randomness.
import { CONFIG } from '../config.js';
import { UPSCALE, SHAREABLE, FOOD_BY_ID, foodName } from '../data/foods.js';
import { METHODS, styleFits } from '../data/vibes.js';
import { valueFn, itemValue, itemAllowed } from './prefs.js';

export const PEOPLE = ['A', 'B'];
/** Everyone in tonight's group (2–6 people). Defaults to the couple. */
export const peopleOf = (ctx) => (ctx?.people?.length ? ctx.people : PEOPLE);
export const MAX_PEOPLE = 6;
const intersect = (lists) => (lists.length ? lists.reduce((a, l) => a.filter((x) => l.includes(x))) : []);

export function distanceMiles(a, b) {
  const R = 3958.8;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Hour of day (decimal) the meal happens. */
export function mealHour(time, now = new Date()) {
  const nowH = now.getHours() + now.getMinutes() / 60;
  if (!time || time.kind === 'asap') return nowH;
  if (time.kind === 'later') return Math.min(Math.max(nowH + 1.5, 19.5), 23.5);
  const [h, m] = String(time.at || '19:00').split(':').map(Number);
  return h + (m || 0) / 60;
}

/**
 * Hours for the day of the meal. Real restaurants keep different hours by weekday and close some
 * days, so `weekHours` (Sun..Sat; each [open, close] or null = closed) wins over the older
 * same-every-day `hours`. A meal after midnight counts toward the previous day's late hours.
 */
export function hoursOn(r, hour, now = new Date()) {
  if (Array.isArray(r.weekHours) && r.weekHours.length === 7) {
    const day = (now.getDay() + (hour < 5 ? 6 : 0)) % 7;
    return r.weekHours[day] || null;
  }
  return r.hours || null;
}

export function openAt(r, hour, method, now = new Date()) {
  // Real places we haven't checked hours for yet: allowed, but ranked lower and labeled "confirm hours".
  if (r.hoursUnknown) return true;
  const hrs = hoursOn(r, hour, now);
  if (!hrs) return false; // closed that day, or unknown hours (never treated as open)
  const [open, close] = hrs;
  const buffer = method === 'dinein' ? 0.75 : 0.25;
  const h = hour < 5 ? hour + 24 : hour;
  return h >= open && h <= close - buffer;
}

/**
 * Specials / deal days on the day (and time) of the meal. Data shape on a restaurant:
 *   specials: [{ days: [2], from: 16, to: 21, text: 'Taco Tuesday: $2 tacos', foods: ['tacos'] }]
 * days: 0 = Sunday … 6 = Saturday. from/to optional (hours, decimal). A meal after midnight counts
 * toward the previous day, like hours do.
 */
export function activeSpecials(r, ctx) {
  if (!r.specials?.length) return [];
  const now = ctx.now || new Date();
  const h = mealHour(ctx.settings?.time, now);
  const day = (now.getDay() + (h < 5 ? 6 : 0)) % 7;
  const hh = h < 5 ? h + 24 : h;
  return r.specials.filter((sp) => (sp.days || []).includes(day) && (sp.from == null || hh >= sp.from) && (sp.to == null || hh <= sp.to));
}

/** Small ranking nudge for a deal on something one of you actually wants tonight. Never overrides rules. */
function specialBonus(ctx, r, values) {
  const act = activeSpecials(r, ctx);
  if (!act.length) return 0;
  const wanted = act.some((sp) => (sp.foods || []).some((f) => peopleOf(ctx).some((p) => values[p](f) >= 55)));
  return wanted ? CONFIG.specialBonus : CONFIG.specialBonus / 5;
}

/** Stretch tier: some rules are loosened for this restaurant (see stretchThree). */
const relaxed = (ctx, rid) => !!ctx.relax || (ctx.relaxedIds || []).includes(rid);

/** Can we eat at `r` via `method` tonight (service, delivery range, hours, bar if drinking)? */
function methodOk(r, method, ctx) {
  const s = ctx.settings;
  if (method === 'dinein' && !r.services.dinein) return false;
  if (method === 'pickup' && !r.services.pickup) return false;
  if (method === 'delivery' && !(r.services.delivery && distanceMiles(s.deliveryAddress || s.location, r) <= r.deliveryRadius)) return false;
  if (!relaxed(ctx, r.id) && !openAt(r, mealHour(s.time, ctx.now), method, ctx.now)) return false;
  if (method === 'dinein' && s.drinks && !r.bar?.length) return false; // "With lube" → sit-down places need a bar
  return true;
}

/**
 * The plan for restaurant `r`: one method that satisfies at least one style from EACH person in
 * `people`. A person who hasn't picked styles yet is unconstrained. Prefers plans that hit styles
 * you share. Returns { method, fits: {A:[...],B:[...]}, shared:[...] } or null.
 */
export function planFor(r, ctx, people = peopleOf(ctx)) {
  let best = null;
  for (const method of METHODS) {
    if (!methodOk(r, method, ctx)) continue;
    const fits = {};
    let ok = true;
    let score = 0;
    for (const p of people) {
      const picks = ctx.vibes?.[p] || [];
      if (!picks.length) { fits[p] = []; continue; }
      fits[p] = picks.filter((id) => styleFits(r, id, method, FOOD_BY_ID));
      if (!fits[p].length && !relaxed(ctx, r.id)) { ok = false; break; }
      score += fits[p].length;
    }
    if (!ok) continue;
    const shared = people.length >= 2 ? intersect(people.map((p) => fits[p] || [])) : [];
    score += shared.length * 3 + (method === 'dinein' && ctx.settings.drinks ? 2 : 0);
    if (!best || score > best.score) best = { method, fits, shared, score };
  }
  return best;
}
export function excludedFor(ctx, rid) {
  const { profiles, group } = ctx;
  return (
    (group?.sharedExclusions || []).includes(rid) ||
    peopleOf(ctx).some((p) => (profiles[p]?.excludedRestaurants || []).includes(rid))
  );
}

export const DRINKS = ['beer', 'wine', 'cocktails'];
/** "With lube" (drinks) only matters when the plan is to sit down somewhere. */
export const drinksOn = (s, plan) => !!s?.drinks && plan?.method === 'dinein';

/** What each person would drink here, and what you both like that they pour. */
export function drinkMatch(r, ctx) {
  const per = peopleOf(ctx).map((p) => {
    const likes = ctx.profiles[p].drinks || [];
    return { p, likes, served: likes.filter((d) => r.bar?.includes(d)) };
  });
  const together = intersect(per.map((x) => x.served));
  return { bar: r.bar || [], per, together };
}

function drinkBonus(ctx, r, plan) {
  if (!drinksOn(ctx.settings, plan)) return 0;
  const m = drinkMatch(r, ctx);
  let b = 0;
  for (const p of m.per) if (p.likes.length) b += p.served.length ? 0.04 : -0.04;
  if (m.together.length) b += 0.02;
  return b;
}

/** Non-food hard constraints. Returns { blocked: reason } or { plan }. */
export function placeCheck(r, ctx, people = peopleOf(ctx)) {
  const s = ctx.settings;
  if (excludedFor(ctx, r.id)) return { blocked: 'permanently excluded' };
  if ((ctx.sessionRejected || []).includes(r.id)) return { blocked: 'already rejected tonight' };
  const relax = relaxed(ctx, r.id);
  if (distanceMiles(s.location, r) > s.radius * (relax ? 2 : 1)) return { blocked: 'outside search radius' };
  if (!relax && s.budget && r.price > s.budget * CONFIG.budgetSlack) return { blocked: 'over budget' };
  const plan = planFor(r, ctx, people);
  if (!plan) return { blocked: 'no plan fits both of your styles (or it’s closed)' };
  return { plan };
}

export const placeBlocker = (r, ctx, people) => placeCheck(r, ctx, people).blocked || null;

/** Best menu item at restaurant `r` for one person. */
export function bestFor(profile, value, r) {
  let best = null;
  for (const item of r.menu) {
    const v = itemValue(profile, value, item);
    if (v === -Infinity || v <= 0) continue;
    if (!best || v > best.value || (v === best.value && item.verification === 'dish' && best.item.verification !== 'dish')) {
      const foodId = item.foods.reduce((a, f) => (value(f) > value(a) ? f : a), item.foods[0]);
      best = { item, value: v, foodId };
    }
  }
  return best;
}

function historyBonus(ctx, rid) {
  const h = ctx.history || {};
  let bonus = 0;
  const visits = (h.visits || []).filter((v) => v.restaurantId === rid && v.went && v.rating);
  if (visits.length) bonus += ((visits.reduce((s, v) => s + v.rating, 0) / visits.length - 3) / 2) * 0.04;
  const recent = (h.decisions || []).slice(-2).some((d) => d.restaurantId === rid);
  if (recent) bonus -= 0.06; // keep favorites from appearing every single night
  if (peopleOf(ctx).some((p) => (ctx.profiles[p].favoriteRestaurants || []).includes(rid))) bonus += 0.03;
  return bonus;
}

/** CRAVINGs take priority: a place earns this for each person whose dish here is one of their cravings. */
function cravingBonus(ctx, picks) {
  const people = peopleOf(ctx);
  const hit = picks.filter((p) => isCraving(ctx, p.person, p.item)).length;
  return hit ? (hit / people.length) * CONFIG.cravingBonus : 0;
}
export const isCraving = (ctx, person, item) => item.foods.some((f) => ctx.rounds?.[person]?.answers?.[f] === 'really');

function vibeBonus(ctx, r, picks, plan) {
  const all = Object.values(plan.fits || {}).flat();
  let b = 0;
  if (plan.shared.length) b += 0.05; // a style you're ALL up for beats a compromise
  if (all.includes('fancy')) b += (picks.filter((p) => UPSCALE.has(p.foodId)).length / picks.length) * 0.05;
  if (all.includes('healthy')) b += (picks.filter((p) => FOOD_BY_ID[p.foodId]?.vibes.includes('healthy')).length / picks.length) * 0.08;
  if (all.includes('quick') && r.atmosphere.includes('quick')) b += 0.02;
  return b;
}

const BOTH_WANT = 60; // "yes"/"really" tonight, or a saved Love/Like when skipping

function optionsFor(profile, value, r, threshold = CONFIG.qualifyThreshold) {
  const out = [];
  for (const item of r.menu) {
    const v = itemValue(profile, value, item);
    if (v === -Infinity || v < threshold) continue;
    const foodId = item.foods.reduce((a, f) => (value(f) > value(a) ? f : a), item.foods[0]);
    out.push({ item, value: v, foodId });
  }
  return out;
}

/**
 * Pick one dish per person, preferring DIFFERENT dishes when you want similar things
 * (you said wings + steak, she said steak + wings → wings for one, steak for the other).
 * Also flags dishes you both wanted, and suggests a shareable starter both saved profiles like.
 * The starter is display-only: it never affects which restaurant ranks higher.
 */
export function pairDishes(r, ctx, values, threshold) {
  const people = peopleOf(ctx);
  const opts = people.map((p) => optionsFor(ctx.profiles[p], values[p], r, threshold));
  if (opts.some((o) => !o.length)) return null;
  let chosen;
  if (people.length === 2) {
    const [oa, ob] = opts;
    let best = null;
    for (const a of oa) {
      for (const b of ob) {
        let s = 0.7 * Math.min(a.value, b.value) + 0.3 * ((a.value + b.value) / 2);
        if (a.item.id === b.item.id) s -= 22; // same exact dish: only if nothing else is close
        else if (a.foodId === b.foodId) s -= 12; // two versions of the same thing
        if (!best || s > best.s + 1e-9) best = { s, a, b };
      }
    }
    chosen = [best.a, best.b];
  } else {
    // Groups: the person with the fewest good options picks first; later people prefer a
    // different dish when one is close, so the table isn't six of the same plate.
    chosen = new Array(people.length);
    const usedItems = new Set();
    const usedFoods = new Set();
    const order = people.map((_, i) => i).sort((i, j) => Math.max(...opts[i].map((o) => o.value)) - Math.max(...opts[j].map((o) => o.value)) || i - j);
    for (const i of order) {
      const pick = [...opts[i]].sort((x, y) => (y.value - (usedItems.has(y.item.id) ? 22 : usedFoods.has(y.foodId) ? 12 : 0))
        - (x.value - (usedItems.has(x.item.id) ? 22 : usedFoods.has(x.foodId) ? 12 : 0)) || x.item.id.localeCompare(y.item.id))[0];
      chosen[i] = pick;
      usedItems.add(pick.item.id);
      usedFoods.add(pick.foodId);
    }
  }
  const both = (f) => people.every((p) => values[p](f) >= BOTH_WANT);
  const picks = chosen.map((p, i) => ({ ...p, person: people[i], bothWanted: p.item.foods.some(both), craving: isCraving(ctx, people[i], p.item) }));
  const used = new Set(picks.map((p) => p.item.id));
  // Appetizers to split come from your SAVED profiles (both Love/Like), not tonight's swipes.
  // The only thing tonight can do is veto it: an explicit "Nah" tonight still wins.
  const bothLikeSaved = (f) => people.every((p) => ['love', 'like'].includes(ctx.profiles[p].prefs?.[f])
    && ctx.rounds?.[p]?.answers?.[f] !== 'no');
  const share = r.menu
    .filter((item) => !used.has(item.id) && item.verification !== 'unverified'
      && people.every((p) => itemAllowed(ctx.profiles[p], item))
      && item.foods.some((f) => SHAREABLE.has(f) && bothLikeSaved(f)))
    .sort((x, y) => (y.verification === 'dish') - (x.verification === 'dish') || (x.price ?? 99) - (y.price ?? 99))[0] || null;
  return { picks, share };
}

/**
 * PRIVATE view: what one person picked tonight that this place has (best first).
 * Uses only that person's own answers/profile — nothing about the partner.
 */
export function personalMatches(r, ctx, p, limit = 3) {
  const value = valuesFor(ctx, r.id)?.[p] || valueFn(ctx.profiles[p], ctx.rounds?.[p]);
  const opts = optionsFor(ctx.profiles[p], value, r, relaxed(ctx, r.id) ? 1 : undefined).sort((x, y) => y.value - x.value);
  const strong = opts.filter((o) => o.value >= BOTH_WANT);
  return (strong.length ? strong : opts.slice(0, 1)).slice(0, limit);
}

/**
 * Appetizers on the menu that work for both of you (allergies, diet, Never), up to `limit`.
 * Ones both SAVED profiles Love/Like come first and are flagged (a "Nah" tonight still vetoes).
 */
export function appetizerOptions(r, ctx, limit = 3, { onlyBothLike = false } = {}) {
  const bothLove = (f) => peopleOf(ctx).every((p) => ['love', 'like'].includes(ctx.profiles[p].prefs?.[f]) && ctx.rounds?.[p]?.answers?.[f] !== 'no');
  return r.menu
    .filter((item) => item.verification !== 'unverified' && item.foods.some((f) => SHAREABLE.has(f))
      && peopleOf(ctx).every((p) => itemAllowed(ctx.profiles[p], item)))
    .map((item) => ({ item, bothLove: item.foods.some((f) => SHAREABLE.has(f) && bothLove(f)) }))
    .filter((a) => !onlyBothLike || a.bothLove)
    .sort((x, y) => y.bothLove - x.bothLove || (x.item.price ?? 99) - (y.item.price ?? 99))
    .slice(0, limit);
}

/**
 * Saved-favorites values: ignores tonight's swipes, except tonight's explicit "Nah"s still count.
 * Used when tonight's cravings can't fill The Final Three, and for replacements.
 */
export function favoriteValues(ctx) {
  return Object.fromEntries(peopleOf(ctx).map((p) => [p, valueFn(ctx.profiles[p], {
    mode: 'skip',
    answers: Object.fromEntries(Object.entries(ctx.rounds?.[p]?.answers || {}).filter(([, a]) => a === 'no')),
  })]));
}

/** Values to judge restaurant `rid` by: favorites if it came from the fallback, else tonight's. */
function valuesFor(ctx, rid, opts) {
  if (opts?.values) return opts.values;
  if (ctx.fallback?.includes(rid)) return favoriteValues(ctx);
  return null;
}

/** Score one restaurant. Returns null if it fails a hard constraint. */
export function scoreRestaurant(r, ctx, opts = {}) {
  const { plan } = placeCheck(r, ctx);
  if (!plan) return null;
  const s = ctx.settings;
  const given = valuesFor(ctx, r.id, opts);
  const people = peopleOf(ctx);
  const values = Object.fromEntries(people.map((p) => [p, given?.[p] || valueFn(ctx.profiles[p], ctx.rounds?.[p])]));
  const bests = people.map((p) => bestFor(ctx.profiles[p], values[p], r));
  // Stretch tier only needs SOMETHING each of you can eat; normal tiers need a real match.
  const threshold = relaxed(ctx, r.id) ? 1 : CONFIG.qualifyThreshold;
  if (bests.some((p) => !p || p.value < threshold)) return null;
  // Ranking uses each person's best dish; the dishes we SHOW are paired to differ where possible.
  const { picks, share } = pairDishes(r, ctx, values, threshold);

  const vals = bests.map((p) => p.value);
  const weakest = Math.min(...vals);
  const avg = vals.reduce((t, v) => t + v, 0) / vals.length;
  const W = CONFIG.rankWeights;
  const miles = distanceMiles(s.location, r);
  const parts = {
    // weaker match dominates so one person's great match can't hide the other having nothing
    food: (0.7 * weakest + 0.3 * avg) / 100,
    distance: Math.max(0, 1 - miles / s.radius),
    budget: !s.budget || r.price <= s.budget ? 1 : Math.max(0, 1 - (r.price / s.budget - 1) / (CONFIG.budgetSlack - 1)),
    hours: (() => {
      const h = mealHour(s.time, ctx.now);
      if (r.hoursUnknown) return 0.5;
      const hrs = hoursOn(r, h, ctx.now);
      return !hrs || hrs[1] - (h < 5 ? h + 24 : h) < 1.5 ? 0.6 : 1;
    })(),
    verification: picks.reduce((t, p) => t + (p.item.verification === 'dish' ? 1 : 0.6), 0) / picks.length,
  };
  const base = Object.entries(W).reduce((t, [k, w]) => t + w * parts[k], 0);
  const specials = activeSpecials(r, ctx);
  const score = base + cravingBonus(ctx, picks) + vibeBonus(ctx, r, picks, plan) + historyBonus(ctx, r.id) + drinkBonus(ctx, r, plan) + specialBonus(ctx, r, values);
  return { r, id: r.id, score, parts, picks, share, miles, plan, specials, fromFavorites: !!given && !opts.values, drinks: drinksOn(s, plan) ? drinkMatch(r, ctx) : null };
}

export function rankRestaurants(ctx, opts) {
  return ctx.restaurants
    .map((r) => scoreRestaurant(r, ctx, opts))
    .filter(Boolean)
    .sort((x, y) => y.score - x.score || x.id.localeCompare(y.id));
}

/**
 * The Final Three + the rest of the pool (for backups). Never pads with fake matches.
 * If tonight's cravings give fewer than three places, the remaining slots are filled from your
 * SAVED FAVORITES (still honoring styles, blocks, allergies, budget, hours and tonight's "Nah"s).
 * Those ids are returned in `fallback`.
 */
/**
 * Three DIFFERENT kinds of food when possible: walk the ranking and skip a place whose cuisine is
 * already in the three, then fill any gaps in rank order. Three pizza places isn't a choice.
 */
export function spreadCuisines(ids, ctx, n = 3) {
  const byId = new Map(ctx.restaurants.map((r) => [r.id, r]));
  const kind = (id) => { const r = byId.get(id); return r?.cuisineKey || r?.cuisine || id; };
  const out = [];
  const seen = new Set();
  for (const id of ids) {
    if (out.length >= n) break;
    if (seen.has(kind(id))) continue;
    out.push(id);
    seen.add(kind(id));
  }
  for (const id of ids) { if (out.length >= n) break; if (!out.includes(id)) out.push(id); }
  return out;
}

export function finalThree(ctx) {
  const ranked = rankRestaurants({ ...ctx, fallback: [] }).map((x) => x.id);
  let fav = [];
  if (ranked.length < 3) {
    fav = rankRestaurants({ ...ctx, fallback: [], sessionRejected: [...(ctx.sessionRejected || []), ...ranked] }, { values: favoriteValues(ctx) }).map((x) => x.id);
  }
  const all = [...ranked, ...fav];
  if (all.length) {
    const candidates = spreadCuisines(all, ctx);
    return { candidates, pool: all.filter((id) => !candidates.includes(id)), total: all.length, tonight: ranked.length, fallback: fav, relaxed: [], saved: null };
  }
  return stretchThree(ctx);
}

/**
 * Last resort when NOTHING matches: never leave you with "zero matches".
 *  - Two options from your saved favorite foods, with time, budget, styles loosened and radius doubled.
 *  - Third option: one of your SAVED restaurants (Favorites in your profiles).
 * Never loosened: blocks, allergies, vegetarian, "Never" foods and tonight's "Nah"s.
 * The tiles say exactly which rules each one bends (see stretchIssues).
 */
export function stretchThree(ctx) {
  const rc = { ...ctx, relax: true, fallback: [] };
  const fav = favoriteValues(ctx);
  const ranked = rankRestaurants(rc, { values: fav }).map((x) => x.id);
  const two = ranked.slice(0, 2);
  const savedIds = [...new Set(peopleOf(ctx).flatMap((p) => ctx.profiles[p].favoriteRestaurants || []))];
  const saved = ranked.find((id) => savedIds.includes(id) && !two.includes(id))
    || savedIds.find((id) => !two.includes(id) && !excludedFor(ctx, id) && !(ctx.sessionRejected || []).includes(id)
      && scoreRestaurant(ctx.restaurants.find((r) => r.id === id), rc, { values: fav }))
    || null;
  const three = [...two, ...(saved ? [saved] : ranked.slice(2, 3))];
  const pool = ranked.filter((id) => !three.includes(id));
  return { candidates: three, pool, total: three.length + pool.length, tonight: 0, fallback: [...three, ...pool], relaxed: [...three, ...pool], saved: saved || null };
}

/** Which of tonight's rules a stretch pick bends (plain language, shown on its tile). */
export function stretchIssues(r, ctx) {
  const strict = { ...ctx, relax: false, relaxedIds: [] };
  const s = ctx.settings;
  const out = [];
  const h = mealHour(s.time, ctx.now);
  if (!METHODS.some((m) => openAt(r, h, m, ctx.now))) {
    const hrs = hoursOn(r, h, ctx.now);
    out.push(hrs ? `Closed at your time — open ${Math.floor(hrs[0]) % 12 || 12}${hrs[0] >= 12 ? 'pm' : 'am'}` : 'Closed today');
  }
  else if (!planFor(r, strict)) out.push('Doesn’t fit what you’re up for');
  if (s.budget && r.price > s.budget * CONFIG.budgetSlack) out.push(`Over budget (~$${r.price})`);
  if (distanceMiles(s.location, r) > s.radius) out.push('Outside your radius');
  return out;
}

/** Human-readable reasons a restaurant matched. */
export function whyMatched(scored, names) {
  const out = [];
  scored.picks.forEach((p, i) => {
    const label = p.item.verification === 'dish' ? p.item.name : `${foodName(p.foodId)} (category listed; specific dish not verified)`;
    out.push(`${names[i]}: ${label}`);
  });
  out.push(`${scored.miles.toFixed(1)} mi away`);
  if (scored.parts.budget === 1) out.push('Within budget');
  return out;
}

/** Menu line to show for a pick, without inventing a specific entrée for category-level evidence. */
export function pickLabel(pick) {
  if (!pick) return 'Nothing verified';
  if (pick.item.typical) return `${foodName(pick.foodId)} · typical for this kind of place`;
  return pick.item.verification === 'dish' ? pick.item.name : `${foodName(pick.foodId)} — category verified, dish not listed`;
}
