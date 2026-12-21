# Switching idc. to real restaurants

The app runs on fictional demo places until `js/data/real-restaurants.js` has entries. Then it uses
**only** real places (never a mix) and every "demo" label disappears.

## The steps

1. **Find every place within 30 miles of 32615.** `tools/pull_restaurants.py` pulls food places from
   Overture Maps and the Florida DBPR license list, merges duplicates, and checks each against
   Google Places for its `place_id` (the only Google field we may keep). Needs a Google Maps API key
   with Places API (New). See the top of the script for the commands.
2. **Fill in each restaurant's menu** in `data/real/restaurants.json`, using the format in
   `data/real/example.json`. Menus come from the restaurant's own site or ordering page, never
   copied from Google or Yelp. Each menu item lists the food ids it counts as (see
   `js/data/foods.js`); `menuDate` is the day you checked it. A Claude session can do this part:
   give it a batch of restaurant names and websites and ask it to fill the file.
3. **Build:** `node tools/build_real_data.mjs`. It refuses to write anything if one entry is wrong
   and tells you which field to fix.
4. **Test and push:** `node --test tests/*.test.mjs`, then push. CI runs everything again on the live site.

## Rules the app enforces on real data
- **12-month rule:** a menu checked more than 12 months ago only counts as "they serve this kind of
  food", not as a specific dish. Over 2 years, it isn't used for matches at all.
- **Hours are per weekday.** Closed days are `"closed"`. Unknown hours mean the place is left out,
  never guessed.
- **Specials** need the days they run and the foods they cover. Add `"checked"` with the date you
  confirmed it; re-check every 3 months like the open/closed check.
- **Allergies:** a menu match is never an allergy guarantee. The app says so on every restaurant.
