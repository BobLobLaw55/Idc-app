// Phase 1 storage: one shared state in localStorage + per-tab identity in sessionStorage.
// Two browser tabs/windows on the same device each act as one partner and stay in sync via the
// `storage` event. Real cross-device sync + server-enforced privacy is Phase 2 (see supabase/).
//
// Privacy note: in this local demo everything lives in one browser's storage, so a determined person
// with dev tools could read it. The UI never renders a partner's answers or votes; real enforcement
// requires the backend row-level security in supabase/schema.sql.

import { normalizeVibes } from './data/vibes.js';

const KEY = 'idc.v2.state';
const SEAT = 'idc.v2.seat';
const listeners = new Set();

export const DEFAULT_PROFILES = {
  A: {
    name: 'You', prefs: { wings: 'love', steak: 'like', burger: 'like', sushi: 'never' },
    allergies: [], diet: 'none', drinks: ['beer', 'cocktails'], excludedRestaurants: [], favoriteRestaurants: [],
    home: 'Alachua, FL', radius: 25, budget: 25,
  },
  B: {
    name: 'Partner', prefs: { pizza: 'love', alfredo: 'love', burger: 'like', sushi: 'dislike' },
    allergies: [], diet: 'none', drinks: ['wine', 'cocktails'], excludedRestaurants: [], favoriteRestaurants: [],
    home: 'Alachua, FL', radius: 25, budget: 25,
  },
};

export function freshState() {
  return {
    version: 2,
    profiles: structuredClone(DEFAULT_PROFILES),
    group: { sharedExclusions: [], pendingExclusions: {} },
    history: { impressions: { A: [], B: [] }, decisions: [], visits: [] },
    session: null,
    members: ['A', 'B'], // 2–6 people share this phone (ids A–F)
  };
}

/**
 * Fill in anything an older saved state is missing, so a new field never crashes an old phone.
 * Each new profile/history field gets its default here when it's added.
 */
function migrate(s) {
  s.profiles ||= {};
  if (!Array.isArray(s.members) || s.members.length < 2) s.members = ['A', 'B'];
  for (const p of s.members) {
    const d = DEFAULT_PROFILES[p] || { ...DEFAULT_PROFILES.B, name: `Person ${p}`, prefs: {}, drinks: [] };
    const cur = s.profiles[p] || {};
    s.profiles[p] = { ...structuredClone(d), ...cur, prefs: cur.prefs || { ...d.prefs } };
    for (const k of ['allergies', 'drinks', 'excludedRestaurants', 'favoriteRestaurants']) if (!Array.isArray(s.profiles[p][k])) s.profiles[p][k] = [];
  }
  s.group ||= {};
  s.group.sharedExclusions ||= [];
  s.group.pendingExclusions ||= {};
  s.history ||= {};
  s.history.impressions ||= {};
  for (const p of s.members) s.history.impressions[p] ||= [];
  s.history.decisions ||= [];
  s.history.visits ||= [];
  return s;
}

// Local storage has a size limit (~5 MB). History only needs recent entries to work.
const HISTORY_CAP = 200;
function trim(s) {
  if (s.history?.decisions?.length > HISTORY_CAP) s.history.decisions = s.history.decisions.slice(-HISTORY_CAP);
  if (s.history?.visits?.length > HISTORY_CAP) s.history.visits = s.history.visits.slice(-HISTORY_CAP);
  return s;
}

let memory = null; // fallback when storage is blocked (private mode etc.)

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s?.version === 2) {
        migrate(s);
        if (s.session && !s.session.vibes) s.session = null; // pre-"up for" session format
        if (s.session) for (const p of ['A', 'B']) s.session.vibes[p] = normalizeVibes(s.session.vibes[p]);
        if (s.session && !s.session.lube) s.session.lube = { A: !!s.session.settings?.drinks, B: false };
        if (s.session && !s.session.votes) {
          const e = s.session.eliminations || {};
          s.session.votes = { A: e.A ? { type: 'veto', id: e.A } : null, B: e.B ? { type: 'veto', id: e.B } : null };
        }
        return s;
      }
    }
  } catch { /* fall through */ }
  return memory ? structuredClone(memory) : freshState();
}

function write(s) {
  trim(s);
  memory = structuredClone(s);
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* memory only */ }
}

/** Read-modify-write against the latest stored state so two tabs don't clobber each other. */
export function update(fn) {
  const s = load();
  fn(s);
  write(s);
  listeners.forEach((l) => l(s, 'local'));
  return s;
}

export function reset() {
  write(freshState());
  listeners.forEach((l) => l(load(), 'local'));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) listeners.forEach((l) => l(load(), 'remote'));
  });
}

export function getSeat() {
  try { return sessionStorage.getItem(SEAT); } catch { return null; }
}
export function setSeat(p) {
  try { p ? sessionStorage.setItem(SEAT, p) : sessionStorage.removeItem(SEAT); } catch { /* ignore */ }
}
