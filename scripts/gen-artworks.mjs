/**
 * Rotating harvest for the Art wall.
 *
 * The Art Institute of Chicago publishes ~133,000 objects under an open
 * (CC0) API. This script walks that catalogue in windows of 100 rows at a
 * time, keeps only the flat pictorial works — paintings and works on
 * paper — and folds a fresh batch into data/artworks.json on every run.
 *
 * A cursor (rotationPage) is stored in the catalogue, so each run picks up
 * where the last one stopped and the wall slowly covers the whole museum:
 * Japanese prints and easels, Korean and Chinese painting, Indian and
 * Persian miniatures, Australian Aboriginal and African modern painters,
 * the Americas, Europe and everything else.
 *
 * Selection favours the regions and artists that are thin in the current
 * catalogue, so the wall stays a world map rather than a Western wall.
 *
 * Usage:
 *   node scripts/gen-artworks.mjs [--window 260] [--batch 90] [--max 900]
 *   node scripts/gen-artworks.mjs --reset      (start the rotation over)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const API = 'https://api.artic.edu/api/v1/artworks';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const CATALOGUE = join(ROOT, 'data', 'artworks.json');
const PAGE_SIZE = 100;

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = args[index + 1];
  return value === undefined || value.startsWith('--') ? true : Number(value);
};
const WINDOW = Number(flag('window', 260));
const BATCH = Number(flag('batch', 90));
const MAX_WORKS = Number(flag('max', 900));
const RESET = args.includes('--reset');

const FIELDS = [
  'id', 'title', 'artist_display', 'artist_title', 'date_display', 'year_display',
  'medium_display', 'classification', 'place_of_origin', 'image_id', 'is_public_domain',
  'artwork_type_title', 'department_title', 'thumbnail', 'description', 'short_description',
].join(',');

/* Flat pictorial works only — no sculpture, ceramics, coins, textiles,
 * furniture, arms or architectural pieces. */
const PAINTING_TYPES = new Set(['Painting']);
const PAPER_TYPES = new Set([
  'Painting', 'Print', 'Drawing', 'Drawing and Watercolor', 'Drawing and Prints',
  'Manuscript', 'Photograph',
]);
const GENERIC_ALT = /^a work made of/i;

const strip = (value) => String(value || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/\s+/g, ' ').trim();

const clip = (value, limit = 240) => {
  const text = strip(value);
  if (!text) return '';
  return text.length > limit ? `${text.slice(0, limit).replace(/\s+\S*$/, '')}…` : text;
};

/* A brief story: the curator's short note first, then the museum's own
 * description, then the alt-text description of the picture, and finally
 * the plain facts of the medium. */
function buildStory(row, medium, year) {
  const short = clip(row.short_description, 240);
  if (short) return short;
  const described = clip(row.description, 240);
  if (described) return described;
  const alt = strip(row.thumbnail?.alt_text);
  if (alt && !GENERIC_ALT.test(alt)) return clip(alt, 240);
  return medium ? `${medium}${year ? `, ${year}` : ''}.` : '';
}

/* The museum records places as free text — "Venice, Italy", "Japan",
 * "Saint-Rémy-de-Provence". For balance we work on the country. */
const COUNTRY_FIX = {
  england: 'United Kingdom', scotland: 'United Kingdom', wales: 'United Kingdom',
  'united states of america': 'United States', usa: 'United States',
  holland: 'Netherlands', 'the netherlands': 'Netherlands', nederland: 'Netherlands',
  bohemia: 'Czech Republic', czechoslovakia: 'Czech Republic',
  'republic of korea': 'South Korea', korea: 'South Korea',
  'people s republic of china': 'China', japan: 'Japan', india: 'India',
  egypt: 'Egypt', kenya: 'Kenya', nigeria: 'Nigeria', ghana: 'Ghana',
  australia: 'Australia', 'new zealand': 'New Zealand', mexico: 'Mexico',
  peru: 'Peru', turkey: 'Turkey', iran: 'Iran', 'united kingdom': 'United Kingdom',
  france: 'France', italy: 'Italy', spain: 'Spain', germany: 'Germany',
};
function countryOf(origin) {
  const raw = String(origin || '').trim();
  if (!raw) return 'Unknown';
  const tail = raw.split(',').pop().trim();
  const key = tail.toLowerCase();
  if (COUNTRY_FIX[key]) return COUNTRY_FIX[key];
  if (key.length > 40) return 'Unknown';
  return tail;
}

async function fetchPage(page) {
  const url = `${API}?limit=${PAGE_SIZE}&page=${page}&fields=${encodeURIComponent(FIELDS)}`;
  const response = await fetch(url, { headers: { 'User-Agent': 'TawinNewsreader/1.0' } });
  if (!response.ok) return [];
  const data = await response.json();
  return Array.isArray(data?.data) ? data.data : [];
}

function toWork(row) {
  if (!row?.image_id || row.is_public_domain === false) return null;
  const type = String(row.artwork_type_title || row.classification || '').trim();
  if (!PAPER_TYPES.has(type)) return null;
  const title = String(row.title || '').trim();
  if (!title) return null;
  const medium = String(row.medium_display || '').trim();
  const year = String(row.date_display || row.year_display || '').trim();
  const story = buildStory(row, medium, year);
  if (!story) return null;
  const artist = String(row.artist_display || row.artist_title || '').trim();
  const origin = String(row.place_of_origin || '').trim() || 'Unknown';
  return {
    id: String(row.id),
    title,
    artist: artist || 'Unknown artist',
    year,
    medium,
    type,
    origin,
    country: countryOf(origin),
    story,
    image: `https://www.artic.edu/iiif/2/${row.image_id}/full/843,/0/default.jpg`,
    imageLarge: `https://www.artic.edu/iiif/2/${row.image_id}/full/843,/0/default.jpg`,
    source: `https://www.artic.edu/artworks/${row.id}`,
  };
}

/* ---- current catalogue ---- */
let catalogue = { artworks: [], updatedAt: null, rotationPage: 1 };
try {
  catalogue = JSON.parse(await readFile(CATALOGUE, 'utf8'));
} catch { /* first run */ }
const existing = Array.isArray(catalogue.artworks) ? catalogue.artworks : [];
const known = new Set(existing.map((work) => String(work.id)));
const originCount = new Map();
const artistCount = new Map();
for (const work of existing) {
  work.country = work.country || countryOf(work.origin);
  const origin = work.country || 'Unknown';
  originCount.set(origin, (originCount.get(origin) || 0) + 1);
  const artist = work.artist || 'Unknown artist';
  artistCount.set(artist, (artistCount.get(artist) || 0) + 1);
}

const totalPages = 1334;
let cursor = RESET ? 1 : Number(catalogue.rotationPage || 1);
if (cursor > totalPages) cursor = 1;

/* ---- walk a window of the museum ---- */
const candidates = [];
for (let step = 0; step < WINDOW; step += 1) {
  const page = ((cursor - 1 + step) % totalPages) + 1;
  let rows = [];
  try {
    rows = await fetchPage(page);
  } catch { /* skip this page */ }
  for (const row of rows) {
    if (known.has(String(row?.id))) continue;
    const work = toWork(row);
    if (work) candidates.push(work);
  }
  if ((step + 1) % 50 === 0) {
    process.stdout.write(`\rpage ${page}/${totalPages} — ${candidates.length} new candidates   `);
  }
}
process.stdout.write('\n');

/* ---- pick a batch, favouring thin regions and rare artists ---- */
const scored = candidates.map((work) => {
  const originSeen = originCount.get(work.country || 'Unknown') || 0;
  const artistSeen = artistCount.get(work.artist) || 0;
  const isPainting = PAINTING_TYPES.has(work.type) ? 1 : 0;
  const storyBonus = work.story.length > 90 ? 1 : 0;
  return { work, score: -originSeen * 3 - artistSeen * 2 + isPainting * 4 + storyBonus };
}).sort((left, right) => right.score - left.score || left.work.title.localeCompare(right.work.title));

const picked = [];
const pickedArtists = new Map();
const pickedOrigins = new Map();
const seenTitles = new Set(existing.map((work) => work.title.toLowerCase()));
for (const { work } of scored) {
  if (picked.length >= BATCH) break;
  const key = work.title.toLowerCase();
  if (seenTitles.has(key)) continue;
  if ((pickedArtists.get(work.artist) || 0) >= 2) continue;
  if ((pickedOrigins.get(work.country || 'Unknown') || 0) >= 24) continue;
  seenTitles.add(key);
  pickedArtists.set(work.artist, (pickedArtists.get(work.artist) || 0) + 1);
  pickedOrigins.set(work.country || 'Unknown', (pickedOrigins.get(work.country || 'Unknown') || 0) + 1);
  picked.push(work);
}

/* ---- keep the wall at a readable size, dropping the weakest first ---- */
const merged = [...existing, ...picked];
const originTotals = new Map();
for (const work of merged) {
  work.country = work.country || countryOf(work.origin);
  const origin = work.country || 'Unknown';
  originTotals.set(origin, (originTotals.get(origin) || 0) + 1);
}
const kept = merged
  .sort((left, right) => {
    const leftOrigin = originTotals.get(left.country || 'Unknown') || 0;
    const rightOrigin = originTotals.get(right.country || 'Unknown') || 0;
    if (leftOrigin !== rightOrigin) return leftOrigin - rightOrigin;
    return String(left.story || '').length - String(right.story || '').length;
  })
  .slice(0, MAX_WORKS);

const out = {
  updatedAt: new Date().toISOString(),
  rotationPage: ((cursor - 1 + WINDOW) % totalPages) + 1,
  source: 'Art Institute of Chicago — public domain (CC0 data)',
  note: 'Paintings and works on paper from the Art Institute of Chicago open API. Images cached locally in data/art/. The catalogue rotates through the museum on every refresh.',
  artworks: kept,
};
await writeFile(CATALOGUE, `${JSON.stringify(out, null, 1)}\n`);

const origins = [...originTotals.entries()].sort((a, b) => b[1] - a[1]);
const types = {};
for (const work of kept) types[work.type] = (types[work.type] || 0) + 1;
console.log(`catalogue: ${kept.length} works (+${picked.length} new) · next page ${out.rotationPage}`);
console.log(`origins: ${origins.length} — ${origins.slice(0, 12).map(([name, count]) => `${name} ${count}`).join(', ')}`);
console.log(`types: ${Object.entries(types).map(([name, count]) => `${name} ${count}`).join(', ')}`);
