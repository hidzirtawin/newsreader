/**
 * feedService.js — RSS/Atom retrieval, parsing, deduplication and article
 * normalization.
 *
 * Publishers do not send CORS headers, so requests travel through a small
 * waterfall of public read-only proxies. A bundled snapshot keeps the app
 * usable when those proxies are unavailable.
 */

import {
  BRIEF_ONLY_DOMAINS,
  WALLHOP_DOMAINS,
  FEED_LIMIT,
  TOPIC_ARTICLE_LIMIT,
  isPromotionalArticle,
  isSmokingArticle,
  isRecentNewsArticle,
  isFreshIslamVideo,
  getFeedById,
  normalizeDomain,
  dataSources,
  REMOTE_DATA_BASE,
} from './config.js';
import { getDomainRule, getSettings, getFeed, readArchiveCache } from './store.js';

const PODCAST_WORKER_MAX_AGE_MS = 20 * 60 * 1000;

const PROXIES = [
  {
    // Our Worker caches every feed for fifteen minutes with CORS headers,
    // so this rung is both the fastest and the most reliable. The dead
    // public proxies (allorigins, codetabs) are gone; direct and jina
    // remain as fallbacks for when the Worker itself is unreachable.
    name: 'worker-rss',
    timeoutMs: 15000,
    build: (url) => `${REMOTE_DATA_BASE}/rss?url=${encodeURIComponent(url)}`,
    read: (response) => response.text(),
  },
  {
    name: 'direct',
    timeoutMs: 5000,
    build: (url) => url,
    read: (response) => response.text(),
  },
  {
    // Jina Reader returns the raw XML when asked for text and always sends
    // CORS headers, so it is the reliable last resort when the other public
    // proxies are down or rate-limited.
    name: 'jina',
    timeoutMs: 25000,
    headers: { 'X-Return-Format': 'text' },
    build: (url) => `https://r.jina.ai/${url}`,
    read: (response) => response.text(),
  },
];

const FEEDS_CACHE = 'newsreader-feeds-v1';
const BACKGROUND_FEED_MAX_AGE = 20 * 60 * 1000;

async function readBackgroundFeed(url) {
  if (typeof caches === 'undefined') return '';
  try {
    const cache = await caches.open(FEEDS_CACHE);
    const response = await cache.match(url);
    if (!response) return '';
    const crawledAt = Number(response.headers.get('X-Crawled-At') || 0);
    if (!crawledAt || Date.now() - crawledAt > BACKGROUND_FEED_MAX_AGE) return '';
    return await response.text();
  } catch {
    return '';
  }
}

function timeoutSignal(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

async function fetchThroughProxies(url, { timeoutMs = 7500, parse } = {}) {
  // The service worker crawls feeds in the background and stores the raw XML.
  // Use that copy first so a desk opens instantly with fresh headlines.
  const backgroundText = await readBackgroundFeed(url);
  if (backgroundText) {
    try {
      const items = parse(backgroundText);
      if (items && items.length) return { items, proxy: 'background' };
    } catch {
      // Fall through to the live proxies when the cached copy is unreadable.
    }
  }
  let lastError = null;
  for (const proxy of PROXIES) {
    const { signal, done } = timeoutSignal(Math.min(proxy.timeoutMs || timeoutMs, timeoutMs));
    try {
      const response = await fetch(proxy.build(url), {
        signal,
        headers: { Accept: '*/*', ...(proxy.headers || {}) },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await proxy.read(response);
      if (!text || text.length < 40) throw new Error('Empty response');
      const parsed = parse(text);
      if (parsed && parsed.length) {
        return { items: parsed, proxy: proxy.name };
      }
      throw new Error('No usable items');
    } catch (error) {
      lastError = error;
    } finally {
      done();
    }
  }
  throw lastError || new Error('Feed unavailable');
}

/* ------------------------------------------------------------------ */
/* Parsing helpers                                                     */
/* ------------------------------------------------------------------ */

function firstTag(node, names) {
  for (const name of names) {
    const found = node.getElementsByTagName(name);
    if (found.length) return found[0];
  }
  return null;
}

function tagText(node, names) {
  const el = firstTag(node, names);
  if (!el) return '';
  return (el.textContent || '').trim();
}

function decodeEntities(input) {
  if (!input) return '';
  const textarea = document.createElement('textarea');
  textarea.innerHTML = input.replace(/<br\s*\/?>/gi, ' ').replace(/<\/(p|div|li)>/gi, ' ');
  return textarea.value;
}

function stripHtml(input) {
  if (!input) return '';
  try {
    const doc = new DOMParser().parseFromString(input, 'text/html');
    doc.querySelectorAll('script, style, noscript, iframe').forEach((node) => node.remove());
    return (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
  } catch {
    return decodeEntities(input.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  }
}

function cleanTitle(raw, source) {
  let title = decodeEntities(String(raw || '')).replace(/\s+/g, ' ').trim();
  if (!title) return 'Untitled';
  title = title.replace(/\u00a0/g, ' ');
  const suffixes = [source, source?.replace(/^The\s+/i, '')].filter(Boolean);
  for (const suffix of suffixes) {
    const escaped = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    title = title.replace(new RegExp(`\\s+[-|–—]\\s+${escaped}$`, 'i'), '').trim();
  }
  return title || 'Untitled';
}

function absoluteUrl(candidate, base) {
  if (!candidate) return '';
  let value = decodeEntities(String(candidate)).trim();
  if (!value || value.startsWith('data:') || value.startsWith('blob:')) return '';
  if (value.startsWith('//')) value = `https:${value}`;
  try {
    const resolved = new URL(value, base || undefined);
    if (!/^https?:$/.test(resolved.protocol)) return '';
    return resolved.href;
  } catch {
    return '';
  }
}

function isLikelyImage(url) {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (/\.(svg|gif)(\?|$)/.test(lower)) return false;
  if (/(sprite|spacer|pixel|tracking|1x1|avatar|favicon|logo|icon|badge|button)/.test(lower)) return false;
  return true;
}

function extractImage(node, baseUrl) {
  const candidates = [];

  for (const tag of ['media:content', 'media:thumbnail', 'itunes:image', 'image']) {
    for (const el of node.getElementsByTagName(tag)) {
      const url = el.getAttribute('url') || el.getAttribute('href');
      if (url) candidates.push({ url, width: Number(el.getAttribute('width')) || 0 });
    }
  }
  for (const el of node.getElementsByTagName('enclosure')) {
    const type = (el.getAttribute('type') || '').toLowerCase();
    const url = el.getAttribute('url');
    if (url && (type.startsWith('image') || /\.(jpe?g|png|webp|avif)(\?|$)/i.test(url))) {
      candidates.push({ url, width: 0 });
    }
  }
  const html = [
    tagText(node, ['content:encoded', 'content', 'description', 'summary']),
  ].join(' ');
  const imgRegex = /<img[^>]+(?:src|data-src)=["']([^"']+)["']/gi;
  let match;
  while ((match = imgRegex.exec(html))) {
    candidates.push({ url: match[1], width: 0 });
  }

  const sorted = candidates
    .map((candidate) => ({ ...candidate, url: absoluteUrl(candidate.url, baseUrl) }))
    .filter((candidate) => candidate.url && isLikelyImage(candidate.url))
    .sort((a, b) => b.width - a.width);

  return sorted[0]?.url || '';
}

function extractLink(node) {
  const linkEl = firstTag(node, ['link']);
  if (linkEl) {
    const href = linkEl.getAttribute('href');
    if (href) return href;
    const text = (linkEl.textContent || '').trim();
    if (text) return text;
  }
  const linkNodes = node.getElementsByTagName('link');
  for (const candidate of linkNodes) {
    const rel = candidate.getAttribute('rel');
    const href = candidate.getAttribute('href');
    if (href && (!rel || rel === 'alternate')) return href;
  }
  const guid = firstTag(node, ['guid']);
  if (guid && guid.getAttribute('isPermaLink') !== 'false') {
    return (guid.textContent || '').trim();
  }
  return '';
}

function hashId(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `art-${(hash >>> 0).toString(36)}`;
}

function parseFeedText(text, feed) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Feed XML could not be parsed');

  let nodes = Array.from(doc.getElementsByTagName('item'));
  if (!nodes.length) nodes = Array.from(doc.getElementsByTagName('entry'));

  const items = [];
  for (const node of nodes.slice(0, FEED_LIMIT)) {
    const rawTitle = tagText(node, ['title']);
    const rawLink = extractLink(node);
    if (!rawTitle || !rawLink) continue;
    const sourceName = tagText(node, ['source']) || feed.name;
    const summaryHtml = tagText(node, ['description', 'summary', 'content', 'content:encoded']);
    let summary = stripHtml(summaryHtml).slice(0, 260);
    if (/^(null|undefined|none)$/i.test(summary)) summary = '';
    const pubDateRaw = tagText(node, ['pubDate', 'published', 'updated', 'dc:date']);
    const parsedDate = Date.parse(pubDateRaw);
    items.push({
      title: cleanTitle(rawTitle, sourceName || feed.name),
      link: absoluteUrl(rawLink, feed.url),
      summary,
      imageUrl: extractImage(node, absoluteUrl(rawLink, feed.url) || feed.url),
      pubDate: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : '',
      source: sourceName || feed.name,
    });
  }
  return items;
}

/* ------------------------------------------------------------------ */
/* Article construction                                                */
/* ------------------------------------------------------------------ */

export function buildStrategyUrl(strategy, originalUrl) {
  if (!originalUrl) return '';
  switch (strategy) {
    case 'smry': return `https://smry.ai/${originalUrl}`;
    case 'removepaywall': return `https://www.removepaywall.com/search?url=${encodeURIComponent(originalUrl)}`;
    case 'unwall': return `https://unwall.app/${originalUrl}`;
    case 'freedium': return `https://freedium-mirror.cfd/${originalUrl}`;
    case 'reader': return `https://r.jina.ai/${originalUrl}`;
    case 'archive_is': return `https://archive.is/newest/${originalUrl}`;
    case 'archive_ph': return `https://archive.ph/newest/${originalUrl}`;
    case 'wayback': return `https://web.archive.org/web/*/${originalUrl}`;
    case 'wallhop': return `https://wallhop.io/raw/${originalUrl}`;
    case 'printfriendly': return `https://www.printfriendly.com/print?url=${encodeURIComponent(originalUrl)}`;
    case 'google_translate': {
      try {
        const parsed = new URL(originalUrl);
        const host = parsed.hostname.replace(/\./g, '-');
        return `https://${host}.translate.goog${parsed.pathname}?_x_tr_sl=auto&_x_tr_tl=en&_x_tr_hl=en`;
      } catch {
        return originalUrl;
      }
    }
    case 'direct':
    default: return originalUrl;
  }
}

export function isBriefOnlyDomain(domainInput) {
  const domain = normalizeDomain(domainInput);
  return BRIEF_ONLY_DOMAINS.some((item) => domain === item || domain.endsWith(`.${item}`));
}

export function isWallhopDomain(domainInput) {
  const domain = normalizeDomain(domainInput);
  return WALLHOP_DOMAINS.some((item) => domain === item || domain.endsWith(`.${item}`));
}

export function applyRule(article) {
  const rule = getDomainRule(article.domain);
  const briefOnly = isBriefOnlyDomain(article.domain);
  const base = {
    ...article,
    rule,
    strategy: rule.strategy,
    locked: false,
    badge: 'Free',
    status: 'free',
    targetUrl: buildStrategyUrl(rule.strategy, article.url),
    archiveUrl: '',
  };

  // Google News wrappers cannot be passed to reader/archive services; open the
  // wrapper directly so the browser can follow Google's redirect to the publisher.
  if (/^https?:\/\/news\.google\.com\//i.test(article.url || '')) {
    return {
      ...base,
      strategy: 'direct',
      status: briefOnly ? 'bypassed' : 'free',
      badge: briefOnly ? 'Brief' : 'Open',
      briefOnly,
      targetUrl: article.url,
      locked: false,
    };
  }

  if (rule.strategy === 'archive_is' || rule.strategy === 'wayback') {
    const cached = readArchiveCache(article.url, rule.strategy);
    if (cached?.available && cached.archiveUrl) {
      base.status = 'bypassed';
      base.badge = 'Archived';
      base.archiveUrl = cached.archiveUrl;
      base.targetUrl = cached.archiveUrl;
    } else if (cached && cached.available === false) {
      base.status = 'locked';
      base.badge = 'Locked';
      base.locked = true;
      base.targetUrl = article.url;
    } else {
      base.status = 'checking';
      base.badge = 'Checking';
      base.targetUrl = article.url;
    }
  } else if (rule.strategy === 'smry') {
    base.status = 'bypassed';
    base.badge = 'SMRY';
  } else if (rule.strategy === 'removepaywall') {
    base.status = 'bypassed';
    base.badge = 'Bypass';
  } else if (rule.strategy === 'unwall') {
    base.status = 'bypassed';
    base.badge = 'UnWall';
  } else if (rule.strategy === 'freedium') {
    base.status = 'bypassed';
    base.badge = 'Freedium';
  } else if (rule.strategy === 'reader') {
    base.status = 'bypassed';
    base.badge = 'Reader';
  } else if (rule.strategy === 'wallhop') {
    base.status = 'bypassed';
    base.badge = 'WallHop';
  } else if (rule.strategy === 'google_translate') {
    base.status = 'bypassed';
    base.badge = 'Translate';
  } else if (rule.strategy === 'printfriendly') {
    base.status = 'bypassed';
    base.badge = 'Print';
  } else if (rule.strategy === 'archive_ph') {
    base.status = 'bypassed';
    base.badge = 'Archive';
  }

  if (briefOnly && base.status !== 'locked') {
    base.briefOnly = true;
    base.status = 'bypassed';
    base.badge = 'Brief';
  }

  return base;
}

function normalizeUrlForCompare(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|mc_|ref|source)/i.test(key)) url.searchParams.delete(key);
    }
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
      const videoId = host === 'youtu.be' ? url.pathname.slice(1) : url.searchParams.get('v');
      if (videoId) return `youtube.com/watch?v=${videoId}`;
    }
    return `${url.origin}${url.pathname}`.replace(/\/$/, '').toLowerCase();
  } catch {
    return String(value || '').split('?')[0].replace(/\/$/, '').toLowerCase();
  }
}

function titleKey(title) {
  return String(title || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
}

function titleSimilarity(a, b) {
  const left = new Set(titleKey(a).split(' ').filter((word) => word.length > 2));
  const right = new Set(titleKey(b).split(' ').filter((word) => word.length > 2));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return (2 * shared) / (left.size + right.size);
}

export function dedupeArticles(articles, { titleMatch = true } = {}) {
  const seenUrls = new Set();
  const output = [];
  for (const article of articles) {
    const urlKey = normalizeUrlForCompare(article.url);
    if (!urlKey || seenUrls.has(urlKey)) continue;
    const duplicate = titleMatch && output.some((existing) => titleSimilarity(existing.title, article.title) >= 0.72);
    if (duplicate) continue;
    seenUrls.add(urlKey);
    output.push(article);
  }
  return output;
}

export function sortByDate(articles, direction = 'newest') {
  return [...articles].sort((a, b) => {
    const left = a.pubDate ? Date.parse(a.pubDate) : 0;
    const right = b.pubDate ? Date.parse(b.pubDate) : 0;
    return direction === 'oldest' ? left - right : right - left;
  });
}

function freshArticles(sorted, freshDays = 14) {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const windowDays = Math.max(14, Number(freshDays) || 14);
  const dates = sorted.map((article) => Date.parse(article.pubDate)).filter(Number.isFinite);
  const newest = dates.length ? Math.max(...dates) : now;
  const cutoff = Math.max(newest - windowDays * day, now - 30 * day);
  let fresh = sorted.filter((article) => {
    const time = Date.parse(article.pubDate);
    return !Number.isFinite(time) || time >= cutoff;
  });
  if (fresh.length < 12) {
    const relaxed = Math.max(newest - 30 * day, now - 60 * day);
    fresh = sorted.filter((article) => {
      const time = Date.parse(article.pubDate);
      return !Number.isFinite(time) || time >= relaxed;
    });
  }
  return fresh.length ? fresh : sorted;
}

function balanceBySource(sorted, limit, oneEach = false) {
  const selected = [];
  const selectedIds = new Set();
  const counts = new Map();
  // Guarantee that every publisher with recent stories gets a place near the top...
  for (const article of sorted) {
    const count = counts.get(article.source) || 0;
    if (count >= (oneEach ? 1 : 2)) continue;
    selected.push(article);
    selectedIds.add(article.id);
    counts.set(article.source, count + 1);
  }
  // ...then fill the rest strictly by recency.
  for (const article of sorted) {
    if (selected.length >= limit) break;
    if (selectedIds.has(article.id)) continue;
    selected.push(article);
    selectedIds.add(article.id);
  }
  return selected
    .sort((left, right) => (Date.parse(right.pubDate) || 0) - (Date.parse(left.pubDate) || 0))
    .slice(0, limit);
}

export function curateArticles(articles, sort = 'newest', { oneEach = false, skipFresh = false, excludeDomains = [], freshDays = 14 } = {}) {
  const excluded = new Set((excludeDomains || []).map((domain) => String(domain).toLowerCase()));
  const editorial = (articles || [])
    .filter((article) => !excluded.has(String(article?.domain || '').toLowerCase()))
    .filter((article) => !isPromotionalArticle(article));
  const sorted = sortByDate(editorial, sort === 'oldest' ? 'oldest' : 'newest');
  if (sort === 'oldest') return sorted.slice(0, TOPIC_ARTICLE_LIMIT);
  return balanceBySource(skipFresh ? sorted : freshArticles(sorted, freshDays), TOPIC_ARTICLE_LIMIT, oneEach);
}

export function formatRelativeTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function keywordMatches(article, keywords) {
  if (!keywords?.length) return true;
  const haystack = `${article.title} ${article.summary || ''}`.toLowerCase();
  return keywords.some((keyword) => {
    const needle = String(keyword).toLowerCase().trim();
    if (!needle) return false;
    if (needle.length <= 3 || /^[a-z0-9]+$/i.test(needle)) {
      return new RegExp(`(^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(haystack);
    }
    return haystack.includes(needle);
  });
}

async function runWithConcurrency(tasks, concurrency = 3) {
  const results = new Array(tasks.length);
  let cursor = 0;
  async function worker() {
    while (cursor < tasks.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await tasks[index]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  return results;
}

/**
 * Fetch every feed in a topic. Keeps partial successes and reports per-feed
 * source status for the "Sources" disclosure.
 */
export async function fetchTopicArticles(topic, { onProgress, watchOnly = false } = {}) {
  const settings = getSettings();
  const disabled = new Set(settings.disabledFeeds);
  let feedIds = (topic.feeds || []).filter((id) => !disabled.has(id) && getFeed(id));
  if (watchOnly) feedIds = feedIds.slice(0, 6);
  if (!feedIds.length) {
    return { articles: [], results: [], fetchedAt: new Date().toISOString(), emptyReason: 'No sources are enabled for this topic. Enable sources in the library.' };
  }

  const tasks = feedIds.map((feedId) => async () => {
    const feed = getFeed(feedId);
    try {
      const payload = await fetchThroughProxies(feed.url, { parse: (text) => parseFeedText(text, feed) });
      const articles = payload.items
        .map((item) => ({
          id: hashId(item.link),
          title: item.title,
          source: feed.name,
          feedId: feed.id,
          domain: feed.domain || normalizeDomain(item.link),
          url: item.link,
          video: Boolean(feed.video) || /youtube\.com\/watch/i.test(item.link),
          summary: item.summary,
          imageUrl: item.imageUrl,
          pubDate: item.pubDate,
        }))
        .filter((article) => article.url);
      return { feed, ok: true, count: articles.length, articles, proxy: payload.proxy };
    } catch (error) {
      return { feed, ok: false, count: 0, articles: [], error: error?.message || 'Unavailable' };
    } finally {
      onProgress?.();
    }
  });

  const results = await runWithConcurrency(tasks, 6);
  const allArticles = results.flatMap((result) => result.articles);
  let articles = dedupeArticles(allArticles, { titleMatch: !topic.video }).map((article) => applyRule(article));
  if (topic.id === 'lifestyle') articles = articles.filter((article) => !isSmokingArticle(article));
  if (topic.keywords?.length) {
    articles = articles.filter((article) => keywordMatches(article, topic.keywords));
  }
  articles = curateArticles(articles, 'newest', { oneEach: Boolean(topic.magazine || topic.briefing), skipFresh: topic.id === 'nusantara-video', excludeDomains: (topic.video || topic.allowVideo) ? [] : ['youtube.com'], freshDays: Math.max(14, Math.ceil((Number(topic.maxAgeHours) || 24) / 24)) });
  articles = articles.filter((article) => articleIsRecentForTopic(article, topic));

  const successful = results.filter((result) => result.ok);
  if (!successful.length) {
    const error = new Error('Live feeds could not be reached. This can happen when public feed proxies are busy.');
    error.results = results.map(({ feed, ok, count, error: feedError }) => ({ feedId: feed.id, name: feed.name, ok, count, error: feedError }));
    throw error;
  }

  return {
    articles,
    results: results.map(({ feed, ok, count, error, proxy }) => ({ feedId: feed.id, name: feed.name, ok, count, error, proxy })),
    fetchedAt: new Date().toISOString(),
    emptyReason: articles.length ? '' : 'No recent stories matched this topic.',
  };
}

/* ------------------------------------------------------------------ */
/* Snapshot fallback                                                   */
/* ------------------------------------------------------------------ */

let snapshotPromise = null;

export function loadSnapshot() {
  if (!snapshotPromise) {
    snapshotPromise = (async () => {
      for (const url of dataSources('news.json', Date.now())) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 12000);
          try {
            const response = await fetch(url, { cache: 'no-cache', signal: controller.signal });
            if (!response.ok) continue;
            const snapshot = await response.json();
            if (snapshot && typeof snapshot === 'object' && Object.keys(snapshot).length) return snapshot;
          } finally {
            clearTimeout(timer);
          }
        } catch {
          // Try the next source (worker, then the bundled copy).
        }
      }
      return {};
    })();
  }
  return snapshotPromise;
}

function articleIsRecentForTopic(article, topic) {
  if (topic?.id === 'islam') return isFreshIslamVideo(article);
  const maxAgeHours = Number(topic?.maxAgeHours) > 0 ? Number(topic.maxAgeHours) : 24;
  const publishedAt = Date.parse(article?.pubDate || '');
  return Number.isFinite(publishedAt)
    && publishedAt >= Date.now() - maxAgeHours * 60 * 60 * 1000
    && publishedAt <= Date.now() + 6 * 60 * 60 * 1000;
}

/* Delta caching for snapshot desks: the full edition is multi-MB, but the
 * Worker serves per-topic slices (?topic=) and version.json is a few bytes.
 * Cache entries per edition version so topic switches and polls only ever
 * download the desk that changed. */
const topicEntryCache = new Map(); // topicId -> { entry, version }
const fullDocCache = new Map(); // url -> { data, version }
let snapshotVersionCache = { token: '', at: 0 };

async function fetchSnapshotVersion() {
  const now = Date.now();
  if (snapshotVersionCache.token && now - snapshotVersionCache.at < 30_000) return snapshotVersionCache.token;
  for (const url of dataSources('version.json', Date.now())) {
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) continue;
      const data = await response.json();
      if (data?.news) {
        snapshotVersionCache = { token: data.news, at: now };
        return data.news;
      }
    } catch { /* try the next source */ }
  }
  return snapshotVersionCache.token || '';
}

async function fetchTopicSlice(topicId) {
  if (!REMOTE_DATA_BASE) return null;
  try {
    const response = await fetch(`${REMOTE_DATA_BASE}/data/news.json?topic=${encodeURIComponent(topicId)}`, { cache: 'no-cache' });
    if (!response.ok) return null;
    const candidate = await response.json();
    if (Array.isArray(candidate?.articles)) return candidate;
    return candidate?.[topicId] || null;
  } catch {
    return null;
  }
}

async function fetchFullDoc(url, version) {
  const cached = fullDocCache.get(url);
  if (cached && version && cached.version === version) return cached.data;
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) return null;
  const data = await response.json();
  if (version && data && typeof data === 'object') fullDocCache.set(url, { data, version });
  return data;
}

export async function getSnapshotForTopic(topic) {
  const build = (entry) => {
    if (!entry || !Array.isArray(entry.articles)) return null;
    let articles = entry.articles
      .filter((article) => article && article.url && article.title)
      .map((article) => applyRule({
        ...article,
        domain: article.domain || normalizeDomain(article.url),
        source: article.source || getFeedById(article.feedId)?.name || 'News',
      }));
    if (topic.id === 'lifestyle') {
      articles = articles.filter((article) => !isSmokingArticle(article));
    }
    if (topic.keywords?.length) {
      articles = articles.filter((article) => keywordMatches(article, topic.keywords));
    }
    articles = curateArticles(articles, 'newest', { oneEach: Boolean(topic.magazine || topic.briefing), skipFresh: topic.id === 'nusantara-video', excludeDomains: (topic.video || topic.allowVideo) ? [] : ['youtube.com'], freshDays: Math.max(14, Math.ceil((Number(topic.maxAgeHours) || 24) / 24)) });
    articles = articles.filter((article) => articleIsRecentForTopic(article, topic));
    return {
      articles,
      updatedAt: entry.updatedAt || '',
      results: entry.results || [],
      fromSnapshot: true,
    };
  };

  const version = await fetchSnapshotVersion();
  const cachedHit = topicEntryCache.get(topic.id);
  if (cachedHit && version && cachedHit.version === version) {
    const built = build(cachedHit.entry);
    if (built?.articles.length) return built;
  }

  // Fast path (unless the desk prefers the bundled edition): the Worker's
  // per-topic slice instead of the full multi-MB edition.
  if (!topic?.preferBundled) {
    const slice = await fetchTopicSlice(topic.id);
    const built = build(slice);
    if (built?.articles.length) {
      if (version) topicEntryCache.set(topic.id, { entry: slice, version });
      return built;
    }
  }

  const sources = dataSources('news.json', Date.now());
  // Review/recipe desks are published on a slower cadence, so the bundled
  // edition is usually fuller than a partially crawled Worker slice.
  const ordered = topic?.preferBundled ? [...sources].reverse() : sources;
  let best = null;
  for (const url of ordered) {
    try {
      const candidate = await fetchFullDoc(url, version);
      if (!candidate) continue;
      const entry = candidate?.[topic.id];
      const built = build(entry);
      if (built?.articles.length) {
        if (version && entry) topicEntryCache.set(topic.id, { entry, version });
        if (!topic?.preferBundled) return built;
        if (!best || built.articles.length > best.articles.length) best = built;
      }
    } catch {
      // Try the next snapshot source.
    }
  }
  return best;
}

export { getFeed };

/* ------------------------------------------------------------------ */
/* Podcasts                                                            */
/* ------------------------------------------------------------------ */

function parseDuration(value) {
  if (!value) return 0;
  const raw = String(value).trim();
  if (/^\d+$/.test(raw)) return Number(raw);
  const parts = raw.split(':').map((part) => Number(part) || 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function parsePodcastText(text, show) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Podcast feed could not be parsed');

  const channel = doc.getElementsByTagName('channel')[0] || doc.documentElement;
  const channelImageEl = firstTag(channel, ['image']);
  const channelImage = channelImageEl
    ? absoluteUrl(tagText(channelImageEl, ['url']), show.feedUrl)
    : '';
  const itunesImage = channel.getElementsByTagName('itunes:image')[0]?.getAttribute('href') || '';
  const fallbackImage = absoluteUrl(itunesImage || channelImage, show.feedUrl);

  const items = Array.from(doc.getElementsByTagName('item'));
  return items.slice(0, 60).map((node) => {
    const title = cleanTitle(tagText(node, ['title']), show.name);
    const pubDateRaw = tagText(node, ['pubDate', 'published']);
    const timestamp = Date.parse(pubDateRaw);
    const enclosure = node.getElementsByTagName('enclosure')[0];
    const audioUrl = absoluteUrl(enclosure?.getAttribute('url'), show.feedUrl);
    const episodeImage = node.getElementsByTagName('itunes:image')[0]?.getAttribute('href');
    const description = stripHtml(tagText(node, ['description', 'summary', 'content:encoded'])).slice(0, 420);
    const guid = tagText(node, ['guid']) || audioUrl || title;
    if (!audioUrl || !title) return null;
    return {
      id: hashId(guid),
      showId: show.id,
      showName: show.name,
      title,
      description,
      pubDate: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '',
      duration: parseDuration(tagText(node, ['itunes:duration'])),
      audioUrl,
      imageUrl: absoluteUrl(episodeImage, show.feedUrl) || fallbackImage,
      link: absoluteUrl(extractLink(node), show.feedUrl),
    };
  }).filter(Boolean);
}

export async function fetchPodcastShow(show) {
  // The Worker refreshes a slice of shows every few minutes, so its copy is
  // usually newer than the six-hour snapshot and needs no proxy round-trip.
  if (REMOTE_DATA_BASE) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(`${REMOTE_DATA_BASE}/data/podcast/${encodeURIComponent(show.id)}.json`, {
          signal: controller.signal,
        });
        if (response.ok) {
          const data = await response.json();
          const workerUpdatedAt = Date.parse(data?.updatedAt || '');
          const workerFresh = Number.isFinite(workerUpdatedAt)
            && Date.now() - workerUpdatedAt <= PODCAST_WORKER_MAX_AGE_MS;
          if (Array.isArray(data?.episodes) && data.episodes.length && workerFresh) {
            return {
              showId: show.id,
              showName: show.name,
              episodes: data.episodes,
              fetchedAt: data.updatedAt || new Date().toISOString(),
            };
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fall back to the live feed through the proxy waterfall.
    }
  }
  const payload = await fetchThroughProxies(show.feedUrl, {
    timeoutMs: 30000,
    parse: (text) => parsePodcastText(text, show),
  });
  return {
    showId: show.id,
    showName: show.name,
    episodes: payload.items,
    fetchedAt: new Date().toISOString(),
  };
}

let podcastSnapshotPromise = null;

export function loadPodcastSnapshot() {
  if (!podcastSnapshotPromise) {
    podcastSnapshotPromise = fetch('./data/podcasts.json', { cache: 'no-cache' })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .catch((error) => {
        console.warn('Podcast snapshot unavailable', error);
        return {};
      });
  }
  return podcastSnapshotPromise;
}
