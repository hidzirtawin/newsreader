#!/usr/bin/env node
/**
 * refresh.mjs — fetch every configured feed directly from the publisher and
 * write the bundled offline snapshots used by the static app.
 *
 * Run with: npm run refresh
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRIEF_ONLY_DOMAINS, FEEDS, LIVE_TV_CHANNELS, PODCAST_SHOWS, TOPICS, isFreshIslamVideo, isPromotionalArticle, isRecentNewsArticle, isSmokingArticle, normalizeDomain } from '../js/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const IMAGE_CACHE = path.join(DATA, 'image-cache.json');
const PUBLISHER_CACHE = path.join(DATA, 'publisher-url-cache.json');
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const FEED_LIMIT = 18;
const TOPIC_LIMIT = 60;
const IMAGE_BUDGET = 130;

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

function rawTagValue(block, name) {
  const pattern = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
  const match = block.match(pattern);
  return match ? unwrapCdata(match[1]) : '';
}

function tagAttr(block, name, attr) {
  const pattern = new RegExp(`<${name}\\b[^>]*\\b${attr}=["']([^"']+)["'][^>]*>`, 'i');
  const match = block.match(pattern);
  return match ? decodeEntities(match[1]).trim() : '';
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
  const guid = tagValue(block, 'guid');
  return guid || '';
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
  return `art-${createHash('sha1').update(String(value)).digest('hex').slice(0, 12)}`;
}

function parseFeedTimestamp(dateRaw, feed, now = Date.now()) {
  let timestamp = Date.parse(dateRaw);
  if (!Number.isFinite(timestamp)) return NaN;
  const offset = Number(feed?.timeOffsetHours);
  if (Number.isFinite(offset) && offset !== 0) timestamp += offset * 60 * 60 * 1000;
  // Some Malaysian feeds stamp local time as UTC; don't let a bad zone
  // push every story hours into the future and fall out of freshness.
  if (timestamp > now + 3 * 60 * 60 * 1000) timestamp = now;
  return timestamp;
}

function parseFeed(xml, feed) {
  const blocks = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((match) => match[0]);
  if (!blocks.length) {
    blocks.push(...[...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)].map((match) => match[0]));
  }
  const articles = [];
  const limit = feed.googleNews ? 8 : FEED_LIMIT;
  for (const block of blocks.slice(0, limit)) {
    const link = unwrapBingNewsUrl(absoluteUrl(extractLink(block), feed.url));
    if (!link) continue;
    const rawTitle = tagValue(block, 'title');
    if (!rawTitle) continue;
    const dateRaw = tagValue(block, 'pubDate') || tagValue(block, 'published') || tagValue(block, 'updated') || tagValue(block, 'dc:date');
    const timestamp = parseFeedTimestamp(dateRaw, feed);
    let summary = cleanText(
      tagValue(block, 'description') || tagValue(block, 'summary') || tagValue(block, 'content:encoded') || tagValue(block, 'content')
    ).slice(0, 260);
    if (/^(null|undefined|none)$/i.test(summary)) summary = '';
    const googleSource = tagValue(block, 'source');
    let doi = (tagValue(block, 'dc:identifier') || tagValue(block, 'prism:doi') || tagValue(block, 'doi') || '').match(/10\.\d{4,9}\/[^\s,;&]+/)?.[0] || '';
    if (!doi) {
      const fromLink = link.match(/10\.\d{4,9}\/[^?#&]+/)?.[0] || '';
      if (fromLink) doi = fromLink.replace(/[.,;]+$/, '');
    }
    if (!doi && /nature\.com\/articles\//.test(link)) {
      const natureId = link.match(/nature\.com\/articles\/([^/?#]+)/)?.[1];
      if (natureId) doi = `10.1038/${natureId}`;
    }
    if (!doi && /bmj\.com\/content\//.test(link)) {
      const bmjId = link.match(/bmj\.com\/content\/[^/]+\/([^/?#]+)/)?.[1];
      if (bmjId) doi = `10.1136/${bmjId}`;
    }
    if (!doi && /elifesciences\.org\/articles\//.test(link)) {
      const elifeId = link.match(/articles\/([^/?#]+)/)?.[1];
      if (elifeId) doi = `10.7554/eLife.${elifeId}`;
    }
    if (!doi && /jmir\.org\/\d+\/\d+\/e\d+/.test(link)) {
      const jmirId = link.match(/\/e(\d+)/)?.[1];
      if (jmirId) doi = `10.2196/${jmirId}`;
    }
    articles.push({
      id: hashId(link),
      title: cleanTitle(rawTitle, (feed.googleNews && googleSource) || feed.name),
      source: feed.googleNews && googleSource ? googleSource : feed.name,
      feedId: feed.id,
      domain: feed.domain,
      url: link,
      video: Boolean(feed.video) || /youtube\.com\/watch/i.test(link),
      summary,
      doi,
      section: tagValue(block, 'prism:section') || tagValue(block, 'section') || '',
      imageUrl: extractImage(block, link),
      pubDate: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '',
    });
  }
  return articles;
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

function titleKey(title) {
  return String(title || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
}

function similarity(left, right) {
  const a = new Set(titleKey(left).split(' ').filter((word) => word.length > 2));
  const b = new Set(titleKey(right).split(' ').filter((word) => word.length > 2));
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return (2 * shared) / (a.size + b.size);
}

function dedupe(articles, { titleMatch = true } = {}) {
  const seen = new Set();
  const output = [];
  for (const article of articles) {
    const key = normalizeUrl(article.url);
    if (!key || seen.has(key)) continue;
    if (titleMatch && output.some((existing) => similarity(existing.title, article.title) >= 0.74)) continue;
    seen.add(key);
    output.push(article);
  }
  return output;
}

function freshArticles(articles) {
  return articles.filter((article) => isRecentNewsArticle(article));
}

function freshTopicArticles(topic, articles) {
  if (topic?.id === 'islam') return articles.filter((article) => isFreshIslamVideo(article));
  const maxAgeHours = Number(topic?.maxAgeHours) > 0 ? Number(topic.maxAgeHours) : 24;
  const cutoff = Date.now() - maxAgeHours * 60 * 60 * 1000;
  return articles.filter((article) => {
    const publishedAt = Date.parse(article?.pubDate || '');
    return Number.isFinite(publishedAt) && publishedAt >= cutoff;
  });
}

const RESEARCH_STUDY_PREFIX = /^\[(articles?|review|research|original research|clinical trial|meta-analysis|guideline|case report|health policy)\]/i;
const RESEARCH_FRONT_SECTION = /^(editorial|comment|correspondence|perspective|viewpoint|letter|obituary|book review|in focus|spotlight|world report|media watch|department of error|in context|insight|news|newsdesk|correction|corrections)$/i;

function isPaywalledDomain(domainInput) {
  const domain = normalizeDomain(domainInput);
  return BRIEF_ONLY_DOMAINS.some((item) => domain === item || domain.endsWith(`.${item}`));
}

function isResearchFrontMatter(article) {
  const title = article.title || '';
  if (/^\[/.test(title) && !RESEARCH_STUDY_PREFIX.test(title)) return true;
  return RESEARCH_FRONT_SECTION.test(article.section || '');
}

async function isOaEmbeddable(url) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/pdf,*/*' },
      redirect: 'follow',
      signal: controller.signal,
    });
    const ok = response.ok;
    const xfo = (response.headers.get('x-frame-options') || '').toLowerCase();
    const csp = (response.headers.get('content-security-policy') || '').toLowerCase();
    try { response.body?.cancel?.(); } catch { /* ignore */ }
    if (!ok) return false;
    if (xfo.includes('deny') || xfo.includes('sameorigin')) return false;
    if (/frame-ancestors[^;]*(none|'self')/.test(csp)) return false;
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveLiveTv() {
  const results = await pool(LIVE_TV_CHANNELS, 4, async (channel) => {
    try {
      const response = await fetch(`https://www.youtube.com/channel/${channel.channelId}/live`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*' },
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
      const html = await response.text();
      const videoId = html.match(/"videoId":"([^"]+)"/)?.[1] || '';
      const isLive = /"isLive":true|"isLiveNow":true/.test(html);
      return { id: channel.id, videoId, isLive, at: new Date().toISOString() };
    } catch {
      return { id: channel.id, videoId: '', isLive: false, at: new Date().toISOString() };
    }
  });
  const live = {};
  for (const entry of results) if (entry?.id) live[entry.id] = entry;
  await writeJson(path.join(DATA, 'live.json'), live);
  console.log(`Live TV: ${Object.values(live).filter((entry) => entry.isLive).length}/${LIVE_TV_CHANNELS.length} channels live`);
}

async function resolveResearchOpenAccess(snapshot) {
  const articles = snapshot?.research?.articles || [];
  const withDoi = articles.filter((article) => article.doi).slice(0, 60);
  if (!withDoi.length) return;
  console.log(`Resolving open-access copies for ${withDoi.length} studies…`);
  await pool(withDoi, 4, async (article) => {
    try {
      const response = await fetch(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(article.doi)}`, {
        headers: { 'User-Agent': 'TawinNewsreader/1.0 (https://hidzirtawin.github.io/newsreader/)', Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) return;
      const data = await response.json();
      const openAccess = data.open_access || {};
      const best = data.best_oa_location || {};
      const locations = Array.isArray(data.locations) ? data.locations : [];
      const candidates = [];
      const add = (url) => {
        if (!url || /pubmed\.ncbi\.nlm\.nih\.gov/i.test(url)) return;
        if (!candidates.includes(url)) candidates.push(url);
      };
      // Prefer actual PDF full text; PubMed abstract pages are not full text.
      for (const location of locations.filter((item) => item.source?.type === 'repository')) {
        add(location.pdf_url);
        add(location.landing_page_url);
      }
      add(best.pdf_url);
      add(best.landing_page_url);
      add(openAccess.oa_url);
      for (const location of locations) {
        add(location.pdf_url);
        add(location.landing_page_url);
      }
      let chosen = '';
      for (const url of candidates.slice(0, 8)) {
        if (await isOaEmbeddable(url)) {
          chosen = url;
          break;
        }
      }
      article.oaUrl = chosen;
      article.oaPdf = chosen && /\.pdf($|\?)/i.test(chosen) ? chosen : '';
      article.oaStatus = openAccess.oa_status || '';
    } catch {
      // OpenAlex should never block the edition.
    }
  });
  console.log(`Open access: ${articles.filter((article) => article.oaUrl).length}/${articles.length} studies`);
}

function balanceBySource(articles, limit, oneEach = false) {
  const selected = [];
  const selectedIds = new Set();
  const counts = new Map();
  for (const article of articles) {
    const count = counts.get(article.source) || 0;
    if (count >= (oneEach ? 1 : 2)) continue;
    selected.push(article);
    selectedIds.add(article.id);
    counts.set(article.source, count + 1);
  }
  for (const article of articles) {
    if (selected.length >= limit) break;
    if (selectedIds.has(article.id)) continue;
    selected.push(article);
    selectedIds.add(article.id);
  }
  return selected
    .sort((left, right) => (Date.parse(right.pubDate) || 0) - (Date.parse(left.pubDate) || 0))
    .slice(0, limit);
}

async function pool(items, concurrency, worker) {
  let cursor = 0;
  const results = new Array(items.length);
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        results[index] = { error };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return results;
}

async function requestFeed(feed, userAgent) {
  const response = await fetch(feed.url, {
    headers: { 'User-Agent': userAgent, Accept: '*/*' },
    signal: AbortSignal.timeout(45000),
    redirect: 'follow',
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  return parseFeed(text, feed);
}

async function fetchFeed(feed) {
  const editorial = (articles) => (articles || []).filter((article) => !isPromotionalArticle(article));
  let firstError = null;
  try {
    const articles = await requestFeed(feed, USER_AGENT);
    if (articles.length) return editorial(articles);
  } catch (error) {
    firstError = error;
  }
  // Some publishers only serve RSS to curl-style clients. Retry quietly.
  try {
    return editorial(await requestFeed(feed, 'curl/8.7.1'));
  } catch (error) {
    throw firstError || error;
  }
}

async function fetchPageImage(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(9000),
    redirect: 'follow',
  });
  if (!response.ok) return '';
  const type = response.headers.get('content-type') || '';
  if (!type.includes('html')) return '';
  const html = (await response.text()).slice(0, 500000);
  const patterns = [
    /<meta[^>]+(?:property|name)=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+(?:property|name)=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']twitter:image(?::src)?["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) {
      const candidate = absoluteUrl(match[1], response.url);
      if (candidate && isLikelyImage(candidate)) return candidate;
    }
  }
  return '';
}

async function enrichImages(topics, imageCache) {
  const candidates = [];
  const seen = new Set();
  const noImageTopics = new Set(TOPICS.filter((topic) => topic.noImages).map((topic) => topic.id));
  for (const topic of topics) {
    if (noImageTopics.has(topic.id)) continue;
    for (const article of topic.articles.slice(0, 18)) {
      if (article.imageUrl || seen.has(article.url)) continue;
      seen.add(article.url);
      candidates.push(article);
      if (candidates.length >= IMAGE_BUDGET) break;
    }
    if (candidates.length >= IMAGE_BUDGET) break;
  }

  console.log(`Fetching article images for ${candidates.length} stories…`);
  let completed = 0;
  await pool(candidates, 6, async (article) => {
    const cached = imageCache[article.url];
    if (cached && (Date.now() - cached.at) < 7 * 24 * 60 * 60 * 1000) {
      article.imageUrl = cached.imageUrl || '';
    } else {
      try {
        const image = await fetchPageImage(article.url);
        if (image) {
          article.imageUrl = image;
          imageCache[article.url] = { imageUrl: image, at: Date.now() };
        }
      } catch {
        // A slow publisher page should never stop the snapshot.
      }
    }
    completed += 1;
    if (completed % 15 === 0) console.log(`  images: ${completed}/${candidates.length}`);
  });
}

function googleArticleId(value) {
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
    const inner = [
      'garturlreq',
      context,
      item.id,
      Number(item.timestamp),
      item.signature,
    ];
    return ['Fbv4je', JSON.stringify(inner), null, String(index)];
  });
  return `f.req=${encodeURIComponent(JSON.stringify([envelopes]))}`;
}

function parseGoogleBatch(text) {
  let body = text;
  if (body.includes('\n\n')) body = body.split('\n\n').slice(1).join('\n\n');
  body = body.trim().replace(/^\)\]\}'\s*/, '');
  const rows = JSON.parse(body);
  const pairs = [];
  for (const row of rows) {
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

async function resolveGoogleFeedArticles(feedResults, cache) {
  const googleFeeds = FEEDS.filter((feed) => feed.googleNews);
  const candidates = [];
  for (const feed of googleFeeds) {
    const result = feedResults.get(feed.id);
    if (!result?.ok) continue;
    for (const article of result.articles) {
      if (!googleArticleId(article.url)) continue;
      candidates.push({ feed, article, id: googleArticleId(article.url), link: article.url });
    }
  }
  if (!candidates.length) return;

  const now = Date.now();
  const pending = [];
  for (const candidate of candidates) {
    const cached = cache[candidate.id];
    if (cached && (now - Number(cached.at || 0)) < 30 * 24 * 60 * 60 * 1000) {
      candidate.article.publisherUrl = cached.url || '';
      continue;
    }
    pending.push(candidate);
  }

  const limited = pending.slice(0, 130);
  console.log(`Resolving ${limited.length} Google News links…`);
  const signatures = await pool(limited, 4, async (candidate) => {
    try {
      const response = await fetch(`https://news.google.com/rss/articles/${candidate.id}?hl=en-US&gl=US&ceid=US:en`, {
        headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
        signal: AbortSignal.timeout(12000),
        redirect: 'follow',
      });
      if (!response.ok) return null;
      const html = await response.text();
      const signature = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
      const timestamp = html.match(/data-n-a-ts="([^"]+)"/)?.[1];
      if (!signature || !timestamp) return null;
      return { ...candidate, signature, timestamp };
    } catch {
      return null;
    }
  });

  const ready = signatures.filter(Boolean);
  let resolvedCount = 0;
  for (let start = 0; start < ready.length; start += 40) {
    const chunk = ready.slice(start, start + 40);
    try {
      const response = await fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
        method: 'POST',
        headers: {
          'User-Agent': USER_AGENT,
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Referer: 'https://news.google.com/',
        },
        body: buildGoogleBatchBody(chunk),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) continue;
      const pairs = parseGoogleBatch(await response.text());
      for (const pair of pairs) {
        const index = Number(pair.requestId);
        const candidate = chunk[Number.isFinite(index) ? index : -1];
        if (!candidate || !pair.url) continue;
        const resolved = absoluteUrl(pair.url, 'https://news.google.com/');
        if (!resolved || new URL(resolved).hostname.endsWith('google.com')) continue;
        candidate.article.publisherUrl = resolved;
        cache[candidate.id] = { url: resolved, at: now };
        resolvedCount += 1;
      }
    } catch (error) {
      console.warn(`  Google News resolution failed: ${error?.message || error}`);
    }
  }
  if (ready.length) console.log(`  resolved ${resolvedCount}/${ready.length}`);

  for (const candidate of candidates) {
    const resolved = candidate.article.publisherUrl;
    if (!resolved) continue;
    try {
      const parsed = new URL(resolved);
      if (parsed.pathname === '/' || parsed.pathname === '') {
        candidate.article.discard = true;
        continue;
      }
      candidate.article.url = resolved;
      candidate.article.domain = parsed.hostname.replace(/^www\./, '');
      candidate.article.id = hashId(resolved);
    } catch {
      // Keep the Google wrapper when a publisher URL cannot be used.
    }
  }
}

function parsePodcastFeed(xml, show) {
  const channel = xml.match(/<channel\b[\s\S]*?<\/channel>/i)?.[0] || xml;
  const channelImage = tagAttr(channel, 'itunes:image', 'href')
    || (channel.match(/<image\b[\s\S]*?<url>([\s\S]*?)<\/url>/i) || [])[1]
    || '';
  const fallbackImage = absoluteUrl(channelImage, show.feedUrl);
  const items = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((match) => match[0]).slice(0, 36);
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

async function writeJson(file, value) {
  const temporary = `${file}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, file);
}

/**
 * The service worker's background crawler needs the plain feed URLs without
 * importing the app modules, so publish a small index it can fetch.
 */
/**
 * A compact crawl plan for the always-on Cloudflare Worker: which feeds belong
 * to which desk, without importing the whole config bundle.
 */
/**
 * Feed list for the Worker's always-on podcast refresher.
 */
/* Deepstash lessons catalogue: syncs data/lessons.json from Deepstash's
 * public book sitemap. Metadata only (title/author/link); new books are
 * picked up incrementally (25 head fetches per run) so the Lessons desk
 * gains every new release within one refresh cycle. Returns an ISO
 * timestamp when the catalogue changed, else null. */
async function syncLessonsCatalogue() {
  const lessonsPath = path.join(DATA, 'lessons.json');
  const unescapeText = (value) => String(value || '')
    .replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const TOPIC_NAME_OVERRIDES = {
    personaldevelopment: 'Personal Development', mentalhealth: 'Mental Health',
    artsandculture: 'Arts & Culture', motivationandinspiration: 'Motivation & Inspiration',
    scienceandnature: 'Science & Nature', loveandrelationships: 'Love & Relationships',
    artificialintelligence: 'Artificial Intelligence', selfimprovement: 'Self Improvement',
    timemanagement: 'Time Management',
  };
  const extractBalanced = (text, openIdx) => {
    let depth = 0; let inString = false; let escaped = false;
    for (let i = openIdx; i < text.length; i += 1) {
      const ch = text[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (ch === '{' || ch === '[') depth += 1;
      else if (ch === '}' || ch === ']') { depth -= 1; if (!depth) return text.slice(openIdx, i + 1); }
    }
    return null;
  };
  const parseBookObject = (html) => {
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
    } catch { return null; }
  };
  const fetchMeta = async (url) => {
    const match = url.match(/\/book\/(\d+)\/(.+)$/);
    if (!match) return null;
    const [, id, slug] = match;
    let page = '';
    try {
      const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20000) });
      if (response.ok) page = await response.text();
    } catch { /* slug fallback below */ }
    const book = parseBookObject(page);
    let title = unescapeText(page.match(/<title>([^<]*)<\/title>/)?.[1] || '')
      .replace(/\s*Summary\s*\d{4}\s*\|\s*Deepstash\s*$/, '')
      .replace(/\s*\|\s*(Key Ideas|Deepstash).*$/, '').trim();
    if (!title) title = String(book?.title || '').trim();
    if (!title) {
      title = slug.replace(/-/g, ' ').split(' ')
        .map((w) => ('the a an of and with in on to'.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
    }
    let author = String(book?.author || '').trim()
      || unescapeText(page.match(/"author":\[\{"@type":"Person","name":"([^"]+)"/)?.[1] || '');
    if (!author) {
      author = unescapeText(page.match(/<\/h1>(.{0,300}?)by(?:<!--\s*-->\s*)?<span[^>]*>([^<]+)<\/span>/)?.[2] || '').trim();
    }
    if (!author) {
      const desc = unescapeText(page.match(/<meta name="description" content="([^"]+)"/)?.[1] || '');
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

  try {
    const fetchSitemap = async (name) => {
      const res = await fetch(`https://deepstash.com/${name}`, {
        headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) return [];
      const xml = await res.text();
      return [...xml.matchAll(/<loc>(https:\/\/deepstash\.com\/[^<]+)<\/loc>/g)].map((m) => m[1]);
    };
    const bookUrls = (await fetchSitemap('sitemap-books.xml')).filter((u) => u.includes('/book/'));
    const collectionUrls = await fetchSitemap('sitemap-collections.xml');
    if (!bookUrls.length) return null;

    let existing = { lessons: [], collections: [] };
    try { existing = JSON.parse(await readFile(lessonsPath, 'utf8')); } catch { /* first run */ }
    let catalogue = Array.isArray(existing.lessons) ? existing.lessons : [];
    let collections = Array.isArray(existing.collections) ? existing.collections : [];
    let paladinCharacters = Array.isArray(existing.paladinCharacters) ? existing.paladinCharacters : [];
    const idOf = (value) => String(value || '').match(/\/book\/(\d+)\//)?.[1] || '';
    const known = new Set(catalogue.map((item) => String(item.id)));
    const fresh = bookUrls.filter((url) => { const id = idOf(url); return id && !known.has(id); });
    const batch = fresh.slice(0, 25);
    for (const url of batch) {
      const item = await fetchMeta(url);
      if (item) { catalogue.push({ ...item, collections: [] }); known.add(String(item.id)); }
    }
    let changed = batch.length > 0;

    // Collections union + tags: only re-fetch collection pages when the
    // collections sitemap itself changed (new/removed collections).
    const storedCollUrls = new Set(collections.map((c) => c.url));
    const collectionsChanged = collectionUrls.length > 0
      && (collectionUrls.length !== storedCollUrls.size || collectionUrls.some((u) => !storedCollUrls.has(u)));
    if (collectionsChanged) {
      const fetched = await pool(collectionUrls, 8, async (url) => {
        const cid = url.split('/')[4] || url;
        let page = '';
        try {
          const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20000) });
          if (res.ok) page = await res.text();
        } catch { /* unreadable collection keeps its stored name below */ }
        const name = unescapeText(page.match(/<title>([^<]*)<\/title>/)?.[1] || '')
          .replace(/\s*\|\s*(Key Ideas|Deepstash).*$/, '').trim();
        const bookRefs = [...page.matchAll(/\/book\/(\d+)\/([a-z0-9-]+)/g)].map((m) => [m[1], m[2]]);
        return { cid, url, name, bookRefs };
      });
      const collMap = new Map();
      const unionRefs = new Map();
      const nameByCid = new Map();
      for (const entry of fetched) {
        if (!entry || entry.error) continue;
        if (entry.name) nameByCid.set(entry.cid, entry.name);
        for (const [bid, slug] of entry.bookRefs) {
          if (!unionRefs.has(bid)) unionRefs.set(bid, slug);
          if (!collMap.has(bid)) collMap.set(bid, new Set());
          collMap.get(bid).add(entry.cid);
        }
      }
      const unionFresh = [...unionRefs.entries()].filter(([bid]) => !known.has(bid));
      for (const [bid, slug] of unionFresh.slice(0, 25)) {
        const item = await fetchMeta(`https://deepstash.com/book/${bid}/${slug}`);
        if (item) { catalogue.push({ ...item, collections: [...(collMap.get(bid) || [])].sort() }); known.add(bid); }
      }
      for (const book of catalogue) {
        const tags = [...(collMap.get(String(book.id)) || [])].sort();
        if (JSON.stringify(tags) !== JSON.stringify(book.collections || [])) {
          book.collections = tags;
          changed = true;
        }
      }
      const counts = new Map();
      for (const book of catalogue) for (const cid of (book.collections || [])) counts.set(cid, (counts.get(cid) || 0) + 1);
      const previousNames = new Map(collections.map((c) => [String(c.id), c.name]));
      collections = fetched
        .filter((entry) => entry && !entry.error)
        .map((entry) => ({
          id: entry.cid,
          name: entry.name || previousNames.get(String(entry.cid)) || entry.cid,
          url: entry.url,
          count: counts.get(entry.cid) || 0,
        }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      changed = true;
    }

    // Paladin featured characters (public /stories showcase) — cheap
    // one-fetch refresh so the strip stays current.
    try {
      const palRes = await fetch('https://learnpaladin.com/stories', {
        headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20000),
      });
      if (palRes.ok) {
        const palHtml = await palRes.text();
        const seenImgs = new Set();
        const chars = [];
        for (const match of palHtml.matchAll(/https:\/\/static\.learnpaladin\.com\/characters\/cards\/([a-z0-9_]+)-\d+\.png/g)) {
          const img = match[0];
          if (seenImgs.has(img)) continue;
          seenImgs.add(img);
          const name = match[1].split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
          chars.push({ name, img });
        }
        if (chars.length && JSON.stringify(chars.map((c) => c.img)) !== JSON.stringify(paladinCharacters.map((c) => c.img))) {
          paladinCharacters = chars;
          changed = true;
        }
      }
    } catch { /* characters refresh is best-effort */ }

    if (!changed) return null;
    const seen = new Set();
    catalogue = catalogue.filter((item) => (seen.has(String(item.id)) ? false : (seen.add(String(item.id)), true)));
    const topicCounts = new Map();
    for (const book of catalogue) for (const slug of book.topics || []) topicCounts.set(slug, (topicCounts.get(slug) || 0) + 1);
    const topics = [...topicCounts.entries()]
      .map(([slug, count]) => ({ slug, name: TOPIC_NAME_OVERRIDES[slug] || slug.charAt(0).toUpperCase() + slug.slice(1), count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    await writeJson(lessonsPath, {
      updatedAt: new Date().toISOString().slice(0, 10),
      source: 'Deepstash (deepstash.com)',
      note: 'Catalogue metadata from Deepstash public sitemaps (books + collections) and embedded book objects. Lesson text opens live from Deepstash.',
      collections,
      topics,
      paladinCharacters,
      lessons: catalogue,
    });
    console.log(`Lessons catalogue: ${catalogue.length} books, ${collections.length} collections.`);
    return new Date().toISOString();
  } catch (error) {
    console.warn(`Lessons sync failed: ${error?.message || error}`);
    return null;
  }
}

async function writePodcastPlan() {
  const shows = PODCAST_SHOWS
    .filter((show) => show && show.feedUrl)
    .map((show) => ({ id: show.id, name: show.name, feedUrl: show.feedUrl }));
  await writeJson(path.join(DATA, 'podcast-plan.json'), {
    updatedAt: new Date().toISOString(),
    shows,
  });
  console.log(`Podcast plan: ${shows.length} shows.`);
}

async function writeCrawlPlan() {
  const feedById = new Map(FEEDS.filter((feed) => feed && feed.url).map((feed) => [feed.id, feed]));
  const topicFeeds = new Map();
  const topics = [];
  for (const topic of TOPICS) {
    if (!topic || topic.type || topic.custom) continue;
    const feedIds = (topic.feeds || []).filter((id) => feedById.has(id));
    if (!feedIds.length) continue;
    topics.push({
      id: topic.id,
      label: topic.label || topic.id,
      title: topic.title || '',
      feeds: feedIds,
      keywords: topic.keywords || [],
      limit: topic.limit || 0,
      maxAgeHours: Number(topic.maxAgeHours) > 0 ? Number(topic.maxAgeHours) : 24,
      video: Boolean(topic.video),
      allowVideo: Boolean(topic.allowVideo),
      country: Boolean(topic.country),
      magazine: Boolean(topic.magazine),
      briefing: Boolean(topic.briefing),
    });
    for (const id of feedIds) {
      if (!topicFeeds.has(id)) topicFeeds.set(id, []);
      topicFeeds.get(id).push(topic.id);
    }
  }
  const feeds = [...topicFeeds.keys()].map((id) => {
    const feed = feedById.get(id);
    return {
      id: feed.id,
      name: feed.name,
      url: feed.url,
      domain: feed.domain || normalizeDomain(feed.url),
      video: Boolean(feed.video),
      googleNews: Boolean(feed.googleNews),
      timeOffsetHours: Number(feed.timeOffsetHours) || 0,
      topics: topicFeeds.get(id),
    };
  });
  await writeJson(path.join(DATA, 'crawl-plan.json'), {
    updatedAt: new Date().toISOString(),
    feeds,
    topics,
  });
  console.log(`Crawl plan: ${feeds.length} feeds across ${topics.length} desks.`);
}

async function writeFeedIndex() {
  const feeds = FEEDS
    .filter((feed) => feed && feed.url)
    .map((feed) => ({ id: feed.id, name: feed.name, url: feed.url, video: Boolean(feed.video) }));
  await writeJson(path.join(DATA, 'feeds.json'), {
    updatedAt: new Date().toISOString(),
    feeds,
  });
  console.log(`Feed index: ${feeds.length} feeds.`);
}

async function refreshMagazineOnly() {
  const topic = TOPICS.find((item) => item.id === 'magazine');
  if (!topic) throw new Error('Magazine topic is not configured');
  const newsPath = path.join(DATA, 'news.json');
  const versionPath = path.join(DATA, 'version.json');
  const snapshot = JSON.parse(await readFile(newsPath, 'utf8'));
  let publisherCache = {};
  try { publisherCache = JSON.parse(await readFile(PUBLISHER_CACHE, 'utf8')); } catch { /* first run */ }
  const feeds = topic.feeds.map((id) => FEEDS.find((feed) => feed.id === id)).filter(Boolean);
  const feedResults = new Map();
  await pool(feeds, 6, async (feed) => {
    try {
      const articles = await fetchFeed(feed);
      feedResults.set(feed.id, { ok: true, articles });
      console.log(`  ${feed.name}: ${articles.length}`);
    } catch (error) {
      feedResults.set(feed.id, { ok: false, articles: [], error: error?.message || 'Unavailable' });
      console.warn(`  ${feed.name}: ${error?.message || 'failed'}`);
    }
  });
  await resolveGoogleFeedArticles(feedResults, publisherCache);
  await writeJson(PUBLISHER_CACHE, publisherCache);
  const topicArticles = [];
  const results = [];
  for (const feedId of topic.feeds) {
    const feed = FEEDS.find((item) => item.id === feedId);
    if (!feed) continue;
    const result = feedResults.get(feedId) || { ok: false, articles: [], error: 'Not fetched' };
    const usable = (result.articles || []).filter((article) => !article.discard);
    topicArticles.push(...usable);
    results.push({ feedId, name: feed.name, ok: result.ok, count: usable.length, error: result.error });
  }
  const topicLimit = Number(topic.limit) > 0 ? Math.min(Number(topic.limit), TOPIC_LIMIT) : TOPIC_LIMIT;
  const articles = balanceBySource(
    freshArticles(dedupe(topicArticles).sort((left, right) => (Date.parse(right.pubDate) || 0) - (Date.parse(left.pubDate) || 0))),
    topicLimit,
    true,
  );
  snapshot.magazine = { updatedAt: new Date().toISOString(), results, articles };
  await writeJson(newsPath, snapshot);
  let version = {};
  try { version = JSON.parse(await readFile(versionPath, 'utf8')); } catch { /* first run */ }
  version.news = new Date().toISOString();
  await writeJson(versionPath, version);
  console.log(`MAGAZINE: ${articles.length} stories from ${new Set(articles.map((article) => article.source)).size} sources`);
}

async function refreshTopicsOnly(topicIds) {
  const wanted = new Set(topicIds);
  const topics = TOPICS.filter((topic) => wanted.has(topic.id) && !topic.type);
  if (!topics.length) throw new Error('No matching topics');
  const newsPath = path.join(DATA, 'news.json');
  const versionPath = path.join(DATA, 'version.json');
  const snapshot = JSON.parse(await readFile(newsPath, 'utf8'));
  let publisherCache = {};
  try { publisherCache = JSON.parse(await readFile(PUBLISHER_CACHE, 'utf8')); } catch { /* first run */ }
  const feeds = [...new Set(topics.flatMap((topic) => topic.feeds))]
    .map((id) => FEEDS.find((feed) => feed.id === id))
    .filter(Boolean);
  const feedResults = new Map();
  await pool(feeds, 6, async (feed) => {
    try {
      const articles = await fetchFeed(feed);
      feedResults.set(feed.id, { ok: true, articles });
      console.log(`  ${feed.name}: ${articles.length}`);
    } catch (error) {
      feedResults.set(feed.id, { ok: false, articles: [], error: error?.message || 'Unavailable' });
      console.warn(`  ${feed.name}: ${error?.message || 'failed'}`);
    }
  });
  await resolveGoogleFeedArticles(feedResults, publisherCache);
  await writeJson(PUBLISHER_CACHE, publisherCache);
  for (const topic of topics) {
    const topicArticles = [];
    const results = [];
    for (const feedId of topic.feeds) {
      const feed = FEEDS.find((item) => item.id === feedId);
      if (!feed) continue;
      const result = feedResults.get(feedId) || { ok: false, articles: [], error: 'Not fetched' };
      const usable = (result.articles || []).filter((article) => !article.discard);
      topicArticles.push(...usable);
      results.push({ feedId, name: feed.name, ok: result.ok, count: usable.length, error: result.error });
    }
    const topicLimit = Number(topic.limit) > 0 ? Math.min(Number(topic.limit), TOPIC_LIMIT) : TOPIC_LIMIT;
    const filtered = (topic.magazine || topic.video
      ? topicArticles
      : topicArticles.filter((article) => !isPaywalledDomain(article.domain || article.url)))
      .filter((article) => topic.id !== 'lifestyle' || !isSmokingArticle(article));
    const sorted = dedupe(filtered, { titleMatch: !topic.video }).sort((left, right) => (Date.parse(right.pubDate) || 0) - (Date.parse(left.pubDate) || 0));
    const articles = balanceBySource(
      freshTopicArticles(topic, sorted),
      topicLimit,
      Boolean(topic.magazine || topic.video),
    );
    snapshot[topic.id] = { updatedAt: new Date().toISOString(), results, articles };
    console.log(`${topic.label}: ${articles.length} stories from ${new Set(articles.map((article) => article.source)).size} sources`);
  }
  await writeJson(newsPath, snapshot);
  let version = {};
  try { version = JSON.parse(await readFile(versionPath, 'utf8')); } catch { /* first run */ }
  version.news = new Date().toISOString();
  await writeJson(versionPath, version);
  await writeCrawlPlan();
}

async function refreshPodcastsOnly(onlyIds = null) {
  const previous = JSON.parse(await readFile(path.join(DATA, 'podcasts.json'), 'utf8').catch(() => '{}'));
  const previousById = new Map((previous.shows || []).map((show) => [show.id, show]));
  const only = onlyIds?.length ? new Set(onlyIds) : null;
  const shows = [];
  for (const show of PODCAST_SHOWS) {
    if (only && !only.has(show.id)) {
      shows.push(previousById.get(show.id) || { ...show, episodes: [] });
      continue;
    }
    if (!show.feedUrl) {
      shows.push({ ...show, episodes: [] });
      continue;
    }
    let episodes = null;
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const response = await fetch(show.feedUrl, {
          headers: { 'User-Agent': attempt === 0 ? USER_AGENT : 'Mozilla/5.0', Accept: '*/*' },
          signal: AbortSignal.timeout(60000),
          redirect: 'follow',
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        episodes = parsePodcastFeed(await response.text(), show);
        break;
      } catch (error) {
        lastError = error;
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 2500));
      }
    }
    if (episodes) {
      shows.push({ ...show, episodes });
      console.log(`${show.name}: ${episodes.length} episodes`);
    } else {
      const prior = previousById.get(show.id)?.episodes || [];
      console.warn(`${show.name} podcast failed: ${lastError?.message || lastError}; keeping ${prior.length} previous episodes`);
      shows.push({ ...show, episodes: prior });
    }
  }
  await writeJson(path.join(DATA, 'podcasts.json'), { updatedAt: new Date().toISOString(), shows });
  await writePodcastPlan();
  const versionPath = path.join(DATA, 'version.json');
  let version = {};
  try { version = JSON.parse(await readFile(versionPath, 'utf8')); } catch { /* first run */ }
  version.podcasts = new Date().toISOString();
  await writeJson(versionPath, version);
  console.log(`Podcasts: ${shows.length} shows`);
}

async function main() {
  await mkdir(DATA, { recursive: true });
  const topicsArg = process.argv.find((arg) => arg.startsWith('--topics-only='));
  if (topicsArg) {
    const ids = topicsArg.split('=')[1].split(',').map((id) => id.trim()).filter(Boolean);
    await refreshTopicsOnly(ids);
    return;
  }
  const podcastsArg = process.argv.find((arg) => arg.startsWith('--podcasts-only='));
  if (podcastsArg) {
    const ids = podcastsArg.split('=')[1].split(',').map((id) => id.trim()).filter(Boolean);
    await refreshPodcastsOnly(ids);
    return;
  }
  if (process.argv.includes('--podcasts-only')) {
    await refreshPodcastsOnly();
    return;
  }
  if (process.argv.includes('--magazine-only')) {
    await refreshMagazineOnly();
    return;
  }
  if (process.argv.includes('--live-only')) {
    await resolveLiveTv();
    return;
  }
  if (process.argv.includes('--oa-only')) {
    const snapshot = JSON.parse(await readFile(path.join(DATA, 'news.json'), 'utf8'));
    const previousVersion = JSON.parse(await readFile(path.join(DATA, 'version.json'), 'utf8').catch(() => '{}'));
    await resolveResearchOpenAccess(snapshot);
    await writeJson(path.join(DATA, 'news.json'), snapshot);
    await writeJson(path.join(DATA, 'version.json'), {
      news: new Date().toISOString(),
      podcasts: previousVersion.podcasts || new Date().toISOString(),
      lessons: previousVersion.lessons || null,
      // The art wall rotates on its own schedule; keep its stamp.
      art: previousVersion.art || null,
    });
    console.log('Open-access pass complete.');
    return;
  }
  const imageCache = JSON.parse(await readFile(IMAGE_CACHE, 'utf8').catch(() => '{}'));
  const publisherCache = JSON.parse(await readFile(PUBLISHER_CACHE, 'utf8').catch(() => '{}'));
  const previousVersion = JSON.parse(await readFile(path.join(DATA, 'version.json'), 'utf8').catch(() => '{}'));
  const pruneBefore = Date.now() - 30 * 24 * 60 * 60 * 1000;
  for (const [url, entry] of Object.entries(imageCache)) {
    if (!entry || Number(entry.at || 0) < pruneBefore) delete imageCache[url];
  }
  for (const [id, entry] of Object.entries(publisherCache)) {
    if (!entry || Number(entry.at || 0) < pruneBefore) delete publisherCache[id];
  }

  const usedFeedIds = [...new Set(TOPICS.flatMap((topic) => topic.feeds || []))];
  const feeds = usedFeedIds.map((id) => FEEDS.find((feed) => feed.id === id)).filter(Boolean);
  console.log(`Fetching ${feeds.length} feeds for ${TOPICS.filter((topic) => !topic.type).length} topics…`);

  const feedResults = new Map();
  await pool(feeds, 6, async (feed) => {
    try {
      const articles = await fetchFeed(feed);
      feedResults.set(feed.id, { ok: true, articles });
      console.log(`  ${feed.name}: ${articles.length}`);
    } catch (error) {
      feedResults.set(feed.id, { ok: false, articles: [], error: error?.message || 'Unavailable' });
      console.warn(`  ${feed.name}: ${error?.message || 'failed'}`);
    }
  });

  await resolveGoogleFeedArticles(feedResults, publisherCache);
  await writeJson(PUBLISHER_CACHE, publisherCache);

  const snapshot = {};
  for (const topic of TOPICS) {
    if (topic.type) continue;
    const topicArticles = [];
    const results = [];
    for (const feedId of topic.feeds) {
      const feed = FEEDS.find((item) => item.id === feedId);
      if (!feed) continue;
      const result = feedResults.get(feedId) || { ok: false, articles: [], error: 'Not fetched' };
      const usable = (result.articles || []).filter((article) => !article.discard);
      topicArticles.push(...usable);
      results.push({
        feedId,
        name: feed.name,
        ok: result.ok,
        count: usable.length,
        error: result.error,
      });
    }
    const topicLimit = Number(topic.limit) > 0 ? Math.min(Number(topic.limit), TOPIC_LIMIT) : TOPIC_LIMIT;
    const freeTopicArticles = topic.magazine
      ? topicArticles
      : topicArticles.filter((article) => !isPaywalledDomain(article.domain || article.url));
    const researchArticles = topic.research ? freeTopicArticles.filter((article) => !isResearchFrontMatter(article)) : freeTopicArticles;
    const sortedArticles = dedupe(researchArticles).sort((left, right) => (Date.parse(right.pubDate) || 0) - (Date.parse(left.pubDate) || 0));
    const articles = balanceBySource(
      freshTopicArticles(topic, sortedArticles),
      topicLimit,
      Boolean(topic.magazine),
    );
    snapshot[topic.id] = {
      updatedAt: new Date().toISOString(),
      results,
      articles,
    };
    console.log(`${topic.label}: ${articles.length} stories`);
  }

  await resolveResearchOpenAccess(snapshot);

  const topicList = Object.entries(snapshot).map(([id, entry]) => ({ id, articles: entry.articles }))
    .filter((entry) => entry.articles.length);
  await enrichImages(topicList, imageCache);
  await writeJson(IMAGE_CACHE, imageCache);

  // Rebuild the arrays after enrichment so the snapshot includes the photos.
  for (const topic of TOPICS) {
    if (!snapshot[topic.id]) continue;
    const enriched = new Map();
    for (const entry of topicList) {
      if (entry.id !== topic.id) continue;
      for (const article of entry.articles) enriched.set(article.url, article);
    }
    snapshot[topic.id].articles = snapshot[topic.id].articles.map((article) => enriched.get(article.url) || article);
  }

  await writeJson(path.join(DATA, 'news.json'), snapshot);

  const podcastShows = [];
  const skipPodcasts = process.env.SKIP_PODCASTS === '1' || process.argv.includes('--skip-podcasts');
  for (const show of skipPodcasts ? [] : PODCAST_SHOWS) {
    if (!show.feedUrl) {
      podcastShows.push({ ...show, episodes: [] });
      continue;
    }
    try {
      const response = await fetch(show.feedUrl, {
        headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
        signal: AbortSignal.timeout(25000),
        redirect: 'follow',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const episodes = parsePodcastFeed(await response.text(), show);
      podcastShows.push({ ...show, episodes });
      console.log(`${show.name}: ${episodes.length} episodes`);
    } catch (error) {
      console.warn(`${show.name} podcast failed: ${error?.message || error}`);
      podcastShows.push({ ...show, episodes: [] });
    }
  }
  if (!skipPodcasts) {
    await writeJson(path.join(DATA, 'podcasts.json'), {
      updatedAt: new Date().toISOString(),
      shows: podcastShows,
    });
  }

  const lessonsVersion = await syncLessonsCatalogue();
  const newsVersion = new Date().toISOString();
  await writeJson(path.join(DATA, 'version.json'), {
    news: newsVersion,
    podcasts: skipPodcasts ? (previousVersion.podcasts || newsVersion) : newsVersion,
    lessons: lessonsVersion || previousVersion.lessons || null,
    // The art wall rotates on its own schedule; keep its stamp.
    art: previousVersion.art || null,
  });
  await writeFeedIndex();
  await writeCrawlPlan();
  await writePodcastPlan();

  await resolveLiveTv();

  // A bad merge once committed conflict markers into these files. Refuse to
  // leave the tree in that state: every published JSON file must parse.
  for (const name of ['news.json', 'image-cache.json', 'publisher-url-cache.json', 'podcast-plan.json', 'podcasts.json', 'live.json', 'audiobooks.json', 'lessons.json', 'version.json']) {
    try {
      JSON.parse(await readFile(path.join(DATA, name), 'utf8'));
    } catch (error) {
      throw new Error(`data/${name} is not valid JSON: ${error.message}`);
    }
  }

  const withImages = Object.values(snapshot).flatMap((entry) => entry.articles).filter((article) => article.imageUrl).length;
  const total = Object.values(snapshot).flatMap((entry) => entry.articles).length;
  console.log(`Done. ${total} topic stories, ${withImages} with photos.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
