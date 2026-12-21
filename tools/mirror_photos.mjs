// Downloads every Unsplash food photo the app uses into img/food/ so the app stops depending on
// Unsplash at runtime (faster, works offline as an installed app, can't break if a photo is pulled).
// Unsplash License allows downloading and using photos; provenance goes into CREDITS.json.
// Run in CI (needs open internet): node tools/mirror_photos.mjs
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { FOODS } from '../js/data/foods.js';

const credits = existsSync('img/food/CREDITS.json') ? JSON.parse(readFileSync('img/food/CREDITS.json', 'utf8')) : {};
const done = [];
const failed = [];
for (const f of FOODS) {
  if (!f.photo || f.photo.startsWith('local:')) continue;
  const url = `https://images.unsplash.com/photo-${f.photo}?auto=format&fm=jpg&fit=crop&w=900&h=1100&q=72`;
  try {
    const res = await fetch(url);
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !type.startsWith('image/')) throw new Error(`HTTP ${res.status} ${type}`);
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(`img/food/${f.id}.jpg`, buf);
    credits[f.id] = { license: 'unsplash', license_url: 'https://unsplash.com/license', source: `https://images.unsplash.com/photo-${f.photo}`, unsplash_photo: f.photo, title: f.name };
    done.push(f.id);
  } catch (e) { failed.push(`${f.id}: ${e.message}`); }
}
writeFileSync('img/food/CREDITS.json', JSON.stringify(credits, null, 1));
writeFileSync('photo-mirror.json', JSON.stringify({ done, failed }, null, 1));
console.log(`Mirrored ${done.length}; failed ${failed.length}`);
if (failed.length) console.log(failed.join('\n'));
