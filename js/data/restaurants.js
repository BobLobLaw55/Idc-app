// ⚠️ DEMONSTRATION DATA — ALL RESTAURANTS BELOW ARE FICTIONAL.
// Names, menus, prices, hours, coordinates and services are invented to exercise the matching
// logic around Alachua, FL. They are not real businesses, and nothing here describes a real menu.
// Replace with a licensed, verified dataset in Phase 3 (see docs/ARCHITECTURE.md).
//
// Menu verification levels:
//   'dish'       — a specific menu item backed by a current source (demo: pretend source)
//   'category'   — evidence the place serves the category, but no reliable dish details
//   'unverified' — inferred/outdated; NEVER used to qualify a match, shown only as "possible"
// bar: which of beer / wine / cocktails the place serves (also fictional).
// specials: fictional deal days, to exercise the "deal tonight" ranking and badges.

export const DEMO_REGION = { name: 'Alachua, FL', lat: 29.7938, lng: -82.496, radius: 25 };
export const DEMO_VERIFIED_ON = '2026-10-15 (demo)';

const V = { d: 'dish', c: 'category', u: 'unverified' };

// [name|null, 'food ids', price, verification, vegetarian?]
const R = [
  {
    id: 'r01', name: 'The Corner Grill', cuisine: 'American', atmosphere: ['casual'], price: 18,
    lat: 29.789, lng: -82.49, bar: 'beer wine', svc: 'dinein pickup delivery', deliveryRadius: 8, hours: [11, 22],
    specials: [{ days: [4], text: 'Burger Thursday: $8 burgers (demo)', foods: ['burger', 'cheeseburger'] }],
    menu: [['Buffalo Wings (10)', 'wings', 14, 'd'], ['Bacon Cheeseburger', 'cheeseburger burger', 15, 'd'], ['8 oz Sirloin', 'steak', 22, 'd'], ['Club Sandwich', 'sandwich', 12, 'd'], ['Chicken Caesar Wrap', 'wrap salad', 12, 'd'], ['Loaded Cheese Fries', 'loadedfries', 9, 'd', 1], ['Chicken Tenders Basket', 'tenders', 13, 'd']],
  },
  {
    id: 'r02', name: 'Oak & Ember', cuisine: 'Wood-fired American', atmosphere: ['romantic', 'upscale'], price: 38,
    lat: 29.781, lng: -82.468, bar: 'beer wine cocktails', svc: 'dinein', deliveryRadius: 0, hours: [17, 22],
    menu: [['12 oz Ribeye', 'ribeye steak', 42, 'd'], ['Petite Filet', 'filet steak', 46, 'd'], ['Smash Burger', 'burger', 18, 'd'], ['Mushroom Risotto', 'risotto', 26, 'd', 1], ['Seared Scallops', 'scallops', 38, 'd'], ['Lamb Chops', 'lamb', 41, 'd'], ['Chef’s Board', 'charcuterie', 22, 'd']],
  },
  {
    id: 'r03', name: 'The Saucy Chicken', cuisine: 'Chicken joint', atmosphere: ['quick', 'casual'], price: 14,
    lat: 29.802, lng: -82.512, bar: 'beer', svc: 'dinein pickup delivery', deliveryRadius: 10, hours: [10.5, 23],
    specials: [{ days: [3], from: 16, to: 21, text: 'Wing Wednesday: half-price wings 4–9pm (demo)', foods: ['wings'] }],
    menu: [['Garlic Parm Wings', 'wings', 13, 'd'], ['Boneless Hot Honey Bites', 'wingsboneless', 12, 'd'], ['Nashville Hot Sandwich', 'chickensandwich sandwich', 11, 'd'], ['Tender Combo', 'tenders', 11, 'd'], ['Buffalo Wrap', 'wrap', 10, 'd'], ['Crispy Chicken Salad', 'salad', 12, 'd'], ['Southern Mac', 'macncheese', 6, 'd', 1]],
  },
  {
    id: 'r04', name: 'Little Italy Kitchen', cuisine: 'Italian', atmosphere: ['romantic', 'casual'], price: 24,
    lat: 29.776, lng: -82.475, bar: 'beer wine', svc: 'dinein pickup delivery', deliveryRadius: 10, hours: [11, 22],
    menu: [['Margherita Pizza', 'pizza', 16, 'd', 1], ['Chicken Parmigiana', 'chickenparm', 21, 'd'], ['Fettuccine Alfredo', 'alfredo', 18, 'd', 1], ['Spaghetti & Meatballs', 'spaghetti', 17, 'd'], ['Baked Lasagna', 'lasagna', 19, 'd'], ['Cheese Ravioli', 'ravioli', 18, 'd', 1], ['Shrimp Scampi Linguine', 'seafoodpasta shrimp', 24, 'd'], ['Steak Tips', 'steak', 26, 'c']],
  },
  {
    id: 'r05', name: 'Taco After Dark', cuisine: 'Mexican', atmosphere: ['quick', 'casual'], price: 15,
    lat: 29.795, lng: -82.483, bar: 'beer cocktails', svc: 'dinein pickup delivery', deliveryRadius: 8, hours: [11, 25],
    specials: [{ days: [2], text: 'Taco Tuesday: $2 tacos (demo)', foods: ['tacos'] }],
    menu: [['Carne Asada Tacos', 'tacos', 13, 'd'], ['Birria Tacos + Consomé', 'birria tacos', 15, 'd'], ['Baja Fish Tacos', 'fishtacos tacos', 14, 'd'], ['California Burrito', 'burrito', 13, 'd'], ['Veggie Burrito Bowl', 'burritobowl', 12, 'd', 1], ['Chicken Quesadilla', 'quesadilla', 11, 'd'], ['Loaded Nachos', 'nachos', 12, 'd', 1], ['Tex-Mex Burger', 'burger', 13, 'd']],
  },
  {
    id: 'r06', name: 'The Backyard Table', cuisine: 'BBQ', atmosphere: ['casual'], price: 22,
    lat: 29.823, lng: -82.531, bar: 'beer', svc: 'dinein pickup', deliveryRadius: 0, hours: [11, 21],
    menu: [['Sliced Brisket Plate', 'brisket bbqplatter', 22, 'd'], ['Half Rack Ribs', 'ribs', 24, 'd'], ['Pulled Pork Sandwich', 'pulledpork sandwich', 13, 'd'], ['Smoked Wings', 'wings', 14, 'd'], ['Smokehouse Burger', 'burger cheeseburger', 15, 'd'], ['Pit Mac', 'macncheese', 6, 'd', 1], ['Steak', 'steak', null, 'u']],
  },
  {
    id: 'r07', name: 'Noodle House Nine', cuisine: 'Pan-Asian', atmosphere: ['casual'], price: 17,
    lat: 29.67, lng: -82.34, bar: 'beer', svc: 'dinein pickup delivery', deliveryRadius: 6, hours: [11, 22],
    menu: [['Tonkotsu Ramen', 'ramen', 16, 'd'], ['Veggie Miso Ramen', 'ramen', 15, 'd', 1], ['Shrimp Lo Mein', 'lomein shrimp', 15, 'd'], ['Pork Dumplings (8)', 'dumplings', 9, 'd'], ['Chicken Fried Rice', 'friedrice', 13, 'd'], ['Pad Thai', 'padthai', 15, 'd'], ['Teriyaki Chicken Bowl', 'teriyaki', 14, 'd']],
  },
  {
    id: 'r08', name: 'Bistro on Main', cuisine: 'New American bistro', atmosphere: ['romantic', 'upscale'], price: 34,
    lat: 29.798, lng: -82.497, bar: 'beer wine cocktails', svc: 'dinein pickup', deliveryRadius: 0, hours: [17, 22.5],
    menu: [['Steak Frites', 'steak', 34, 'd'], ['Truffle Burger', 'burger', 22, 'd'], ['Pappardelle Bolognese', 'upscalepasta', 27, 'd'], ['Pan-Roasted Salmon', 'salmon', 31, 'd'], ['Seasonal Risotto', 'risotto', 26, 'd', 1], ['Harvest Salad', 'salad', 14, 'd', 1], ['Charcuterie', 'charcuterie', 19, 'd']],
  },
  {
    id: 'r09', name: 'The Weekend Slice', cuisine: 'Pizzeria', atmosphere: ['quick', 'casual'], price: 14,
    lat: 29.786, lng: -82.505, bar: 'beer wine', svc: 'dinein pickup delivery', deliveryRadius: 9, hours: [11, 24],
    specials: [{ days: [1], text: 'Pizza Monday: 2 for 1 pies (demo)', foods: ['pizza'] }],
    menu: [['Pepperoni Pizza', 'pizza', 15, 'd'], ['Veggie Supreme', 'pizza', 16, 'd', 1], ['Italian Grinder', 'sandwich', 11, 'd'], ['Crispy Wings', 'wings', 13, 'd'], ['Garlic Knot Calzone', 'calzone', 12, 'd', 1], ['Greek Salad', 'salad', 10, 'd', 1]],
  },
  {
    id: 'r10', name: 'Coastal Plate', cuisine: 'Seafood grill', atmosphere: ['casual', 'romantic'], price: 27,
    lat: 29.655, lng: -82.37, bar: 'beer wine cocktails', svc: 'dinein pickup delivery', deliveryRadius: 7, hours: [11.5, 22],
    menu: [['Grilled Atlantic Salmon', 'salmon', 26, 'd'], ['Fried Shrimp Basket', 'shrimp friedfish', 19, 'd'], ['Blackened Mahi', 'mahi', 24, 'd'], ['Fish & Chips', 'friedfish', 18, 'd'], ['Crab Cakes', 'crabcakes', 27, 'd'], ['Surf & Turf', 'steak shrimp', 36, 'd'], ['Pub Burger', 'burger', 15, 'd'], ['Chicken Tenders', 'tenders', 13, 'd']],
  },
  {
    id: 'r11', name: 'Sunset Supper Club', cuisine: 'Steakhouse', atmosphere: ['upscale', 'romantic'], price: 58,
    lat: 29.652, lng: -82.33, bar: 'beer wine cocktails', svc: 'dinein', deliveryRadius: 0, hours: [17, 23],
    menu: [['Prime Ribeye', 'ribeye steak', 59, 'd'], ['8 oz Filet', 'filet steak', 62, 'd'], ['Rack of Lamb', 'lamb', 54, 'd'], ['Oysters on the Half Shell', 'oysters', 24, 'd'], ['Lobster Risotto', 'risotto seafoodpasta', 44, 'd'], ['Jumbo Lump Crab Cake', 'crabcakes', 28, 'd'], ['Wedge Salad', 'salad', 14, 'd', 1]],
  },
  {
    id: 'r12', name: 'Southern Comfort Kitchen', cuisine: 'Southern', atmosphere: ['casual'], price: 18,
    lat: 29.737, lng: -82.43, bar: '', svc: 'dinein pickup delivery', deliveryRadius: 8, hours: [7, 21],
    menu: [['Country Fried Chicken', 'friedchicken', 16, 'd'], ['Pulled Pork Plate', 'pulledpork bbqplatter', 16, 'd'], ['Shrimp & Grits', 'shrimpgrits shrimp', 18, 'd'], ['Classic Burger', 'burger', 13, 'd'], ['Chicken & Waffles', 'breakfast friedchicken', 15, 'd'], ['Baked Mac', 'macncheese', 7, 'd', 1], ['House Salad', 'salad', 8, 'd', 1]],
  },
  {
    id: 'r13', name: 'Koi & Ember', cuisine: 'Japanese', atmosphere: ['romantic', 'casual'], price: 30,
    lat: 29.664, lng: -82.383, bar: 'beer wine cocktails', svc: 'dinein pickup delivery', deliveryRadius: 6, hours: [11.5, 22],
    menu: [['Spicy Tuna Roll', 'sushi', 9, 'd'], ['Omakase Sashimi', 'premiumsushi sushi', 38, 'd'], ['Avocado Cucumber Roll', 'sushi', 7, 'd', 1], ['Hibachi Steak', 'hibachi steak', 27, 'd'], ['Hibachi Shrimp', 'hibachi shrimp', 25, 'd'], ['Chicken Teriyaki', 'teriyaki', 19, 'd'], ['Vegetable Fried Rice', 'friedrice', 10, 'd', 1], ['Gyoza', 'dumplings', 8, 'd']],
  },
  {
    id: 'r14', name: 'Olive & Oregano', cuisine: 'Mediterranean', atmosphere: ['quick', 'casual'], price: 16,
    lat: 29.69, lng: -82.41, bar: '', svc: 'dinein pickup delivery', deliveryRadius: 7, hours: [11, 21],
    menu: [['Chicken Shawarma Bowl', 'medbowl', 14, 'd'], ['Lamb Gyro', 'gyro', 12, 'd'], ['Falafel Wrap', 'falafel wrap', 11, 'd', 1], ['Chicken Kebab Plate', 'kebab', 17, 'd'], ['Mezze Bowl', 'medbowl grainbowl', 13, 'd', 1], ['Fattoush Salad', 'salad', 10, 'd', 1]],
  },
  {
    id: 'r15', name: 'Two Rivers Tap House', cuisine: 'Sports bar', atmosphere: ['casual'], price: 19,
    lat: 29.827, lng: -82.597, bar: 'beer wine cocktails', svc: 'dinein pickup', deliveryRadius: 0, hours: [11, 25],
    menu: [['Double Smash Cheeseburger', 'cheeseburger burger', 15, 'd'], ['Wings by the Dozen', 'wings', 16, 'd'], ['Philly Cheesesteak', 'philly sandwich', 14, 'd'], ['Fish & Chips', 'friedfish', 16, 'd'], ['10 oz NY Strip', 'steak', 27, 'd'], ['Beer Cheese Fries', 'loadedfries', 10, 'd', 1], ['Nachos', 'nachos', null, 'c']],
  },
  {
    id: 'r16', name: 'Golden Wok Express', cuisine: 'Chinese takeout', atmosphere: ['quick', 'casual'], price: 13,
    lat: 29.78, lng: -82.488, bar: '', svc: 'pickup delivery', deliveryRadius: 8, hours: [11, 22.5],
    menu: [['General Tso’s Chicken', 'generaltso', 13, 'd'], ['Beef Lo Mein', 'lomein', 12, 'd'], ['House Fried Rice', 'friedrice', 11, 'd'], ['Steamed Dumplings', 'dumplings', 8, 'd'], ['Vegetable Stir-Fry', 'stirfry', 11, 'd', 1], ['Shrimp with Garlic Sauce', 'shrimp stirfry', 14, 'd'], ['Chicken Wings', 'wings', 10, 'd']],
  },
  {
    id: 'r17', name: 'Bowl & Bloom', cuisine: 'Fast-casual bowls', atmosphere: ['quick', 'casual'], price: 15,
    lat: 29.661, lng: -82.35, bar: '', svc: 'dinein pickup delivery', deliveryRadius: 6, hours: [10.5, 21],
    menu: [['Salmon Poke Bowl', 'poke', 16, 'd'], ['Tofu Grain Bowl', 'grainbowl', 13, 'd', 1], ['Chicken Burrito Bowl', 'burritobowl', 13, 'd'], ['Thai Curry Bowl', 'curry', 14, 'd', 1], ['Cobb Salad', 'salad', 13, 'd']],
  },
  {
    id: 'r18', name: 'The Gilded Fork', cuisine: 'Contemporary', atmosphere: ['upscale', 'romantic'], price: 72,
    lat: 29.649, lng: -82.322, bar: 'beer wine cocktails', svc: 'dinein', deliveryRadius: 0, hours: [17.5, 22],
    menu: [['Wagyu Filet', 'filet steak', 78, 'd'], ['Diver Scallops', 'scallops', 44, 'd'], ['Handmade Tagliatelle', 'upscalepasta', 34, 'd', 1], ['Duck Breast', 'vegentree', null, 'u'], ['Market Vegetable Plate', 'vegentree', 29, 'd', 1], ['Chef’s Sashimi Course', 'premiumsushi', 32, 'd']],
  },
  {
    id: 'r19', name: 'Highway 441 Diner', cuisine: 'Diner', atmosphere: ['casual'], price: 13,
    lat: 29.81, lng: -82.488, bar: '', svc: 'dinein pickup', deliveryRadius: 0, hours: [6, 22],
    menu: [['Pancake Stack Dinner', 'breakfast', 10, 'd', 1], ['Patty Melt', 'burger sandwich', 12, 'd'], ['Chicken Fried Steak', 'steak friedchicken', 15, 'd'], ['Hot Dog Platter', 'hotdog', 9, 'd'], ['Chicken Noodle Soup', 'soup', 6, 'd'], ['Grilled Cheese & Tomato Soup', 'sandwich soup', 9, 'd', 1]],
  },
  {
    id: 'r20', name: 'Spice Route', cuisine: 'Indian', atmosphere: ['casual', 'romantic'], price: 21,
    lat: 29.672, lng: -82.392, bar: 'beer wine', svc: 'dinein pickup delivery', deliveryRadius: 7, hours: [11, 22],
    menu: [['Chicken Tikka Masala', 'curry', 18, 'd'], ['Chana Masala', 'curry', 15, 'd', 1], ['Lamb Seekh Kebab', 'kebab', 19, 'd'], ['Vegetable Biryani', 'friedrice vegentree', 16, 'd', 1], ['Tandoori Salmon', 'salmon', 23, 'd']],
  },
  {
    id: 'r21', name: 'Newberry Smokehouse', cuisine: 'BBQ', atmosphere: ['casual'], price: 20,
    lat: 29.646, lng: -82.607, bar: 'beer', svc: 'dinein pickup delivery', deliveryRadius: 8, hours: [11, 20.5],
    menu: [['Burnt Ends Plate', 'brisket bbqplatter', 21, 'd'], ['St. Louis Ribs', 'ribs', 23, 'd'], ['Fried Chicken Thighs', 'friedchicken', 14, 'd'], ['Brisket Cheeseburger', 'cheeseburger burger', 15, 'd'], ['Fried Catfish', 'friedfish', 17, 'd'], ['Pimento Mac', 'macncheese', 6, 'd', 1]],
  },
  {
    id: 'r22', name: 'Casa Verde Cantina', cuisine: 'Mexican', atmosphere: ['casual', 'romantic'], price: 22,
    lat: 29.69, lng: -82.37, bar: 'beer wine cocktails', svc: 'dinein pickup', deliveryRadius: 0, hours: [11, 22],
    menu: [['Sizzling Steak Fajitas', 'fajitas steak', 24, 'd'], ['Shrimp Fajitas', 'fajitas shrimp', 25, 'd'], ['Enchiladas Verdes', 'enchiladas', 16, 'd', 1], ['Street Tacos', 'tacos', 14, 'd'], ['Grilled Fish Tacos', 'fishtacos', 16, 'd'], ['Queso & Chips', 'nachos', 9, 'd', 1]],
  },
  {
    id: 'r23', name: 'Pho Real', cuisine: 'Vietnamese', atmosphere: ['quick', 'casual'], price: 15,
    lat: 29.665, lng: -82.336, bar: 'beer', svc: 'dinein pickup delivery', deliveryRadius: 5, hours: [11, 21.5],
    menu: [['Beef Pho', 'pho', 14, 'd'], ['Lemongrass Chicken Vermicelli', 'stirfry', 14, 'd'], ['Banh Mi', 'sandwich', 10, 'd'], ['Tofu Spring Rolls', 'dumplings', 7, 'd', 1], ['Shrimp Fried Rice', 'friedrice shrimp', 14, 'd']],
  },
  {
    id: 'r24', name: 'Santa Fe Sub Co.', cuisine: 'Sandwich shop', atmosphere: ['quick', 'casual'], price: 12,
    lat: 29.799, lng: -82.474, bar: '', svc: 'pickup delivery', deliveryRadius: 10, hours: [10, 21],
    menu: [['Italian Sub', 'sandwich', 11, 'd'], ['Philly Steak Sub', 'philly sandwich', 12, 'd'], ['Turkey Club Wrap', 'wrap', 10, 'd'], ['Veggie Hummus Wrap', 'wrap falafel', 10, 'd', 1], ['Chicken Bacon Ranch', 'sandwich', 11, 'd'], ['Soup of the Day', 'soup', null, 'c']],
  },
];

import { REAL_RESTAURANTS } from './real-restaurants.js';
import { PLACES, AREAS, PLACES_DATE } from './real-places.js';
import { CUISINES } from './cuisines.js';
import { REAL_MENUS } from './real-menus.js';
import { FOOD_BY_ID } from './foods.js';

const DEMO_RESTAURANTS = R.map((r) => ({
  id: r.id,
  name: r.name,
  demo: true,
  cuisine: r.cuisine,
  atmosphere: r.atmosphere,
  price: r.price,
  lat: r.lat,
  lng: r.lng,
  bar: r.bar ? r.bar.split(' ') : [], // drinks served on-site (demo)
  services: { dinein: r.svc.includes('dinein'), pickup: r.svc.includes('pickup'), delivery: r.svc.includes('delivery') },
  deliveryRadius: r.deliveryRadius,
  hours: r.hours, // same daily hours; close > 24 means after midnight
  weekHours: r.weekHours || null, // optional Sun..Sat [open, close] or null = closed that day (real data)
  verifiedOn: DEMO_VERIFIED_ON,
  specials: r.specials || [], // deal days: [{ days:[0-6], from?, to?, text, foods:[ids] }]
  menuDate: r.menuDate || null, // real data: ISO date the menu was last checked at its source (12-month rule)
  source: 'Fictional demonstration data',
  menu: r.menu.map(([name, foods, price, v, veg], i) => ({
    id: `${r.id}-m${i + 1}`,
    name,
    foods: foods.split(' '),
    price,
    verification: V[v],
    veg: !!veg,
  })),
}));

// Real places from open map data (Overture). Until a place's menu is read, it gets its cuisine's
// TYPICAL dishes (verification 'category'), and hours/price/delivery are marked unchecked.
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hr = (t) => { const [h, m = '0'] = String(t).split(':'); return Number(h) + Number(m) / 60; };
/** {Sun:'11:00-22:00', Mon:'closed'} → [Sun..Sat] of [open, close] | null. Null if anything is unreadable. */
export function weekHoursOf(h) {
  if (!h) return null;
  try {
    const w = DAYS.map((d) => {
      const v = h[d];
      if (v == null || /closed/i.test(v)) return null;
      const m = String(v).match(/^(\d{1,2}(?::\d{2})?)\s*-\s*(\d{1,2}(?::\d{2})?)$/);
      if (!m) throw new Error('bad');
      const o = hr(m[1]); let c2 = hr(m[2]); if (c2 <= o) c2 += 24;
      return [o, c2];
    });
    return w.some(Boolean) ? w : null;
  } catch { return null; }
}

function expandPlace([oid, name, c, lat, lng, flags, city, area]) {
  const cu = CUISINES[c];
  const id = `o_${oid}`;
  const read = REAL_MENUS[oid];
  if (read) return expandRead(oid, name, c, lat, lng, flags, city, area, read);
  const bar = flags & 1 ? ['beer', 'cocktails'] : cu.bar || [];
  const truck = !!(flags & 4);
  return {
    id, overtureId: oid, name, demo: false, cuisine: cu.label, cuisineKey: c, city, area,
    atmosphere: flags & 2 ? ['quick', 'casual'] : cu.atmosphere, price: cu.price, priceEstimated: true,
    lat, lng, bar, barUnknown: !bar.length,
    services: { dinein: !truck, pickup: true, delivery: !truck }, deliveryRadius: 6, deliveryUnknown: true,
    hours: null, weekHours: null, hoursUnknown: true,
    menuDate: null, menuTypical: true, specials: [], verifiedOn: PLACES_DATE,
    source: 'Overture Maps Foundation (open map data)',
    menu: cu.foods.map((f, j) => ({ id: `${id}-m${j + 1}`, name: null, foods: [f], price: null, verification: 'category', typical: true, veg: !!FOOD_BY_ID[f]?.veg })),
  };
}

/** A place whose menu we read from its own website: real dishes, real date, hours if the site lists them. */
function expandRead(oid, name, c, lat, lng, flags, city, area, read) {
  const cu = CUISINES[c];
  const id = `o_${oid}`;
  const truck = !!(flags & 4);
  const weekHours = weekHoursOf(read.h);
  const prices = read.m.map((x) => x[2]).filter((p) => Number.isFinite(p) && p > 4 && p < 80).sort((a, b) => a - b);
  const bar = read.b?.length ? read.b : flags & 1 ? ['beer', 'cocktails'] : [];
  return {
    id, overtureId: oid, name, demo: false, cuisine: cu.label, cuisineKey: c, city, area,
    atmosphere: flags & 2 ? ['quick', 'casual'] : cu.atmosphere,
    price: prices.length ? Math.round(prices[Math.floor(prices.length / 2)] * 1.25) : cu.price, priceEstimated: !prices.length,
    lat, lng, bar, barUnknown: !bar.length,
    services: { dinein: !truck, pickup: true, delivery: read.v !== false && !truck }, deliveryRadius: 6, deliveryUnknown: read.v !== true,
    hours: null, weekHours, hoursUnknown: !weekHours,
    menuDate: read.d, menuTypical: false, specials: [], verifiedOn: read.d, source: read.s,
    menu: read.m.map(([n, foods, price], j) => ({ id: `${id}-m${j + 1}`, name: n, foods: foods.split(' '), price: Number.isFinite(price) ? price : null, verification: 'dish', veg: foods.split(' ').every((f) => !!FOOD_BY_ID[f]?.veg) })),
  };
}

/**
 * Which list the app runs on. Real places by default in the browser; the fictional demo list in
 * Node (unit tests) or when opened with ?demo (end-to-end tests). ?demo=0 switches back.
 * Real and fictional places are never mixed.
 */
function demoWanted() {
  if (typeof window === 'undefined') return true;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.has('demo')) localStorage.setItem('idc.data', q.get('demo') === '0' ? 'real' : 'demo');
    return localStorage.getItem('idc.data') === 'demo';
  } catch { return false; }
}
export const USING_REAL_DATA = !demoWanted();
export const REAL_AREAS = AREAS;
export const RESTAURANTS = USING_REAL_DATA
  ? [...REAL_RESTAURANTS.map((r) => ({ demo: false, bar: [], specials: [], deliveryRadius: 0, ...r })), ...PLACES.map(expandPlace)]
  : DEMO_RESTAURANTS;

export const RESTAURANT_BY_ID = Object.fromEntries(RESTAURANTS.map((r) => [r.id, r]));
