/* Offline podcast episode storage.
 *
 * Episodes are fetched (directly when the podcast host allows CORS, through
 * the crawler Worker otherwise) and stored as Blobs in IndexedDB so they can
 * be played with no network connection. Metadata lives in its own store so
 * listing downloads never loads the audio itself into memory.
 */

const DB_NAME = 'newsreader-podcast-offline';
const DB_VERSION = 2;
const STORE = 'episodes';
const META = 'meta';
const PROXY_BASE = 'https://newsreader-crawler.hidzir215.workers.dev/audio?url=';

export const MAX_DOWNLOAD_BYTES = 220 * 1024 * 1024;

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('no-indexeddb'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = (event) => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('showId', 'showId', { unique: false });
          store.createIndex('downloadedAt', 'downloadedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(META)) {
          const meta = db.createObjectStore(META, { keyPath: 'id' });
          meta.createIndex('showId', 'showId', { unique: false });
          meta.createIndex('downloadedAt', 'downloadedAt', { unique: false });
          // Migrate v1 rows (metadata was stored beside the blob).
          if (event.oldVersion >= 1 && db.objectStoreNames.contains(STORE)) {
            const cursorRequest = request.transaction.objectStore(STORE).openCursor();
            cursorRequest.onsuccess = () => {
              const cursor = cursorRequest.result;
              if (!cursor) return;
              const { blob, ...metaRow } = cursor.value;
              meta.put(metaRow);
              cursor.continue();
            };
          }
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('idb-open-failed'));
    });
  }
  return dbPromise;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('idb-request-failed'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('idb-tx-failed'));
    tx.onabort = () => reject(tx.error || new Error('idb-tx-aborted'));
  });
}

export async function getDownload(id) {
  if (!id) return null;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readonly');
    return (await requestToPromise(tx.objectStore(STORE).get(String(id)))) || null;
  } catch {
    return null;
  }
}

export async function listDownloads() {
  try {
    const db = await openDb();
    const tx = db.transaction(META, 'readonly');
    const rows = await requestToPromise(tx.objectStore(META).getAll());
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function deleteDownload(id) {
  if (!id) return;
  try {
    const db = await openDb();
    const tx = db.transaction([STORE, META], 'readwrite');
    tx.objectStore(STORE).delete(String(id));
    tx.objectStore(META).delete(String(id));
    await txDone(tx);
  } catch { /* ignore */ }
}

export async function clearDownloads() {
  const rows = await listDownloads();
  for (const row of rows) {
    releaseBlobUrl(row.id);
    await deleteDownload(row.id);
  }
}

export async function putDownload(record) {
  const db = await openDb();
  const tx = db.transaction([STORE, META], 'readwrite');
  tx.objectStore(STORE).put(record);
  const { blob, ...metaRow } = record;
  tx.objectStore(META).put(metaRow);
  await txDone(tx);
}

export async function totalDownloadBytes() {
  const rows = await listDownloads();
  return rows.reduce((sum, row) => sum + (Number(row.size) || 0), 0);
}

const blobUrls = new Map();

export function blobUrlFor(id, blob) {
  if (!id || !blob) return '';
  const key = String(id);
  const cached = blobUrls.get(key);
  if (cached) return cached.url;
  const url = URL.createObjectURL(blob);
  blobUrls.set(key, { url, blob });
  return url;
}

export function releaseBlobUrl(id) {
  const key = String(id);
  const cached = blobUrls.get(key);
  if (!cached) return;
  try { URL.revokeObjectURL(cached.url); } catch { /* ignore */ }
  blobUrls.delete(key);
}

async function fetchAudio(url, { onProgress, signal, viaProxy = false } = {}) {
  const target = viaProxy ? `${PROXY_BASE}${encodeURIComponent(url)}` : url;
  const response = await fetch(target, {
    signal,
    mode: 'cors',
    credentials: 'omit',
    redirect: 'follow',
  });
  if (!response.ok && response.status !== 206) throw new Error(`http-${response.status}`);
  const type = String(response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('text/html') || type.includes('application/json') || type.includes('text/plain')) {
    throw new Error('not-audio');
  }
  const total = Number(response.headers.get('content-length')) || 0;
  if (total > MAX_DOWNLOAD_BYTES) throw new Error('too-large');

  const reader = response.body?.getReader?.();
  if (!reader) {
    const blob = await response.blob();
    onProgress?.({ received: blob.size, total: blob.size || total });
    return blob;
  }

  const chunks = [];
  let received = 0;
  let lastTick = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (received > MAX_DOWNLOAD_BYTES) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new Error('too-large');
    }
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (now - lastTick > 180) {
      lastTick = now;
      onProgress?.({ received, total: total || 0 });
    }
  }
  onProgress?.({ received, total: received || total });
  return new Blob(chunks, { type: type || 'audio/mpeg' });
}

export async function downloadEpisode(episode, { onProgress, signal } = {}) {
  const url = String(episode?.audioUrl || '');
  if (!/^https?:\/\//i.test(url)) throw new Error('bad-url');

  let blob = null;
  try {
    blob = await fetchAudio(url, { onProgress, signal });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    blob = null;
  }
  if (!blob) {
    onProgress?.({ received: 0, total: 0, proxied: true });
    blob = await fetchAudio(url, { onProgress, signal, viaProxy: true });
  }
  if (!blob || blob.size < 4096) throw new Error('empty-audio');

  const record = {
    id: String(episode.id),
    showId: episode.showId || '',
    showName: episode.showName || '',
    title: episode.title || 'Episode',
    pubDate: episode.pubDate || '',
    duration: Number(episode.duration) || 0,
    imageUrl: episode.imageUrl || '',
    audioUrl: url,
    size: blob.size,
    downloadedAt: Date.now(),
    blob,
  };
  await putDownload(record);
  return record;
}
