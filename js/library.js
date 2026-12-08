/* Local library: import books, documents and saved articles, keep them on the
   device, and hand their plain text to the reader / Listen mode. */

const DB_NAME = 'newsreader_library_v1';
const STORE = 'documents';

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('This browser cannot store a local library.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Library storage is unavailable.'));
  });
}

async function withStore(mode, run) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const store = transaction.objectStore(STORE);
      let result;
      try {
        result = run(store);
      } catch (error) {
        reject(error);
        return;
      }
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error('Library storage failed.'));
      transaction.onabort = () => reject(transaction.error || new Error('Library storage was cancelled.'));
    });
  } finally {
    db.close();
  }
}

export async function putDocument(document) {
  await withStore('readwrite', (store) => store.put(document));
  return document;
}

export async function getDocument(id) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function listDocuments() {
  const db = await openDb();
  try {
    const items = await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
    return items
      .map(({ id, title, author, kind, size, chars, createdAt, source }) => ({
        id, title, author: author || '', kind, size: size || 0, chars: chars || 0, createdAt: createdAt || 0, source: source || '',
      }))
      .sort((left, right) => Number(right.createdAt || 0) - Number(left.createdAt || 0));
  } finally {
    db.close();
  }
}

export async function deleteDocument(id) {
  await withStore('readwrite', (store) => store.delete(id));
}

function cleanText(value = '') {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function titleFromFile(name) {
  return String(name || 'Untitled')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Untitled';
}

function htmlToText(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll('script, style, nav, header, footer, aside, form, noscript').forEach((node) => node.remove());
  const root = doc.querySelector('article, main, [role="main"]') || doc.body;
  const blocks = [...root.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, pre')]
    .map((node) => node.textContent.replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 1);
  if (blocks.length) return blocks.join('\n\n');
  return (root.textContent || '').replace(/[ \t]+/g, ' ').trim();
}

async function parsePdf(file) {
  const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data }).promise;
  const pages = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    let pageText = '';
    for (const item of content.items) {
      pageText += item.str || '';
      pageText += item.hasEOL ? '\n' : ' ';
    }
    const cleaned = pageText
      .split('\n')
      .filter((line) => !/^\s*(?:-?\s*\d{1,4}\s*-?|p\.?\s*\d+|pp\.\s*\d+)\s*$/i.test(line.trim()))
      .join('\n')
      .trim();
    if (cleaned) pages.push(cleaned);
  }
  return pages.join('\n\n');
}

async function parseEpub(file) {
  const JSZip = (await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const container = await zip.file('META-INF/container.xml')?.async('text');
  if (!container) throw new Error('This EPUB is missing its container file.');
  const containerDoc = new DOMParser().parseFromString(container, 'application/xml');
  const rootPath = containerDoc.querySelector('rootfile')?.getAttribute('full-path');
  if (!rootPath) throw new Error('This EPUB has no package document.');
  const opf = await zip.file(rootPath)?.async('text');
  if (!opf) throw new Error('This EPUB package could not be read.');
  const opfDoc = new DOMParser().parseFromString(opf, 'application/xml');
  const base = rootPath.includes('/') ? rootPath.slice(0, rootPath.lastIndexOf('/') + 1) : '';
  const title = opfDoc.querySelector('metadata > title, title')?.textContent?.trim() || '';
  const author = opfDoc.querySelector('metadata > creator, creator')?.textContent?.trim() || '';
  const manifest = new Map();
  for (const item of opfDoc.querySelectorAll('manifest > item')) {
    manifest.set(item.getAttribute('id'), item.getAttribute('href'));
  }
  const spine = [...opfDoc.querySelectorAll('spine > itemref')]
    .map((item) => manifest.get(item.getAttribute('idref')))
    .filter(Boolean);
  const chapters = [];
  for (let index = 0; index < spine.length; index += 1) {
    const href = spine[index];
    const path = decodeURIComponent(`${base}${href}`).replace(/^\.\//, '');
    const entry = zip.file(path) || zip.file(path.replace(/#.*$/, ''));
    if (!entry) continue;
    const html = await entry.async('text');
    const text = htmlToText(html);
    if (!text) continue;
    let heading = '';
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      heading = doc.querySelector('h1, h2, h3, title')?.textContent?.replace(/\s+/g, ' ').trim() || '';
    } catch { /* use a numbered section */ }
    chapters.push({ title: heading || `Section ${index + 1}`, text });
  }
  return {
    text: chapters.map((chapter) => chapter.text).join('\n\n'),
    chapters: chapters.length > 1 ? chapters : undefined,
    title,
    author,
  };
}

const CHAPTER_LINE = /^(?:chapter|part|book|volume|section|act|scene)\s+(?:[ivxlcdm]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b[^\n]{0,100}$/i;
const SPECIAL_LINE = /^(?:prologue|epilogue|introduction|foreword|preface|afterword|appendix|conclusion)\b[^\n]{0,80}$/i;

function detectChapters(text) {
  const source = cleanText(text);
  const lines = source.split('\n');
  const marks = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line || line.length > 120) continue;
    if (!CHAPTER_LINE.test(line) && !SPECIAL_LINE.test(line)) continue;
    if (index > 0 && lines[index - 1].trim()) continue;
    marks.push({ index, title: line.replace(/\s+/g, ' ') });
  }
  if (marks.length < 2) return [{ title: 'Full book', text: source }];
  const chapters = [];
  if (marks[0].index > 0) {
    const opening = lines.slice(0, marks[0].index).join('\n').trim();
    if (opening.length > 500) chapters.push({ title: 'Opening', text: opening });
  }
  for (let i = 0; i < marks.length; i += 1) {
    const start = marks[i].index + 1;
    const end = i + 1 < marks.length ? marks[i + 1].index : lines.length;
    const body = lines.slice(start, end).join('\n').trim();
    if (body.length > 250) chapters.push({ title: marks[i].title, text: body });
  }
  return chapters.length >= 2 ? chapters : [{ title: 'Full book', text: source }];
}

export async function parseFile(file) {
  const name = file?.name || 'document';
  const extension = (name.split('.').pop() || '').toLowerCase();
  if (['txt', 'text', 'md', 'markdown'].includes(extension)) {
    const text = cleanText(await file.text());
    return { title: titleFromFile(name), text, chapters: detectChapters(text), kind: extension === 'md' || extension === 'markdown' ? 'Markdown' : 'Text' };
  }
  if (['html', 'htm', 'xhtml'].includes(extension)) {
    const text = cleanText(htmlToText(await file.text()));
    return { title: titleFromFile(name), text, chapters: detectChapters(text), kind: 'Web page' };
  }
  if (extension === 'pdf') {
    const text = cleanText(await parsePdf(file));
    return { title: titleFromFile(name), text, chapters: detectChapters(text), kind: 'PDF' };
  }
  if (extension === 'epub') {
    const parsed = await parseEpub(file);
    const text = cleanText(parsed.text);
    return {
      title: parsed.title || titleFromFile(name),
      author: parsed.author || '',
      text,
      chapters: parsed.chapters || detectChapters(text),
      kind: 'EPUB',
    };
  }
  throw new Error('Use a TXT, Markdown, HTML, PDF or EPUB file.');
}

export async function importFile(file) {
  const parsed = await parseFile(file);
  if (!parsed.text || parsed.text.length < 20) throw new Error('No readable text was found in this file.');
  const document = {
    id: `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    title: parsed.title,
    author: parsed.author || '',
    text: parsed.text,
    chapters: Array.isArray(parsed.chapters) ? parsed.chapters.map((chapter) => ({ title: chapter.title, text: chapter.text })) : [],
    chapterIndex: 0,
    kind: parsed.kind,
    size: file.size || 0,
    chars: parsed.text.length,
    source: '',
    createdAt: Date.now(),
  };
  await putDocument(document);
  return document;
}
