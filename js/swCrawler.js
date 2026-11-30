/**
 * swCrawler.js — background feed crawler loaded by the service worker.
 *
 * The service worker cannot run the app's ES modules (they depend on
 * localStorage), so this classic script keeps its own tiny proxy waterfall and
 * stores the raw feed text in Cache Storage. The page reads that cache in
 * feedService.js, parses it with the normal parser and shows fresh headlines
 * without waiting for a proxy round-trip.
 *
 * Runs from:
 *   - periodic background sync (installed PWA, app closed)
 *   - a one-off sync event
 *   - a "crawl-now" message when the app is sent to the background
 */

(function backgroundCrawler() {
  const FEEDS_CACHE = 'newsreader-feeds-v1';
  const INDEX_URL = new URL('./data/feeds.json', self.location.href).href;
  const STATE_URL = new URL('./__crawler-state__', self.location.href).href;
  const BATCH_SIZE = 40;
  const SHORT_BATCH = 16;
  const DEADLINE_MS = 4 * 60 * 1000;
  const CONCURRENCY = 6;

  const PROXIES = [
    {
      name: 'direct',
      timeoutMs: 5000,
      url: (target) => target,
      read: (response) => response.text(),
    },
    {
      // Jina Reader returns raw XML and sends CORS headers, so it is the most
      // reliable fallback when the public proxies are down or rate-limited.
      name: 'jina',
      timeoutMs: 30000,
      headers: { 'X-Return-Format': 'text' },
      url: (target) => `https://r.jina.ai/${target}`,
      read: (response) => response.text(),
    },
    {
      name: 'allorigins-raw',
      timeoutMs: 5000,
      url: (target) => `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`,
      read: (response) => response.text(),
    },
    {
      name: 'allorigins',
      timeoutMs: 5000,
      url: (target) => `https://api.allorigins.win/get?url=${encodeURIComponent(target)}`,
      read: async (response) => {
        const payload = await response.json();
        if (typeof payload?.contents === 'string') return payload.contents;
        throw new Error('Proxy returned no contents');
      },
    },
    {
      name: 'codetabs',
      timeoutMs: 4000,
      url: (target) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(target)}`,
      read: (response) => response.text(),
    },
  ];

  async function fetchWithTimeout(url, options, ms) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchFeedText(target, budget = { jina: 12 }) {
    let lastError = null;
    for (const proxy of PROXIES) {
      if (proxy.name === 'jina') {
        if (budget.jina <= 0) continue;
        budget.jina -= 1;
      }
      try {
        const response = await fetchWithTimeout(
          proxy.url(target),
          {
            headers: { Accept: 'application/rss+xml, application/xml, text/xml, */*', ...(proxy.headers || {}) },
            cache: 'no-cache',
          },
          proxy.timeoutMs,
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = await proxy.read(response);
        if (text && text.length > 200) return text;
        throw new Error('Empty feed');
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('Feed unavailable');
  }

  async function readCursor(cache) {
    try {
      const response = await cache.match(STATE_URL);
      if (!response) return 0;
      const state = await response.json();
      return Number(state?.cursor) || 0;
    } catch {
      return 0;
    }
  }

  async function crawlBatch({ batch = BATCH_SIZE } = {}) {
    const startedAt = Date.now();
    let index;
    try {
      const response = await fetchWithTimeout(INDEX_URL, { cache: 'no-cache' }, 15000);
      if (!response.ok) return { crawled: 0, reason: 'no-index' };
      index = await response.json();
    } catch {
      return { crawled: 0, reason: 'no-index' };
    }
    const feeds = (index?.feeds || []).filter((feed) => feed && feed.url);
    if (!feeds.length) return { crawled: 0, reason: 'empty-index' };

    const cache = await caches.open(FEEDS_CACHE);
    const cursor = await readCursor(cache);
    const limit = Math.max(1, Math.min(batch, feeds.length));
    const slice = [];
    for (let i = 0; i < limit; i += 1) slice.push(feeds[(cursor + i) % feeds.length]);

    let crawled = 0;
    let next = 0;
    const MAX_STORED_BYTES = 512 * 1024;
    const jinaBudget = { jina: 12 };
    async function worker() {
      while (next < slice.length) {
        if (Date.now() - startedAt > DEADLINE_MS) return;
        const feed = slice[next];
        next += 1;
        try {
          const text = await fetchFeedText(feed.url, jinaBudget);
          if (text.length > MAX_STORED_BYTES) continue;
          await cache.put(feed.url, new Response(text, {
            headers: {
              'Content-Type': 'application/xml; charset=utf-8',
              'X-Crawled-At': String(Date.now()),
              'X-Crawled-Name': encodeURIComponent(feed.name || ''),
            },
          }));
          crawled += 1;
        } catch {
          // Leave the previous copy in place; the next pass retries.
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, slice.length) }, worker));

    // Drop copies nobody will read again so the cache cannot grow forever.
    try {
      const cutoff = Date.now() - 6 * 60 * 60 * 1000;
      const keys = await cache.keys();
      await Promise.all(keys.map(async (request) => {
        if (request.url === STATE_URL) return;
        const response = await cache.match(request);
        const at = Number(response?.headers.get('X-Crawled-At') || 0);
        if (at && at < cutoff) await cache.delete(request);
      }));
    } catch {
      // Pruning is best-effort.
    }

    const nextCursor = (cursor + slice.length) % feeds.length;
    try {
      await cache.put(STATE_URL, new Response(JSON.stringify({
        cursor: nextCursor,
        total: feeds.length,
        crawled,
        updatedAt: Date.now(),
      }), { headers: { 'Content-Type': 'application/json' } }));
    } catch {
      // Cache quota issues are non-fatal.
    }
    return { crawled, total: feeds.length, cursor: nextCursor };
  }

  self.NewsCrawler = { crawlBatch, crawlShort: () => crawlBatch({ batch: SHORT_BATCH }), FEEDS_CACHE };
})();
