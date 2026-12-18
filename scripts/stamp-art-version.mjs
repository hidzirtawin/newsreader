/**
 * Writes the art catalogue's timestamp into data/version.json so the app
 * can tell that a new wall has been published without downloading the
 * whole catalogue to compare.
 *
 * Usage: node scripts/stamp-art-version.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

const catalogue = JSON.parse(await readFile(join(ROOT, 'data', 'artworks.json'), 'utf8').catch(() => '{}'));
const versionPath = join(ROOT, 'data', 'version.json');
const version = JSON.parse(await readFile(versionPath, 'utf8').catch(() => ({})));
version.art = catalogue.updatedAt || new Date().toISOString();
await writeFile(versionPath, `${JSON.stringify(version, null, 2)}\n`);
console.log(`version.json → art ${version.art}`);
