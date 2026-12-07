import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const base = '/last-bell/';
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/manifest.json'), 'utf8'));
const entries = Object.entries(manifest).flatMap(([kind, group]) =>
  Object.entries(group).map(([key, entry]) => ({ id: `${kind}.${key}`, source: entry.url })),
);
if (entries.length < 20) throw new Error(`Expected a full manifest, found ${entries.length} entries`);

const checked = [];
for (const entry of entries) {
  const url = `${base}${entry.source.replace(/^\/+/, '')}`;
  const file = path.join(dist, url.slice(base.length));
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`${entry.id}: missing ${url}`);
  checked.push({ id: entry.id, url, bytes: fs.statSync(file).size });
}

const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
  .map((match) => match[1])
  .filter((url) => !url.startsWith('data:'));
if (!references.length || references.some((url) => !url.startsWith(base))) {
  throw new Error(`Built HTML contains a non-Pages entry URL: ${references.join(', ')}`);
}
for (const url of references) {
  if (!fs.existsSync(path.join(dist, url.slice(base.length)))) throw new Error(`Broken built HTML reference: ${url}`);
}

const credits = fs.readFileSync(path.join(root, 'CREDITS.md'));
for (const file of ['public/CREDITS.md', 'dist/CREDITS.md']) {
  if (!credits.equals(fs.readFileSync(path.join(root, file)))) throw new Error(`${file} differs from CREDITS.md`);
}
if (!html.includes('/last-bell/assets/')) throw new Error('Built HTML does not use the /last-bell/ asset base');

console.log(JSON.stringify({
  base,
  htmlReferences: references,
  manifestEntries: checked.length,
  assetBytes: checked.reduce((sum, entry) => sum + entry.bytes, 0),
  missing: [],
  creditsIdentical: true,
}, null, 2));
