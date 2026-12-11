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

export default {
  async scheduled(event, env, ctx) {
    if (String(event.cron || '') === PODCAST_CRON) {
      ctx.waitUntil(runPodcastCrawl(env));
      return;
    }
    ctx.waitUntil(runCrawl(env, { includePodcasts: false }));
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
      return json(edition, { cache: 'public, max-age=60, stale-while-revalidate=600' });
    }

    if (url.pathname === '/data/version.json') {
      const meta = (await env.NEWS.get(KV_KEYS.meta, 'json')) || {};
      return json({ news: meta.updatedAt || null, podcasts: meta.podcastUpdatedAt || null }, { cache: 'public, max-age=30' });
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
