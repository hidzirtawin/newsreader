/**
 * Regenerates data/lessons.json from Deepstash's public sitemaps:
 *   - sitemap-books.xml       → the main book catalogue
 *   - sitemap-collections.xml → curated collections; their pages reference
 *                               older books too, so the catalogue is the
 *                               UNION of both (Deepstash's full public shelf)
 * For every book we parse the embedded book object (what Deepstash's web
 * player hydrates from): title, author, hashtags, reads/saves, cover.
 * Stores metadata only. Lesson text itself is fetched live from Deepstash
 * in the reader when a lesson is opened (public previews).
 * Usage: node scripts/gen-lessons.mjs
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const here = dirname(fileURLToPath(import.meta.url));

const TOPIC_NAME_OVERRIDES = {
  personaldevelopment: 'Personal Development',
  mentalhealth: 'Mental Health',
  artsandculture: 'Arts & Culture',
  motivationandinspiration: 'Motivation & Inspiration',
  scienceandnature: 'Science & Nature',
  loveandrelationships: 'Love & Relationships',
  artificialintelligence: 'Artificial Intelligence',
  selfimprovement: 'Self Improvement',
  timemanagement: 'Time Management',
};

const unescape = (value) => String(value || '')
  .replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function fetchText(url) {
  const response = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.text();
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) {
      const index = next++;
      try { out[index] = await fn(items[index], index); } catch { out[index] = null; }
    }
  }));
  return out;
}

function extractBalanced(text, openIdx) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = openIdx; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (!depth) return text.slice(openIdx, i + 1);
    }
  }
  return null;
}

/* The embedded book object (RSC payload) — full metadata Deepstash ships
 * to every visitor. Returns null for older pages without it. */
function parseBookObject(html) {
  try {
    let full = '';
    for (const match of String(html || '').matchAll(/self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g)) {
      try { full += JSON.parse(`"${match[1]}"`); } catch { /* garbled chunk */ }
    }
    const at = full.indexOf('"book":{');
    if (at < 0) return null;
    const rest = full.slice(at);
    const json = extractBalanced(rest, rest.indexOf('{'));
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

const parseBookMeta = (page, book, id, slug, url) => {
  let title = unescape(page.match(/<title>([^<]*)<\/title>/)?.[1] || '')
    .replace(/\s*Summary\s*\d{4}\s*\|\s*Deepstash\s*$/, '')
    .replace(/\s*\|\s*(Key Ideas|Deepstash).*$/, '').trim();
  if (!title) title = String(book?.title || '').trim();
  if (!title) {
    title = slug.replace(/-/g, ' ').split(' ')
      .map((w) => ('the a an of and with in on to'.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  }
  let author = String(book?.author || '').trim()
    || unescape(page.match(/"author":\[\{"@type":"Person","name":"([^"]+)"/)?.[1] || '');
  if (!author) {
    author = unescape(page.match(/<\/h1>(.{0,300}?)by(?:<!--\s*-->\s*)?<span[^>]*>([^<]+)<\/span>/)?.[2] || '').trim();
  }
  if (!author) {
    const desc = unescape(page.match(/<meta name="description" content="([^"]+)"/)?.[1] || '');
    author = desc.match(/\bby\s+([A-Z][A-Za-z .'-]+?)\s+in\s+\d/)?.[1]?.trim() || '';
  }
  const meta = { id, title, author, url };
  if (!book) {
    const created = page.match(/"created_at":"(\d{4}-\d{2}-\d{2})/)?.[1] || '';
    if (created) meta.publishedAt = created;
  }
  if (book) {
    const topics = [];
    for (const tag of book.hashtags || []) {
      const name = String(tag?.name || tag?.title || '').trim();
      if (name && !topics.includes(name)) topics.push(name);
    }
    for (const name of book.suggested_hashtags || []) {
      const clean = String(name || '').trim();
      if (clean && !topics.includes(clean)) topics.push(clean);
    }
    if (topics.length) meta.topics = topics;
    if (Number(book.total_reads) > 0) meta.reads = Number(book.total_reads);
    if (Number(book.total_saves) > 0) meta.saves = Number(book.total_saves);
    if (book.image) meta.cover = String(book.image);
    const publishedAt = String(book.published_at || book.created_at || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) meta.publishedAt = publishedAt;
    if (String(book.subtitle || '').trim()) meta.subtitle = String(book.subtitle).trim();
    const blocks = Array.isArray(book.blocks) ? book.blocks : [];
    const ideaTitles = blocks.map((b) => String(b.title || '').trim()).filter(Boolean);
    if (ideaTitles.length) meta.ideaTitles = ideaTitles;
    const ideaCount = Number(book.total_blocks) || blocks.length;
    if (ideaCount) meta.ideaCount = ideaCount;
    const audioMs = blocks.reduce((sum, b) => sum + (Number(b.idea_audio_duration_ms) || 0), 0);
    if (audioMs) meta.audioMin = Math.round(audioMs / 60000);
    if (Array.isArray(book.available_languages) && book.available_languages.length) meta.languages = book.available_languages;
    const reactions = (book.top_reactions || []).reduce((sum, r) => sum + (Number(r.total_users) || 0), 0);
    if (reactions) meta.reactions = reactions;
  }
  return meta;
};

const sitemapUrls = async (name) => {
  const xml = await fetchText(`https://deepstash.com/${name}`);
  return [...xml.matchAll(/<loc>(https:\/\/deepstash\.com\/[^<]+)<\/loc>/g)].map((m) => m[1]);
};

const bookUrls = await sitemapUrls('sitemap-books.xml');
const collectionUrls = await sitemapUrls('sitemap-collections.xml');
console.log(`sitemap books: ${bookUrls.length}, collections: ${collectionUrls.length}`);

const union = new Map(); // id -> slug
for (const url of bookUrls) {
  const m = url.match(/\/book\/(\d+)\/(.+)$/);
  if (m) union.set(m[1], m[2]);
}

const collMap = new Map(); // bookId -> Set(collectionId)
const collections = [];
await pool(collectionUrls, 8, async (url) => {
  const cid = url.split('/')[4] || url;
  let page = '';
  try { page = await fetchText(url); } catch { /* skip unreadable collection */ }
  const name = unescape(page.match(/<title>([^<]*)<\/title>/)?.[1] || '')
    .replace(/\s*\|\s*Deepstash\s*$/, '').trim();
  for (const [, bid, slug] of page.matchAll(/\/book\/(\d+)\/([a-z0-9-]+)/g)) {
    if (!union.has(bid)) union.set(bid, slug);
    if (!collMap.has(bid)) collMap.set(bid, new Set());
    collMap.get(bid).add(cid);
  }
  collections.push({ id: cid, name: name || cid, url });
  return null;
});
console.log(`union books: ${union.size}`);

const entries = [...union.entries()];
const metas = (await pool(entries, 8, async ([id, slug]) => {
  const url = `https://deepstash.com/book/${id}/${slug}`;
  let page = '';
  try { page = await fetchText(url); } catch { /* slug fallback */ }
  const meta = parseBookMeta(page, parseBookObject(page), id, slug, url);
  meta.collections = [...(collMap.get(id) || [])].sort();
  return meta;
})).filter(Boolean);
metas.sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));

const counts = new Map();
for (const book of metas) for (const cid of book.collections) counts.set(cid, (counts.get(cid) || 0) + 1);
const collectionsOut = collections
  .map((c) => ({ ...c, count: counts.get(c.id) || 0 }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

const topicCounts = new Map();
for (const book of metas) for (const slug of book.topics || []) topicCounts.set(slug, (topicCounts.get(slug) || 0) + 1);
const topicsOut = [...topicCounts.entries()]
  .map(([slug, count]) => ({ slug, name: TOPIC_NAME_OVERRIDES[slug] || slug.charAt(0).toUpperCase() + slug.slice(1), count }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

console.log(`lessons: ${metas.length} (with author: ${metas.filter((l) => l.author).length}, tagged: ${metas.filter((l) => l.collections.length).length}, with reads: ${metas.filter((l) => l.reads).length})`);
let paladinCharacters = [];
try {
  const palHtml = await fetchText('https://learnpaladin.com/stories');
  const seenImgs = new Set();
  for (const match of palHtml.matchAll(/https:\/\/static\.learnpaladin\.com\/characters\/cards\/([a-z0-9_]+)-\d+\.png/g)) {
    if (seenImgs.has(match[0])) continue;
    seenImgs.add(match[0]);
    paladinCharacters.push({
      name: match[1].split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
      img: match[0],
    });
  }
} catch { /* Paladin showcase is optional garnish */ }

const out = {
  updatedAt: new Date().toISOString().slice(0, 10),
  source: 'Deepstash (deepstash.com)',
  note: 'Catalogue metadata from Deepstash public sitemaps (books + collections) and embedded book objects. Lesson text opens live from Deepstash.',
  collections: collectionsOut,
  topics: topicsOut,
  paladinCharacters,
  lessons: metas,
};
await writeFile(join(here, '..', 'data', 'lessons.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log('wrote data/lessons.json');
