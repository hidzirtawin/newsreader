/**
 * Tawin Newsreader — always-on crawler worker.
 *
 * Runs on two Cloudflare cron triggers: every ten minutes it crawls every
 * news, video and live feed into a per-desk edition, and five minutes later it
 * refreshes every podcast/audio feed. Both are stored in Workers KV. The
 * static app reads `/data/news.json`, `/data/version.json` and
 * `/data/podcast/<id>.json` from here and falls back to the bundled GitHub
 * Pages copy if the worker is unavailable.
 *
 * Each trigger has a generous wall-clock budget so a complete cycle finishes
 * within its ten-minute window instead of rotating through a partial slice.
 */

const PLAN_URL = 'https://hidzirtawin.github.io/newsreader/data/crawl-plan.json';
const PODCAST_PLAN_URL = 'https://hidzirtawin.github.io/newsreader/data/podcast-plan.json';
const SEED_URL = 'https://hidzirtawin.github.io/newsreader/data/news.json';
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const NEWS_CRON = '*/10 * * * *';
const PODCAST_CRON = '5,15,25,35,45,55 * * * *';
const RUN_BUDGET_MS = 240000;
const MAX_FEEDS_PER_RUN = 900;
const CONCURRENCY = 64;
const FEED_LIMIT = 14;
const MAX_TOPIC_ARTICLES = 80;
const NEWS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const FUTURE_DATE_TOLERANCE_MS = 6 * 60 * 60 * 1000;
const PODCAST_BUDGET_MS = 120000;
const PODCAST_SHOWS_PER_RUN = 400;
const PODCAST_CONCURRENCY = 12;
const PODCAST_EPISODES = 36;
const KV_KEYS = {
  edition: 'edition',
  meta: 'meta',
  podcasts: 'podcasts',
  plan: 'plan',
  podcastPlan: 'podcastPlan',
  lessons: 'lessons',
};

const PROMO_MARKERS = [
  'best deals', 'deal of the day', 'discount code', 'promo code', 'coupon', 'on sale',
  'price drop', 'buy now', 'where to buy', 'pre-order', 'preorder', 'black friday',
  'cyber monday', 'prime day', 'gift guide', 'gifts for', 'best gifts', 'holiday gift',
  'stocking filler', 'shop now', 'clearance', 'sale event',
  'sponsored', 'affiliate', 'paid partnership', 'advertisement', 'we may earn',
];

/* ------------------------------------------------------------------ */
/* Parsing helpers (mirrors scripts/refresh.mjs)                       */
/* ------------------------------------------------------------------ */

function decodeEntities(value = '') {
  return value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function unwrapCdata(value = '') {
  return value.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1');
}

function cleanText(value = '') {
  return decodeEntities(unwrapCdata(value))
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tagValue(block, name) {
  const pattern = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
  const match = block.match(pattern);
  return match ? cleanText(match[1]) : '';
}

function tagAttr(block, name, attr) {
  const pattern = new RegExp(`<${name}\\b[^>]*\\b${attr}=["']([^"']+)["'][^>]*>`, 'i');
  const match = block.match(pattern);
  return match ? decodeEntities(match[1]).trim() : '';
}

function rawTagValue(block, name) {
  const pattern = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
  const match = block.match(pattern);
  return match ? unwrapCdata(match[1]) : '';
}

function absoluteUrl(candidate, base) {
  if (!candidate) return '';
  let value = decodeEntities(String(candidate)).trim();
  if (!value || value.startsWith('data:') || value.startsWith('blob:')) return '';
  if (value.startsWith('//')) value = `https:${value}`;
  try {
    const resolved = new URL(value, base);
    return /^https?:$/.test(resolved.protocol) ? resolved.href : '';
  } catch {
    return '';
  }
}

function isLikelyImage(url) {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (/\.(svg|gif|mp3|m4a|aac|mp4|webm|pdf)(\?|$)/.test(lower)) return false;
  if (/(sprite|spacer|pixel|tracking|1x1|avatar|favicon|logo|icon|badge|button)/.test(lower)) return false;
  return true;
}

function extractLink(block) {
  const links = [...block.matchAll(/<link\b([^>]*)>([\s\S]*?)<\/link>/gi)]
    .concat([...block.matchAll(/<link\b([^>]*)\/>/gi)].map((match) => [match[0], match[1], '']));
  for (const [, attrs, inner] of links) {
    const rel = (attrs.match(/\brel=["']([^"']+)["']/i) || [])[1] || '';
    const href = (attrs.match(/\bhref=["']([^"']+)["']/i) || [])[1] || '';
    if (href && (!rel || rel === 'alternate')) return decodeEntities(href);
    if (!href && inner?.trim()) return cleanText(inner);
  }
  return tagValue(block, 'guid') || '';
}

function extractImage(block, base) {
  const candidates = [];
  for (const name of ['media:content', 'media:thumbnail', 'itunes:image', 'image', 'enclosure']) {
    const pattern = new RegExp(`<${name}\\b([^>]*)>`, 'gi');
    let match;
    while ((match = pattern.exec(block))) {
      const attrs = match[1];
      const url = (attrs.match(/\b(?:url|href)=["']([^"']+)["']/i) || [])[1];
      if (!url) continue;
      const type = (attrs.match(/\btype=["']([^"']+)["']/i) || [])[1] || '';
      if (name === 'enclosure' && !type.startsWith('image') && !/\.(jpe?g|png|webp|avif)(\?|$)/i.test(url)) continue;
      if (type && !type.startsWith('image') && name !== 'enclosure') continue;
      candidates.push(absoluteUrl(url, base));
    }
  }
  const html = [
    rawTagValue(block, 'content:encoded'),
    rawTagValue(block, 'content'),
    rawTagValue(block, 'description'),
    rawTagValue(block, 'summary'),
  ].join(' ');
  const imgPattern = /<img[^>]+(?:src|data-src)=["']([^"']+)["']/gi;
  let imgMatch;
  while ((imgMatch = imgPattern.exec(html))) candidates.push(absoluteUrl(imgMatch[1], base));
  return candidates.find(isLikelyImage) || '';
}

function unwrapBingNewsUrl(value) {
  try {
    const parsed = new URL(value);
    if (/(^|\.)bing\.com$/i.test(parsed.hostname) && /\/news\/apiclick/i.test(parsed.pathname)) {
      return parsed.searchParams.get('url') || value;
    }
  } catch { /* keep the original link */ }
  return value;
}

function cleanTitle(title, source) {
  let value = cleanText(title).replace(/\u00a0/g, ' ');
  if (!value) return 'Untitled';
  for (const suffix of [source, String(source || '').replace(/^The\s+/i, '')].filter(Boolean)) {
    const escaped = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    value = value.replace(new RegExp(`\\s+[-|–—]\\s+${escaped}$`, 'i'), '').trim();
  }
  return value;
}

function hashId(value) {
  const text = String(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `art-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

const MALAYSIA_TIME_OFFSET_HOURS = new Map([
  ['berita-harian', -8],
  ['hmetro', -8],
  ['bharian.com.my', -8],
  ['hmetro.com.my', -8],
]);

function feedTimeOffsetHours(feed) {
  const configured = Number(feed?.timeOffsetHours);
  if (Number.isFinite(configured) && configured !== 0) return configured;
  return MALAYSIA_TIME_OFFSET_HOURS.get(feed?.id) ?? MALAYSIA_TIME_OFFSET_HOURS.get(feed?.domain) ?? 0;
}

function parseFeedTimestamp(dateRaw, feed, now = Date.now()) {
  let timestamp = Date.parse(dateRaw);
  if (!Number.isFinite(timestamp)) return NaN;
  const offset = feedTimeOffsetHours(feed);
  if (offset) timestamp += offset * 60 * 60 * 1000;
  // Some Malaysian feeds stamp local time as UTC; don't let a bad zone
  // push every story hours into the future and fall out of freshness.
  if (timestamp > now + 3 * 60 * 60 * 1000) timestamp = now;
  return timestamp;
}

function parseFeed(xml, feed) {
  const items = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((match) => match[0]);
  if (!items.length) {
    items.push(...[...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)].map((match) => match[0]));
  }
  const articles = [];
  const limit = feed.googleNews ? 8 : FEED_LIMIT;
  for (const block of items.slice(0, limit)) {
    const link = unwrapBingNewsUrl(absoluteUrl(extractLink(block), feed.url));
    if (!link) continue;
    const rawTitle = tagValue(block, 'title');
    if (!rawTitle) continue;
    const dateRaw =
      tagValue(block, 'pubDate') ||
      tagValue(block, 'published') ||
      tagValue(block, 'updated') ||
      tagValue(block, 'dc:date');
    const timestamp = parseFeedTimestamp(dateRaw, feed);
    let summary = cleanText(
      tagValue(block, 'description') ||
        tagValue(block, 'summary') ||
        tagValue(block, 'content:encoded') ||
        tagValue(block, 'content'),
    ).slice(0, 260);
    if (/^(null|undefined|none)$/i.test(summary)) summary = '';
    const googleSource = tagValue(block, 'source');
    const article = {
      id: hashId(link),
      title: cleanTitle(rawTitle, (feed.googleNews && googleSource) || feed.name),
      source: feed.googleNews && googleSource ? googleSource : feed.name,
      feedId: feed.id,
      domain: feed.domain,
      url: link,
      video: Boolean(feed.video) || /youtube\.com\/watch/i.test(link),
      summary,
      imageUrl: extractImage(block, link),
      pubDate: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '',
    };
    if (!isPromotional(article)) articles.push(article);
  }
  return articles;
}

function isPromotional(article) {
  const title = String(article?.title || '').toLowerCase();
  const text = `${title} ${String(article?.summary || '').toLowerCase()}`;
  if (/\b(how|where) to watch\b|\blive ?stream|\bfree stream|\btv (channel|info)/.test(title)) return true;
  if (PROMO_MARKERS.some((marker) => text.includes(marker))) return true;
  if (/\b(best|top)\b[^.!?]{0,60}\b(ai tools|ai apps|software|gadgets|headphones|laptops|phones|deals)\b/.test(text)) return true;
  return false;
}

function parsePodcastFeed(xml, show) {
  const channel = xml.match(/<channel\b[\s\S]*?<\/channel>/i)?.[0] || xml;
  const channelImage =
    tagAttr(channel, 'itunes:image', 'href') ||
    (channel.match(/<image\b[\s\S]*?<url>([\s\S]*?)<\/url>/i) || [])[1] ||
    '';
  const fallbackImage = absoluteUrl(channelImage, show.feedUrl);
  // Language-service feeds can contain thousands of archived bulletins. Stop
  // after the episode window instead of materialising the whole archive.
  const items = [];
  const itemPattern = /<item\b[\s\S]*?<\/item>/gi;
  let itemMatch;
  while (items.length < PODCAST_EPISODES && (itemMatch = itemPattern.exec(xml))) {
    items.push(itemMatch[0]);
  }
  return items.map((item) => {
    const audioUrl = absoluteUrl(tagAttr(item, 'enclosure', 'url'), show.feedUrl);
    if (!audioUrl) return null;
    const title = cleanTitle(tagValue(item, 'title'), show.name);
    const dateRaw = tagValue(item, 'pubDate') || tagValue(item, 'published');
    const date = Date.parse(dateRaw);
    const durationRaw = tagValue(item, 'itunes:duration');
    let duration = 0;
    if (/^\d+$/.test(durationRaw)) duration = Number(durationRaw);
    else if (durationRaw.includes(':')) {
      const parts = durationRaw.split(':').map(Number);
      duration = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
    }
    const image = tagAttr(item, 'itunes:image', 'href');
    const link = extractLink(item);
    return {
      id: hashId(tagValue(item, 'guid') || audioUrl),
      showId: show.id,
      showName: show.name,
      title,
      description: cleanText(tagValue(item, 'description') || tagValue(item, 'summary')).slice(0, 420),
      pubDate: Number.isFinite(date) ? new Date(date).toISOString() : '',
      duration,
      audioUrl,
      imageUrl: absoluteUrl(image, show.feedUrl) || fallbackImage,
      link: absoluteUrl(link, show.feedUrl),
    };
  }).filter(Boolean);
}

function normalizeUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|mc_|ref|source)/i.test(key)) parsed.searchParams.delete(key);
    }
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
      const videoId = host === 'youtu.be' ? parsed.pathname.slice(1) : parsed.searchParams.get('v');
      if (videoId) return `youtube.com/watch?v=${videoId}`;
    }
    return `${parsed.origin}${parsed.pathname}`.replace(/\/$/, '').toLowerCase();
  } catch {
    return String(url || '').split('?')[0].replace(/\/$/, '').toLowerCase();
  }
}

function balanceBySource(sorted, limit) {
  const selected = [];
  const selectedIds = new Set();
  const counts = new Map();
  for (const article of sorted) {
    const count = counts.get(article.source) || 0;
    if (count >= 1) continue;
    selected.push(article);
    selectedIds.add(article.id);
    counts.set(article.source, count + 1);
  }
  for (const article of sorted) {
    if (selected.length >= limit) break;
    if (selectedIds.has(article.id)) continue;
    selected.push(article);
  }
  return selected
    .sort((a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0))
    .slice(0, limit);
}

function dedupeByUrl(articles) {
  const seen = new Set();
  const output = [];
  for (const article of articles) {
    const key = normalizeUrl(article.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(article);
  }
  return output;
}

function isWithinAge(article, maxAgeMs, now = Date.now()) {
  const publishedAt = Date.parse(article?.pubDate || '');
  return Number.isFinite(publishedAt)
    && publishedAt >= now - maxAgeMs
    && publishedAt <= now + FUTURE_DATE_TOLERANCE_MS;
}

function filterTopicFreshness(topic, articles, now = Date.now()) {
  const id = typeof topic === 'string' ? topic : topic?.id;
  const maxAgeHours = Number(topic?.maxAgeHours) > 0 ? Number(topic.maxAgeHours) : 24;
  const maxAgeMs = maxAgeHours * 60 * 60 * 1000;
  if (id === 'islam') {
    return (articles || []).filter((article) => article?.video && isWithinAge(article, maxAgeMs, now));
  }
  return (articles || []).filter((article) => isWithinAge(article, maxAgeMs, now));
}

function pruneEditionFreshness(edition, topicById = new Map()) {
  if (!edition || typeof edition !== 'object') return edition;
  for (const [topicId, entry] of Object.entries(edition)) {
    if (!entry || !Array.isArray(entry.articles)) continue;
    entry.articles = filterTopicFreshness(topicById.get(topicId) || topicId, entry.articles);
  }
  return edition;
}

/* ------------------------------------------------------------------ */
/* Fetching                                                            */
/* ------------------------------------------------------------------ */

async function fetchWithTimeout(url, { timeoutMs = 6000, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/xml, text/xml, */*', ...headers },
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function crawlFeed(feed) {
  try {
    const response = await fetchWithTimeout(feed.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    if (!text || text.length < 120) throw new Error('Empty feed');
    return { feed, ok: true, articles: parseFeed(text, feed) };
  } catch (error) {
    return { feed, ok: false, articles: [], error: String(error?.message || error) };
  }
}

async function pool(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        results[index] = { ok: false, error: String(error?.message || error), feed: items[index], articles: [] };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return results;
}

/* ------------------------------------------------------------------ */
/* Crawl orchestration                                                 */
/* ------------------------------------------------------------------ */

async function loadPlan(env) {
  let cached = null;
  try {
    cached = await env.NEWS.get(KV_KEYS.plan, 'json');
  } catch {
    cached = null;
  }
  try {
    const response = await fetchWithTimeout(`${PLAN_URL}?ts=${Math.floor(Date.now() / 3600000)}`, { timeoutMs: 12000 });
    if (response.ok) {
      const plan = await response.json();
      if (Array.isArray(plan?.feeds) && plan.feeds.length) {
        if (!cached || cached.updatedAt !== plan.updatedAt) {
          await env.NEWS.put(KV_KEYS.plan, JSON.stringify(plan));
        }
        return plan;
      }
    }
  } catch {
    // Fall back to the cached plan.
  }
  return cached;
}

async function loadPodcastPlan(env) {
  let cached = null;
  try {
    cached = await env.NEWS.get(KV_KEYS.podcastPlan, 'json');
  } catch {
    cached = null;
  }
  try {
    const response = await fetchWithTimeout(`${PODCAST_PLAN_URL}?ts=${Math.floor(Date.now() / 3600000)}`, { timeoutMs: 12000 });
    if (response.ok) {
      const plan = await response.json();
      if (Array.isArray(plan?.shows) && plan.shows.length) {
        if (!cached || cached.updatedAt !== plan.updatedAt) {
          await env.NEWS.put(KV_KEYS.podcastPlan, JSON.stringify(plan));
        }
        return plan;
      }
    }
  } catch {
    // Fall back to the cached plan.
  }
  return cached;
}

async function crawlPodcast(show) {
  try {
    const response = await fetchWithTimeout(show.feedUrl, { timeoutMs: 10000 });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    if (!text || text.length < 200) throw new Error('Empty feed');
    return { show, episodes: parsePodcastFeed(text, show) };
  } catch {
    return { show, episodes: [] };
  }
}

async function crawlPodcasts(env, meta) {
  const startedAt = Date.now();
  const plan = await loadPodcastPlan(env);
  const cursor = Number(meta.podcastCursor) || 0;
  if (!plan?.shows?.length) return { cursor, updated: 0, updatedAt: null };
  const total = plan.shows.length;
  const count = Math.min(PODCAST_SHOWS_PER_RUN, total);
  const slice = [];
  for (let i = 0; i < count; i += 1) slice.push(plan.shows[(cursor + i) % total]);
  const deadline = startedAt + PODCAST_BUDGET_MS;
  const results = await pool(slice, PODCAST_CONCURRENCY, async (show) => {
    if (Date.now() > deadline) return null;
    return crawlPodcast(show);
  });
  const podcasts = (await env.NEWS.get(KV_KEYS.podcasts, 'json')) || {};
  const now = new Date().toISOString();
  let updated = 0;
  for (const result of results) {
    if (!result?.episodes?.length) continue;
    podcasts[result.show.id] = { episodes: result.episodes, updatedAt: now };
    updated += 1;
  }
  if (updated) await env.NEWS.put(KV_KEYS.podcasts, JSON.stringify(podcasts));
  return { cursor: (cursor + count) % total, updated, updatedAt: updated ? now : null };
}

async function runPodcastBootstrap(env, count = 30) {
  const plan = await loadPodcastPlan(env);
  if (!plan?.shows?.length) return { ok: false, reason: 'no-plan' };
  const meta = (await env.NEWS.get(KV_KEYS.meta, 'json')) || {};
  const podcasts = (await env.NEWS.get(KV_KEYS.podcasts, 'json')) || {};
  const total = plan.shows.length;
  const started = Date.now();
  let cursor = Number(meta.podcastCursor) || 0;
  let updated = 0;
  let attempted = 0;
  while (Date.now() - started < 25000 && attempted < count) {
    const slice = [];
    for (let i = 0; i < 6 && attempted < count; i += 1) {
      slice.push(plan.shows[(cursor + i) % total]);
      attempted += 1;
    }
    if (!slice.length) break;
    const results = await pool(slice, PODCAST_CONCURRENCY, (show) => crawlPodcast(show));
    const now = new Date().toISOString();
    for (const result of results) {
      if (!result?.episodes?.length) continue;
      podcasts[result.show.id] = { episodes: result.episodes, updatedAt: now };
      updated += 1;
    }
    cursor = (cursor + slice.length) % total;
  }
  await env.NEWS.put(KV_KEYS.podcasts, JSON.stringify(podcasts));
  const now = new Date().toISOString();
  await env.NEWS.put(KV_KEYS.meta, JSON.stringify({
    ...meta,
    podcastCursor: cursor,
    podcastUpdatedAt: updated ? now : meta.podcastUpdatedAt || null,
  }));
  return { ok: true, updated, attempted, cursor, total };
}

async function seedEdition(env) {
  try {
    const response = await fetchWithTimeout(SEED_URL, { timeoutMs: 15000 });
    if (!response.ok) return null;
    const snapshot = await response.json();
    if (!snapshot || typeof snapshot !== 'object') return null;
    // Keep only desk entries; the bundled snapshot may carry helper keys.
    const edition = {};
    for (const [key, value] of Object.entries(snapshot)) {
      if (!value || typeof value !== 'object' || !Array.isArray(value.articles)) continue;
      edition[key] = {
        articles: value.articles.slice(0, MAX_TOPIC_ARTICLES),
        results: Array.isArray(value.results) ? value.results : [],
        updatedAt: value.updatedAt || new Date().toISOString(),
      };
    }
    return edition;
  } catch {
    return null;
  }
}

function topicResults(topic, feedById, status) {
  return (topic.feeds || []).map((feedId) => {
    const feed = feedById.get(feedId);
    const entry = status[feedId];
    return {
      feedId,
      name: feed?.name || feedId,
      ok: entry ? entry.ok : true,
      count: entry ? entry.count : 0,
    };
  });
}

async function runCrawl(env, { includePodcasts = true } = {}) {
  const startedAt = Date.now();
  const plan = await loadPlan(env);
  if (!plan?.feeds?.length) return { ok: false, reason: 'no-plan' };

  let edition = await env.NEWS.get(KV_KEYS.edition, 'json');
  let meta = (await env.NEWS.get(KV_KEYS.meta, 'json')) || { cursor: 0, feedStatus: {} };
  if (!edition || !Object.keys(edition).length) {
    edition = (await seedEdition(env)) || {};
  }
  const topicById = new Map((plan.topics || []).map((topic) => [topic.id, topic]));
  pruneEditionFreshness(edition, topicById);

  const feedById = new Map(plan.feeds.map((feed) => [feed.id, feed]));
  const topicsByFeed = new Map();
  for (const topic of plan.topics || []) {
    for (const feedId of topic.feeds || []) {
      if (!topicsByFeed.has(feedId)) topicsByFeed.set(feedId, []);
      topicsByFeed.get(feedId).push(topic);
    }
  }

  const total = plan.feeds.length;
  const slice = [];
  const startCursor = Number(meta.cursor) || 0;
  for (let i = 0; i < total && slice.length < MAX_FEEDS_PER_RUN; i += 1) {
    slice.push(plan.feeds[(startCursor + i) % total]);
  }

  let attempted = 0;
  const results = await pool(slice, CONCURRENCY, async (feed) => {
    if (Date.now() - startedAt > RUN_BUDGET_MS) return null;
    attempted += 1;
    return crawlFeed(feed);
  });

  const now = new Date().toISOString();
  const status = { ...(meta.feedStatus || {}) };
  const touchedTopics = new Set();
  let crawled = 0;

  for (const result of results) {
    if (!result || !result.feed) continue;
    const feed = result.feed;
    status[feed.id] = { ok: result.ok, count: result.articles.length, at: now };
    if (!result.ok) continue;
    crawled += 1;
    const topics = topicsByFeed.get(feed.id) || [];
    for (const topic of topics) {
      touchedTopics.add(topic.id);
      const existing = edition[topic.id]?.articles || [];
      const kept = existing.filter((article) => article.feedId !== feed.id);
      const limit = Math.min(topic.limit || 60, MAX_TOPIC_ARTICLES);
      const merged = dedupeByUrl([...result.articles, ...kept])
        .sort((a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0));
      const balanced = balanceBySource(merged, limit);
      edition[topic.id] = {
        articles: filterTopicFreshness(topic, balanced),
        results: [],
        updatedAt: now,
      };
    }
  }

  // Refresh the per-desk source disclosure for every desk we touched.
  for (const topicId of touchedTopics) {
    const topic = topicById.get(topicId);
    if (!topic || !edition[topicId]) continue;
    edition[topicId].results = topicResults(topic, feedById, status);
  }

  // Trim the status map so the meta value cannot grow without bound.
  if (Object.keys(status).length > 1400) {
    const cutoff = Date.now() - 6 * 60 * 60 * 1000;
    for (const [id, entry] of Object.entries(status)) {
      if (Date.parse(entry.at) < cutoff) delete status[id];
    }
  }

  // Podcasts run on their own ten-minute trigger; manual /run still does both.
  const podcast = includePodcasts
    ? await crawlPodcasts(env, meta)
    : { cursor: meta.podcastCursor || 0, updatedAt: meta.podcastUpdatedAt || null };

  meta = {
    // Advance only past feeds we actually tried, so a budget-limited run does
    // not skip the rest of the list until the next full cycle.
    cursor: (startCursor + attempted) % total,
    feedStatus: status,
    updatedAt: now,
    crawled,
    attempted,
    slice: slice.length,
    podcastCursor: podcast.cursor,
    podcastUpdatedAt: podcast.updatedAt || meta.podcastUpdatedAt || null,
    durationMs: Date.now() - startedAt,
  };

  await Promise.all([
    env.NEWS.put(KV_KEYS.edition, JSON.stringify(edition)),
    env.NEWS.put(KV_KEYS.meta, JSON.stringify(meta)),
  ]);

  console.log(JSON.stringify({ event: 'crawl', crawled, attempted, slice: slice.length, desks: Object.keys(edition).length, ms: meta.durationMs }));
  return { ok: true, crawled, attempted, slice: slice.length, cursor: meta.cursor, durationMs: meta.durationMs };
}

/* ------------------------------------------------------------------ */
/* HTTP surface                                                        */
/* ------------------------------------------------------------------ */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

// Lightweight per-isolate guard. Cloudflare may run several isolates, but
// this still stops a single client from hammering a warm instance.
const ttsHits = new Map();
function ttsRateLimited(ip) {
  if (!ip) return false;
  const now = Date.now();
  const entry = ttsHits.get(ip) || { start: now, count: 0 };
  if (now - entry.start > 60_000) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  ttsHits.set(ip, entry);
  if (ttsHits.size > 4000) {
    for (const [key, value] of ttsHits) {
      if (now - value.start > 120_000) ttsHits.delete(key);
    }
  }
  return entry.count > 120;
}

function json(body, { status = 200, cache = 'no-store' } = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache },
  });
}

async function runPodcastCrawl(env) {
  const meta = (await env.NEWS.get(KV_KEYS.meta, 'json')) || {};
  const podcast = await crawlPodcasts(env, meta);
  const next = {
    ...meta,
    podcastCursor: podcast.cursor,
    podcastUpdatedAt: podcast.updatedAt || meta.podcastUpdatedAt || null,
  };
  await env.NEWS.put(KV_KEYS.meta, JSON.stringify(next));
  console.log(JSON.stringify({ event: 'podcasts', updated: podcast.updated, cursor: podcast.cursor }));
  return { ok: true, ...podcast };
}

/* ------------------------------------------------------------------ */
/* Multi-source podcast search + link resolver                         */
/* ------------------------------------------------------------------ */

/* ICY (Shoutcast/Icecast) in-stream metadata: request the stream with
 * Icy-MetaData: 1, skip the first audio block of icy-metaint bytes, then
 * read the metadata block that follows. Hang up as soon as the title is
 * known — we never want to relay the audio itself. */
const RADIO_META_TTL_MS = 20 * 1000;

/* iHeart packs vendor attributes into StreamTitle
 * ("Artist - text=\"Song\" song_spot=... itunesTrackId=..."). Keep only
 * the human-readable song, plus its track id when present. */
function cleanStreamTitle(raw) {
  let text = String(raw || '').trim();
  if (!text) return { title: '' };
  const textMatch = /(?:^|[\s;])text="([^"]*)"/.exec(text);
  const idMatch = /itunesTrackId="(\d+)"/.exec(text);
  if (textMatch) {
    const artist = text.split(/\s-\s*text="/)[0].trim().replace(/\s*;.*$/, '').trim();
    const song = textMatch[1].trim();
    // iHeart writes itunesTrackId="0" when it has no real identifier.
    const trackId = idMatch && idMatch[1] !== '0' ? idMatch[1] : '';
    return { title: artist && song ? `${artist} - ${song}` : (song || artist), trackId };
  }
  // Plain "Artist - Title" — drop any trailing key="value" attributes.
  text = text.replace(/[\s;][a-zA-Z_][a-zA-Z0-9_]*="[^"]*"/g, '').trim();
  return { title: text, trackId: '' };
}

/* BBC streams are HLS (MPEG-TS segments carry no song metadata), but the
 * BBC Sounds RMS segments API publishes the current track per service.
 * The service id is the folder/filename in the stream URL itself
 * (.../pool_…/live/ww/bbc_radio_two/… or …/ak/bbc_radio_sheffield.m3u8). */
function bbcServiceFromUrl(parsed) {
  const path = parsed.pathname || '';
  const poolMatch = /\/pool_\d+\/live\/ww\/([^/]+)\//.exec(path);
  if (poolMatch) return poolMatch[1];
  const fileMatch = /\/([^/]+)\.m3u8$/i.exec(path);
  if (fileMatch) return fileMatch[1];
  return '';
}

function isBbcStreamUrl(parsed) {
  const host = parsed.hostname.toLowerCase();
  return (host.endsWith('.bbci.co.uk') || host === 'bbci.co.uk' || host.endsWith('akamaized.net'))
    && Boolean(bbcServiceFromUrl(parsed));
}

async function sampleBbcTrack(parsed) {
  const service = bbcServiceFromUrl(parsed);
  if (!/^[a-z0-9_]+$/.test(service)) return { ok: false, error: 'bbc-unknown-service' };
  try {
    const api = `https://rms.api.bbc.co.uk/v2/services/${service}/segments/latest?experience=domestic&offset=0&limit=3`;
    const response = await fetchWithTimeout(api, { timeoutMs: 10000, headers: { Accept: 'application/json' } });
    if (!response.ok) return { ok: true, title: '', trackId: '', at: Date.now() };
    const data = await response.json().catch(() => null);
    const items = Array.isArray(data?.data) ? data.data : [];
    const labelOf = (item) => String(item?.offset?.label || '');
    const current = items.find((item) => labelOf(item) === 'Now Playing')
      || (items.length && labelOf(items[0]) === 'Less Than a Minute Ago' ? items[0] : null);
    if (!current || current.segment_type !== 'music') {
      return { ok: true, title: '', trackId: '', at: Date.now() };
    }
    const clean = (value) => String(value || '').trim().replace(/\s+/g, ' ');
    const artist = clean(current.titles?.primary);
    const track = clean(current.titles?.secondary);
    const title = artist && track ? `${artist} - ${track}` : (artist || track);
    return { ok: true, title, trackId: '', at: Date.now() };
  } catch {
    return { ok: true, title: '', trackId: '', at: Date.now() };
  }
}

async function sampleIcyTrack(target) {
  let lastError = 'radio-meta-failed';
  // Connection resets happen on some stream edges; one retry is cheap.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await sampleIcyTrackOnce(target);
    } catch (error) {
      lastError = error?.name === 'AbortError' ? 'stream-timeout' : 'stream-fetch-failed';
      if (error?.name === 'AbortError') break; // a timeout will not be faster on retry
    }
  }
  return { ok: false, error: lastError };
}

async function sampleIcyTrackOnce(target) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(target, {
      headers: {
        'User-Agent': USER_AGENT,
        'Icy-MetaData': '1',
        Accept: 'audio/*,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      return { ok: false, error: `stream-http-${response.status}` };
    }
    const type = String(response.headers.get('content-type') || '').toLowerCase();
    if (type.includes('text/html')) return { ok: false, error: 'not-audio' };
    const metaint = Number(response.headers.get('icy-metaint') || 0);
    if (!metaint) return { ok: false, error: 'no-icy-metadata' };

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    // Accumulate raw bytes until the metadata block is complete.
    let pending = new Uint8Array(0);
    const fill = async (bytes) => {
      while (pending.length < bytes) {
        const { done, value } = await reader.read();
        if (done) break;
        const merged = new Uint8Array(pending.length + value.length);
        merged.set(pending);
        merged.set(value, pending.length);
        pending = merged;
      }
      return pending.length >= bytes;
    };

    // Titles often arrive one or two blocks late, so scan a few metadata
    // blocks (cheap: read speed, not playback speed) before giving up.
    let title = '';
    let trackId = '';
    for (let block = 0; block < 8 && !title; block += 1) {
      if (!(await fill(metaint))) return title ? { ok: true, title, trackId, at: Date.now() } : { ok: false, error: 'stream-ended' };
      pending = pending.subarray(metaint);
      if (!(await fill(1))) return title ? { ok: true, title, trackId, at: Date.now() } : { ok: false, error: 'stream-ended' };
      const metaLength = pending[0] * 16;
      pending = pending.subarray(1);
      if (metaLength > 0) {
        if (!(await fill(metaLength))) return title ? { ok: true, title, trackId, at: Date.now() } : { ok: false, error: 'stream-ended' };
        const text = decoder.decode(pending.subarray(0, metaLength)).split('\x00')[0];
        const match = /StreamTitle='([^']*)'/.exec(text);
        if (match) {
          const cleaned = cleanStreamTitle(match[1]);
          if (cleaned.title) title = cleaned.title;
          if (cleaned.trackId) trackId = cleaned.trackId;
        }
        pending = pending.subarray(metaLength);
      }
    }
    try { await reader.cancel(); } catch { /* already closed */ }
    return { ok: true, title, trackId, at: Date.now() };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

function isPrivateHost(host) {
  const value = String(host || '').toLowerCase();
  return value === 'localhost' || value === '127.0.0.1' || value.endsWith('.local')
    || /^10\./.test(value) || /^192\.168\./.test(value) || /^169\.254\./.test(value)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(value);
}

const searchHits = new Map();
const RSS_CACHE_TTL_MS = 15 * 60 * 1000;
/* Now-playing samples are polled once per playing station, so this bucket
 * only needs to stop a runaway client, not a topic open. */
const radioHits = new Map();
function radioRateLimited(ip) {
  if (!ip) return false;
  const now = Date.now();
  const entry = radioHits.get(ip) || { start: now, count: 0 };
  if (now - entry.start > 60_000) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  radioHits.set(ip, entry);
  if (radioHits.size > 4000) {
    for (const [key, value] of radioHits) {
      if (now - value.start > 120_000) radioHits.delete(key);
    }
  }
  return entry.count > 60;
}

/* HLS proxy traffic: one player polls playlist + segments (~20 req/min), so
 * this bucket is generous — it only stops runaway clients. */
const hlsHits = new Map();
function hlsRateLimited(ip) {
  if (!ip) return false;
  const now = Date.now();
  const entry = hlsHits.get(ip) || { start: now, count: 0 };
  if (now - entry.start > 60_000) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  hlsHits.set(ip, entry);
  if (hlsHits.size > 4000) {
    for (const [key, value] of hlsHits) {
      if (now - value.start > 120_000) hlsHits.delete(key);
    }
  }
  return entry.count > 300;
}
/* The /rss feed cache gets its own, more generous bucket: opening a topic
 * can miss on dozens of feeds at once, which must not starve podcast
 * search of its shared allowance. */
const rssHits = new Map();
function rssRateLimited(ip) {
  if (!ip) return false;
  const now = Date.now();
  const entry = rssHits.get(ip) || { start: now, count: 0 };
  if (now - entry.start > 60_000) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  rssHits.set(ip, entry);
  if (rssHits.size > 4000) {
    for (const [key, value] of rssHits) {
      if (now - value.start > 120_000) rssHits.delete(key);
    }
  }
  return entry.count > 240;
}
function searchRateLimited(ip) {
  if (!ip) return false;
  const now = Date.now();
  const entry = searchHits.get(ip) || { start: now, count: 0 };
  if (now - entry.start > 60_000) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  searchHits.set(ip, entry);
  if (searchHits.size > 4000) {
    for (const [key, value] of searchHits) {
      if (now - value.start > 120_000) searchHits.delete(key);
    }
  }
  return entry.count > 90;
}

function textRuns(node) {
  if (!node) return '';
  if (Array.isArray(node.runs)) return node.runs.map((run) => run.text || '').join('');
  return node.simpleText || '';
}

function walkCollect(root, key, out, limit = 40) {
  // Depth-first in document order so ranked search results stay ranked.
  function visit(node, depth) {
    if (out.length >= limit || depth > 60 || !node || typeof node !== 'object') return;
    if (Object.prototype.hasOwnProperty.call(node, key)) out.push(node[key]);
    for (const value of Object.values(node)) visit(value, depth + 1);
  }
  visit(root, 0);
}

/* Google News redirect resolution (ported from scripts/refresh.mjs):
 * scrape data-n-a-sg / data-n-a-ts off the article page, then ask the
 * DotsSplashUi batchexecute RPC (Fbv4je garturlreq) for the real URL. */
function googleArticleIdFromUrl(value) {
  try {
    const url = new URL(value);
    if (url.hostname !== 'news.google.com') return '';
    return url.pathname.match(/^\/(?:rss\/)?(?:articles|read)\/([^/]+)/)?.[1] || '';
  } catch {
    return '';
  }
}

function buildGoogleBatchBody(items) {
  const context = [
    ['X', 'X', ['X', 'X'], null, null, 1, 1, 'US:en', null, 1, null, null, null, null, null, 0, 1],
    'X', 'X', 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0,
  ];
  const envelopes = items.map((item, index) => {
    const inner = ['garturlreq', context, item.id, Number(item.timestamp), item.signature];
    return ['Fbv4je', JSON.stringify(inner), null, String(index)];
  });
  return `f.req=${encodeURIComponent(JSON.stringify([envelopes]))}`;
}

function parseGoogleBatch(text) {
  let body = String(text || '');
  if (body.includes('\n\n')) body = body.split('\n\n').slice(1).join('\n\n');
  body = body.trim().replace(/^\)\]\}'\s*/, '');
  let rows = null;
  try { rows = JSON.parse(body); } catch { return []; }
  const pairs = [];
  for (const row of rows || []) {
    if (!Array.isArray(row) || row[0] !== 'wrb.fr' || row[1] !== 'Fbv4je') continue;
    let payload = row[2];
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload); } catch { continue; }
    }
    if (!Array.isArray(payload) || payload[0] !== 'garturlres' || !payload[1]) continue;
    let requestId = null;
    for (const cell of row.slice(3).reverse()) {
      if (cell !== null && cell !== undefined) { requestId = String(cell); break; }
    }
    pairs.push({ requestId, url: payload[1] });
  }
  return pairs;
}

async function resolveGoogleNewsUrl(target) {
  const id = googleArticleIdFromUrl(target);
  if (!id) return '';
  try {
    const page = await fetchUpstreamText(
      `https://news.google.com/rss/articles/${id}?hl=en-US&gl=US&ceid=US:en`,
      { timeoutMs: 12000, headers: { Accept: '*/*' } },
    );
    if (!page.ok) return '';
    // The signature attributes sit near the end of the ~600 KB page — do
    // not truncate before they appear.
    const html = (await page.text()).slice(0, 2000000);
    const signature = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
    const timestamp = html.match(/data-n-a-ts="([^"]+)"/)?.[1];
    if (!signature || !timestamp) return '';
    const response = await fetchUpstreamText('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
      method: 'POST',
      timeoutMs: 15000,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Referer: 'https://news.google.com/',
      },
      body: buildGoogleBatchBody([{ id, signature, timestamp }]),
    });
    if (!response.ok) return '';
    const pairs = parseGoogleBatch(await response.text());
    const url = pairs[0]?.url || '';
    if (!url) return '';
    try {
      const parsed = new URL(url);
      if (parsed.hostname.endsWith('google.com')) return '';
      return parsed.toString();
    } catch {
      return '';
    }
  } catch {
    return '';
  }
}

/* Deepstash lessons catalogue sync: Deepstash publishes every book in its
 * public sitemap. We keep only metadata (title/author/link) in KV and add
 * new books incrementally (25 head fetches per run — new releases appear in
 * the app within one cron cycle of being published). Lesson text itself is
 * fetched live from Deepstash by the reader (public previews only). */
function unescapeHtmlText(value) {
  return String(value || '')
    .replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function extractBalancedJsonText(text, openIdx) {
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

function parseDeepstashBookObject(html) {
  try {
    let full = '';
    for (const match of String(html || '').matchAll(/self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g)) {
      try { full += JSON.parse(`"${match[1]}"`); } catch { /* garbled chunk */ }
    }
    const at = full.indexOf('"book":{');
    if (at < 0) return null;
    const rest = full.slice(at);
    const json = extractBalancedJsonText(rest, rest.indexOf('{'));
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

async function fetchDeepstashBookMeta(url) {
  const match = url.match(/\/book\/(\d+)\/(.+)$/);
  if (!match) return null;
  const [, id, slug] = match;
  let page = '';
  try {
    const response = await fetchUpstreamText(url, { timeoutMs: 15000, headers: { Accept: '*/*' } });
    if (response.ok) page = await response.text();
  } catch { /* fall back to the slug title */ }
  const book = parseDeepstashBookObject(page);
  let title = unescapeHtmlText(page.match(/<title>([^<]*)<\/title>/)?.[1] || '')
    .replace(/\s*Summary\s*\d{4}\s*\|\s*Deepstash\s*$/, '')
    .replace(/\s*\|\s*(Key Ideas|Deepstash).*$/, '').trim();
  if (!title) title = String(book?.title || '').trim();
  if (!title) {
    title = slug.replace(/-/g, ' ').split(' ')
      .map((w) => ('the a an of and with in on to'.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  }
  let author = String(book?.author || '').trim()
    || unescapeHtmlText(page.match(/"author":\[\{"@type":"Person","name":"([^"]+)"/)?.[1] || '');
  if (!author) {
    author = unescapeHtmlText(page.match(/<\/h1>(.{0,300}?)by(?:<!--\s*-->\s*)?<span[^>]*>([^<]+)<\/span>/)?.[2] || '').trim();
  }
  if (!author) {
    const desc = unescapeHtmlText(page.match(/<meta name="description" content="([^"]+)"/)?.[1] || '');
    author = desc.match(/\bby\s+([A-Z][A-Za-z .'-]+?)\s+in\s+\d/)?.[1]?.trim() || '';
  }
  const meta = { id, title, author, url };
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
    if (String(book.subtitle || '').trim()) meta.subtitle = String(book.subtitle).trim();
    {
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
    const publishedAt = String(book.published_at || book.created_at || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) meta.publishedAt = publishedAt;
  } else {
    const created = page.match(/"created_at":"(\d{4}-\d{2}-\d{2})/)?.[1] || '';
    if (created) meta.publishedAt = created;
  }
  return meta;
}

async function syncLessons(env) {
  try {
    const sitemapRes = await fetchUpstreamText('https://deepstash.com/sitemap-books.xml', { timeoutMs: 20000, headers: { Accept: '*/*' } });
    if (!sitemapRes.ok) return { ok: false, error: `sitemap-http-${sitemapRes.status}` };
    const xml = await sitemapRes.text();
    const urls = [...xml.matchAll(/<loc>(https:\/\/deepstash\.com\/book\/[^<]+)<\/loc>/g)].map((m) => m[1]);
    if (!urls.length) return { ok: false, error: 'sitemap-empty' };

    let catalogue = await env.NEWS.get(KV_KEYS.lessons, 'json');
    if (!Array.isArray(catalogue) || !catalogue.length) {
      catalogue = [];
      try {
        const seedRes = await fetch('https://hidzirtawin.github.io/newsreader/data/lessons.json', { headers: { 'User-Agent': USER_AGENT } });
        if (seedRes.ok) {
          const seed = await seedRes.json();
          if (Array.isArray(seed.lessons)) catalogue = seed.lessons;
        }
      } catch { /* start empty; incremental batches fill it */ }
    }

    const idOf = (value) => String(value || '').match(/\/book\/(\d+)\//)?.[1] || '';
    const known = new Set(catalogue.map((item) => String(item.id)));
    const fresh = urls.filter((url) => { const id = idOf(url); return id && !known.has(id); });
    const batch = fresh.slice(0, 25);
    for (const url of batch) {
      const item = await fetchDeepstashBookMeta(url);
      if (item) catalogue.push(item);
    }
    if (!fresh.length) {
      // Prune only books missing from the books sitemap AND untagged by any
      // collection — collection-only catalogue entries must survive.
      const live = new Set(urls.map(idOf).filter(Boolean));
      catalogue = catalogue.filter((item) => live.has(String(item.id))
        || (Array.isArray(item.collections) && item.collections.length));
    }

    await env.NEWS.put(KV_KEYS.lessons, JSON.stringify(catalogue));
    const meta = (await env.NEWS.get(KV_KEYS.meta, 'json')) || {};
    meta.lessonsUpdatedAt = new Date().toISOString();
    meta.lessonsCount = catalogue.length;
    await env.NEWS.put(KV_KEYS.meta, JSON.stringify(meta));
    return { ok: true, total: catalogue.length, added: batch.length, pending: fresh.length - batch.length };
  } catch (error) {
    return { ok: false, error: String(error?.message || error).slice(0, 120) };
  }
}

async function fetchUpstreamText(url, { timeoutMs = 10000, headers = {}, method = 'GET', body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method,
      headers: { 'User-Agent': USER_AGENT, ...headers },
      ...(body ? { body } : {}),
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function searchItunesPodcasts(q, country) {
  const response = await fetchUpstreamText(
    `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=podcast&limit=15&country=${country}`,
    { headers: { Accept: 'application/json' } },
  );
  if (!response.ok) throw new Error(`itunes-http-${response.status}`);
  const data = await response.json();
  return (data.results || []).filter((item) => item?.feedUrl).map((item) => ({
    source: 'itunes',
    kind: 'show',
    sourceId: String(item.collectionId || ''),
    name: item.collectionName || 'Podcast',
    publisher: item.artistName || 'Apple Podcasts',
    meta: item.artistName || '',
    genre: item.primaryGenreName || '',
    description: String(item.description || '').slice(0, 300),
    imageUrl: item.artworkUrl600 || item.artworkUrl160 || item.artworkUrl100 || '',
    externalUrl: item.collectionViewUrl || '',
    feedUrl: item.feedUrl,
  }));
}

function mapYouTubeChannels(renderers) {
  const seen = new Set();
  const results = [];
  for (const channel of renderers) {
    const channelId = channel.channelId || channel.navigationEndpoint?.browseEndpoint?.browseId || '';
    if (!channelId || seen.has(channelId)) continue;
    seen.add(channelId);
    const thumbs = channel.thumbnail?.thumbnails || [];
    const rawThumb = thumbs.length ? thumbs[thumbs.length - 1]?.url || '' : '';
    const imageUrl = rawThumb.startsWith('//') ? `https:${rawThumb}` : rawThumb;
    const meta = [channel.subscriberCountText?.simpleText || textRuns(channel.subscriberCountText), channel.videoCountText?.simpleText || textRuns(channel.videoCountText)]
      .filter(Boolean)
      .join(' · ');
    results.push({
      source: 'youtube',
      kind: 'channel',
      sourceId: channelId,
      name: channel.title?.simpleText || textRuns(channel.title) || 'YouTube channel',
      publisher: textRuns(channel.shortBylineText) || 'YouTube',
      meta,
      genre: '',
      description: textRuns(channel.descriptionSnippet).slice(0, 300),
      imageUrl,
      externalUrl: `https://www.youtube.com/channel/${channelId}`,
      feedUrl: '',
    });
    if (results.length >= 8) break;
  }
  return results;
}

let innertubeKeyCache = { key: '', at: 0 };
async function innertubeKey() {
  if (innertubeKeyCache.key && Date.now() - innertubeKeyCache.at < 3600000) {
    return innertubeKeyCache.key;
  }
  const response = await fetchUpstreamText('https://www.youtube.com/', {
    headers: { 'Accept-Language': 'en-US,en;q=0.9' },
  });
  if (!response.ok) throw new Error(`youtube-home-http-${response.status}`);
  const html = await response.text();
  const match = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  if (!match) throw new Error('youtube-no-key');
  innertubeKeyCache = { key: match[1], at: Date.now() };
  return match[1];
}

async function searchYouTubeChannelsInnertube(q) {
  const key = await innertubeKey();
  const response = await fetchUpstreamText(
    `https://www.youtube.com/youtubei/v1/search?key=${encodeURIComponent(key)}&prettyPrint=false`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://www.youtube.com',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20241127.01.00', hl: 'en', gl: 'US' } },
        query: q,
        params: 'EgIQAg%3D%3D',
      }),
    },
  );
  if (!response.ok) throw new Error(`youtube-api-http-${response.status}`);
  const data = await response.json();
  const renderers = [];
  walkCollect(data, 'channelRenderer', renderers, 40);
  return mapYouTubeChannels(renderers);
}

async function searchYouTubeChannels(q) {
  try {
    const viaApi = await searchYouTubeChannelsInnertube(q);
    if (viaApi.length) return viaApi;
  } catch { /* fall back to the results page below */ }
  const response = await fetchUpstreamText(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAg%3D%3D`,
    { headers: { 'Accept-Language': 'en-US,en;q=0.9' } },
  );
  if (!response.ok) throw new Error(`youtube-http-${response.status}`);
  const html = await response.text();
  const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!match) throw new Error('youtube-no-data');
  const data = JSON.parse(match[1]);
  const renderers = [];
  walkCollect(data, 'channelRenderer', renderers, 40);
  return mapYouTubeChannels(renderers);
}


async function searchYouTubeRecentVideos(channelId, limit = 30) {
  const key = await innertubeKey();
  const client = { clientName: 'WEB', clientVersion: '2.20241127.01.00', hl: 'en', gl: 'US' };
  async function browse(body) {
    const response = await fetchUpstreamText(
      `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(key)}&prettyPrint=false`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://www.youtube.com',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        body: JSON.stringify({ context: { client }, ...body }),
      },
    );
    if (!response.ok) throw new Error(`youtube-browse-http-${response.status}`);
    return response.json();
  }
  const videos = [];
  const seen = new Set();
  function collect(data) {
    const lockups = [];
    walkCollect(data, 'lockupViewModel', lockups, 120);
    for (const vm of lockups) {
      const videoId = vm.contentId || '';
      if (!videoId || seen.has(videoId)) continue;
      if (vm.contentType && vm.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') continue;
      seen.add(videoId);
      const metaModel = vm.metadata?.lockupMetadataViewModel;
      const rows = metaModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
      const parts = (rows[0]?.metadataParts || []).map((part) => part.text?.content || '').filter(Boolean);
      const sources = vm.contentImage?.thumbnailViewModel?.image?.sources || [];
      const rawThumb = sources.length ? sources[sources.length - 1]?.url || '' : '';
      let duration = '';
      for (const overlay of vm.contentImage?.thumbnailViewModel?.overlays || []) {
        const badge = overlay.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text || '';
        if (badge && /^\d/.test(badge) && !/now playing/i.test(badge)) { duration = badge; break; }
      }
      videos.push({
        videoId,
        title: metaModel?.title?.content || 'Video',
        description: '',
        published: '',
        publishedText: parts.find((part) => /ago|streamed|premiere/i.test(part)) || '',
        views: parts.find((part) => /views?$/i.test(part)) || '',
        length: duration,
        imageUrl: rawThumb.startsWith('//') ? `https:${rawThumb}` : rawThumb,
        externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      });
    }
    if (!lockups.length) {
      const renderers = [];
      walkCollect(data, 'videoRenderer', renderers, 60);
      for (const renderer of renderers) {
        const videoId = renderer.videoId || '';
        if (!videoId || seen.has(videoId)) continue;
        seen.add(videoId);
        const thumbs = renderer.thumbnail?.thumbnails || [];
        const rawThumb = thumbs.length ? thumbs[thumbs.length - 1]?.url || '' : '';
        videos.push({
          videoId,
          title: textRuns(renderer.title) || 'Video',
          description: '',
          published: '',
          publishedText: renderer.publishedTimeText?.simpleText || '',
          views: renderer.viewCountText?.simpleText || '',
          length: renderer.lengthText?.simpleText || '',
          imageUrl: rawThumb.startsWith('//') ? `https:${rawThumb}` : rawThumb,
          externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
        });
      }
    }
    const continuations = [];
    walkCollect(data, 'continuationItemRenderer', continuations, 1);
    return continuations[0]?.continuationEndpoint?.continuationCommand?.token || '';
  }
  let token = collect(await browse({ browseId: channelId, params: 'EgZ2aWRlb3PyBgQKAjoA' }));
  let pages = 0;
  while (videos.length < limit && token && pages < 3) {
    token = collect(await browse({ continuation: token }));
    pages += 1;
  }
  return videos.slice(0, limit);
}

async function fetchYouTubeRssVideos(feedUrl, limit = 30) {
  const response = await fetchWithTimeout(feedUrl, { timeoutMs: 12000 });
  if (!response.ok) return [];
  const text = (await response.text()).slice(0, 2000000);
  const videos = [];
  for (const match of text.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    const entry = match[1];
    const videoId = tagValue(entry, 'yt:videoId')
      || (entry.match(/[?&]v=([\w-]{6,})/) || [])[1]
      || '';
    if (!videoId) continue;
    videos.push({
      videoId,
      title: tagValue(entry, 'title') || 'Video',
      description: tagValue(entry, 'media:description'),
      published: tagValue(entry, 'published'),
      publishedText: '',
      views: tagAttr(entry, 'media:statistics', 'views'),
      length: '',
      imageUrl: tagAttr(entry, 'media:thumbnail', 'url'),
      externalUrl: (entry.match(/<link[^>]*href="([^"]+)"/) || [])[1] || `https://www.youtube.com/watch?v=${videoId}`,
    });
    if (videos.length >= limit) break;
  }
  return videos;
}

let youtubeMusicKeyCache = { key: '', at: 0 };
async function youtubeMusicKey() {
  if (youtubeMusicKeyCache.key && Date.now() - youtubeMusicKeyCache.at < 3600000) {
    return youtubeMusicKeyCache.key;
  }
  const response = await fetchUpstreamText('https://music.youtube.com/', {
    headers: { 'Accept-Language': 'en-US,en;q=0.9' },
  });
  if (!response.ok) throw new Error(`ytmusic-home-http-${response.status}`);
  const html = await response.text();
  const match = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  if (!match) throw new Error('ytmusic-no-key');
  youtubeMusicKeyCache = { key: match[1], at: Date.now() };
  return match[1];
}

async function searchYouTubeMusic(q) {
  const key = await youtubeMusicKey();
  async function query(params) {
    const response = await fetchUpstreamText(
      `https://music.youtube.com/youtubei/v1/search?key=${encodeURIComponent(key)}&prettyPrint=false`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://music.youtube.com',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241127.01.00', hl: 'en', gl: 'US' } },
          query: q,
          params,
        }),
      },
    );
    if (!response.ok) throw new Error(`ytmusic-http-${response.status}`);
    return response.json();
  }
  const pickThumb = (item) => {
    const thumbs = item?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails
      || item?.thumbnail?.thumbnails
      || [];
    const url = thumbs.length ? thumbs[thumbs.length - 1]?.url || '' : '';
    return url.startsWith('//') ? `https:${url}` : url;
  };
  const colText = (item, index) => textRuns(item?.flexColumns?.[index]?.musicResponsiveListItemFlexColumnRenderer?.text);
  // The podcasts/profiles filter returns podcast channels (UC… / MPRE…).
  const profileData = await query('EgWKAQJYAWoKEAkQChAFEAMQBA%3D%3D');
  const profileItems = [];
  walkCollect(profileData, 'musicResponsiveListItemRenderer', profileItems, 40);
  const seen = new Set();
  const results = [];
  for (const item of profileItems) {
    const browseId = item?.navigationEndpoint?.browseEndpoint?.browseId || '';
    if (!browseId || seen.has(browseId)) continue;
    if (!/^(UC[\w-]{20,}|MPRE[\w-]+)$/.test(browseId)) continue;
    const name = colText(item, 0);
    if (!name) continue;
    seen.add(browseId);
    results.push({
      source: 'ytmusic',
      kind: browseId.startsWith('MPRE') ? 'podcast' : 'channel',
      sourceId: browseId,
      name,
      publisher: 'YouTube Music',
      meta: colText(item, 1),
      genre: '',
      description: '',
      imageUrl: pickThumb(item),
      externalUrl: browseId.startsWith('MPRE')
        ? `https://music.youtube.com/browse/${browseId}`
        : `https://music.youtube.com/channel/${browseId}`,
      feedUrl: '',
    });
    if (results.length >= 8) break;
  }
  if (results.length) return results;
  // Fallback: podcast playlists surfaced by the playlists filter.
  const playlistData = await query('EgWKAQIoAWoKEAkQChAFEAMQBA%3D%3D');
  const playlistItems = [];
  walkCollect(playlistData, 'musicResponsiveListItemRenderer', playlistItems, 40);
  for (const item of playlistItems) {
    const browseId = item?.navigationEndpoint?.browseEndpoint?.browseId || '';
    const playlistId = item?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchPlaylistEndpoint?.playlistId
      || (browseId.startsWith('VL') ? browseId.slice(2) : '');
    if (!playlistId || seen.has(playlistId)) continue;
    const name = colText(item, 0);
    if (!name) continue;
    seen.add(playlistId);
    results.push({
      source: 'ytmusic',
      kind: 'playlist',
      sourceId: playlistId,
      name,
      publisher: 'YouTube Music',
      meta: colText(item, 1),
      genre: '',
      description: '',
      imageUrl: pickThumb(item),
      externalUrl: `https://music.youtube.com/playlist?list=${playlistId}`,
      feedUrl: '',
    });
    if (results.length >= 5) break;
  }
  return results;
}

async function searchSpotifyShows(q, country) {
  const tokenResponse = await fetchUpstreamText(
    'https://open.spotify.com/get_access_token?reason=transport&productType=web_player',
    { headers: { Accept: 'application/json', Referer: 'https://open.spotify.com/', 'Accept-Language': 'en-US,en;q=0.9' } },
  );
  if (!tokenResponse.ok) throw new Error('spotify-token-unavailable');
  const tokenData = await tokenResponse.json();
  const token = tokenData?.accessToken || '';
  if (!token) throw new Error('spotify-token-unavailable');
  const response = await fetchUpstreamText(
    `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=show&limit=10${country ? `&market=${country}` : ''}`,
    { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } },
  );
  if (!response.ok) throw new Error(`spotify-http-${response.status}`);
  const data = await response.json();
  return (data?.shows?.items || []).filter((show) => show?.id).map((show) => ({
    source: 'spotify',
    kind: 'show',
    sourceId: show.id,
    name: show.name || 'Spotify podcast',
    publisher: show.publisher || 'Spotify',
    meta: show.publisher || '',
    genre: '',
    description: String(show.description || '').slice(0, 300),
    imageUrl: show.images?.[1]?.url || show.images?.[0]?.url || '',
    externalUrl: show.external_urls?.spotify || `https://open.spotify.com/show/${show.id}`,
    feedUrl: '',
  }));
}

async function searchDeezerPodcasts(q) {
  const response = await fetchUpstreamText(
    `https://api.deezer.com/search/podcast?q=${encodeURIComponent(q)}&limit=12`,
    { headers: { Accept: 'application/json' } },
  );
  if (!response.ok) throw new Error(`deezer-http-${response.status}`);
  const data = await response.json();
  if (data?.error) throw new Error('deezer-search-unavailable');
  return (data.data || []).filter((show) => show?.id).map((show) => ({
    source: 'deezer',
    kind: show.rss ? 'rss' : 'show',
    sourceId: String(show.id),
    name: show.title || 'Deezer podcast',
    publisher: 'Deezer',
    meta: '',
    genre: '',
    description: String(show.description || '').slice(0, 300),
    imageUrl: show.picture_big || show.picture_medium || show.picture || '',
    externalUrl: show.link || `https://www.deezer.com/show/${show.id}`,
    feedUrl: show.rss || '',
  }));
}

function metaContent(html, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${escaped}["'][^>]*content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*?(?:property|name|itemprop)=["']${escaped}["']`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return decodeEntities(match[1]).trim();
  }
  return '';
}

async function resolvePodcastUrl(target) {
  let parsed = null;
  try { parsed = new URL(target); } catch { /* invalid target */ }
  if (!parsed || !/^https?:$/.test(parsed.protocol)) throw new Error('invalid-url');
  if (isPrivateHost(parsed.hostname)) throw new Error('blocked-host');
  const response = await fetchUpstreamText(parsed.toString(), {
    timeoutMs: 15000,
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!response.ok) throw new Error(`resolve-http-${response.status}`);
  const finalUrl = response.url || parsed.toString();
  const text = (await response.text()).slice(0, 1500000);
  const base = {
    url: finalUrl,
    title: metaContent(text, 'og:title'),
    imageUrl: metaContent(text, 'og:image') || metaContent(text, 'twitter:image'),
    description: metaContent(text, 'og:description') || metaContent(text, 'description'),
  };
  const type = String(response.headers.get('content-type') || '').toLowerCase();
  const trimmed = text.trim();
  const looksFeed = /^<\?xml/i.test(trimmed)
    || /^<(rss|feed)[\s>]/i.test(trimmed)
    || ((type.includes('rss') || type.includes('atom') || type === 'text/xml' || type === 'application/xml')
      && /<channel\b/i.test(text) && /<item\b/i.test(text));
  if (looksFeed) {
    const channel = text.match(/<channel\b[\s\S]*?<\/channel>/i)?.[0] || text;
    const feedTitle = tagValue(channel, 'title') || tagValue(channel, 'feed > title');
    if (feedTitle || /<item\b/i.test(channel)) {
      return {
        kind: 'rss',
        ...base,
        title: feedTitle || base.title,
        description: tagValue(channel, 'description') || tagValue(channel, 'subtitle') || base.description,
        imageUrl: tagAttr(channel, 'itunes:image', 'href') || base.imageUrl,
        feedUrl: finalUrl,
      };
    }
  }
  // Platform pages first: a YouTube channel page also advertises an RSS
  // feed, but the embedded channel player is the playable result.
  const isYouTubeHost = /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i.test(new URL(finalUrl).hostname);
  const spotifyShow = text.match(/spotify:show:([A-Za-z0-9]{22})/)
    || text.match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?show\/([A-Za-z0-9]{22})/)
    || finalUrl.match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?show\/([A-Za-z0-9]{22})/);
  if (spotifyShow) return { kind: 'spotify-show', sourceId: spotifyShow[1], ...base };
  const spotifyEpisode = text.match(/spotify:episode:([A-Za-z0-9]{22})/)
    || text.match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?episode\/([A-Za-z0-9]{22})/);
  if (spotifyEpisode) return { kind: 'spotify-episode', sourceId: spotifyEpisode[1], ...base };
  if (isYouTubeHost) {
    const youtubeChannel = finalUrl.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{20,})/)
      || text.match(/"channelId":"(UC[A-Za-z0-9_-]{20,})"/)
      || text.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{20,})/);
    if (youtubeChannel?.[1]) return { kind: 'youtube-channel', sourceId: youtubeChannel[1], ...base };
    const listId = finalUrl.match(/[?&]list=([A-Za-z0-9_-]{10,})/);
    if (listId) return { kind: 'youtube-playlist', sourceId: listId[1], ...base };
    const videoId = finalUrl.match(/youtu\.be\/([\w-]{6,})/) || finalUrl.match(/[?&]v=([\w-]{6,})/);
    if (videoId) return { kind: 'youtube-video', sourceId: videoId[1], ...base };
  }
  const deezerShow = finalUrl.match(/deezer\.com\/(?:[a-z]{2}\/)?show\/(\d+)/)
    || text.match(/deezer\.com\/(?:[a-z]{2}\/)?show\/(\d+)/);
  if (deezerShow) return { kind: 'deezer-show', sourceId: deezerShow[1], ...base };
  const appleId = finalUrl.match(/podcasts\.apple\.com\/[^\s"'<>]*?id(\d{5,})/)
    || text.match(/podcasts\.apple\.com\/[^\s"'<>]*?id(\d{5,})/);
  if (appleId) return { kind: 'apple', sourceId: appleId[1], ...base };
  const rssCandidates = [...text.matchAll(/<link\b[^>]*type=["']application\/(?:rss\+xml|atom\+xml)["'][^>]*href=["']([^"']+)["']/gi)]
    .concat([...text.matchAll(/<link\b[^>]*href=["']([^"']+)["'][^>]*type=["']application\/(?:rss\+xml|atom\+xml)["']/gi)])
    .map((match) => match[1])
    .filter((href) => href && !/opensearch/i.test(href));
  const rssMatch = rssCandidates.length ? [null, rssCandidates[0]] : null;
  if (rssMatch) {
    try {
      return { kind: 'rss', ...base, feedUrl: new URL(decodeEntities(rssMatch[1]), finalUrl).toString() };
    } catch { /* fall through to the generic feed scan */ }
  }
  const feedHref = [...text.matchAll(/href=["'](https?:\/\/[^"']+\.(?:rss|xml)(?:\?[^"']*)?)["']/gi)]
    .map((match) => match[1])
    .find((href) => href && !/opensearch/i.test(href));
  if (feedHref) return { kind: 'rss', ...base, feedUrl: decodeEntities(feedHref) };
  return { kind: 'webpage', ...base, title: base.title || tagValue(text, 'title') };
}

function looseTitleKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !['the', 'podcast', 'show', 'podcasts'].includes(word))
    .join('');
}

async function spotifyShowTitleFromEmbed(showId) {
  try {
    const response = await fetchUpstreamText(`https://open.spotify.com/embed/show/${showId}`, {
      timeoutMs: 10000,
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (!response.ok) return '';
    const html = (await response.text()).slice(0, 400000);
    const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!match) return '';
    const data = JSON.parse(match[1]);
    // The embed entity is the featured episode; its subtitle is the show name.
    return String(data?.props?.pageProps?.state?.data?.entity?.subtitle || '').trim();
  } catch {
    return '';
  }
}

async function searchSpotifyRssEpisodes(showId, titleHint) {
  // The Worker resolves the canonical show name from Spotify's embed page
  // (the featured episode's subtitle). Feed discovery then happens in the
  // browser, which can reach the iTunes Search API directly — Worker
  // egress to iTunes is blocked, while the RSS fetch itself works here.
  const canonicalTitle = await spotifyShowTitleFromEmbed(showId) || String(titleHint || '').trim();
  return { episodes: [], matched: false, title: canonicalTitle };
}

export default {
  async scheduled(event, env, ctx) {
    if (String(event.cron || '') === PODCAST_CRON) {
      ctx.waitUntil(runPodcastCrawl(env));
      return;
    }
    ctx.waitUntil((async () => {
      try { await runCrawl(env, { includePodcasts: false }); } catch { /* crawl errors are reported via source health */ }
      try { await syncLessons(env); } catch { /* lessons sync retries next tick */ }
    })());
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    if (url.pathname === '/source-health') {
      const meta = (await env.NEWS.get(KV_KEYS.meta, 'json')) || {};
      let names = new Map();
      try {
        const plan = await loadPlan(env);
        names = new Map((plan?.feeds || []).map((feed) => [feed.id, feed.name]));
      } catch { /* names are optional */ }
      const entries = Object.entries(meta.feedStatus || {}).map(([id, entry]) => ({
        id,
        name: names.get(id) || id,
        ok: Boolean(entry?.ok),
        count: Number(entry?.count) || 0,
        at: entry?.at || '',
      }));
      const failed = entries.filter((entry) => !entry.ok).slice(0, 80);
      return json({
        updatedAt: meta.updatedAt || null,
        total: entries.length,
        ok: entries.length - failed.length,
        failed,
      }, { cache: 'public, max-age=60' });
    }

    if (url.pathname === '/health') {
      const meta = (await env.NEWS.get(KV_KEYS.meta, 'json')) || null;
      return json({ ok: true, meta });
    }

    if (url.pathname === '/sync') {
      const code = String(url.searchParams.get('code') || '').trim();
      if (!/^[a-zA-Z0-9_-]{6,32}$/.test(code)) {
        return json({ ok: false, error: 'invalid-code' }, { status: 400 });
      }
      if (request.method === 'POST') {
        let body = null;
        try { body = await request.json(); } catch { /* invalid body */ }
        const payload = body?.payload;
        if (!payload || typeof payload !== 'object') {
          return json({ ok: false, error: 'invalid-payload' }, { status: 400 });
        }
        const serialized = JSON.stringify(payload);
        if (serialized.length > 120_000) {
          return json({ ok: false, error: 'payload-too-large' }, { status: 413 });
        }
        const updatedAt = new Date().toISOString();
        await env.NEWS.put(`sync:${code}`, JSON.stringify({ payload, updatedAt }), {
          expirationTtl: 90 * 24 * 60 * 60,
        });
        return json({ ok: true, updatedAt });
      }
      if (request.method === 'GET') {
        const saved = await env.NEWS.get(`sync:${code}`, 'json');
        if (!saved) return json({ ok: false, error: 'not-found' }, { status: 404 });
        return json({ ok: true, payload: saved.payload, updatedAt: saved.updatedAt });
      }
      return json({ ok: false, error: 'method-not-allowed' }, { status: 405 });
    }

    if (url.pathname === '/tts') {
      const origin = request.headers.get('Origin') || '';
      const referer = request.headers.get('Referer') || '';
      const source = origin || referer;
      const allowedSource = /^https:\/\/hidzirtawin\.github\.io(?:\/|$)/i.test(source)
        || /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(source);
      if (source && !allowedSource) {
        return json({ ok: false, error: 'forbidden-origin' }, { status: 403 });
      }
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (ttsRateLimited(ip)) {
        return json({ ok: false, error: 'rate-limited' }, { status: 429, cache: 'no-store' });
      }
      const text = String(url.searchParams.get('text') || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
      if (!text) return json({ ok: false, error: 'missing-text' }, { status: 400 });
      if (!env.TTS_KEY) return json({ ok: false, error: 'tts-not-configured' }, { status: 503 });
      const voice = /^(en_US-(?:amy-low|hfc_female-medium|libritts_r-medium|libritts-high)|id_ID-news_tts-medium|en_US-kokoro-(?:heart|michael)|en_GB-kokoro-(?:emma|george)|en_US-supertonic-(?:f1|f2|m1|m2)|id_ID-supertonic-f1|zh_CN-huayan-(?:x_low|medium))$/.test(url.searchParams.get('voice') || '')
        ? url.searchParams.get('voice')
        : 'en_US-amy-low';
      const rate = Math.max(0.5, Math.min(4, Number(url.searchParams.get('rate')) || 1));
      const rawSpeaker = url.searchParams.get('speaker');
      const requestedSpeaker = rawSpeaker === null ? NaN : Number(rawSpeaker);
      const speaker = Number.isInteger(requestedSpeaker) && requestedSpeaker >= 0 && requestedSpeaker < 1000
        ? `&speaker=${requestedSpeaker}`
        : '';
      const upstream = `http://62-238-108-191.nip.io:8081/tts?text=${encodeURIComponent(text)}&voice=${encodeURIComponent(voice)}&rate=${rate}${speaker}`;
      const headers = { 'X-TTS-KEY': env.TTS_KEY };
      const range = request.headers.get('Range');
      if (range) headers.Range = range;
      try {
        const response = await fetch(upstream, { headers, cf: { cacheEverything: false } });
        if (!response.ok && response.status !== 206) {
          return json({ ok: false, error: `tts-http-${response.status}` }, { status: 502 });
        }
        return new Response(response.body, {
          status: response.status,
          headers: {
            ...CORS,
            'Content-Type': 'audio/mpeg',
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=86400',
            ...(response.headers.get('Content-Range') ? { 'Content-Range': response.headers.get('Content-Range') } : {}),
            ...(response.headers.get('Content-Length') ? { 'Content-Length': response.headers.get('Content-Length') } : {}),
          },
        });
      } catch {
        return json({ ok: false, error: 'tts-unreachable' }, { status: 502 });
      }
    }

    if (url.pathname === '/article') {
      let target = url.searchParams.get('url') || '';
      let parsed = null;
      try { parsed = new URL(target); } catch { /* invalid target */ }
      if (!parsed || !/^https?:$/.test(parsed.protocol)) {
        return json({ ok: false, error: 'invalid-url' }, { status: 400 });
      }
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')
        || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)
        || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
        return json({ ok: false, error: 'blocked-host' }, { status: 403 });
      }
      // Google News redirect links (news.google.com/rss/articles/…) cannot be
      // fetched directly — they 403 bots. Resolve the real publisher URL
      // on-the-fly (same protocol as scripts/refresh.mjs) whenever the
      // client's publisher-URL cache missed, then fetch that instead.
      if (host === 'news.google.com' || host.endsWith('.google.com')) {
        const resolved = await resolveGoogleNewsUrl(target);
        if (resolved) {
          let resolvedParsed = null;
          try { resolvedParsed = new URL(resolved); } catch { /* keep original */ }
          if (resolvedParsed && /^https?:$/.test(resolvedParsed.protocol)
            && !isPrivateHost(resolvedParsed.hostname.toLowerCase())) {
            target = resolved;
            parsed = resolvedParsed;
          }
        }
      }
      try {
        const response = await fetchWithTimeout(target, {
          timeoutMs: 15000,
          headers: {
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            Referer: 'https://www.google.com/',
          },
        });
        if (!response.ok) return json({ ok: false, error: `article-http-${response.status}` }, { status: 502 });
        const html = (await response.text()).slice(0, 3000000);
        return new Response(html, {
          headers: {
            ...CORS,
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
          },
        });
      } catch {
        return json({ ok: false, error: 'article-fetch-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/audio') {
      const target = url.searchParams.get('url') || '';
      let parsed = null;
      try { parsed = new URL(target); } catch { /* invalid target */ }
      if (!parsed || !/^https?:$/.test(parsed.protocol)) {
        return json({ ok: false, error: 'invalid-url' }, { status: 400 });
      }
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')
        || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)
        || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
        return json({ ok: false, error: 'blocked-host' }, { status: 403 });
      }
      const range = request.headers.get('Range');
      try {
        const response = await fetch(parsed.toString(), {
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'audio/*,*/*;q=0.8',
            ...(range ? { Range: range } : {}),
          },
          redirect: 'follow',
        });
        if (!response.ok && response.status !== 206) {
          return json({ ok: false, error: `audio-http-${response.status}` }, { status: 502 });
        }
        const type = String(response.headers.get('content-type') || '').toLowerCase();
        if (type.includes('text/html')) {
          return json({ ok: false, error: 'not-audio' }, { status: 502 });
        }
        const headers = new Headers({
          ...CORS,
          'Content-Type': type || 'audio/mpeg',
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=86400',
        });
        const length = response.headers.get('content-length');
        if (length) headers.set('Content-Length', length);
        const contentRange = response.headers.get('content-range');
        if (contentRange) headers.set('Content-Range', contentRange);
        return new Response(response.body, {
          status: response.status === 206 ? 206 : 200,
          headers,
        });
      } catch {
        return json({ ok: false, error: 'audio-fetch-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/radio-meta') {
      /* Now-playing sampler: the <audio> element cannot expose ICY stream
       * metadata, so the app asks the worker to open the stream with
       * Icy-MetaData: 1, read up to the first metadata block, and report
       * the TrackTitle — then hang up instead of streaming the audio.
       * BBC HLS streams have no ICY blocks; for those the worker reads the
       * BBC Sounds RMS segments API instead (see sampleBbcTrack). */
      const target = url.searchParams.get('url') || '';
      let parsed = null;
      try { parsed = new URL(target); } catch { /* invalid target */ }
      if (!parsed || !/^https?:$/.test(parsed.protocol)) {
        return json({ ok: false, error: 'invalid-url' }, { status: 400 });
      }
      if (isPrivateHost(parsed.hostname.toLowerCase())) {
        return json({ ok: false, error: 'blocked-host' }, { status: 403 });
      }
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (radioRateLimited(ip)) return json({ ok: false, error: 'rate-limited' }, { status: 429 });
      const cacheKey = new Request(`${url.origin}/radio-meta?u=${encodeURIComponent(parsed.toString())}`);
      let hit = null;
      try { hit = await caches.default.match(cacheKey); } catch { /* cache unavailable */ }
      if (hit) {
        const fetchedAt = Number(hit.headers.get('x-fetched-at') || 0);
        if (fetchedAt && Date.now() - fetchedAt < RADIO_META_TTL_MS) {
          const body = await hit.text();
          return new Response(body, {
            headers: {
              ...CORS,
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'public, max-age=15',
              'X-Cache': 'HIT',
              'X-Fetched-At': String(fetchedAt),
            },
          });
        }
      }
      try {
        const track = isBbcStreamUrl(parsed)
          ? await sampleBbcTrack(parsed)
          : await sampleIcyTrack(parsed.toString());
        const fetchedAt = Date.now();
        const body = JSON.stringify(track);
        if (track.ok) {
          try {
            await caches.default.put(cacheKey, new Response(body, {
              headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Fetched-At': String(fetchedAt) },
            }));
          } catch { /* cache unavailable — still serve the sample */ }
        }
        return new Response(body, {
          headers: {
            ...CORS,
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=15',
            'X-Cache': 'MISS',
            'X-Fetched-At': String(fetchedAt),
          },
        });
      } catch {
        return json({ ok: false, error: 'radio-meta-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/rss') {
      // Cached RSS/Atom proxy: every feed response is stored in the Cache API
      // for fifteen minutes with CORS headers, so repeated opens of the same
      // show or topic are served from the edge without touching upstream.
      const target = url.searchParams.get('url') || '';
      let parsed = null;
      try { parsed = new URL(target); } catch { /* invalid target */ }
      if (!parsed || !/^https?:$/.test(parsed.protocol)) {
        return json({ ok: false, error: 'invalid-url' }, { status: 400 });
      }
      if (isPrivateHost(parsed.hostname.toLowerCase())) {
        return json({ ok: false, error: 'blocked-host' }, { status: 403 });
      }
      const cacheKey = new Request(`${url.origin}/rss?u=${encodeURIComponent(parsed.toString())}`);
      let hit = null;
      try { hit = await caches.default.match(cacheKey); } catch { /* cache unavailable */ }
      if (hit) {
        const fetchedAt = Number(hit.headers.get('x-fetched-at') || 0);
        if (fetchedAt && Date.now() - fetchedAt < RSS_CACHE_TTL_MS) {
          const body = await hit.text();
          return new Response(body, {
            headers: {
              ...CORS,
              'Content-Type': 'text/xml; charset=utf-8',
              'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
              'X-Cache': 'HIT',
              'X-Fetched-At': String(fetchedAt),
            },
          });
        }
      }
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (rssRateLimited(ip)) return json({ ok: false, error: 'rate-limited' }, { status: 429, cache: 'no-store' });
      try {
        const response = await fetchWithTimeout(parsed.toString(), { timeoutMs: 12000 });
        if (!response.ok) return json({ ok: false, error: `rss-http-${response.status}` }, { status: 502 });
        const text = (await response.text()).slice(0, 5000000);
        // Never cache an HTML error page or captcha as if it were a feed.
        if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(text.slice(0, 5000))) {
          return json({ ok: false, error: 'not-a-feed' }, { status: 502 });
        }
        const fetchedAt = Date.now();
        try {
          await caches.default.put(cacheKey, new Response(text, {
            headers: { 'Content-Type': 'text/xml; charset=utf-8', 'X-Fetched-At': String(fetchedAt) },
          }));
        } catch { /* cache unavailable — still serve the feed */ }
        return new Response(text, {
          headers: {
            ...CORS,
            'Content-Type': 'text/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=300, stale-while-revalidate=1800',
            'X-Cache': 'MISS',
            'X-Fetched-At': String(fetchedAt),
          },
        });
      } catch {
        return json({ ok: false, error: 'rss-fetch-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/feed') {
      const target = url.searchParams.get('url') || '';
      let host = '';
      try { host = new URL(target).hostname.replace(/^www\./i, '').toLowerCase(); } catch { /* invalid target */ }
      if (!['hmetro.com.my', 'bharian.com.my'].includes(host)) {
        return json({ ok: false, error: 'forbidden' }, { status: 403 });
      }
      try {
        const response = await fetch(target, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/xml, text/xml, */*' },
          redirect: 'follow',
        });
        if (!response.ok) return json({ ok: false, error: `feed-http-${response.status}` }, { status: 502 });
        const text = (await response.text()).slice(0, 5000000);
        return new Response(text, {
          headers: {
            ...CORS,
            'Content-Type': 'text/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
          },
        });
      } catch {
        return json({ ok: false, error: 'feed-fetch-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/podcast-search') {
      const q = String(url.searchParams.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      if (q.length < 2) return json({ ok: false, error: 'missing-query' }, { status: 400 });
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (searchRateLimited(ip)) return json({ ok: false, error: 'rate-limited' }, { status: 429, cache: 'no-store' });
      const allowed = ['itunes', 'youtube', 'ytmusic', 'spotify', 'deezer'];
      const requested = String(url.searchParams.get('sources') || allowed.join(','))
        .split(',')
        .map((value) => value.trim().toLowerCase())
        .filter((value) => allowed.includes(value));
      const sources = requested.length ? requested : allowed;
      const countryParam = String(url.searchParams.get('country') || 'US').toUpperCase();
      const country = /^[A-Z]{2}$/.test(countryParam) ? countryParam : 'US';
      const jobs = [];
      if (sources.includes('itunes')) jobs.push({ source: 'itunes', run: () => searchItunesPodcasts(q, country) });
      if (sources.includes('youtube')) jobs.push({ source: 'youtube', run: () => searchYouTubeChannels(q) });
      if (sources.includes('ytmusic')) jobs.push({ source: 'ytmusic', run: () => searchYouTubeMusic(q) });
      if (sources.includes('spotify')) jobs.push({ source: 'spotify', run: () => searchSpotifyShows(q, country) });
      if (sources.includes('deezer')) jobs.push({ source: 'deezer', run: () => searchDeezerPodcasts(q) });
      try {
        const settled = await Promise.allSettled(jobs.map((job) => job.run()));
        const results = [];
        const errors = {};
        settled.forEach((outcome, index) => {
          const source = jobs[index].source;
          if (outcome.status === 'fulfilled' && Array.isArray(outcome.value)) {
            results.push(...outcome.value);
          } else {
            errors[source] = source === 'spotify'
              ? 'Spotify search is unavailable right now — paste a Spotify show link below to add it.'
              : `${source}-unavailable`;
          }
        });
        return json({ ok: true, q, results: results.slice(0, 40), errors }, { cache: 'public, max-age=120, stale-while-revalidate=600' });
      } catch {
        return json({ ok: false, error: 'podcast-search-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/art-image') {
      /* Public-domain museum images (Art Institute of Chicago IIIF) are
       * hotlink-protected: they only serve when the Referer matches the
       * museum. This route fetches them with that header and streams them
       * back with CORS, cached at the edge. Only the museum's own hosts are
       * allowed, so it can never be used as an open proxy. */
      const target = url.searchParams.get('url') || '';
      let parsed = null;
      try { parsed = new URL(target); } catch { /* invalid target */ }
      const allowed = ['www.artic.edu', 'artic.edu', 'api.artic.edu'];
      if (!parsed || !allowed.includes(parsed.hostname.toLowerCase())) {
        return json({ ok: false, error: 'blocked-host' }, { status: 403 });
      }
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (radioRateLimited(ip)) return json({ ok: false, error: 'rate-limited' }, { status: 429, cache: 'no-store' });
      const cacheKey = new Request(`${url.origin}/art-image?u=${encodeURIComponent(parsed.toString())}`);
      try {
        const hit = await caches.default.match(cacheKey);
        if (hit) return hit;
      } catch { /* cache unavailable */ }
      try {
        const response = await fetch(parsed.toString(), {
          headers: {
            'User-Agent': USER_AGENT,
            Referer: 'https://www.artic.edu/',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          },
          redirect: 'follow',
        });
        if (!response.ok || !response.body) {
          return json({ ok: false, error: `art-image-http-${response.status}` }, { status: 502 });
        }
        const type = String(response.headers.get('content-type') || 'image/jpeg');
        if (!type.startsWith('image/')) {
          return json({ ok: false, error: 'not-an-image' }, { status: 502 });
        }
        const out = new Response(response.body, {
          headers: {
            ...CORS,
            'Content-Type': type,
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        });
        try { await caches.default.put(cacheKey, out.clone()); } catch { /* cache put is best effort */ }
        return out;
      } catch {
        return json({ ok: false, error: 'art-image-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/podcast-charts') {
      /* Live chart pull (no API key): Deezer's Top Podcasts chart. This is
       * the "what's #1 right now" source behind the Listen trending row. */
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (searchRateLimited(ip)) return json({ ok: false, error: 'rate-limited' }, { status: 429, cache: 'no-store' });
      try {
        const response = await fetchUpstreamText('https://api.deezer.com/chart/0/podcasts?limit=25', { headers: { Accept: 'application/json' } });
        if (!response.ok) return json({ ok: false, error: 'deezer-chart-unavailable' }, { status: 502 });
        const data = await response.json();
        if (data?.error) return json({ ok: false, error: 'deezer-chart-unavailable' }, { status: 502 });
        const results = (data.data || []).filter((show) => show?.id).map((show, index) => ({
          source: 'deezer',
          kind: show.rss ? 'rss' : 'show',
          sourceId: String(show.id),
          rank: index + 1,
          name: show.title || 'Deezer podcast',
          publisher: 'Deezer',
          meta: '',
          genre: '',
          description: String(show.description || '').slice(0, 300),
          imageUrl: show.picture_big || show.picture_medium || show.picture || '',
          externalUrl: show.link || `https://www.deezer.com/show/${show.id}`,
          feedUrl: show.rss || '',
        }));
        return json({ ok: true, results }, { cache: 'public, max-age=1800, stale-while-revalidate=7200' });
      } catch {
        return json({ ok: false, error: 'podcast-charts-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/hls' || url.pathname === '/hls-seg') {
      /* HLS proxy for CORS-blocked streams (e.g. qtfm.cn sends no
       * Access-Control-Allow-Origin, so hls.js cannot fetch it in Chrome).
       * /hls rewrites playlist URLs back through /hls-seg; segments stream
       * straight through. Native-Safari playback never needs this. */
      const target = url.searchParams.get('url') || '';
      let parsed = null;
      try { parsed = new URL(target); } catch { /* invalid target */ }
      if (!parsed || !/^https?:$/.test(parsed.protocol)) {
        return json({ ok: false, error: 'invalid-url' }, { status: 400 });
      }
      if (isPrivateHost(parsed.hostname.toLowerCase())) {
        return json({ ok: false, error: 'blocked-host' }, { status: 403 });
      }
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (hlsRateLimited(ip)) return json({ ok: false, error: 'rate-limited' }, { status: 429, cache: 'no-store' });
      try {
        if (url.pathname === '/hls-seg') {
          const segment = await fetch(target, {
            headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
            redirect: 'follow',
          });
          if (!segment.ok || !segment.body) return json({ ok: false, error: `hls-seg-http-${segment.status}` }, { status: 502 });
          return new Response(segment.body, {
            headers: {
              ...CORS,
              'Content-Type': segment.headers.get('content-type') || 'video/MP2T',
              'Cache-Control': 'public, max-age=120',
            },
          });
        }
        const playlist = await fetchUpstreamText(target, { timeoutMs: 12000, headers: { Accept: '*/*' } });
        if (!playlist.ok) return json({ ok: false, error: `hls-http-${playlist.status}` }, { status: 502 });
        const base = playlist.url || target;
        const text = (await playlist.text()).slice(0, 2000000);
        const proxied = (value) => {
          try {
            const absolute = new URL(value, base).toString();
            return `${url.origin}/hls-seg?url=${encodeURIComponent(absolute)}`;
          } catch {
            return value;
          }
        };
        const rewritten = text.split('\n').map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return line;
          if (trimmed.startsWith('#')) {
            return line.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${proxied(uri)}"`);
          }
          return proxied(trimmed);
        }).join('\n');
        return new Response(rewritten, {
          headers: {
            ...CORS,
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Cache-Control': 'no-store',
          },
        });
      } catch {
        return json({ ok: false, error: 'hls-proxy-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/podcast-resolve') {
      const target = String(url.searchParams.get('url') || '').trim();
      if (!target) return json({ ok: false, error: 'missing-url' }, { status: 400 });
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (searchRateLimited(ip)) return json({ ok: false, error: 'rate-limited' }, { status: 429, cache: 'no-store' });
      try {
        const resolved = await resolvePodcastUrl(target);
        return json({ ok: true, ...resolved }, { cache: 'public, max-age=300, stale-while-revalidate=3600' });
      } catch (error) {
        const message = String(error?.message || error);
        if (message === 'blocked-host' || message === 'invalid-url') {
          return json({ ok: false, error: message }, { status: 403 });
        }
        return json({ ok: false, error: 'resolve-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/podcast-transcribe') {
      if (request.method === 'GET') {
        if (!env.AI) return json({ ok: false, error: 'ai-not-configured' }, { status: 503, cache: 'no-store' });
        return json({ ok: true, model: env.WHISPER_MODEL || '@cf/openai/whisper-large-v3-turbo' }, { cache: 'no-store' });
      }
      if (request.method !== 'POST') return json({ ok: false, error: 'method-not-allowed' }, { status: 405 });
      if (!env.AI) return json({ ok: false, error: 'ai-not-configured' }, { status: 503 });
      const length = Number(request.headers.get('content-length') || 0);
      if (length > 15 * 1024 * 1024) return json({ ok: false, error: 'too-large' }, { status: 413 });
      const langParam = String(url.searchParams.get('lang') || 'en').toLowerCase();
      const language = langParam === 'ms' || langParam === 'malay' ? 'ms' : 'en';
      try {
        const audio = await request.arrayBuffer();
        if (!audio.byteLength) return json({ ok: false, error: 'empty-audio' }, { status: 400 });
        const bytes = new Uint8Array(audio);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        const result = await env.AI.run(env.WHISPER_MODEL || '@cf/openai/whisper-large-v3-turbo', {
          audio: btoa(binary),
          language,
          task: 'transcribe',
          vad_filter: true,
        });
        const text = String(result?.text || result?.result?.text || '').trim();
        return json({ ok: true, text, language }, { cache: 'no-store' });
      } catch (error) {
        return json({ ok: false, error: 'transcribe-failed', detail: String(error?.message || error).slice(0, 200) }, { status: 502 });
      }
    }

    if (url.pathname === '/youtube-recent') {
      const channelId = String(url.searchParams.get('channelId') || '').trim();
      const playlistId = String(url.searchParams.get('playlistId') || '').trim();
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 30));
      if (!/^UC[\w-]{10,}$/.test(channelId) && !/^PL[\w-]+$/.test(playlistId)) {
        return json({ ok: false, error: 'missing-youtube-id' }, { status: 400 });
      }
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (searchRateLimited(ip)) return json({ ok: false, error: 'rate-limited' }, { status: 429, cache: 'no-store' });
      try {
        let videos = [];
        if (channelId) {
          try { videos = await searchYouTubeRecentVideos(channelId, limit); } catch { videos = []; }
          if (!videos.length) {
            videos = await fetchYouTubeRssVideos(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`, limit);
          }
        } else {
          videos = await fetchYouTubeRssVideos(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`, limit);
        }
        return json({ ok: true, videos }, { cache: 'public, max-age=300, stale-while-revalidate=3600' });
      } catch {
        return json({ ok: false, error: 'youtube-recent-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/spotify-episodes') {
      const showId = String(url.searchParams.get('id') || '').trim();
      if (!/^[A-Za-z0-9]{22}$/.test(showId)) {
        return json({ ok: false, error: 'invalid-spotify-id' }, { status: 400 });
      }
      const titleHint = String(url.searchParams.get('title') || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      const countryParam = String(url.searchParams.get('country') || 'US').toUpperCase();
      const country = /^[A-Z]{2}$/.test(countryParam) ? countryParam : 'US';
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (searchRateLimited(ip)) return json({ ok: false, error: 'rate-limited' }, { status: 429, cache: 'no-store' });
      try {
        const result = await searchSpotifyRssEpisodes(showId, titleHint);
        return json({ ok: true, id: showId, ...result }, { cache: 'public, max-age=600, stale-while-revalidate=3600' });
      } catch {
        return json({ ok: false, error: 'spotify-episodes-failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/run') {
      const key = url.searchParams.get('key') || '';
      if (!env.RUN_KEY || key !== env.RUN_KEY) return json({ ok: false, error: 'forbidden' }, { status: 403 });
      if (url.searchParams.get('podcasts')) {
        const count = Number(url.searchParams.get('count')) || 30;
        return json(await runPodcastBootstrap(env, count));
      }
      const result = await runCrawl(env);
      return json(result);
    }

    if (url.pathname === '/data/news.json') {
      const edition = await env.NEWS.get(KV_KEYS.edition, 'json');
      if (!edition) return json({}, { status: 503, cache: 'no-store' });
      const plan = (await env.NEWS.get(KV_KEYS.plan, 'json')) || null;
      const topicById = new Map((plan?.topics || []).map((topic) => [topic.id, topic]));
      pruneEditionFreshness(edition, topicById);
      // Delta slice: ?topic=<desk> returns only that desk's entry (~20 KB
      // instead of the multi-MB full edition) for topic switches and polls.
      const topicId = url.searchParams.get('topic') || '';
      if (topicId) {
        const entry = edition[topicId];
        if (!entry) return json({ error: 'unknown-topic' }, { status: 404, cache: 'no-store' });
        return json(entry, { cache: 'public, max-age=60, stale-while-revalidate=600' });
      }
      return json(edition, { cache: 'public, max-age=60, stale-while-revalidate=600' });
    }

    if (url.pathname === '/data/version.json') {
      const meta = (await env.NEWS.get(KV_KEYS.meta, 'json')) || {};
      return json({ news: meta.updatedAt || null, podcasts: meta.podcastUpdatedAt || null, lessons: meta.lessonsUpdatedAt || null }, { cache: 'public, max-age=30' });
    }

    if (url.pathname === '/data/lessons.json') {
      let lessons = null;
      let updatedAt = null;
      try {
        lessons = await env.NEWS.get(KV_KEYS.lessons, 'json');
        const meta = (await env.NEWS.get(KV_KEYS.meta, 'json')) || {};
        updatedAt = meta.lessonsUpdatedAt || null;
      } catch { /* fall through to lazy seed below */ }
      if (!Array.isArray(lessons) || !lessons.length) {
        // First run after deploy: seed from the bundled static catalogue
        // (one fetch), then serve from KV. Cron keeps it current after that.
        try { await syncLessons(env); } catch { /* client falls back to bundled */ }
        try { lessons = await env.NEWS.get(KV_KEYS.lessons, 'json'); } catch { /* unavailable */ }
      }
      if (!Array.isArray(lessons) || !lessons.length) {
        return json({ error: 'lessons-unavailable' }, { status: 503, cache: 'no-store' });
      }
      return json(
        { updatedAt, source: 'Deepstash (deepstash.com)', lessons },
        { cache: 'public, max-age=300, stale-while-revalidate=3600' },
      );
    }

    const podcastMatch = url.pathname.match(/^\/data\/podcast\/([\w-]+)\.json$/);
    if (podcastMatch) {
      const podcasts = (await env.NEWS.get(KV_KEYS.podcasts, 'json')) || {};
      const entry = podcasts[podcastMatch[1]];
      if (!entry || !Array.isArray(entry.episodes)) {
        return json({ episodes: [] }, { status: 404 });
      }
      return json(entry, { cache: 'public, max-age=300, stale-while-revalidate=3600' });
    }

    if (url.pathname === '/data/crawl-plan.json') {
      const plan = await env.NEWS.get(KV_KEYS.plan);
      if (!plan) return json({ feeds: [], topics: [] }, { status: 503 });
      return json(plan, { cache: 'public, max-age=3600' });
    }

    return json({ ok: false, error: 'not-found' }, { status: 404 });
  },
};
