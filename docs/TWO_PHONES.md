# Two phones: the plan

Today both partners share one browser's storage. That works on one phone or two tabs, but it can't
reach a second phone, and anyone with developer tools could read the other person's swipes. The
fix is a small backend. Nothing below is built yet.

## The one rule that matters
**The matching runs on the server, not on either phone.** A phone sends its own swipes and votes and
gets back only what it's allowed to see: progress ("Partner is choosing"), then The Final Three once
both are ready, then the result once both have voted. Neither phone ever downloads the partner's
answers. Hiding them on screen isn't enough.

## Pieces
- **Supabase** (free tier is enough to start): logins, Postgres database, live updates.
- **Database:** `supabase/schema.sql`. Row-level security already limits each table: your own
  swipes only, candidates hidden until everyone is ready, votes hidden until everyone has voted.
- **Server functions (Supabase Edge Functions):** `submit-round`, `generate-final-three`,
  `cast-vote`, `request-replacement`. They import the same `js/engine/*` files the app uses now, so
  the matching logic doesn't get rewritten. They run with the server key, which never ships to a phone.
- **App:** `js/store.js` gets a second implementation that talks to Supabase. Screens keep working
  through `js/session.js`; the local version stays for offline demos and tests.
- **Linking:** one partner taps "Invite", gets a 6-character code; the other types it in.
- **"Your partner is ready" notifications:** web push works on Android and on iPhone once the app is
  added to the Home Screen (iOS 16.4+). Added after sync works.

## What it needs from Tyler
1. A free Supabase account and a new project (about 5 minutes).
2. The project URL and its **anon (public) key**. Both are safe to put in the app.
3. The **service role key** stays in Supabase's dashboard (Edge Function secrets). Don't paste it
   into chat or the repo.

## Done means
Two real phones, two accounts: each swipes privately, both see the same Final Three, each vote counts
exactly once, and a request from one phone for the other's swipes is refused by the database. The
spec says not to call it working until that has been tested on two devices.
