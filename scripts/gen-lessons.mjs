/**
 * Regenerates data/lessons.json from Deepstash's public sitemap
 * (https://deepstash.com/sitemap-books.xml). Stores metadata only —
 * title, author, URL. Lesson text itself is fetched live from Deepstash
 * in the reader when a lesson is opened (public preview only).
 * Usage: node scripts/gen-lessons.mjs
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const here = dirname(fileURLToPath(import.meta.url));

const sitemap = await (await fetch('https://deepstash.com/sitemap-books.xml', { headers: { 'User-Agent': UA } })).text();
const urls = [...sitemap.matchAll(/<loc>(https:\/\/deepstash\.com\/book\/[^<]+)<\/loc>/g)].map((m) => m[1]);
console.log(`sitemap books: ${urls.length}`);

const unescape = (value) => String(value || '')
  .replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function fetchBook(url) {
  const match = url.match(/\/book\/(\d+)\/(.+)$/);
  if (!match) return null;
  const [, id, slug] = match;
  let page = '';
  try {
    const response = await fetch(url, { headers: { 'User-Agent': UA } });
    // Title/meta/JSON-LD live in the head — reading the first chunk is enough.
    const reader = response.body?.getReader();
    if (reader) {
      const chunks = [];
      let total = 0;
      while (total < 90000) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.length;
      }
      try { await reader.cancel(); } catch { /* head read is enough */ }
      page = Buffer.concat(chunks).toString('utf8');
    } else {
      page = (await response.text()).slice(0, 90000);
    }
  } catch { /* fall back to slug title */ }

  let title = (page.match(/<title>([^<]*)<\/title>/)?.[1] || '')
    .replace(/\s*Summary\s*\d{4}\s*\|\s*Deepstash\s*$/, '')
    .replace(/\s*\|\s*Deepstash\s*$/, '').trim();
  title = unescape(title);
  if (!title) {
    title = slug.replace(/-/g, ' ').split(' ')
      .map((w) => ('the a an of and with in on to'.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  }
  let author = unescape(page.match(/"author":\[\{"@type":"Person","name":"([^"]+)"/)?.[1] || '');
  if (!author) {
    const desc = unescape(page.match(/<meta name="description" content="([^"]+)"/)?.[1] || '');
    author = desc.match(/\bby\s+([A-Z][A-Za-z .'-]+?)\s+in\s+\d/)?.[1]?.trim() || '';
  }
  return { id, title, author, url };
}

const lessons = [];
const CONCURRENCY = 8;
for (let i = 0; i < urls.length; i += CONCURRENCY) {
  const batch = await Promise.all(urls.slice(i, i + CONCURRENCY).map(fetchBook));
  for (const item of batch) if (item) lessons.push(item);
}
const seen = new Set();
const deduped = lessons.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
console.log(`lessons: ${deduped.length} (with author: ${deduped.filter((l) => l.author).length})`);

const out = {
  updatedAt: new Date().toISOString().slice(0, 10),
  source: 'Deepstash (deepstash.com)',
  note: 'Catalogue metadata from Deepstash public sitemap-books.xml (all books). Lesson text opens live from Deepstash public previews.',
  lessons: deduped,
};
await writeFile(join(here, '..', 'data', 'lessons.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log('wrote data/lessons.json');
