// idc. food taxonomy (generic food categories, NOT restaurant-specific dishes).
//
// Each category carries:
//   vibes     — card tags matched by session vibes (fancy, date, casual, couch, grab, deliver, healthy)
//   veg       — true if a vegetarian version is common (does NOT mean every version is vegetarian)
//   allergens — common allergens for the category; used to keep a person's matched dish away from
//               their declared allergies. This is a coarse safety screen, never an allergy guarantee.
//   photo     — Unsplash photo id (Unsplash License), or 'local:<file>' for a self-hosted CC0/public-domain
//               photo in img/food/. Photos are REPRESENTATIVE of the
//               category and are never presented as a specific restaurant's dish.
//
// Photos are swappable in one place: change the `photo` id below.

const RAW = [
  // id, name, group, vibes, veg, allergens, photo
  // ── American
  ['burger', 'Burgers', 'American', 'casual couch grab deliver', 0, 'gluten dairy', 'local:burger.jpg'],
  ['cheeseburger', 'Bacon Cheeseburger', 'American', 'casual couch grab deliver', 0, 'gluten dairy', 'local:cheeseburger.jpg'],
  ['wings', 'Chicken Wings', 'American', 'casual couch deliver', 0, '', 'local:wings.jpg'],
  ['tenders', 'Chicken Tenders', 'American', 'casual couch grab deliver', 0, 'gluten egg', 'local:tenders.jpg'],
  ['steak', 'Steak', 'American', 'date fancy casual', 0, '', 'local:steak.jpg'],
  ['sandwich', 'Sandwiches', 'American', 'casual couch grab deliver', 1, 'gluten', 'local:sandwich.jpg'],
  ['wrap', 'Wraps', 'American', 'casual grab couch', 1, 'gluten', 'local:wrap.jpg'],
  ['salad', 'Big Salads', 'American', 'date casual grab healthy', 1, '', 'local:salad.jpg'],
  ['loadedfries', 'Loaded Fries', 'American', 'casual couch deliver', 1, 'dairy', 'local:loadedfries.jpg'],
  ['soup', 'Soup', 'American', 'casual couch grab healthy', 1, '', 'local:soup.jpg'],
  ['philly', 'Philly Cheesesteak', 'American', 'casual couch grab deliver', 0, 'gluten dairy', 'local:philly.jpg'],
  ['hotdog', 'Hot Dogs', 'American', 'casual grab', 0, 'gluten', 'local:hotdog.jpg'],
  ['breakfast', 'Breakfast for Dinner', 'American', 'casual couch', 1, 'egg gluten dairy', 'local:breakfast.jpg'],
  ['chickensandwich', 'Fried Chicken Sandwich', 'American', 'casual couch grab deliver', 0, 'gluten egg', 'local:chickensandwich.jpg'],
  // ── Upscale / date night
  ['filet', 'Filet Mignon', 'Steakhouse', 'date fancy', 0, '', 'local:filet.jpg'],
  ['ribeye', 'Ribeye', 'Steakhouse', 'date fancy', 0, '', 'local:ribeye.jpg'],
  ['lamb', 'Lamb Chops', 'Steakhouse', 'date fancy', 0, '', ''],
  ['risotto', 'Risotto', 'Italian', 'date fancy', 1, 'dairy', 'local:risotto.jpg'],
  ['scallops', 'Seared Scallops', 'Seafood', 'date fancy healthy', 0, 'shellfish', 'local:scallops.jpg'],
  ['charcuterie', 'Charcuterie & Small Plates', 'Shareable', 'date fancy', 1, 'dairy gluten nuts', 'local:charcuterie.jpg'],
  // ── Italian
  ['pizza', 'Pizza', 'Italian', 'casual couch grab deliver', 1, 'gluten dairy', 'local:pizza.jpg'],
  ['chickenparm', 'Chicken Parmesan', 'Italian', 'date casual couch deliver', 0, 'gluten dairy egg', 'local:chickenparm.jpg'],
  ['alfredo', 'Fettuccine Alfredo', 'Italian', 'date casual couch deliver', 1, 'gluten dairy', 'local:alfredo.jpg'],
  ['spaghetti', 'Spaghetti & Meatballs', 'Italian', 'date casual couch deliver', 1, 'gluten', 'local:spaghetti.jpg'],
  ['lasagna', 'Lasagna', 'Italian', 'date casual couch deliver', 1, 'gluten dairy', 'local:lasagna.jpg'],
  ['ravioli', 'Ravioli', 'Italian', 'date fancy casual', 1, 'gluten dairy egg', 'local:ravioli.jpg'],
  ['upscalepasta', 'Handmade Pasta', 'Italian', 'date fancy', 1, 'gluten egg dairy', 'local:upscalepasta.jpg'],
  ['calzone', 'Calzones & Stromboli', 'Italian', 'casual couch deliver', 1, 'gluten dairy', 'local:calzone.jpg'],
  // ── Mexican
  ['tacos', 'Tacos', 'Mexican', 'casual couch grab deliver', 1, '', 'local:tacos.jpg'],
  ['birria', 'Birria Tacos', 'Mexican', 'casual couch grab', 0, 'dairy', 'local:birria.jpg'],
  ['burrito', 'Burritos', 'Mexican', 'casual couch grab deliver', 1, 'gluten dairy', 'local:burrito.jpg'],
  ['quesadilla', 'Quesadillas', 'Mexican', 'casual couch grab deliver', 1, 'gluten dairy', 'local:quesadilla.jpg'],
  ['enchiladas', 'Enchiladas', 'Mexican', 'casual couch deliver', 1, 'dairy', 'local:enchiladas.jpg'],
  ['fajitas', 'Fajitas', 'Mexican', 'date casual healthy', 1, '', 'local:fajitas.jpg'],
  ['nachos', 'Nachos', 'Mexican', 'casual couch deliver', 1, 'dairy', 'local:nachos.jpg'],
  ['burritobowl', 'Burrito Bowls', 'Mexican', 'casual grab deliver healthy', 1, '', 'local:burritobowl.jpg'],
  // ── Seafood
  ['sushi', 'Sushi', 'Seafood', 'date fancy couch deliver healthy', 1, 'fish shellfish soy', 'local:sushi.jpg'],
  ['premiumsushi', 'Chef’s Sushi & Sashimi', 'Seafood', 'date fancy healthy', 0, 'fish soy', 'local:premiumsushi.jpg'],
  ['shrimp', 'Shrimp', 'Seafood', 'date casual couch', 0, 'shellfish', 'local:shrimp.jpg'],
  ['salmon', 'Grilled Salmon', 'Seafood', 'date fancy casual healthy', 0, 'fish', 'local:salmon.jpg'],
  ['friedfish', 'Fried Fish', 'Seafood', 'casual couch grab', 0, 'fish gluten', 'local:friedfish.jpg'],
  ['fishtacos', 'Fish Tacos', 'Seafood', 'casual grab healthy', 0, 'fish', 'local:fishtacos.jpg'],
  ['crabcakes', 'Crab Cakes', 'Seafood', 'date fancy casual', 0, 'shellfish egg gluten', 'local:crabcakes.jpg'],
  ['seafoodpasta', 'Seafood Pasta', 'Seafood', 'date fancy', 0, 'shellfish gluten dairy', 'local:seafoodpasta.jpg'],
  ['oysters', 'Oysters', 'Seafood', 'date fancy', 0, 'shellfish', 'local:oysters.jpg'],
  ['mahi', 'Blackened Fish', 'Seafood', 'date casual healthy', 0, 'fish', 'local:mahi.jpg'],
  // ── Asian
  ['ramen', 'Ramen', 'Asian', 'casual couch', 1, 'gluten egg soy', 'local:ramen.jpg'],
  ['friedrice', 'Fried Rice', 'Asian', 'casual couch grab deliver', 1, 'egg soy', 'local:friedrice.jpg'],
  ['lomein', 'Lo Mein', 'Asian', 'casual couch grab deliver', 1, 'gluten soy', 'local:lomein.jpg'],
  ['dumplings', 'Dumplings', 'Asian', 'date casual couch deliver', 1, 'gluten soy', 'local:dumplings.jpg'],
  ['stirfry', 'Stir-Fry', 'Asian', 'casual couch grab deliver healthy', 1, 'soy', 'local:stirfry.jpg'],
  ['teriyaki', 'Teriyaki Chicken', 'Asian', 'casual couch grab deliver', 0, 'soy gluten', 'local:teriyaki.jpg'],
  ['curry', 'Curry', 'Asian', 'date casual couch deliver', 1, 'dairy', 'local:curry.jpg'],
  ['padthai', 'Pad Thai', 'Asian', 'casual couch deliver', 1, 'peanuts egg shellfish soy', 'local:padthai.jpg'],
  ['pho', 'Pho', 'Asian', 'casual couch healthy', 0, 'fish', 'local:pho.jpg'],
  ['hibachi', 'Hibachi', 'Asian', 'date casual', 0, 'soy egg', ''],
  ['generaltso', 'General Tso’s Chicken', 'Asian', 'casual couch deliver', 0, 'gluten soy egg', 'local:generaltso.jpg'],
  // ── Southern / BBQ
  ['brisket', 'Brisket', 'BBQ', 'casual couch grab', 0, '', 'local:brisket.jpg'],
  ['ribs', 'Ribs', 'BBQ', 'casual couch', 0, '', 'local:ribs.jpg'],
  ['pulledpork', 'Pulled Pork', 'BBQ', 'casual couch grab', 0, '', 'local:pulledpork.jpg'],
  ['friedchicken', 'Fried Chicken', 'Southern', 'casual couch grab deliver', 0, 'gluten egg', 'local:friedchicken.jpg'],
  ['macncheese', 'Mac and Cheese', 'Southern', 'casual couch', 1, 'gluten dairy', 'local:macncheese.jpg'],
  ['bbqplatter', 'BBQ Platter', 'BBQ', 'casual couch', 0, '', 'local:bbqplatter.jpg'],
  ['shrimpgrits', 'Shrimp & Grits', 'Southern', 'date casual', 0, 'shellfish dairy', 'local:shrimpgrits.jpg'],
  // ── Mediterranean & more
  ['medbowl', 'Mediterranean Bowls', 'Mediterranean', 'casual grab deliver healthy', 1, 'sesame', 'local:medbowl.jpg'],
  ['gyro', 'Gyros', 'Mediterranean', 'casual couch grab deliver', 0, 'gluten dairy', 'local:gyro.jpg'],
  ['kebab', 'Kebabs', 'Mediterranean', 'date casual healthy', 0, '', 'local:kebab.jpg'],
  ['falafel', 'Falafel', 'Mediterranean', 'casual grab deliver healthy', 1, 'sesame gluten', 'local:falafel.jpg'],
  ['poke', 'Poke Bowls', 'Bowls', 'casual grab deliver healthy', 0, 'fish soy sesame', 'local:poke.jpg'],
  ['grainbowl', 'Grain Bowls', 'Bowls', 'casual grab deliver healthy', 1, '', 'local:grainbowl.jpg'],
  ['vegentree', 'Vegetarian Entrées', 'Vegetarian', 'date casual healthy', 1, '', 'local:vegentree.jpg'],
  ['wingsboneless', 'Boneless Wings', 'American', 'casual couch deliver', 0, 'gluten', 'local:wingsboneless.jpg'],
];

export const FOODS = RAW.map(([id, name, group, vibes, veg, allergens, photo]) => ({
  id,
  name,
  group,
  vibes: vibes.split(' '),
  veg: !!veg,
  allergens: allergens ? allergens.split(' ') : [],
  photo: photo || null, // null = no verified photo yet → designed text card
}));

export const FOOD_BY_ID = Object.fromEntries(FOODS.map((f) => [f.id, f]));
export const foodName = (id) => FOOD_BY_ID[id]?.name || id;

// Upscale categories get an extra boost for Fancy AF.
export const UPSCALE = new Set(['filet', 'ribeye', 'lamb', 'risotto', 'scallops', 'charcuterie', 'premiumsushi', 'upscalepasta', 'seafoodpasta', 'oysters', 'crabcakes', 'salmon', 'steak']);

// Shareable starters: when you both want one, we suggest splitting it on top of your own dishes.
export const SHAREABLE = new Set(['wings', 'wingsboneless', 'nachos', 'loadedfries', 'dumplings', 'charcuterie', 'oysters', 'crabcakes', 'calzone', 'quesadilla', 'macncheese']);

export const ALLERGENS = ['shellfish', 'fish', 'peanuts', 'nuts', 'dairy', 'egg', 'gluten', 'soy', 'sesame'];

export function photoUrl(food, w = 900) {
  if (!food.photo) return null; // never show a photo we haven't verified matches the food
  // 'local:<file>' = self-hosted CC0/public-domain photo in img/food/ (see img/food/CREDITS.json)
  if (food.photo.startsWith('local:')) return `img/food/${food.photo.slice(6)}`;
  return `https://images.unsplash.com/photo-${food.photo}?auto=format&fit=crop&w=${w}&q=75`;
}

export const GROUPS = [...new Set(FOODS.map((f) => f.group))];
