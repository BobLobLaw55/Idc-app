# idc.

**You pick the food. We pick the place.**

A two-person dinner decider. Each person swipes on foods (or taps **idc. You Know Me.** to use their saved profile), the app finds restaurants with something for *both* of you, shows **The Final Three**, you each veto one in private, and the app picks where you’re eating.

**Live:** https://bobloblaw55.github.io/Idc-app/

> ⚠️ **Demo data.** Every restaurant, menu, price and hour in this version is fictional (around Alachua, FL). Nothing here describes a real business.

## Try the two-person flow

- **One phone:** pick who you are, play your turn, then tap **⇄** (top right, shows whose turn it is) to hand it over. The screen is hidden during the hand-off.
- **Two windows on one device:** open the site in two tabs or windows and pick a different person in each. They sync live.
- **Two separate phones:** not supported yet. That needs accounts and a backend (Phase 2).

## Status: what's built vs. planned

| Area | Status |
|---|---|
| Each partner privately picks everything they're up for (fancy, casual, quick, healthy, pickup, delivery); the place must fit a style from each person, and the styles decide dine-in / pickup / delivery | ✅ Built |
| “With lube 🍸” (drinks wanted): sit-down places need a bar, matched to each person’s beer / wine / cocktails preference | ✅ Built (dine-in) |
| Different dish for each of you when you want similar things; “You both wanted this” + shared starters | ✅ Built |
| Session setup: budget presets + custom, time, radius, area | ✅ Built |
| Partner requests settings changes instead of silently overriding them | ✅ Built |
| 72 food categories with photo cards, randomized decks. Photos are visually reviewed: 10 mismatches replaced with self-hosted CC0 photos, 2 foods (lamb chops, hibachi) still waiting for a verified photo | ✅ Built (photos temporary) |
| Deck mix 50% personal / 30% vibe / 20% discovery, with fewer repeats across sessions | ✅ Built |
| Partner-aware cards (~30%), applied privately | ✅ Built |
| Swipe gestures, tap buttons, keyboard; Undo; Back on every screen | ✅ Built |
| Bottom tabs: Tonight · My food · Us · History (past picks with your feedback) | ✅ Built |
| Looks: Poster blue (default), 70s warm, Luxury, Original. Tap **Aa** to switch; fonts self-hosted | ✅ Built |
| Add to Home Screen (installable app, icon, notch-safe) | ✅ Built |
| Use my location (search center from the phone's GPS) | ✅ Built |
| Deal days / specials: a card for deal foods, small ranking boost, "Deal tonight" badge (demo deals) | ✅ Built |
| 12-month menu rule: older menus count as category-only, 2+ years not used | ✅ Built (applies to real data) |
| Different hours per weekday, closed days | ✅ Built |
| Share the plan (text the pick + map link) | ✅ Built |
| Real-data slot: `data/real/restaurants.json` → `tools/build_real_data.mjs` → app switches off demo data | ✅ Ready, no real data yet (see docs/REAL_DATA.md) |
| Skip ("idc. You Know Me.") at the start and midway; hidden once every card is answered | ✅ Built |
| Love/Like/Neutral/Dislike/Never; allergies stored separately; vegetarian | ✅ Built |
| Personal and shared restaurant blocks (shared needs both partners) | ✅ Built |
| Matching: hard constraints, 60/15/10/10/5 ranking, weaker match counts most | ✅ Built |
| Groups of 2–6 on one phone: add/remove people in **Us**, each with their own private food profile and favorites; every place must have a dish for every person (from tonight's picks, or their saved favorites if they skipped) | ✅ Built (same phone or tabs only) |
| Groups of 3+: everyone privately ranks the Final Three (3/2/1 points), ties go to more first-place votes, then the better match; runner-up is the backup | ✅ Built |
| Real places: ~9,000 restaurants around Gainesville/Alachua, Ocala, Jacksonville and Rochester NY from Overture open map data; matched on typical dishes for their cuisine until menus are read; hours, price, delivery and bar marked unchecked. Demo list still at `?demo` | ✅ Live (beta) |
| Final Three spreads across different cuisines when it can | ✅ Built |
| Menus read from restaurant websites (Claude API) | ⏳ Needs an Anthropic API key as a GitHub secret |
| Live "open now" check for the final picks (Google Places) | ⏳ Needs a Google Maps key as a GitHub secret |
| Real accounts (separate phones, profiles that follow you) | ⏳ Waiting on Supabase project |
| The Final Three: one private move each (Eliminate *or* Really want this!), confirmed on the tile; deterministic tiebreak; backup | ✅ Built |
| Favorites fallback when tonight's cravings find fewer than three places | ✅ Built |
| Never a dead end: stretch picks (rules loosened, clearly labeled) + a saved restaurant when nothing matches; never an empty deck | ✅ Built |
| Nah to everything → 5 bonus cards from your favorites | ✅ Built |
| Final screen: what you each picked that they have + Open in Maps | ✅ Built |
| Replacement (both approve, never repeats tonight's rejects) | ✅ Built |
| Visit feedback and history-aware ranking | ✅ Built (basic) |
| Sync between two tabs on one device | ✅ Built (localStorage) |
| Accounts, partner linking, cross-device realtime sync | 🟡 Planned. Plan in docs/TWO_PHONES.md, schema in `supabase/schema.sql`, not deployed |
| Server-enforced privacy (RLS) | 🟡 Drafted, not deployed or tested |
| Real restaurant/menu data (licensed sources) | ⏳ Phase 3 |
| Typed-address search, "on my way home" pickup routing, live delivery coverage | ⏳ Planned |

**Privacy, honestly:** the UI never shows your partner's swipes or veto before the reveal. In Phase 1, though, all data lives in one browser's local storage, so anyone with developer tools could read it. Real enforcement needs the Phase 2 backend.

## Project layout

```
index.html            app shell (GitHub Pages serves main/ directly, no build step)
css/app.css           mobile-first dark UI
js/app.js             screens, routing, gestures
js/session.js         every state-changing action
js/store.js           localStorage + cross-tab sync
js/config.js          tunable weights (deck mix, ranking weights, thresholds)
js/data/              foods, vibes, fictional demo restaurants
js/engine/            deterministic logic: deck.js, match.js, decide.js, prefs.js, rng.js
tests/                unit acceptance tests + two-tab Playwright e2e + photo URL check
supabase/schema.sql   Phase 2 database + row-level security (draft)
docs/ARCHITECTURE.md  design notes and roadmap
```

## Tests

```bash
node --test tests/*.test.mjs                   # engine acceptance tests
python3 -m http.server 8765 &                  # serve locally
node tests/e2e.mjs http://localhost:8765/      # two-tab end-to-end (needs playwright)
node tests/check-photos.mjs                    # every food photo URL resolves (needs internet)
```

CI (`.github/workflows/verify.yml`) runs all three on every push, then waits for GitHub Pages to serve the new commit and runs the e2e suite against the live site.
