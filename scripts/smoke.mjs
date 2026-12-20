#!/usr/bin/env node
/**
 * Smoke tests for Tawin Newsreader.
 *
 * Static checks run with plain fetch. Browser checks use Playwright when it is
 * installed. Run against production by default, or a local server:
 *
 *   npm run smoke
 *   SMOKE_URL=http://localhost:8765 npm run smoke
 */

import assert from 'node:assert/strict';

const BASE = (process.env.SMOKE_URL || 'https://hidzirtawin.github.io/newsreader/').replace(/\/?$/, '/');
const REMOTE = 'https://newsreader-crawler.hidzir215.workers.dev';
const results = [];

function pass(name, detail = '') {
  results.push({ name, ok: true, detail });
  console.log(`  ok  ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name, error) {
  results.push({ name, ok: false, detail: String(error?.message || error) });
  console.error(`FAIL  ${name} — ${error?.message || error}`);
}

async function check(name, run) {
  try {
    const detail = await run();
    pass(name, typeof detail === 'string' ? detail : '');
  } catch (error) {
    fail(name, error);
  }
}

async function fetchJson(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
  assert.ok(response.ok, `${url} returned HTTP ${response.status}`);
  return response.json();
}

async function staticChecks() {
  await check('app shell', async () => {
    const response = await fetch(BASE, { signal: AbortSignal.timeout(20_000) });
    assert.ok(response.ok, `HTTP ${response.status}`);
    const html = await response.text();
    assert.match(html, /Tawin Newsreader/);
    return 'HTML loaded';
  });

  await check('service worker version', async () => {
    const response = await fetch(`${BASE}sw.js`, { signal: AbortSignal.timeout(20_000) });
    assert.ok(response.ok, `HTTP ${response.status}`);
    const text = await response.text();
    const version = text.match(/const VERSION = '([^']+)'/)?.[1];
    assert.ok(version, 'VERSION missing');
    return version;
  });

  await check('news edition', async () => {
    const data = await fetchJson(`${BASE}data/news.json`);
    const desks = Object.keys(data);
    assert.ok(desks.length >= 100, `only ${desks.length} desks`);
    return `${desks.length} desks`;
  });

  await check('image cache', async () => {
    const data = await fetchJson(`${BASE}data/image-cache.json`);
    assert.ok(Object.keys(data).length > 100, 'image cache too small');
    return `${Object.keys(data).length} images`;
  });

  await check('publisher URL cache', async () => {
    const data = await fetchJson(`${BASE}data/publisher-url-cache.json`);
    assert.ok(Object.keys(data).length > 100, 'publisher cache too small');
    return `${Object.keys(data).length} links`;
  });

  await check('podcast plan', async () => {
    const data = await fetchJson(`${BASE}data/podcast-plan.json`);
    assert.ok(Array.isArray(data.shows) && data.shows.length >= 400, `only ${data.shows?.length || 0} shows`);
    return `${data.shows.length} feeds`;
  });

  await check('audiobook catalogue', async () => {
    const data = await fetchJson(`${BASE}data/audiobooks.json`);
    assert.ok(Array.isArray(data.books) && data.books.length >= 20, `only ${data.books?.length || 0} books`);
    return `${data.books.length} books`;
  });

  await check('worker health', async () => {
    const data = await fetchJson(`${REMOTE}/health`);
    assert.equal(data.ok, true);
    return 'ok';
  });

  await check('worker source health', async () => {
    const data = await fetchJson(`${REMOTE}/source-health`);
    assert.ok(Number(data.total) > 0, 'no feed statuses');
    return `${data.ok}/${data.total} feeds`;
  });

  await check('worker rss feed cache', async () => {
    const target = encodeURIComponent('https://audioboom.com/channels/2399216.rss');
    const fetchRss = () => fetch(`${REMOTE}/rss?url=${target}`, {
      headers: { Origin: 'https://hidzirtawin.github.io', Referer: BASE },
      signal: AbortSignal.timeout(45_000),
    });
    const first = await fetchRss();
    assert.equal(first.status, 200, `first /rss HTTP ${first.status}`);
    const body = await first.text();
    const items = (body.match(/<item>/g) || []).length;
    assert.ok(items > 10, `only ${items} items in cached feed`);
    assert.ok(first.headers.get('x-cache'), 'missing x-cache header');
    const second = await fetchRss();
    assert.equal(second.status, 200, `second /rss HTTP ${second.status}`);
    await second.text();
    return `${items} items, cache ${first.headers.get('x-cache')}→${second.headers.get('x-cache')}`;
  });

  await check('worker radio track metadata', async () => {
    const target = encodeURIComponent('https://live.amperwave.net/direct/audacy-kroqfmaac-imc');
    const response = await fetch(`${REMOTE}/radio-meta?url=${target}`, {
      headers: { Origin: 'https://hidzirtawin.github.io', Referer: BASE },
      signal: AbortSignal.timeout(45_000),
    });
    assert.equal(response.status, 200, `HTTP ${response.status}`);
    const data = await response.json();
    assert.equal(data.ok, true, `not ok: ${data.error || 'unknown'}`);
    assert.ok(typeof data.title === 'string', 'missing title');
    assert.ok(response.headers.get('x-cache'), 'missing x-cache header');
    return data.title ? `“${data.title}”` : 'ok (silent block)';
  });

  await check('server speech audio', async () => {
    const text = encodeURIComponent('Newsreader smoke test.');
    const response = await fetch(`${REMOTE}/tts?voice=en_US-libritts_r-medium&speaker=0&rate=1&text=${text}`, {
      headers: {
        Origin: 'https://hidzirtawin.github.io',
        Referer: BASE,
      },
      signal: AbortSignal.timeout(45_000),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /audio\/mpeg/);
    const bytes = (await response.arrayBuffer()).byteLength;
    assert.ok(bytes > 1000, `only ${bytes} bytes`);
    return `${Math.round(bytes / 1024)} KB`;
  });
}

async function browserChecks() {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.log('  skip browser checks — run "npm install" to install Playwright');
    return;
  }
  const browser = await chromium.launch({
    headless: true,
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      localStorage.setItem('newsreader_listen_engine_v4', '1');
      localStorage.setItem('newsreader_listen_engine_v3', '1');
      localStorage.setItem('newsreader_listen_engine_v2', '1');
      localStorage.setItem('newsreader_piper_voice', 'server-libritts');
      localStorage.setItem('newsreader_piper_optin', '0');
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForTimeout(2200);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.news-card', { timeout: 30_000 });
    pass('browser boot', 'news cards rendered');

    await check('global search', async () => {
      await page.click('#globalSearchBtn');
      await page.fill('#globalSearchInput', 'Barefoot');
      await page.waitForTimeout(600);
      const count = await page.locator('.global-search-result').count();
      assert.ok(count > 0, 'no search results');
      await page.fill('#globalSearchInput', 'Atomic');
      await page.waitForSelector('[data-search-kind="lesson"]', { timeout: 45_000 });
      await page.click('#closeGlobalSearchBtn');
      return `${count} results + lessons`;
    });

    await check('rock station pack', async () => {
      await page.click('[data-quick-topic="radio"]');
      await page.waitForSelector('.station-card', { timeout: 15_000 });
      // The radio view can re-render while idle crawls run; wait until the
      // artist cards are attached so the counts below are stable.
      await page.waitForSelector('[data-station-id="er-eminem"]', { timeout: 15_000 }).catch(() => {});
      const cards = await page.locator('.station-card').count();
      assert.ok(cards >= 200, `only ${cards} stations`);
      const alt = await page.locator('[data-station-id="alt-987"]').count();
      const wmms = await page.locator('[data-station-id="wmms"]').count();
      assert.ok(alt === 1 && wmms === 1, 'KROQ peers missing');
      const planet = await page.locator('[data-station-id="planet-rock"]').count();
      const absolute = await page.locator('[data-station-id="absolute-radio"]').count();
      const nts = await page.locator('[data-station-id="nts1"]').count();
      assert.ok(planet === 1 && absolute === 1 && nts === 1, 'British rock stations missing');
      const bbc6 = await page.locator('[data-station-id="bbc-6-music"]').count();
      const bbcLondon = await page.locator('[data-station-id="bbc-radio-london"]').count();
      assert.ok(bbc6 === 1 && bbcLondon === 1, 'BBC stations missing');
      assert.ok(cards >= 280, `only ${cards} stations after BBC pack`);
      const punk = await page.locator('[data-station-id="idobi-radio"]').count();
      const irie = await page.locator('[data-station-id="irie-fm-jm"]').count();
      const bts = await page.locator('[data-station-id="er-bts"]').count();
      assert.ok(punk === 1 && irie === 1 && bts === 1, 'new genre stations missing');
      assert.ok(cards >= 320, `only ${cards} stations after genre packs`);
      const class95 = await page.locator('[data-station-id="class95"]').count();
      const blasts = await page.locator('[data-station-id="fm973-blasts"]').count();
      assert.ok(class95 === 1 && blasts === 1, 'meWATCH / SG online stations missing');
      assert.ok(cards >= 350, `only ${cards} stations after meWATCH pack`);
      const oasis = await page.locator('[data-station-id="er-oasis"]').count();
      const arctic = await page.locator('[data-station-id="er-arctic-monkeys"]').count();
      assert.ok(oasis === 1 && arctic === 1, '90s/00s artist radio missing');
      assert.ok(cards >= 370, `only ${cards} stations after artist packs`);
      const ikim = await page.locator('[data-station-id="ikimfm"]').count();
      const tembang = await page.locator('[data-station-id="sbfm-tembang"]').count();
      assert.ok(ikim === 1 && tembang === 1, 'Malaysian/Indonesian packs missing');
      assert.ok(cards >= 395, `only ${cards} stations after MY/ID packs`);
      const queen = await page.locator('[data-station-id="er-queen"]').count();
      const carp = await page.locator('[data-station-id="er-carpenters"]').count();
      assert.ok(queen === 1 && carp === 1, 'classic artist radio missing');
      assert.ok(cards >= 450, `only ${cards} stations after classic artist packs`);
      const eminem = await page.locator('[data-station-id="er-eminem"]').count();
      const calvin = await page.locator('[data-station-id="er-calvin-harris"]').count();
      const snoopFake = await page.locator('[data-station-id="snoop-dogg"]').count();
      assert.ok(eminem === 1 && calvin === 1, 'new pop/hip-hop artist radio missing');
      assert.ok(snoopFake === 0, 'fake bigFM slug station present');
      assert.ok(cards >= 495, `only ${cards} stations after new pop packs`);
      const ramones = await page.locator('[data-station-id="er-ramones"]').count();
      const love = await page.locator('[data-station-id="heart181"]').count();
      assert.ok(ramones === 1 && love === 1, 'Ramones/love songs radio missing');
      assert.ok(cards >= 500, `only ${cards} stations after Ramones/love packs`);
      const mozart = await page.locator('[data-station-id="mozart-radio"]').count();
      const avril = await page.locator('[data-station-id="er-avrillavigne"]').count();
      assert.ok(mozart === 1 && avril === 1, 'classical/pop-punk artist radio missing');
      assert.ok(cards >= 545, `only ${cards} stations after classical/pop-punk packs`);
      const thewho = await page.locator('[data-station-id="er-thewho"]').count();
      assert.ok(thewho === 1, 'Mods & 60s shelf missing');
      assert.ok(cards >= 545, `only ${cards} stations after Mods/EDM packs (fake bigFM slugs removed)`);
      const keane = await page.locator('[data-station-id="er-keane"]').count();
      const snowPatrol = await page.locator('[data-station-id="er-snow-patrol"]').count();
      assert.ok(keane === 1 && snowPatrol === 1, 'alt & art-rock artist radio missing');
      const muayThai = await page.locator('[data-station-id="fm95-lukthung"]').count();
      assert.ok(muayThai === 1, 'Muay Thai music station missing');
      const rodStewart = await page.locator('[data-station-id="er-rod-stewart"]').count();
      const soundtracks = await page.locator('[data-station-id="movie-soundtracks-radio"]').count();
      const poetry = await page.locator('[data-station-id="new-poetry-pops"]').count();
      assert.ok(rodStewart === 1 && soundtracks === 1 && poetry === 1, 'legends/soundtrack/poetry stations missing');
      const neilYoung = await page.locator('[data-station-id="er-neilyoung"]').count();
      const cream = await page.locator('[data-station-id="er-cream"]').count();
      assert.ok(neilYoung === 1 && cream === 1, 'classic rock generation stations missing');
      assert.ok(cards >= 615, `only ${cards} stations after classic-rock generation`);
      const moby = await page.locator('[data-station-id="er-moby"]').count();
      const daftPunk = await page.locator('[data-station-id="er-daftpunk"]').count();
      assert.ok(moby === 1 && daftPunk === 1, 'electronic/80s artist radio missing');
      const hot100 = await page.locator('[data-station-id="radio-hot-100"]').count();
      const nrjHits = await page.locator('[data-station-id="nrj-hits"]').count();
      assert.ok(hot100 === 1 && nrjHits === 1, 'top hits stations missing');
      const artistSection = await page.evaluate(() => {
        const section = [...document.querySelectorAll('.listen-region')]
          .find((el) => el.querySelector('.listen-section-title')?.textContent?.trim() === 'Artist Radio');
        return section ? section.querySelectorAll('.station-card').length : 0;
      });
      assert.ok(artistSection >= 200, `artist radio not grouped (${artistSection} in one section)`);
      const lebanon = await page.locator('[data-station-id="lb-liban-libre"]').count();
      const thai = await page.locator('[data-station-id="th-cool-fahrenheit"]').count();
      assert.ok(lebanon === 1 && thai === 1, 'Middle East / Thai pop stations missing');
      const offspring = await page.locator('[data-station-id="er-offspring"]').count();
      const pokerRadio = await page.locator('[data-station-id="good-morning-poker"]').count();
      assert.ok(offspring === 1 && pokerRadio === 1, 'punk/disney/poker radio missing');
      const dreamPop = await page.locator('[data-station-id="record-dream-pop"]').count();
      const somafmIndie = await page.locator('[data-station-id="somafm-indie-pop"]').count();
      assert.ok(dreamPop === 1 && somafmIndie === 1, 'psych & indie shelf missing');
      assert.ok(cards >= 710, `only ${cards} stations after psych/indie packs`);
      assert.ok(cards >= 560, `only ${cards} stations after alt/art-rock packs`);
      const nouvelle = await page.evaluate(() => {
        const section = [...document.querySelectorAll('.listen-region')].find((s) => s.querySelector('.listen-section-title')?.textContent?.trim() === 'Nouvelle Vague & Synth');
        if (!section) return 0;
        return section.querySelectorAll('.station-card').length;
      });
      assert.ok(nouvelle >= 40, `nouvelle vague pack has only ${nouvelle} stations`);
      const bieber = await page.locator('[data-station-id="er-justinbieber"]').count();
      const badBunny = await page.locator('[data-station-id="er-badbunny"]').count();
      assert.ok(bieber === 1 && badBunny === 1, 'pop/urban artist radio missing');
      assert.ok(cards >= 575, `only ${cards} stations after pop-similar packs`);
      await page.fill('[data-radio-search]', 'bbc london');
      await page.waitForTimeout(500);
      const londonVisible = await page.locator('[data-station-id="bbc-radio-london"]').isVisible();
      const kroqHidden = await page.locator('[data-station-id="kroq"]').isVisible();
      assert.ok(londonVisible && !kroqHidden, 'radio search "bbc london" filtering failed');
      await page.fill('[data-radio-search]', '');
      await page.waitForTimeout(300);
      assert.ok(await page.locator('[data-station-id="kroq"]').isVisible(), 'clearing radio search did not restore stations');
      // Pop artist channels — present, findable, and the artist block reads
      // alphabetically so any name is a short scroll away.
      for (const [id, query] of [['er-arianagrande', 'Ariana Grande'], ['er-katyperry', 'Katy Perry']]) {
        await page.fill('[data-radio-search]', query);
        await page.waitForTimeout(500);
        const visible = await page.locator(`[data-station-id="${id}"]`).isVisible();
        assert.ok(visible, `${query} radio is not findable`);
      }
      await page.fill('[data-radio-search]', '');
      await page.waitForTimeout(300);
      const artistOrder = await page.evaluate(() => {
        const section = [...document.querySelectorAll('.listen-region')]
          .find((s) => s.querySelector('.listen-section-title')?.textContent?.trim() === 'Artist Radio');
        if (!section) return [];
        return [...section.querySelectorAll('.station-name')].map((el) => el.textContent.trim());
      });
      assert.ok(artistOrder.length >= 200, `artist block has only ${artistOrder.length} stations`);
      const sorted = [...artistOrder].sort((a, b) => a.localeCompare(b));
      assert.ok(artistOrder.join('|') === sorted.join('|'), 'artist block is not alphabetical');
      // EDM & DJ — festival radio and the DJs' own channels.
      const edmRegion = await page.evaluate(() => {
        const section = [...document.querySelectorAll('.listen-region')]
          .find((s) => s.querySelector('.listen-section-title')?.textContent?.trim() === 'EDM & DJ Radio');
        return section ? section.querySelectorAll('.station-card').length : 0;
      });
      assert.ok(edmRegion >= 20, `EDM & DJ shelf has only ${edmRegion} stations`);
      for (const [id, query] of [['edm-tomorrowland', 'Tomorrowland'], ['edm-ncs', 'NCS Radio'], ['er-avicii', 'Avicii Radio'], ['dfm-tiesto', 'Tiësto Radio']]) {
        await page.fill('[data-radio-search]', query);
        await page.waitForTimeout(500);
        const visible = await page.locator(`[data-station-id="${id}"]`).isVisible();
        assert.ok(visible, `${query} is not findable`);
      }
      await page.fill('[data-radio-search]', '');
      await page.waitForTimeout(300);
      const arianaIndex = artistOrder.findIndex((name) => /Ariana Grande/i.test(name));
      const katyIndex = artistOrder.findIndex((name) => /Katy Perry/i.test(name));
      assert.ok(arianaIndex >= 0 && katyIndex >= 0, 'pop artist channels missing from the artist block');
      assert.ok(arianaIndex >= 0 && katyIndex >= 0 && katyIndex < artistOrder.length * 0.6, `artist channels are buried (Ariana ${arianaIndex}, Katy ${katyIndex} of ${artistOrder.length})`);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(600);
      const iphoneFit = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        vw: document.documentElement.clientWidth,
      }));
      assert.ok(iphoneFit.scrollW <= iphoneFit.vw + 1, `radio page overflows iPhone: ${iphoneFit.scrollW}px > ${iphoneFit.vw}px`);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.waitForTimeout(300);
      // Sports sub-nav (NBA, AFL, NRL, football…) — checked last because it
      // navigates away from the radio desk.
      const nbaPill = await page.evaluate(() => {
        document.querySelector('[data-nav-category="sports"]')?.click();
        document.querySelector('[data-topic="sports"]')?.click();
        return new Promise((resolve) => setTimeout(() => {
          resolve([...document.querySelectorAll('[data-sport-topic]')].some((el) => el.dataset.sportTopic === 'sport-nba'));
        }, 1500));
      });
      assert.ok(nbaPill, 'NBA missing from the Sports sub-nav');
      await page.click('[data-quick-topic="top"]');
      await page.waitForSelector('.news-card', { timeout: 15_000 });
      return `${cards} stations`;
    });

    await check('drive mode', async () => {
      await page.click('[data-quick-topic="radio"]');
      await page.waitForSelector('.station-card', { timeout: 15_000 });
      await page.click('[data-station-id="kroq"] .station-play');
      await page.waitForSelector('#audioDock:not([hidden])', { timeout: 15_000 });
      await page.click('#dockDriveBtn');
      await page.waitForSelector('#driveOverlay:not([hidden])', { timeout: 5_000 });
      const title = (await page.textContent('#driveTitle')).trim();
      assert.ok(title === 'KROQ', `drive title is ${title}`);
      // No voice-command controls anywhere: the dock and drive mode are
      // buttons-only.
      const voiceControls = await page.evaluate(() => [
        'dockVoiceBtn', 'driveVoiceBtn', 'driveVoiceHint',
      ].filter((id) => document.getElementById(id)));
      assert.ok(voiceControls.length === 0, `voice controls still present: ${voiceControls.join(', ')}`);
      const logoSrc = await page.evaluate(() => {
        const img = document.querySelector('#driveArtwork img');
        return img ? img.getAttribute('src') || '' : '';
      });
      assert.ok(logoSrc.includes('kroq.com') || logoSrc.includes('favicons'), `station logo missing in drive mode: ${logoSrc}`);
      const stationStamp = await page.evaluate(() => {
        try { return Number(JSON.parse(localStorage.getItem('newsreader_last_station_v1') || 'null')?.at) || 0; } catch { return 0; }
      });
      assert.ok(stationStamp > 0, 'last station has no timestamp (last-played restore would lose to podcasts)');
      await page.keyboard.press('Escape');
      assert.ok(await page.evaluate(() => document.getElementById('driveOverlay').hidden), 'overlay did not close');
      await page.click('#dockSleepBtn');
      await page.waitForTimeout(300);
      const sleepLabel = (await page.textContent('#dockSleepBtn')).trim();
      assert.ok(/15:00|14:5\d/.test(sleepLabel), `sleep timer did not start: ${sleepLabel}`);
      await page.click('#dockSleepBtn');
      await page.click('#dockSleepBtn');
      await page.click('#dockSleepBtn');
      await page.click('#dockSleepBtn');
      await page.waitForTimeout(300);
      const sleepOff = (await page.textContent('#dockSleepBtn')).trim();
      assert.ok(sleepOff === '🌙', `sleep timer did not cycle off: ${sleepOff}`);
      await page.evaluate(() => document.getElementById('audioPlayer').pause());
      await page.click('#dockCloseBtn');
      await page.click('[data-quick-topic="top"]');
      await page.waitForSelector('.news-card', { timeout: 15_000 });
      return 'big controls, no voice';
    });

    await check('art wall', async () => {
      await page.click('[data-quick-topic="art"]');
      await page.waitForSelector('.art-card', { timeout: 30_000 });
      await page.waitForTimeout(1500);
      const cards = await page.locator('.art-card').count();
      assert.ok(cards >= 600, `only ${cards} paintings`);
      const first = await page.evaluate(() => {
        const card = document.querySelector('.art-card');
        const img = card?.querySelector('img');
        return {
          title: card?.querySelector('.art-card-title')?.textContent?.trim() || '',
          artist: card?.querySelector('.art-card-artist')?.textContent?.trim() || '',
          story: card?.querySelector('.art-card-story')?.textContent?.trim() || '',
          loaded: Boolean(img && img.complete && img.naturalWidth > 0),
        };
      });
      assert.ok(first.loaded, 'artwork image did not load');
      assert.ok(first.title.length > 0, 'artwork has no name');
      assert.ok(first.artist.length > 0, 'artwork has no artist');
      assert.ok(first.story.length > 12, 'artwork has no story');
      // paintings only — no sculpture, ceramics or other objects
      const catalogue = await page.evaluate(async () => {
        const response = await fetch('./data/artworks.json');
        const data = await response.json();
        const types = [...new Set((data.artworks || []).map((a) => a.type))];
        const bad = (data.artworks || []).filter((a) => /sculpt|bronze|marble|ceramic|porcelain|coin|furniture|textile|armou?r|architect|vessel|statue|carving|metalwork/i.test(a.type || ''));
        return { total: (data.artworks || []).length, types, bad: bad.length };
      });
      const pictorial = /painting|print|drawing|watercolor|photograph|manuscript/i;
      assert.ok(catalogue.types.every((t) => pictorial.test(t)), `non-pictorial types in the wall: ${catalogue.types.join(', ')}`);
      assert.ok(catalogue.bad === 0, `${catalogue.bad} sculptures/objects left in the wall`);
      // The wall rotates: the catalogue carries a cursor and a version stamp.
      const rotation = await page.evaluate(async () => {
        const data = await (await fetch('./data/artworks.json')).json();
        const version = await (await fetch('./data/version.json')).json();
        const origins = [...new Set((data.artworks || []).map((a) => a.origin))];
        return { page: data.rotationPage || 0, stamp: version.art || '', origins: origins.length, updated: data.updatedAt || '' };
      });
      assert.ok(rotation.page > 0, 'art catalogue has no rotation cursor');
      assert.ok(rotation.stamp.length > 0, 'version.json has no art stamp');
      assert.ok(rotation.origins >= 20, `the wall covers only ${rotation.origins} places`);
      await page.click('.art-card');
      await page.waitForSelector('#artLightbox', { timeout: 5_000 });
      const lightbox = await page.evaluate(() => ({
        title: document.querySelector('.art-lightbox-title')?.textContent?.trim() || '',
        artist: document.querySelector('.art-lightbox-artist')?.textContent?.trim() || '',
        story: document.querySelector('.art-lightbox-story')?.textContent?.trim() || '',
      }));
      assert.ok(lightbox.artist.length > 0 && lightbox.story.length > 12, 'lightbox missing artist or story');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      assert.ok(await page.evaluate(() => !document.getElementById('artLightbox')), 'art lightbox did not close');
      // the wall must reshuffle when asked
      const before = await page.evaluate(() => document.querySelector('.art-card-title')?.textContent?.trim());
      await page.click('[data-art-shuffle]');
      await page.waitForTimeout(800);
      const after = await page.evaluate(() => document.querySelector('.art-card-title')?.textContent?.trim());
      assert.ok(before !== after, 'the wall did not reshuffle');
      await page.click('[data-quick-topic="top"]');
      await page.waitForSelector('.news-card', { timeout: 15_000 });
      return `${cards} paintings`;
    });

    await check('drive tab picker', async () => {
      await page.click('[data-quick-topic="top"]');
      await page.waitForSelector('.news-card', { timeout: 15_000 });
      await page.click('[data-open-drive]');
      await page.waitForSelector('#driveOverlay:not([hidden])', { timeout: 5_000 });
      await page.waitForTimeout(700);
      const chips = await page.locator('[data-drive-filter]').count();
      const rows = await page.locator('[data-drive-station], [data-drive-podcast]').count();
      // a region chip narrows the list
      await page.click('[data-drive-filter="region:Malaysia"]');
      await page.waitForTimeout(400);
      const malaysiaRows = await page.locator('[data-drive-station]').count();
      // picking from the list plays it and updates the now-playing area
      await page.click('[data-drive-station="traxx-fm"]');
      await page.waitForFunction(() => document.getElementById('driveTitle')?.textContent?.trim() === 'Traxx FM', null, { timeout: 10_000 }).catch(() => {});
      const driveTitle = (await page.textContent('#driveTitle').catch(() => '')).trim();
      const playingRow = await page.locator('.drive-station.playing .drive-station-name').first().textContent().catch(() => '');
      // podcasts are one chip away
      await page.click('[data-drive-filter="podcasts"]');
      await page.waitForTimeout(400);
      const podcastRows = await page.locator('[data-drive-podcast]').count();
      // always leave the app in a clean state for the checks that follow
      await page.evaluate(() => document.getElementById('audioPlayer').pause());
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      const closed = await page.evaluate(() => document.getElementById('driveOverlay').hidden);
      await page.click('#dockCloseBtn').catch(() => {});
      await page.waitForTimeout(300);

      assert.ok(chips >= 10, `drive picker has only ${chips} chips`);
      assert.ok(rows >= 100, `drive picker has only ${rows} rows`);
      assert.ok(malaysiaRows >= 30, `Malaysia chip shows only ${malaysiaRows} stations`);
      assert.ok(driveTitle === 'Traxx FM', `picked station did not start (${driveTitle})`);
      assert.ok(/Traxx FM/.test(playingRow || ''), 'picked station is not marked playing');
      assert.ok(podcastRows >= 10, `drive picker has only ${podcastRows} podcasts`);
      assert.ok(closed, 'drive overlay did not close');
      return `${chips} chips, ${rows} rows`;
    });

    await check('magazine rack', async () => {
      await page.evaluate(() => document.querySelector('[data-nav-category="culture"]')?.click());
      await page.waitForTimeout(500);
      await page.evaluate(() => document.querySelector('[data-topic="magazine"]')?.click());
      await page.waitForSelector('.mag-card', { timeout: 30_000 });
      const groups = await page.locator('.mag-card').count();
      assert.ok(groups >= 8, `only ${groups} magazine titles`);
      // Try a few headlines: a single blocked/short article must not fail the
      // whole suite (and must always leave the reader closed).
      let len = 0;
      for (let attempt = 0; attempt < 3 && len <= 150; attempt += 1) {
        const opened = await page.evaluate((index) => {
          const heads = [...document.querySelectorAll('[data-mag-open]')].filter((el) => el.offsetParent !== null);
          const target = heads[index] || heads[0];
          if (!target) return false;
          target.scrollIntoView({ block: 'center' });
          target.click();
          return true;
        }, attempt);
        if (!opened) break;
        await page.waitForSelector('#readerBody', { timeout: 20_000 }).catch(() => {});
        for (let i = 0; i < 20 && len <= 150; i++) {
          await page.waitForTimeout(1000);
          len = await page.evaluate(() => document.getElementById('readerBody')?.innerText.trim().length || 0);
        }
        await page.click('#readerCloseBtn').catch(() => {});
        await page.waitForTimeout(600);
      }
      assert.ok(len > 150, `magazine reader too thin: ${len} chars`);
      await page.click('#readerCloseBtn').catch(() => {});
      await page.click('[data-quick-topic="top"]');
      await page.waitForSelector('.news-card', { timeout: 15_000 });
      return `${groups} titles`;
    });

    await check('lessons desk', async () => {
      await page.click('[data-quick-topic="lessons"]');
      await page.waitForSelector('.lesson-card', { timeout: 20_000 });
      const cards = await page.locator('.lesson-card').count();
      assert.ok(cards >= 300, `only ${cards} lessons`);
      const firstYear = await page.evaluate(
        () => document.querySelector('.lesson-card')?.textContent.match(/\b(20\d\d)\b/)?.[1] || '',
      );
      assert.ok(firstYear === '2026', `newest-first broken (first card year ${firstYear})`);
      const lennyValue = await page.evaluate(() => {
        const sel = document.querySelector('[data-lesson-collection]');
        const opt = [...(sel?.options || [])].find((o) => /Lenny/.test(o.textContent));
        return opt?.value || '';
      });
      assert.ok(lennyValue, 'collections filter missing');
      await page.selectOption('[data-lesson-collection]', lennyValue);
      await page.waitForTimeout(500);
      const filteredVisible = await page.evaluate(
        () => [...document.querySelectorAll('.lesson-card[data-lesson-open]')].filter((e) => !e.hidden).length,
      );
      assert.ok(filteredVisible >= 10 && filteredVisible < cards, `collection filter wrong: ${filteredVisible}/${cards}`);
      await page.selectOption('[data-lesson-collection]', '');
      await page.waitForTimeout(400);
      await page.click('[data-lesson-topic="psychology"]');
      await page.waitForTimeout(500);
      const psychVisible = await page.evaluate(
        () => [...document.querySelectorAll('.lesson-card[data-lesson-open]')].filter((e) => !e.hidden).length,
      );
      assert.ok(psychVisible >= 100, `psychology topic filter wrong: ${psychVisible}`);
      await page.click('[data-lesson-topic=""]');
      await page.waitForTimeout(400);
      await page.waitForSelector('.ds-video-card', { timeout: 45_000 });
      const videoCards = await page.locator('.ds-video-card').count();
      assert.ok(videoCards >= 4, `only ${videoCards} Deepstash video cards`);
      const sisterCards = await page.locator('.sister-card').count();
      assert.ok(sisterCards >= 4, `only ${sisterCards} sister app cards`);
      const dropdownOpen = await page.evaluate(() => document.querySelector('.sister-dropdown')?.hasAttribute('open'));
      assert.ok(dropdownOpen === false, 'sister apps dropdown should start collapsed (Deepstash is the highlight)');
      await page.click('.sister-dropdown-summary');
      await page.waitForTimeout(400);
      await page.waitForSelector('.sister-video', { timeout: 45_000 });
      const sisterVideos = await page.locator('.sister-video').count();
      assert.ok(sisterVideos >= 4, `only ${sisterVideos} sister video thumbs`);
      await page.evaluate(() => {
        const card = [...document.querySelectorAll('.lesson-card')].find((e) => (e.dataset.lessonTitle || '').includes('search for meaning'));
        card?.click();
      });
      await page.waitForSelector('#readerBody', { timeout: 20_000 });
      let len = 0;
      for (let i = 0; i < 25 && len <= 400; i++) {
        await page.waitForTimeout(1000);
        len = await page.evaluate(() => document.getElementById('readerBody')?.innerText.trim().length || 0);
      }
      assert.ok(len > 400, `lesson reader too thin: ${len} chars`);
      const ideaButtons = await page.evaluate(() => document.querySelectorAll('.ds-idea-play').length);
      assert.ok(ideaButtons >= 10, `expected full-idea extraction with narration buttons, got ${ideaButtons}`);
      const cachedLessons = await page.evaluate(async () => {
        try {
          const cache = await caches.open('deepstash-lessons-v1');
          return (await cache.keys()).length;
        } catch { return 0; }
      });
      assert.ok(cachedLessons >= 1, 'opened lesson was not cached for offline use');
      const fullLink = await page.evaluate(() => document.querySelector('.ds-full-link')?.dataset.readerHref || document.querySelector('.ds-full-link')?.getAttribute('href') || '');
      assert.ok(/deepstash\.com\/book\//.test(fullLink), 'full-lesson Deepstash link missing');
      const signInBtn = await page.locator('[data-external-url="https://deepstash.com"]').count();
      assert.ok(signInBtn === 1, 'Deepstash sign-in door missing from Lessons');
      await page.click('#readerCloseBtn');
      await page.click('[data-quick-topic="top"]');
      await page.waitForSelector('.news-card', { timeout: 15_000 });
      return `${cards} lessons, reader ${len} chars`;
    });

    await check('podcast search', async () => {
      await page.click('[data-quick-topic="podcasts"]');
      await page.waitForTimeout(1200);
      await page.fill('[data-podcast-search]', 'Goggins');
      await page.waitForTimeout(500);
      const count = await page.locator('[data-podcast-show-select] option').count();
      assert.ok(count > 0, 'no podcast options');
      await page.fill('[data-podcast-search]', 'keluar');
      await page.waitForTimeout(500);
      const keluarOptions = await page.locator('[data-podcast-show-select] option', { hasText: 'Keluar Sekejap' }).count();
      assert.ok(keluarOptions > 0, 'searching keluar did not show Keluar Sekejap');
      await page.fill('[data-podcast-search]', 'keluar shahril');
      await page.waitForTimeout(500);
      const titleAuthorOptions = await page.locator('[data-podcast-show-select] option', { hasText: 'Keluar Sekejap' }).count();
      assert.ok(titleAuthorOptions > 0, 'title+author search did not show Keluar Sekejap');
      await page.fill('[data-podcast-search]', 'Liverpool FC');
      await page.waitForTimeout(500);
      const liverpoolOptions = await page.locator('[data-podcast-show-select] option', { hasText: 'Liverpool FC' }).count();
      assert.ok(liverpoolOptions > 0, 'Liverpool FC club show not findable');
      await page.fill('[data-podcast-search]', 'Thinking Poker');
      await page.waitForTimeout(500);
      const pokerPodcasts = await page.locator('[data-podcast-show-select] option', { hasText: 'Thinking Poker' }).count();
      assert.ok(pokerPodcasts > 0, 'poker podcast not findable');
      await page.fill('[data-podcast-search]', 'TED Radio Hour');
      await page.waitForTimeout(500);
      const tedPodcasts = await page.locator('[data-podcast-show-select] option', { hasText: 'TED Radio Hour' }).count();
      assert.ok(tedPodcasts > 0, 'TED podcast not findable');
      await page.fill('[data-podcast-search]', 'Soccer Sharps');
      await page.waitForTimeout(500);
      const bettingPodcasts = await page.locator('[data-podcast-show-select] option', { hasText: 'Soccer Sharps' }).count();
      assert.ok(bettingPodcasts > 0, 'betting podcast not findable');
      // KGB, spy stories and spy technique
      await page.fill('[data-podcast-search]', 'SPYCRAFT 101');
      await page.waitForTimeout(500);
      const spycraft = await page.locator('[data-podcast-show-select] option', { hasText: 'SPYCRAFT 101' }).count();
      assert.ok(spycraft > 0, 'spycraft podcast not findable');
      await page.fill('[data-podcast-search]', '');
      await page.waitForTimeout(400);
      const spyGroups = await page.$$eval('[data-podcast-group-select] option', (els) => els.map((e) => e.textContent.trim()));
      for (const group of ['KGB & Soviet Spies', 'Spy Stories', 'Spy Technique & Tradecraft']) {
        assert.ok(spyGroups.some((label) => label.includes(group)), `spy group missing: ${group}`);
      }
      await page.selectOption('[data-podcast-group-select]', 'KGB & Soviet Spies');
      await page.waitForTimeout(1200);
      const kgbShows = await page.locator('[data-podcast-show-select] option').count();
      assert.ok(kgbShows >= 5, `KGB group has only ${kgbShows} shows`);
      await page.selectOption('[data-podcast-group-select]', 'all');
      await page.waitForTimeout(800);
      await page.fill('[data-podcast-search]', 'armchair expert');
      await page.waitForTimeout(500);
      const armchairOptions = await page.locator('[data-podcast-show-select] option', { hasText: 'Armchair Expert' }).count();
      assert.ok(armchairOptions > 0, 'chart seed Armchair Expert not findable');
      await page.fill('[data-podcast-search]', 'hubermam lab');
      await page.waitForTimeout(500);
      const typoOptions = await page.locator('[data-podcast-show-select] option', { hasText: 'Huberman Lab' }).count();
      assert.ok(typoOptions > 0, 'typo-tolerant search did not find Huberman Lab');
      await page.fill('[data-podcast-search]', 'keluar');
      await page.waitForSelector('[data-directory-open]', { timeout: 30_000 });
      const directoryCount = await page.locator('[data-directory-open]').count();
      assert.ok(directoryCount > 0, 'no inline add-shows directory results');
      await page.fill('[data-podcast-search]', 'qxzjwvpodcast');
      await page.waitForSelector('[data-add-by-link]', { timeout: 60_000 });
      await page.click('[data-add-by-link]');
      await page.waitForSelector('#addShowsModal.open', { timeout: 10_000 });
      await page.click('#addShowsDoneBtn');
      await page.waitForTimeout(500);
      await page.click('[data-quick-topic="top"]');
      await page.waitForTimeout(900);
      return `${count} options`;
    });

    await check('playback speed', async () => {
      await page.click('[data-quick-topic="podcasts"]');
      await page.waitForSelector('.listen-view', { timeout: 20_000 });
      await page.waitForTimeout(800);
      const rates = await page.$$eval('#dockRate option', (els) => els.map((e) => e.value).map(Number));
      assert.ok(rates.length >= 6, `only ${rates.length} playback speeds`);
      assert.ok(rates.includes(0.5) && rates.includes(2), 'playback speeds missing the ends');
      // The control is only visible while a podcast plays, so drive it the
      // same way the app does.
      await page.evaluate(() => {
        const select = document.getElementById('dockRate');
        select.value = '1.25';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await page.waitForTimeout(500);
      const applied = await page.evaluate(() => ({
        rate: document.getElementById('audioPlayer').playbackRate,
        pitch: document.getElementById('audioPlayer').preservesPitch,
        saved: localStorage.getItem('newsreader_playback_rate_v1'),
        drive: document.getElementById('driveRateBtn')?.textContent?.trim(),
      }));
      assert.ok(Math.abs(applied.rate - 1.25) < 0.01, `speed not applied (${applied.rate})`);
      assert.ok(applied.pitch === true, 'pitch is not preserved at higher speeds');
      assert.ok(applied.saved === '1.25', `speed not remembered (${applied.saved})`);
      assert.ok(applied.drive === '1.25×', `drive-mode speed label wrong (${applied.drive})`);
      const mobileButton = await page.evaluate(() => Boolean(document.getElementById('dockRateBtn')));
      assert.ok(mobileButton, 'no compact speed button for phones');
      await page.click('[data-quick-topic="top"]');
      await page.waitForSelector('.news-card', { timeout: 15_000 });
      return `${rates.length} speeds`;
    });

    await check('after dark lock', async () => {
      await page.click('[data-quick-topic="podcasts"]');
      await page.waitForTimeout(1200);
      // The category is listed but marked locked.
      const lockedOption = await page.locator('[data-podcast-group-select] option', { hasText: 'After Dark' }).first().textContent();
      assert.ok(/🔒/.test(lockedOption || ''), `After Dark is not marked locked: ${lockedOption}`);
      // No After Dark show may appear in the picker while it is locked.
      const lockedShows = await page.$$eval('[data-podcast-show-select] option', (els) => els.map((e) => e.textContent).filter((t) => /Call Her Daddy|No Jumper|Pillow Talk|Savage Lovecast|Sex With Emily|Girls Gotta Eat|The Hook Up/i.test(t)));
      assert.ok(lockedShows.length === 0, `locked shows visible in the picker: ${lockedShows.join(', ')}`);
      // Nor in the podcast search box.
      await page.fill('[data-podcast-search]', 'Call Her Daddy');
      await page.waitForTimeout(800);
      const searchHits = await page.$$eval('[data-podcast-search-results] [data-podcast-result], [data-podcast-search-results] [data-podcast-episode-result]', (els) => els.map((e) => e.getAttribute('data-podcast-result') || (e.getAttribute('data-podcast-episode-result') || '').split('|')[0]));
      const lockedIds = ['no-jumper', 'plug-talk', 'call-her-daddy', 'rialto-report', 'pillow-talk-ryan-pownall', 'pillow-talks', 'sex-with-emily', 'savage-lovecast', 'girls-gotta-eat', 'my-dad-wrote-a-porno', 'the-hook-up', 'guys-we-fucked'];
      const leaked = searchHits.filter((id) => lockedIds.includes(id));
      assert.ok(leaked.length === 0, `locked shows searchable: ${leaked.join(', ')}`);
      await page.fill('[data-podcast-search]', '');
      await page.waitForTimeout(400);
      // Nor in the global search bar.
      await page.click('#globalSearchBtn');
      await page.fill('#globalSearchInput', 'Call Her Daddy');
      await page.waitForTimeout(900);
      const globalHits = await page.$$eval('#globalSearchResults [data-search-kind="podcast"]', (els) => els.map((e) => e.getAttribute('data-search-id')));
      assert.ok(!globalHits.some((id) => lockedIds.includes(id)), `locked shows in global search: ${globalHits.join(', ')}`);
      await page.click('#closeGlobalSearchBtn');
      await page.waitForTimeout(300);
      // Picking the category asks for the password; the wrong one is refused.
      await page.selectOption('[data-podcast-group-select]', 'After Dark');
      await page.waitForSelector('#afterDarkModal.open', { timeout: 8000 });
      await page.fill('#afterDarkPassword', '111111');
      await page.click('#afterDarkSubmit');
      await page.waitForTimeout(600);
      const status = (await page.textContent('#afterDarkStatus')).trim();
      assert.ok(/not right/i.test(status), `wrong password was accepted: ${status}`);
      assert.ok(await page.evaluate(() => document.getElementById('afterDarkModal').classList.contains('open')), 'gate closed on a wrong password');
      // The set password opens the shelf.
      await page.fill('#afterDarkPassword', '001200');
      await page.click('#afterDarkSubmit');
      await page.waitForTimeout(1200);
      const unlocked = await page.locator('[data-podcast-show-select] option', { hasText: 'Call Her Daddy' }).count();
      assert.ok(unlocked > 0, 'password did not open the After Dark shelf');
      // And it can be locked again.
      await page.click('[data-after-dark-lock]');
      await page.waitForTimeout(900);
      const relocked = await page.locator('[data-podcast-show-select] option', { hasText: 'Call Her Daddy' }).count();
      assert.ok(relocked === 0, 'After Dark stayed open after locking');
      await page.click('[data-quick-topic="top"]');
      await page.waitForTimeout(800);
      return 'locked, unlocked, relocked';
    });

    await check('add shows directory', async () => {
      await page.click('[data-quick-topic="podcasts"]');
      await page.waitForTimeout(900);
      await page.click('[data-add-shows]');
      await page.waitForSelector('#addShowsModal.open', { timeout: 10_000 });
      await page.fill('#addShowsInput', 'keris');
      await page.waitForSelector('.add-shows-row', { timeout: 25_000 });
      const rows = await page.locator('.add-shows-row').count();
      await page.click('#addShowsDoneBtn');
      await page.waitForTimeout(500);
      await page.click('[data-quick-topic="top"]');
      await page.waitForTimeout(900);
      assert.ok(rows > 0, 'no directory results');
      return `${rows} directory results`;
    });

    await check('remove podcast from my podcasts', async () => {
      await page.click('[data-quick-topic="podcasts"]');
      await page.waitForTimeout(1000);
      await page.click('[data-follow-show]');
      await page.waitForTimeout(700);
      const tiles = await page.locator('.my-shows-tile').count();
      assert.ok(tiles > 0, 'follow did not add a tile to My podcasts');
      await page.evaluate(() => { window.confirm = () => true; });
      await page.click('[data-remove-show]');
      await page.waitForTimeout(900);
      const remaining = await page.locator('.my-shows-tile').count();
      await page.click('[data-quick-topic="top"]');
      await page.waitForTimeout(900);
      assert.equal(remaining, 0, 'show was not removed from My podcasts');
      return 'follow then remove restored the library';
    });

    await check('spotify recent episodes', async () => {
      await page.click('[data-quick-topic="podcasts"]');
      await page.waitForTimeout(900);
      await page.click('[data-add-shows]');
      await page.waitForSelector('#addShowsModal.open', { timeout: 10_000 });
      await page.fill('#addShowsLinkInput', 'https://open.spotify.com/show/1AywyOaa1uQjx2brUNaSyv');
      await page.click('#addShowsLinkBtn');
      await page.waitForFunction(() => {
        const btn = document.getElementById('addShowsLinkBtn');
        const status = document.getElementById('addShowsLinkStatus');
        return btn && !btn.disabled && status && status.textContent && status.textContent !== 'Adding\u2026';
      }, null, { timeout: 60_000 });
      const status = await page.locator('#addShowsLinkStatus').innerText();
      assert.ok(status.startsWith('Added'), `spotify link not added: ${status}`);
      await page.click('#addShowsDoneBtn');
      await page.waitForSelector('.podcast-spotify-episodes .episode-card', { timeout: 60_000 });
      const cards = await page.locator('.podcast-spotify-episodes .episode-card').count();
      assert.ok(cards >= 20, `expected recent spotify episodes, got ${cards}`);
      await page.evaluate(() => { window.confirm = () => true; });
      await page.click('[data-remove-show]');
      await page.waitForTimeout(800);
      await page.click('[data-quick-topic="top"]');
      await page.waitForTimeout(900);
      return `${cards} recent episodes`;
    });

    await check('youtube recent videos', async () => {
      await page.click('[data-quick-topic="podcasts"]');
      await page.waitForTimeout(900);
      await page.click('[data-add-shows]');
      await page.waitForSelector('#addShowsModal.open', { timeout: 10_000 });
      await page.fill('#addShowsLinkInput', 'https://www.youtube.com/channel/UC-da4R20Nacl2wKYukEGYsg');
      await page.click('#addShowsLinkBtn');
      await page.waitForFunction(() => {
        const btn = document.getElementById('addShowsLinkBtn');
        const status = document.getElementById('addShowsLinkStatus');
        return btn && !btn.disabled && status && status.textContent && status.textContent !== 'Adding\u2026';
      }, null, { timeout: 60_000 });
      const status = await page.locator('#addShowsLinkStatus').innerText();
      assert.ok(status.startsWith('Added'), `youtube link not added: ${status}`);
      await page.click('#addShowsDoneBtn');
      await page.waitForSelector('.recent-video-card', { timeout: 60_000 });
      const cards = await page.locator('.recent-video-card').count();
      assert.ok(cards >= 25, `expected recent youtube videos, got ${cards}`);
      await page.evaluate(() => { window.confirm = () => true; });
      await page.click('[data-remove-show]');
      await page.waitForTimeout(800);
      await page.click('[data-quick-topic="top"]');
      await page.waitForTimeout(900);
      return `${cards} recent videos`;
    });

    await check('deezer recent episodes', async () => {
      await page.click('[data-quick-topic="podcasts"]');
      await page.waitForTimeout(900);
      await page.click('[data-add-shows]');
      await page.waitForSelector('#addShowsModal.open', { timeout: 10_000 });
      await page.fill('#addShowsLinkInput', 'https://www.deezer.com/show/679102');
      await page.click('#addShowsLinkBtn');
      await page.waitForFunction(() => {
        const btn = document.getElementById('addShowsLinkBtn');
        const status = document.getElementById('addShowsLinkStatus');
        return btn && !btn.disabled && status && status.textContent && status.textContent !== 'Adding\u2026';
      }, null, { timeout: 60_000 });
      const status = await page.locator('#addShowsLinkStatus').innerText();
      assert.ok(status.startsWith('Added'), `deezer link not added: ${status}`);
      await page.click('#addShowsDoneBtn');
      await page.waitForSelector('.podcast-spotify-episodes .episode-card', { timeout: 60_000 });
      const cards = await page.locator('.podcast-spotify-episodes .episode-card').count();
      assert.ok(cards >= 20, `expected recent deezer episodes, got ${cards}`);
      await page.evaluate(() => { window.confirm = () => true; });
      await page.click('[data-remove-show]');
      await page.waitForTimeout(800);
      await page.click('[data-quick-topic="top"]');
      await page.waitForTimeout(900);
      return `${cards} recent episodes`;
    });

    await check('slow-feed first episode plays', async () => {
      // No Such Thing As A Fish streams through a five-hop redirect chain that
      // takes seconds to produce metadata; the first play must survive that
      // without the stall ladder aborting the load or the user switching away.
      await page.click('[data-quick-topic="podcasts"]');
      await page.waitForTimeout(900);
      await page.fill('[data-podcast-search]', 'no such thing as a fish');
      await page.waitForSelector('[data-directory-open]', { timeout: 60_000 });
      await page.click('[data-directory-open="0"]');
      await page.waitForSelector('.episode-card', { timeout: 90_000 });
      const cards = await page.locator('.episode-card').count();
      assert.ok(cards > 0, 'no episodes listed for no-such-thing-as-a-fish');
      await page.evaluate(() => {
        window.__failToasts = [];
        new MutationObserver(() => {
          document.querySelectorAll('.toast, #toast, [class*="toast"]').forEach((el) => {
            const text = el.textContent || '';
            if (/could not be played|unavailable right now/i.test(text) && !window.__failToasts.includes(text)) {
              window.__failToasts.push(text);
            }
          });
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
      });
      await page.click('.episode-card .episode-play');
      await page.waitForFunction(() => {
        const audio = document.getElementById('audioPlayer');
        return audio && !audio.paused && audio.currentTime > 1;
      }, null, { timeout: 45_000 });
      const failureToasts = await page.evaluate(() => window.__failToasts || []);
      assert.deepEqual(failureToasts, [], `first play reported a failure: ${failureToasts.join('; ')}`);
      await page.click('#dockPlayBtn');
      await page.waitForTimeout(500);
      await page.evaluate(() => { window.confirm = () => true; });
      await page.click('[data-remove-show]');
      await page.waitForTimeout(800);
      await page.click('[data-quick-topic="top"]');
      await page.waitForTimeout(900);
      return `${cards} episodes, first played without switching`;
    });

    await check('read-aloud starts', async () => {
      await page.waitForSelector('.news-card', { timeout: 45_000 });
      const card = page.locator('.news-card').first();
      await card.click();
      await page.waitForSelector('#readerListenBtn', { timeout: 20_000 });
      await page.click('#readerListenBtn');
      // Speech synthesis can take a while to spin up under load, so wait for
      // the audio to actually move rather than for a fixed slice of time.
      await page.waitForFunction(() => {
        const audio = document.getElementById('piperAudio');
        return audio && !audio.paused && (audio.currentTime || 0) > 0.1;
      }, null, { timeout: 60_000 }).catch(() => {});
      const state = await page.evaluate(() => {
        const audio = document.getElementById('piperAudio');
        const highlight = (typeof CSS !== 'undefined' && CSS.highlights)
          ? Boolean(CSS.highlights.get('newsreader-tts')?.size || CSS.highlights.get('newsreader-tts-word')?.size)
          : Boolean(document.querySelector('mark.reader-listen-mark, .reader-listening'));
        return { paused: audio?.paused, currentTime: audio?.currentTime || 0, highlight };
      });
      assert.equal(state.paused, false, 'audio is paused');
      assert.ok(state.currentTime > 0.1, `currentTime ${state.currentTime}`);
      assert.ok(state.highlight, 'no read-along highlight');
      return `${state.currentTime.toFixed(1)} s played`;
    });

    assert.deepEqual(errors, [], `page errors: ${errors.join('; ')}`);
    pass('no page errors');
  } finally {
    await browser.close();
  }
}

console.log(`Tawin Newsreader smoke tests — ${BASE}`);
await staticChecks();
await browserChecks();
const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length) process.exit(1);
