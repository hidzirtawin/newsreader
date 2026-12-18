/**
 * Second source for the Art wall: the Metropolitan Museum of Art.
 *
 * The Met's open API publishes its whole collection, and the images on
 * images.metmuseum.org are public domain and hot-linkable — no referer
 * tricks needed. Departments 1, 5, 6, 8, 11, 17, 19 and 21 cover the
 * American, African, Oceanian, Asian, European, Medieval and modern
 * collections, which is where the paintings of Japan, Korea, China, India,
 * Persia, Egypt, Africa, Oceania and the Americas live.
 *
 * Usage: node scripts/gen-artworks-met.mjs [--batch 150] [--sample 900]
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SEARCH = 'https://collectionapi.metmuseum.org/public/collection/v1.1/search';
const OBJECT = 'https://collectionapi.metmuseum.org/public/collection/v1/objects';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const CATALOGUE = join(ROOT, 'data', 'artworks.json');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = args[index + 1];
  return value === undefined || value.startsWith('--') ? true : Number(value);
};
const BATCH = Number(flag('batch', 150));
const SAMPLE = Number(flag('sample', 900));

/* American Decorative Arts, Arts of Africa/Oceania/Americas, Asian Art,
 * The American Wing, European Paintings, Medieval Art, Drawings and Print,
 * Modern and Contemporary Art. */
const DEPARTMENTS = [1, 5, 6, 8, 11, 17, 19, 21];

const TERMS = [
  'painting', 'portrait', 'landscape', 'still life', 'watercolor', 'print', 'drawing',
  'Japan', 'Japanese', 'Edo', 'Meiji', 'Hokusai', 'ukiyo-e', 'Katsushika', 'Utamaro',
  'China', 'Chinese', 'Song dynasty', 'Ming dynasty', 'Qing dynasty', 'China painting',
  'Korea', 'Korean', 'India', 'Indian', 'Rajasthan', 'Mughal', 'Rajput', 'Pahari',
  'miniature', 'Pahari painting', 'Himalaya', 'Tibet', 'Nepal', 'Bhutan', 'Sri Lanka',
  'Persia', 'Persian', 'Safavid', 'Qajar', 'Ottoman', 'Turkey', 'Islam', 'Quran',
  'Egypt', 'Egyptian', 'Coptic', 'Ethiopia', 'Ethiopian', 'Islamic', 'Mamluk',
  'Indonesia', 'Java', 'Bali', 'Thailand', 'Siam', 'Vietnam', 'Burma', 'Myanmar',
  'Philippines', 'Malay', 'Southeast Asia', 'Africa', 'African', 'Kongo', 'Yoruba',
  'Akan', 'Ethiopia painting', 'Maori', 'Hawaiian', 'Polynesian', 'Pacific', 'Oceania',
  'Australia', 'Aboriginal', 'Māori', 'Hopi', 'Navajo', 'Pueblo', 'Native American',
  'Mexico', 'Mexican', 'mural', 'Peru', 'Peruvian', 'Maya', 'Mayan', 'Aztec', 'Mesoamerica',
  'Brazil', 'Brazilian', 'Argentina', 'Chile', 'Colonial', 'Spanish', 'Dutch', 'Flemish',
  'France', 'French', 'Italy', 'Italian', 'England', 'British', 'Germany', 'Netherland',
  'Russia', 'Russian', 'Poland', 'Hungary', 'Sweden', 'Norway', 'Denmark', 'Finland',
  'Greece', 'Greek', 'Armenia', 'Georgia', 'Caucasus', 'Iceland',
];

const PICTORIAL = new Set(['Paintings', 'Drawings', 'Prints', 'Drawing', 'Print', 'Painting']);

const strip = (value) => String(value || '')
  .replace(/\s+/g, ' ')
  .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
  .trim();

function firstSentence(value, limit = 220) {
  const text = strip(value);
  if (!text) return '';
  const cut = text.length > limit ? `${text.slice(0, limit).replace(/\s+\S*$/, '')}…` : text;
  return cut;
}

/* The Met has no alt-text; the story is built from the curatorial fields:
 * medium, period, place, and the artist's biography. */
function buildStory(object) {
  const medium = strip(object.medium);
  const date = strip(object.objectDate);
  const place = strip(object.country || object.region || object.culture);
  const artist = strip(object.artistDisplayName);
  const bio = firstSentence(object.artistDisplayBio, 170);
  const tags = Array.isArray(object.tags)
    ? object.tags.map((tag) => strip(tag?.term)).filter(Boolean).slice(0, 4)
    : [];
  const parts = [];
  const lead = [medium, date].filter(Boolean).join(', ');
  if (lead) parts.push(`${lead}.`);
  if (place) parts.push(`${place}.`);
  else if (artist && bio && !bio.startsWith(artist)) parts.push(`${artist}.`);
  if (bio && !parts.join(' ').includes(bio)) parts.push(bio);
  if (tags.length) parts.push(`Subjects: ${tags.join(', ')}.`);
  return firstSentence(parts.join(' '), 260);
}

function countryOf(object) {
  const country = strip(object.country);
  if (country) return country;
  const culture = strip(object.culture);
  if (culture) return culture.replace(/\s*\(.*$/, '').trim();
  const region = strip(object.region);
  if (region) return region;
  const bio = strip(object.artistDisplayBio);
  const nationality = bio.split(',')[0]?.trim();
  return nationality || 'Unknown';
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* The Met throttles bursts with 403s, so requests are polite: a couple at
 * a time, a beat between calls, and a retry when it pushes back. */
async function getJson(url, { retries = 3 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'TawinNewsreader/1.0' } });
      if (response.status === 403 || response.status === 429) {
        await sleep(1200 * (attempt + 1));
        continue;
      }
      if (!response.ok) return null;
      return await response.json();
    } catch {
      await sleep(800);
    }
  }
  return null;
}

const ID_CACHE = join(ROOT, 'data', 'met-ids.json');

async function collectIds() {
  // The id list is stable for months, so it is cached between runs.
  try {
    const cached = JSON.parse(await readFile(ID_CACHE, 'utf8'));
    const age = Date.now() - Date.parse(cached.updatedAt || 0);
    if (Array.isArray(cached.ids) && cached.ids.length && age < 30 * 24 * 60 * 60 * 1000) {
      console.log(`met: ${cached.ids.length} cached ids`);
      return cached.ids;
    }
  } catch { /* no cache yet */ }
  const ids = new Set();
  let done = 0;
  for (const department of DEPARTMENTS) {
    for (const term of TERMS) {
      const url = `${SEARCH}?q=${encodeURIComponent(term)}&departmentId=${department}&isPublicDomain=true&hasImages=true&limit=24`;
      const data = await getJson(url);
      for (const id of data?.objectIDs || []) ids.add(id);
      done += 1;
      if (done % 25 === 0) process.stdout.write(`\r${done}/${DEPARTMENTS.length * TERMS.length} searches — ${ids.size} ids   `);
    }
  }
  process.stdout.write('\n');
  const list = [...ids];
  try {
    await writeFile(ID_CACHE, `${JSON.stringify({ updatedAt: new Date().toISOString(), ids: list }, null, 1)}\n`);
  } catch { /* cache is optional */ }
  return list;
}

async function fetchObjects(ids) {
  const objects = [];
  const queue = [...ids];
  const workers = Array.from({ length: 2 }, async () => {
    while (queue.length) {
      const id = queue.shift();
      const object = await getJson(`${OBJECT}/${id}`);
      if (object) objects.push(object);
      await sleep(90);
    }
  });
  await Promise.all(workers);
  return objects;
}

let catalogue = { artworks: [] };
try {
  catalogue = JSON.parse(await readFile(CATALOGUE, 'utf8'));
} catch { /* first run */ }
const existing = Array.isArray(catalogue.artworks) ? catalogue.artworks : [];
const known = new Set(existing.map((work) => String(work.id)));
const countryCount = new Map();
const artistCount = new Map();
for (const work of existing) {
  const country = work.country || work.origin || 'Unknown';
  countryCount.set(country, (countryCount.get(country) || 0) + 1);
  const artist = work.artist || 'Unknown artist';
  artistCount.set(artist, (artistCount.get(artist) || 0) + 1);
}

const ids = await collectIds();
const fresh = ids.filter((id) => !known.has(`met-${id}`));
// Deterministic spread over the whole id list.
const shuffled = [...fresh];
let seed = 20261218;
for (let i = shuffled.length - 1; i > 0; i -= 1) {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  const j = seed % (i + 1);
  [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
}
const sample = shuffled.slice(0, SAMPLE);
console.log(`met: ${ids.length} ids, ${fresh.length} new, sampling ${sample.length}`);

const objects = await fetchObjects(sample);
console.log(`met: fetched ${objects.length} objects`);

const picked = [];
const seenTitles = new Set(existing.map((work) => work.title.toLowerCase()));
const pickedCountries = new Map();
const pickedArtists = new Map();
for (const object of objects) {
  if (picked.length >= BATCH) break;
  if (!object?.isPublicDomain) continue;
  const classification = strip(object.classification);
  if (!PICTORIAL.has(classification)) continue;
  if (!object.primaryImage) continue;
  const title = strip(object.title);
  if (!title) continue;
  const key = title.toLowerCase();
  if (seenTitles.has(key)) continue;
  const artist = strip(object.artistDisplayName) || 'Unknown artist';
  const country = countryOf(object);
  if ((pickedCountries.get(country) || 0) >= 12) continue;
  if ((pickedArtists.get(artist) || 0) >= 2) continue;
  const story = buildStory(object);
  if (!story) continue;
  seenTitles.add(key);
  pickedCountries.set(country, (pickedCountries.get(country) || 0) + 1);
  pickedArtists.set(artist, (pickedArtists.get(artist) || 0) + 1);
  picked.push({
    id: `met-${object.objectID}`,
    title,
    artist,
    year: strip(object.objectDate),
    medium: strip(object.medium),
    type: classification === 'Paintings' ? 'Painting' : (classification === 'Drawings' ? 'Drawing' : (classification === 'Prints' ? 'Print' : classification)),
    origin: strip(object.country || object.region || object.culture),
    country,
    story,
    image: object.primaryImageSmall || object.primaryImage,
    imageLarge: object.primaryImage,
    source: object.objectURL || `https://www.metmuseum.org/art/collection/search/${object.objectID}`,
    museum: 'The Metropolitan Museum of Art',
  });
}

const merged = [...existing, ...picked];
const totals = new Map();
for (const work of merged) {
  const country = work.country || work.origin || 'Unknown';
  totals.set(country, (totals.get(country) || 0) + 1);
}
const kept = merged
  .sort((left, right) => {
    const leftCountry = totals.get(left.country || left.origin || 'Unknown') || 0;
    const rightCountry = totals.get(right.country || right.origin || 'Unknown') || 0;
    if (leftCountry !== rightCountry) return leftCountry - rightCountry;
    return String(left.story || '').length - String(right.story || '').length;
  })
  .slice(0, 900);

const out = {
  ...catalogue,
  updatedAt: new Date().toISOString(),
  note: 'Paintings and works on paper from the Art Institute of Chicago and The Metropolitan Museum of Art open APIs. Images cached locally in data/art/. The catalogue rotates through both museums on every refresh.',
  artworks: kept,
};
await writeFile(CATALOGUE, `${JSON.stringify(out, null, 1)}\n`);
const countries = [...totals.entries()].sort((a, b) => b[1] - a[1]);
console.log(`catalogue: ${kept.length} works (+${picked.length} met)`);
console.log(`countries: ${countries.length} — ${countries.slice(0, 14).map(([name, count]) => `${name} ${count}`).join(', ')}`);
