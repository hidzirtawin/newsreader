/**
 * Tawin Newsreader service worker.
 * Keeps the app shell and bundled editions available offline while letting
 * live feeds and streams go straight to the network.
 */

const VERSION = 'newsreader-v358';
const SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/piperVoice.js',
  './js/piperWorker.js',
  './js/config.js',
  './js/store.js',
  './js/feedService.js',
  './js/outletDirectory.js',
  './js/archive.js',
  './js/library.js',
  './js/swCrawler.js',
  './js/podcast-downloads.js',
  './js/speech-queue/speech-queue.js',
  './js/speech-queue/highlighter.js',
  './js/speech-queue/text-normalize.js',
  './js/speech-queue/clip-cache.js',
  './js/speech-queue/worker-synthesizer.js',
  './js/speech-queue/speech-worker.js',
  './js/vendor/Readability.js',
  './js/vendor/hls.min.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-32.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

importScripts('./js/swCrawler.js');

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.allSettled(SHELL.map(async (path) => {
      try {
        const response = await fetch(new Request(path, { cache: 'reload' }));
        if (response.ok) await cache.put(path, response);
      } catch { /* keep the old shell when offline */ }
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => client.postMessage({ type: 'sw-updated', version: VERSION }));
  })());
});

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return (await cache.match(request)) || (fallbackUrl ? cache.match(fallbackUrl) : null) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone());
  return response;
}


function escapeAttribute(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

async function proxyFeed(request) {
  const headers = { 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-store' };
  try {
    const form = await request.formData();
    const target = String(form.get('url') || '');
    if (!/^https?:\/\//i.test(target)) {
      return new Response('Invalid feed URL', { status: 400, headers });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(target, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'application/rss+xml, application/xml, text/xml, */*',
        },
        signal: controller.signal,
        redirect: 'follow',
      });
      if (!response.ok) return new Response('', { status: response.status, headers });
      const text = (await response.text()).slice(0, 5000000);
      return new Response(text, { status: 200, headers });
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    return new Response('', { status: 502, headers });
  }
}

async function proxyReader(request) {
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
  try {
    const form = await request.formData();
    const target = String(form.get('url') || '');
    const provider = String(form.get('provider') || 'jina');
    const responseFormat = String(form.get('format') || 'html') === 'text' ? 'text' : 'html';
    if (!/^https?:\/\//i.test(target)) {
      return new Response('<h1>Invalid article URL</h1>', { status: 400, headers });
    }

    const fetchJina = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch('https://r.jina.ai/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: new URLSearchParams({ url: target, respondWith: responseFormat, base: 'final' }).toString(),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Reader service HTTP ${response.status}`);
        return await response.text();
      } finally {
        clearTimeout(timer);
      }
    };

    const fetchJinaViaWallhop = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 40000);
      try {
        const response = await fetch('https://r.jina.ai/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: new URLSearchParams({
            url: `https://wallhop.io/raw/${target}`,
            respondWith: 'text',
          }).toString(),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Reader service HTTP ${response.status}`);
        return await response.text();
      } finally {
        clearTimeout(timer);
      }
    };

    const fetchWallhop = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        const response = await fetch(`https://wallhop.io/raw/${target}`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`WallHop HTTP ${response.status}`);
        return await response.text();
      } finally {
        clearTimeout(timer);
      }
    };

    let html = '';
    let usedProvider = '';
    if (provider === 'jina-wallhop') {
      try {
        html = await fetchJinaViaWallhop();
        usedProvider = 'jina-via-wallhop';
      } catch {
        try {
          html = await fetchJina();
          usedProvider = 'jina';
        } catch {
          html = await fetchWallhop();
          usedProvider = 'wallhop';
        }
      }
    } else if (provider === 'wallhop') {
      try {
        html = await fetchWallhop();
        usedProvider = 'wallhop';
        const blocked = !html || html.length < 1500 || /(are you a robot|security verification|access denied)/i.test(html.slice(0, 12000));
        if (blocked) {
          html = await fetchJinaViaWallhop();
          usedProvider = 'jina-via-wallhop';
        }
      } catch {
        try {
          html = await fetchJinaViaWallhop();
          usedProvider = 'jina-via-wallhop';
        } catch {
          html = await fetchJina();
          usedProvider = 'jina';
        }
      }
    } else {
      try {
        html = await fetchJina();
        usedProvider = 'jina';
      } catch (jinaError) {
        // Jina blocks some domains outright (space.com, Al Jazeera and
        // others). WallHop can still read them, but its raw endpoint does
        // not send CORS headers, so route the fetch through Jina instead.
        try {
          html = await fetchJinaViaWallhop();
          usedProvider = 'jina-via-wallhop';
        } catch {
          try {
            html = await fetchWallhop();
            usedProvider = 'wallhop';
          } catch {
            throw jinaError;
          }
        }
      }
    }

    if (!html || html.length < 200) throw new Error('Reader service returned no article');
    html = html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<script\b[^>]*\/>/gi, '')
      .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '');
    if (!/<base\s/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, `<head$1><base href="${escapeAttribute(target)}">`);
    }
    return new Response(html, {
      headers: {
        ...headers,
        'X-Reader-Provider': usedProvider || provider,
        'Content-Security-Policy': "default-src 'self' https: data: blob:; script-src 'none'; style-src 'self' https: 'unsafe-inline'; img-src 'self' https: data: blob:; font-src 'self' https: data:; media-src 'self' https:; connect-src 'self' https:; frame-src 'none';",
      },
    });
  } catch (error) {
    return new Response(`<h1>Reader unavailable</h1><p>${escapeAttribute(error?.message || 'Unknown error')}</p>`, {
      status: 502,
      headers,
    });
  }
}

/* ------------------------------------------------------------------ */
/* Background crawl                                                    */
/* ------------------------------------------------------------------ */

async function runBackgroundCrawl(short = false) {
  if (!self.NewsCrawler) return;
  try {
    self.__lastCrawl = short
      ? await self.NewsCrawler.crawlShort()
      : await self.NewsCrawler.crawlBatch();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => client.postMessage({ type: 'crawl-finished', state: self.__lastCrawl }));
  } catch {
    // Network hiccups are expected; the next scheduled pass retries.
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'news-crawl') event.waitUntil(runBackgroundCrawl());
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'news-crawl') event.waitUntil(runBackgroundCrawl());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'crawl-now') event.waitUntil(runBackgroundCrawl(true));
  if (data.type === 'crawl-status') {
    event.source?.postMessage({ type: 'crawl-status', state: self.__lastCrawl || null });
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/reader-frame')) {
    event.respondWith(proxyReader(request));
    return;
  }
  if (request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/reader-feed')) {
    event.respondWith(proxyFeed(request));
    return;
  }
  if (request.method !== 'GET') return;
  if (url.origin !== self.location.origin) {
    // Delta slices + version markers from the Worker: network-first with
    // cache fallback so the last-seen desk stays readable offline.
    if (url.hostname.endsWith('.workers.dev') && /\/data\/(news|version|lessons)\.json$/.test(url.pathname)) {
      event.respondWith(networkFirst(request));
    }
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, './index.html'));
    return;
  }

  if (/\/data\/(news|podcasts|live|audiobooks|lessons)\.json$/.test(url.pathname)) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (/\.(css|js|mjs)$/.test(url.pathname)) {
    // Code and configuration update on the next load instead of waiting for
    // a new service-worker cache to activate.
    event.respondWith(networkFirst(request));
    return;
  }

  if (/\.(svg|png|ico|jpe?g|webmanifest)$/.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});
