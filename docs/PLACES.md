# Real places

1. **Pull** (GitHub Actions → `pull-places` → Run). Downloads every food place inside each area's box in
   `tools/areas.json` from the latest Overture Maps release and pushes raw lists to the `places-data` branch.
   No key needed. Add an area by adding a box to `tools/areas.json`.
2. **Convert**: `git fetch origin places-data && mkdir -p /tmp/places && for a in <areas>; do git show origin/places-data:data/places/$a.json > /tmp/places/$a.json; done && node tools/places_to_app.mjs /tmp/places`
   Writes `js/data/real-places.js`. Drops permanently closed places, low-confidence listings, duplicates,
   and places that aren't meals (coffee, desserts, grocery) or whose cuisine can't be told.
3. Until a place's menu is read, it gets its cuisine's typical dishes from `js/data/cuisines.js`
   (verification `category`, shown as "typical for this kind of place"). Hours, delivery, bar and price are
   flagged unchecked on every screen.

Open the app with `?demo` for the fictional test list, `?demo=0` to go back to real places.
