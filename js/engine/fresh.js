// The 12-month rule: menus go stale. A restaurant's menu carries `menuDate` (ISO date the menu was
// last checked at its source). When that is older than 12 months, specific dishes are no longer
// trusted as "dish" evidence, only as proof the place serves that kind of food ("category").
// Older than 24 months, nothing on it is used to qualify a match ("unverified").
// Demo restaurants have no menuDate and are left as they are.
const DAY = 86400000;
export const STALE_DAYS = 365;
export const DEAD_DAYS = 730;

export function menuAgeDays(r, now = new Date()) {
  if (!r.menuDate) return null;
  const t = Date.parse(r.menuDate);
  return Number.isFinite(t) ? Math.floor((now - t) / DAY) : null;
}

export function freshnessOf(r, now = new Date()) {
  const age = menuAgeDays(r, now);
  if (age == null) return 'unknown';
  if (age > DEAD_DAYS) return 'expired';
  if (age > STALE_DAYS) return 'stale';
  return 'fresh';
}

const DOWNGRADE = {
  stale: { dish: 'category', category: 'category', unverified: 'unverified' },
  expired: { dish: 'unverified', category: 'unverified', unverified: 'unverified' },
};

/** Restaurants with menu evidence downgraded by age. Same objects when nothing changes. */
export function applyFreshness(restaurants, now = new Date()) {
  return restaurants.map((r) => {
    const f = freshnessOf(r, now);
    const map = DOWNGRADE[f];
    if (!map) return r;
    return { ...r, freshness: f, menu: r.menu.map((m) => ({ ...m, verification: map[m.verification], verifiedAs: m.verification })) };
  });
}
