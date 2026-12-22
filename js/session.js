// Session actions: everything that changes shared state goes through here (UI stays dumb).
import { update, load } from './store.js';
import { RESTAURANTS, DEMO_REGION, REAL_AREAS, USING_REAL_DATA } from './data/restaurants.js';
import { buildDeck, partnerFoods, adaptRemaining, bonusFavorites } from './engine/deck.js';
import { finalThree, PEOPLE, MAX_PEOPLE } from './engine/match.js';
import { resolveVotes, findReplacement } from './engine/decide.js';
import { hashSeed } from './engine/rng.js';
import { applyFreshness } from './engine/fresh.js';
import { CONFIG } from './config.js';

// Menus older than 12 months count as weaker evidence (see engine/fresh.js). Recomputed daily.
let freshCache = { day: null, list: RESTAURANTS };
function currentRestaurants(now = new Date()) {
  const day = now.toDateString();
  if (freshCache.day !== day) freshCache = { day, list: applyFreshness(RESTAURANTS, now) };
  return freshCache.list;
}

export const other = (p) => (p === 'A' ? 'B' : 'A');
/** Where a new dinner searches by default: the person's home area (real data) or the demo region. */
export function homeLocation(prof) {
  const a = USING_REAL_DATA && Object.values(REAL_AREAS).find((x) => x.name === prof.home);
  return a ? { name: a.name, lat: a.lat, lng: a.lng } : { name: prof.home || DEMO_REGION.name, lat: DEMO_REGION.lat, lng: DEMO_REGION.lng };
}
export const MAX_CRAVINGS = CONFIG.cravingLimit;
/** How many CRAVINGs this round has left (the card being changed doesn't count against itself). */
export const cravingsLeft = (round, exceptId = null) =>
  MAX_CRAVINGS - Object.entries(round?.answers || {}).filter(([id, a]) => a === 'really' && id !== exceptId).length;

/** Local calendar day, YYYY-MM-DD. */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The day the meal is on. A future day is judged at noon of that day (hours come from settings.time). */
export function mealDate(st, now = new Date()) {
  const d = st?.date;
  if (!d || d <= localDay(now)) return now; // today, or a stale date from an old session
  return new Date(`${d}T12:00:00`);
}
/** Everyone in the group. A session keeps the group it started with. */
export const membersOf = (s) => s.session?.members || s.members || PEOPLE;
export const othersOf = (s, me) => membersOf(s).filter((p) => p !== me);
const blankFor = (members, v) => Object.fromEntries(members.map((p) => [p, typeof v === 'function' ? v() : v]));

const emptyRound = () => ({ status: 'idle', mode: null, deck: [], buckets: {}, pos: 0, answers: {}, undo: [], adapted: false });

/** Engine context built from state. */
export function ctxOf(s, extra = {}) {
  return {
    restaurants: currentRestaurants(),
    profiles: s.profiles,
    people: membersOf(s),
    rounds: s.session?.rounds || {},
    // Drinks rule applies if ANYONE asked for it ("with lube").
    settings: s.session ? { ...s.session.settings, drinks: Object.values(s.session.lube || {}).some(Boolean) } : undefined,
    vibes: s.session?.vibes || {},
    fallback: s.session?.fallback || [], // Final Three places that came from saved favorites
    relaxedIds: s.session?.relaxed || [], // stretch picks: some rules loosened (nothing else matched)
    group: s.group,
    history: s.history,
    sessionRejected: s.session?.rejected || [],
    now: mealDate(s.session?.settings),
    ...extra,
  };
}

/** Context for building ONE person's card deck: only their own drinks choice applies. */
const deckCtx = (s, p) => ctxOf(s, { settings: { ...s.session.settings, drinks: !!s.session.lube?.[p] } });

export function startSession(me, vibes, lube = false) {
  return update((s) => {
    const prof = s.profiles[me];
    const members = [...(s.members || PEOPLE)];
    s.session = {
      members,
      id: `s${Date.now().toString(36)}`,
      seed: Math.floor(Math.random() * 2 ** 31),
      startedBy: me,
      createdAt: new Date().toISOString(),
      vibes: { ...blankFor(members, () => []), [me]: [...vibes] }, // private per person: what each of you is up for
      lube: { ...blankFor(members, false), [me]: !!lube }, // private per person: "with lube" = drinks are a must
      settings: {
        budget: prof.budget ?? 25,
        time: { kind: 'asap', at: '19:00' },
        radius: prof.radius ?? DEMO_REGION.radius,
        location: homeLocation(prof),
        deliveryAddress: null,
      },
      settingsRequest: null,
      rounds: blankFor(members, emptyRound),
      candidates: null, pool: [], total: 0,
      votes: blankFor(members, null), // couples: { type: 'veto' | 'want', id }; groups: { type: 'rank', order: [ids] }
      result: null,
      rejected: [],
      replacement: null,
      replacementLog: [],
      feedback: {},
    };
  });
}

/** Re-deal unanswered cards so they respect new rules; answered cards stay. */
function resettle(s, people = membersOf(s)) {
  const st = s.session.settings;
  for (const p of people) {
    const r = s.session.rounds[p];
    if (!r.deck.length || r.status === 'ready') continue;
    const keep = r.deck.slice(0, r.pos);
    const { deck, buckets } = buildDeck(deckCtx(s, p), p, { seed: hashSeed(s.session.seed, p, 'resettle', JSON.stringify(st), String(s.session.vibes[p])) });
    const fresh = deck.filter((id) => !keep.includes(id)).slice(0, r.deck.length - keep.length);
    r.deck = [...keep, ...fresh];
    r.buckets = { ...buckets, ...r.buckets };
  }
}

function applySettings(s, patch) {
  Object.assign(s.session.settings, patch);
  s.session.candidates = null;
  resettle(s);
}

export function setSettings(me, patch) {
  return update((s) => {
    if (!s.session || s.session.candidates) return;
    if (s.session.startedBy === me) applySettings(s, patch);
  });
}

/** "With lube": I want drinks. Sit-down places then need a bar. */
export function setLube(me, on) {
  return update((s) => {
    const ses = s.session;
    if (!ses || ses.result) return;
    ses.lube[me] = !!on;
    if (ses.candidates) { ses.candidates = null; ses.votes = blankFor(membersOf(s), null); }
  });
}

/** Each person sets their OWN styles. Editable until a decision is made. */
export function setVibes(me, vibes) {
  return update((s) => {
    const ses = s.session;
    if (!ses || ses.result || !vibes.length) return;
    ses.vibes[me] = [...vibes];
    if (ses.candidates) { ses.candidates = null; ses.votes = blankFor(membersOf(s), null); }
    resettle(s, [me]);
  });
}

export function requestSettings(me, changes, note) {
  return update((s) => { if (s.session) s.session.settingsRequest = { from: me, changes, note }; });
}

export function answerSettingsRequest(me, approve) {
  return update((s) => {
    const req = s.session?.settingsRequest;
    if (!req || req.from === me) return;
    if (approve) {
      const wasGenerated = !!s.session.candidates;
      applySettings(s, req.changes);
      if (wasGenerated) { s.session.votes = blankFor(membersOf(s), null); s.session.result = null; }
    }
    s.session.settingsRequest = null;
  });
}

/** Broaden after too few matches: starter applies directly; partner sends a request. */
export function broaden(me, changes) {
  const s = load();
  if (!s.session) return s;
  if (s.session.startedBy === me) return update((st) => { applySettings(st, changes); st.session.votes = blankFor(membersOf(st), null); st.session.result = null; });
  return requestSettings(me, changes, 'Broaden the search');
}

/** Foods worth showing me, from places that suit everyone who has already finished. Private: only weights cards. */
function groupFoods(s, ctx, me) {
  const done = othersOf(s, me).filter((p) => s.session.rounds[p]?.status === 'ready');
  if (!done.length) return null;
  const map = new Map();
  for (const p of done) for (const [f, w] of partnerFoods(ctx, p, me)) map.set(f, (map.get(f) || 0) + w / done.length);
  return map;
}

/** Build my deck (once). Uses partner-aware influence if anyone already submitted. */
export function beginSwiping(me) {
  return update((s) => {
    if (!s.session) return;
    const r = s.session.rounds[me];
    if (r.status === 'ready') return;
    if (!r.deck.length) {
      const ctx = ctxOf(s);
      const partnerMap = groupFoods(s, ctx, me);
      const out = buildDeck(deckCtx(s, me), me, { seed: hashSeed(s.session.seed, me), partnerMap });
      Object.assign(r, out, { adapted: !!partnerMap });
    }
    if (r.status === 'idle') r.status = 'swiping';
  });
}

/** Partner finished while I'm mid-deck → adapt my unanswered cards once. */
export function maybeAdapt(me) {
  const s = load();
  const r = s.session?.rounds?.[me];
  if (!r || r.status !== 'swiping' || r.adapted || !othersOf(s, me).some((p) => s.session.rounds[p]?.status === 'ready')) return false;
  update((st) => {
    const ctx = ctxOf(st);
    const rr = st.session.rounds[me];
    st.session.rounds[me] = adaptRemaining(rr, ctx, me, groupFoods(st, ctx, me) || new Map(), hashSeed(st.session.seed, me, 'adapt'));
  });
  return true;
}

const nextUnanswered = (r, from) => {
  for (let i = from; i < r.deck.length; i++) if (!r.answers[r.deck[i]]) return i;
  return r.deck.length;
};

export function answer(me, value) {
  return update((s) => {
    if (!s.session) return;
    const r = s.session.rounds[me];
    if (r.status === 'ready' || r.pos >= r.deck.length) return;
    const id = r.deck[r.pos];
    if (value === 'really' && cravingsLeft(r, id) <= 0) return; // two CRAVINGs per person per session
    r.undo.push({ id, prev: r.answers[id] ?? null, pos: r.pos });
    r.answers[id] = value;
    r.pos = nextUnanswered(r, r.pos + 1);
    // Nah to everything? Here are up to 5 of your favorites you haven't turned down yet.
    if (r.pos >= r.deck.length && r.deck.every((d) => r.answers[d] === 'no')) {
      const extra = bonusFavorites(deckCtx(s, me), me, r, 5);
      if (extra.length) {
        r.deck.push(...extra);
        r.buckets = { ...r.buckets, ...Object.fromEntries(extra.map((x) => [x, 'bonus'])) };
        r.bonus = (r.bonus || 0) + 1;
      }
    }
  });
}

/** Change an answer from the review list (also undoable). */
export function setAnswer(me, id, value) {
  return update((s) => {
    if (!s.session) return;
    const r = s.session.rounds[me];
    if (r.status === 'ready') return;
    if (value === 'really' && cravingsLeft(r, id) <= 0) return;
    r.undo.push({ id, prev: r.answers[id] ?? null, pos: r.pos });
    r.answers[id] = value;
  });
}

export function undo(me) {
  return update((s) => {
    if (!s.session) return;
    const r = s.session.rounds[me];
    if (r.status === 'ready') return;
    const last = r.undo.pop();
    if (!last) return;
    if (last.prev == null) delete r.answers[last.id];
    else r.answers[last.id] = last.prev;
    r.pos = last.pos;
  });
}

/** Submit. skip=true is "idc. You Know Me." — answers so far are preserved. */
export function submit(me, skip) {
  return update((s) => {
    if (!s.session) return;
    const r = s.session.rounds[me];
    r.mode = skip || r.pos < r.deck.length ? 'skip' : 'swipe';
    r.status = 'ready';
    const shown = r.deck.filter((id) => r.answers[id]);
    if (shown.length) {
      s.history.impressions[me] = [...(s.history.impressions[me] || []), shown].slice(-10);
    }
  });
}

/** Re-open my picks for editing (only before the Final Three is generated). */
export function unlock(me) {
  return update((s) => {
    if (!s.session || s.session.candidates) return;
    const r = s.session.rounds[me];
    r.status = r.deck.length ? 'swiping' : 'idle';
    r.mode = null;
  });
}

export function generate() {
  return update((s) => {
    const ses = s.session;
    if (!ses || ses.candidates || !membersOf(s).every((p) => ses.rounds[p]?.status === 'ready')) return;
    const f = finalThree(ctxOf(s));
    ses.candidates = f.candidates;
    ses.pool = f.pool;
    ses.total = f.total;
    ses.fallback = f.fallback; // filled from saved favorites because tonight's cravings came up short
    ses.relaxed = f.relaxed || []; // stretch tier: nothing matched, so some rules were loosened
    ses.saved = f.saved || null; // a saved restaurant used as the third stretch option
    if (f.total > 0 && f.total < 3) ses.short = true;
  });
}

/** With fewer than three real matches, the couple can accept what exists. */
export function acceptShortList() {
  return update((s) => {
    const ses = s.session;
    if (!ses?.candidates?.length || ses.result) return;
    const [winner, backup = null] = ses.candidates;
    ses.result = { winner, backup, sameVote: false, eliminated: [], short: true, reasons: [ses.candidates.length === 1 ? 'Only one place fits everything tonight. Easiest decision you’ll make all week.' : 'Only two places fit. We took the stronger match and kept the other as backup.'] };
    s.history.decisions.push({ restaurantId: winner, sessionId: ses.id, at: new Date().toISOString() });
  });
}

/** One vote each, exactly once: a veto OR a "really want" — never both. */
export function castVote(me, type, rid) {
  return update((s) => {
    const ses = s.session;
    if (!ses || ses.votes[me] || ses.result) return;
    if (type === 'rank') {
      // Groups: rid is the full order, best first, and must be exactly the three candidates.
      const order = Array.isArray(rid) ? rid : [];
      if (membersOf(s).length < 3 || order.length !== ses.candidates?.length || !order.every((id) => ses.candidates.includes(id)) || new Set(order).size !== order.length) return;
      ses.votes[me] = { type, order };
    } else {
      if (!['veto', 'want'].includes(type) || !ses.candidates?.includes(rid)) return;
      ses.votes[me] = { type, id: rid };
    }
    if (membersOf(s).every((p) => ses.votes[p])) {
      const names = Object.fromEntries(membersOf(s).map((p) => [p, s.profiles[p]?.name || p]));
      ses.result = resolveVotes(ses, ctxOf(s), names);
      ses.rejected = [...new Set([...ses.rejected, ...ses.result.eliminated])];
      s.history.decisions.push({ restaurantId: ses.result.winner, sessionId: ses.id, at: new Date().toISOString() });
    }
  });
}

export const eliminate = (me, rid) => castVote(me, 'veto', rid);

export function requestReplacement(me, reason) {
  return update((s) => {
    if (!s.session?.result) return;
    s.session.replacement = { from: me, reason, approvals: { ...blankFor(membersOf(s), false), [me]: true } };
  });
}

export function respondReplacement(me, approve) {
  return update((s) => {
    const ses = s.session;
    const rq = ses?.replacement;
    if (!rq || !ses.result) return;
    if (!approve) { ses.replacement = null; return; }
    rq.approvals[me] = true;
    if (!membersOf(s).every((p) => rq.approvals[p])) return;
    const current = ses.result.winner;
    const found = findReplacement(ctxOf(s), { current, backup: ses.result.backup, rejected: ses.rejected });
    ses.replacementLog.push({ from: current, reason: rq.reason, to: found.id, stage: found.stage });
    ses.replacement = null;
    if (!found.id) { ses.result.noReplacement = true; return; }
    ses.rejected = [...new Set([...ses.rejected, current])]; // tonight only — not a permanent exclusion
    const nextBackup = findReplacement({ ...ctxOf(s), sessionRejected: ses.rejected }, { current: found.id, backup: null, rejected: ses.rejected });
    ses.result = { ...ses.result, winner: found.id, backup: nextBackup.id, replaced: found.stage, noReplacement: false, reasons: [replacementReason(found.stage, rq.reason)] };
    s.history.decisions.push({ restaurantId: found.id, sessionId: ses.id, at: new Date().toISOString(), replacement: true });
  });
}

function replacementReason(stage, reason) {
  const why = { busy: 'too busy', closed: 'closed', changed: 'a change of heart', other: 'reasons' }[reason] || 'reasons';
  return {
    backup: `Swapped to tonight’s backup after the first pick was ${why === 'reasons' ? 'vetoed' : why}.`,
    nearby: `Backup was gone too, so we picked the best remaining match close to where you were headed.`,
    favorites: `Nothing matched tonight’s cravings, so we leaned on your saved favorites.`,
  }[stage];
}

export function widenAfterNoReplacement(me) {
  const s = load();
  if (!s.session) return s;
  return broaden(me, { radius: Math.min(60, s.session.settings.radius + 15) });
}

export function feedback(me, data) {
  return update((s) => {
    const ses = s.session;
    if (!ses) return;
    ses.feedback[me] = { ...(ses.feedback[me] || {}), ...data };
    const rid = ses.result?.winner;
    if (!rid) return;
    s.history.visits = s.history.visits.filter((v) => !(v.sessionId === ses.id && v.by === me));
    s.history.visits.push({ sessionId: ses.id, by: me, restaurantId: rid, went: !!ses.feedback[me].went, rating: ses.feedback[me].rating || null });
  });
}

export function endSession() {
  return update((s) => { s.session = null; });
}

// ── Profile + exclusions
export function setProfile(me, patch) {
  return update((s) => Object.assign(s.profiles[me], patch));
}
export function setPref(me, foodId, level) {
  return update((s) => {
    if (level === 'neutral') delete s.profiles[me].prefs[foodId];
    else s.profiles[me].prefs[foodId] = level;
  });
}
export function toggleList(me, key, rid) {
  return update((s) => {
    const list = s.profiles[me][key] || (s.profiles[me][key] = []);
    const i = list.indexOf(rid);
    i >= 0 ? list.splice(i, 1) : list.push(rid);
  });
}
/** Shared exclusions need separate approval from both partners. */
export function proposeSharedBlock(me, rid) {
  return update((s) => {
    if (s.group.sharedExclusions.includes(rid)) return;
    const p = s.group.pendingExclusions[rid] || blankFor(membersOf(s), false);
    p[me] = true;
    if (membersOf(s).every((m) => p[m])) {
      s.group.sharedExclusions.push(rid);
      delete s.group.pendingExclusions[rid];
    } else s.group.pendingExclusions[rid] = p;
  });
}
export function declineSharedBlock(rid) {
  return update((s) => { delete s.group.pendingExclusions[rid]; });
}
export function removeSharedBlock(rid) {
  return update((s) => { s.group.sharedExclusions = s.group.sharedExclusions.filter((x) => x !== rid); });
}

// ───────── Group members (2–6 people on this phone) ─────────
const IDS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** Add a person to the group. Not while a dinner is in progress (the group is fixed per session). */
export function addMember(name) {
  return update((s) => {
    s.members ||= [...PEOPLE];
    if (s.session || s.members.length >= MAX_PEOPLE) return;
    const id = IDS.find((x) => !s.members.includes(x));
    s.profiles[id] = { name: String(name || '').trim().slice(0, 24) || `Person ${s.members.length + 1}`,
      prefs: {}, allergies: [], diet: 'none', drinks: [], excludedRestaurants: [], favoriteRestaurants: [],
      home: s.profiles.A?.home || 'Alachua, FL', radius: 25, budget: 25 };
    s.history.impressions ||= {};
    s.history.impressions[id] = [];
    s.members.push(id);
    for (const rid of Object.keys(s.group.pendingExclusions || {})) s.group.pendingExclusions[rid][id] = false;
  });
}

/** Remove someone (never the first person). Their saved profile is deleted. */
export function removeMember(id) {
  return update((s) => {
    s.members ||= [...PEOPLE];
    if (s.session || id === 'A' || s.members.length <= 2 || !s.members.includes(id)) return;
    s.members = s.members.filter((x) => x !== id);
    delete s.profiles[id];
    for (const rid of Object.keys(s.group.pendingExclusions || {})) delete s.group.pendingExclusions[rid][id];
  });
}
