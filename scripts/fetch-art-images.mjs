/**
 * Downloads the Art Institute of Chicago public-domain images for
 * data/artworks.json into data/art/ and rewrites the catalogue to point at
 * the local files.
 *
 * The museum's IIIF server only serves its allowlisted size (843px) and
 * blocks hot-linking without a museum Referer, so we fetch once here, store
 * a web-friendly copy, and serve it from our own origin.
 *
 * Usage: node scripts/fetch-art-images.mjs [count]
 */
import { readFile, writeFile, mkdir, stat, readdir, unlink } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));

/* macOS has sips; the Linux runners that refresh the wall have ImageMagick.
 * Use whichever is installed so the same script works on a laptop and on
 * the scheduled job. */
let resizeTool = null;
for (const candidate of [['sips', '/usr/bin/sips'], ['sips', 'sips'], ['convert', 'convert'], ['magick', 'magick']]) {
  try {
    await run(candidate[1], ['--version']);
    resizeTool = candidate[0];
    break;
  } catch { /* try the next one */ }
}
if (!resizeTool) {
  console.error('No image resizer found (need sips or ImageMagick).');
  process.exit(1);
}
console.log(`resizing with ${resizeTool}`);

async function shrink(rawPath, outPath, index) {
  if (resizeTool === 'sips') {
    const step = join(TMP_DIR, `art_${index}.jpg`);
    await run('/usr/bin/sips', ['-Z', '420', rawPath, '--out', step]);
    await run('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '58', step, '--out', outPath]);
    await unlink(step).catch(() => {});
    return;
  }
  await run(resizeTool, ['-auto-orient', '-resize', '420x420>', '-quality', '58', rawPath, outPath]);
}
const ROOT = join(HERE, '..');
const ART_DIR = join(ROOT, 'data', 'art');
const LIMIT = Number(process.argv[2]) || 0;  // 0 = every work in the catalogue

const TMP_DIR = process.env.ART_TMP_DIR || join(ROOT, '.art-tmp');
await mkdir(ART_DIR, { recursive: true });
await mkdir(TMP_DIR, { recursive: true });
const catalogue = JSON.parse(await readFile(join(ROOT, 'data', 'artworks.json'), 'utf8'));
const works = LIMIT > 0 ? catalogue.artworks.slice(0, LIMIT) : catalogue.artworks;

let saved = 0;
let skipped = 0;
let index = 0;
for (const work of works) {
  index += 1;
  const file = join(ART_DIR, `${work.id}.jpg`);
  try {
    const existing = await stat(file);
    if (existing.size > 2000) { skipped += 1; continue; }
  } catch { /* not downloaded yet */ }
  const url = work.image;
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36',
        Referer: 'https://www.artic.edu/',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });
    if (!response.ok) { console.log(`skip ${work.id} (${response.status})`); continue; }
    const buffer = Buffer.from(await response.arrayBuffer());
    const raw = join(TMP_DIR, `art_raw_${work.id}.jpg`);
    await writeFile(raw, buffer);
    await shrink(raw, file, index);
    await unlink(raw).catch(() => {});
    saved += 1;
  } catch (error) {
    console.log(`fail ${work.id}: ${String(error?.message || error).slice(0, 60)}`);
  }
  if (index % 10 === 0) console.log(`${index}/${works.length} — ${saved} saved, ${skipped} already present`);
}

const updated = [];
for (const work of works) {
  const file = join(ART_DIR, `${work.id}.jpg`);
  try {
    const info = await stat(file);
    if (info.size > 2000) {
      updated.push({ ...work, image: `./data/art/${work.id}.jpg`, imageLarge: `./data/art/${work.id}.jpg` });
      continue;
    }
  } catch { /* missing image */ }
  // no picture → no card; the wall shows images, not placeholders
}
catalogue.artworks = updated;
catalogue.localImages = updated.length;
// Drop local files that the current catalogue no longer references.
try {
  const keep = new Set(updated.map((w) => `${w.id}.jpg`));
  const files = await readdir(ART_DIR);
  let pruned = 0;
  for (const name of files) {
    if (name.endsWith('.tmp')) { try { await unlink(join(ART_DIR, name)); pruned += 1; } catch { /* ignore */ } continue; }
    if (!name.endsWith('.jpg') || keep.has(name)) continue;
    try { await unlink(join(ART_DIR, name)); pruned += 1; } catch { /* ignore */ }
  }
  if (pruned) console.log(`pruned ${pruned} unused images`);
} catch { /* directory unreadable */ }
await writeFile(join(ROOT, 'data', 'artworks.json'), `${JSON.stringify(catalogue, null, 1)}\n`);
console.log(`images: ${saved} new, ${skipped} present — catalogue now ${catalogue.localImages} local works`);
