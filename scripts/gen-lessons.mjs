/**
 * Regenerates data/lessons.json from Deepstash's public sitemaps:
 *   - sitemap-books.xml       → the main book catalogue
 *   - sitemap-collections.xml → curated collections; their pages reference
 *                               older books too, so the catalogue is the
 *                               UNION of both (Deepstash's full public shelf)
 * Stores metadata only — title, author, URL, collection tags. Lesson text
 * itself is fetched live from Deepstash in the reader (public previews).
 * Usage: node scripts/gen-lessons.mjs
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const here = dirname(fileURLToPath(import.meta.url));

const unescape = (value) => String(value || '')
  .replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function fetchText(url, capBytes = 0) {
  const response = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  if (!capBytes || !response.body) return response.text();
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (total < capBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  try { await reader.cancel(); } catch { /* scheduled head read is enough */ }
  return Buffer.concat(chunks).toString('utf8');
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await fn(items[index], index);
    }
  }));
  return out;
}

const sitemapUrls = async (name) => {
  const xml = await fetchText(`https://deepstash.com/${name}`);
  return [...xml.matchAll(/<loc>(https:\/\/deepstash\.com\/[^<]+)<\/loc>/g)].map((m) => m[1]);
};

const parseBookMeta = (page, id, slug, url) => {
  let title = unescape(page.match(/<title>([^<]*)<\/title>/)?.[1] || '')
    .replace(/\s*Summary\s*\d{4}\s*\|\s*Deepstash\s*$/, '')
    .replace(/\s*\|\s*(Key Ideas|Deepstash).*$/, '').trim();
  if (!title) {
    title = slug.replace(/-/g, ' ').split(' ')
      .map((w) => ('the a an of and with in on to'.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  }
  let author = unescape(page.match(/"author":\[\{"@type":"Person","name":"([^"]+)"/)?.[1] || '');
  if (!author) {
    author = unescape(
      page.match(/<\/h1>(.{0,300}?)by(?:<!--\s*-->\s*)?<span[^>]*>([^<]+)<\/span>/)?.[2] || '',
    ).trim();
  }
  if (!author) {
    const desc = unescape(page.match(/<meta name="description" content="([^"]+)"/)?.[1] || '');
    author = desc.match(/\bby\s+([A-Z][A-Za-z .'-]+?)\s+in\s+\d/)?.[1]?.trim() || '';
  }
  return { id, title, author, url };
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
  const refs = [...page.matchAll(/\/book\/(\d+)\/([a-z0-9-]+)/g)];
  for (const [, bid, slug] of refs) {
    if (!union.has(bid)) union.set(bid, slug);
    if (!collMap.has(bid)) collMap.set(bid, new Set());
    collMap.get(bid).add(cid);
  }
  collections.push({ id: cid, name: name || cid, url });
  return null;
});
console.log(`union books: ${union.size}`);

const entries = [...union.entries()];
const metas = await pool(entries, 8, async ([id, slug]) => {
  const url = `https://deepstash.com/book/${id}/${slug}`;
  let page = '';
  try { page = await fetchText(url, 90000); } catch { /* slug fallback */ }
  const meta = parseBookMeta(page, id, slug, url);
  meta.collections = [...(collMap.get(id) || [])].sort();
  return meta;
});
metas.sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));

const counts = new Map();
for (const book of metas) for (const cid of book.collections) counts.set(cid, (counts.get(cid) || 0) + 1);
const collectionsOut = collections
  .map((c) => ({ ...c, count: counts.get(c.id) || 0 }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

console.log(`lessons: ${metas.length} (with author: ${metas.filter((l) => l.author).length}, tagged: ${metas.filter((l) => l.collections.length).length})`);
const out = {
  updatedAt: new Date().toISOString().slice(0, 10),
  source: 'Deepstash (deepstash.com)',
  note: 'Catalogue metadata from Deepstash public sitemaps (books + collections). Lesson text opens live from Deepstash public previews.',
  collections: collectionsOut,
  lessons: metas,
};
await writeFile(join(here, '..', 'data', 'lessons.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log('wrote data/lessons.json');
