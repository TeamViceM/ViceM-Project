// One-shot: inject `showcase` media refs into both mock datasets (TS literal
// + Rust JSON) so they stay mirrored. Skips missing files. Run from repo root:
//   node scripts/add-showcase.mjs
// Mock media provenance (replace before any public distribution):
//   gta6-t1/t2.jpg — GTA VI trailer stills (YouTube thumbnails)
//   gtav.jpg — GTA V Steam header
//   pic-*.jpg — picsum.photos seeded stock
//   clip-a/b.mp4 — MDN CC0 sample / Big Buck Bunny clip

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = (p) => join(root, 'apps/launcher/public', p.replace(/^\//, ''));

const MAP = {
  'downtown-vice': { images: ['/showcase/gta6-t1.jpg', '/showcase/pic-1.jpg', '/showcase/pic-2.jpg'], videos: ['/showcase/clip-a.mp4'] },
  'keys-racing': { images: ['/showcase/pic-3.jpg', '/showcase/pic-4.jpg', '/showcase/gtav.jpg'], videos: ['/showcase/clip-b.mp4'] },
  'leonida-life': { images: ['/showcase/gtav.jpg', '/showcase/pic-5.jpg', '/showcase/pic-6.jpg'], videos: ['/showcase/clip-a.mp4'] },
  grassrivers: { images: ['/showcase/pic-1.jpg', '/showcase/pic-6.jpg', '/showcase/gta6-t2.jpg'] },
  'vice-nights': { images: ['/showcase/gta6-t2.jpg', '/showcase/pic-2.jpg'] },
  'ocean-drive': { images: ['/showcase/pic-4.jpg', '/showcase/pic-5.jpg'] },
  'vice-drift': { images: ['/showcase/pic-6.jpg', '/showcase/pic-3.jpg'] },
  'kelly-cnr': { images: ['/showcase/pic-2.jpg', '/showcase/pic-1.jpg'] },
  // New & trending four + the rest — no server left on gradient-only
  'vice-shores': { images: ['/showcase/pic-7.jpg', '/showcase/gta6-t2.jpg', '/showcase/pic-8.jpg'] },
  'grand-palm': { images: ['/showcase/pic-9.jpg', '/showcase/pic-10.jpg'] },
  'mount-kalaga': { images: ['/showcase/pic-11.jpg', '/showcase/pic-12.jpg'] },
  'port-gellhorn-milsim': { images: ['/showcase/pic-13.jpg', '/showcase/pic-14.jpg'] },
  'ambrosia-dm': { images: ['/showcase/pic-14.jpg', '/showcase/pic-7.jpg'] },
  'hamlet-trucking': { images: ['/showcase/pic-8.jpg', '/showcase/pic-13.jpg'] },
  'fight-club': { images: ['/showcase/pic-12.jpg', '/showcase/pic-9.jpg'] },
  'crosstown': { images: ['/showcase/pic-10.jpg', '/showcase/pic-11.jpg'] },
  'rockridge': { images: ['/showcase/pic-5.jpg', '/showcase/pic-7.jpg'] },
  'hd-universe': { images: ['/showcase/pic-3.jpg', '/showcase/pic-4.jpg'] },
};

const literal = (m) => {
  const images = m.images.filter((p) => existsSync(pub(p)));
  const videos = (m.videos ?? []).filter((p) => existsSync(pub(p)));
  if (!images.length) return null;
  return `showcase: { images: ${JSON.stringify(images)},${videos.length ? ` videos: ${JSON.stringify(videos)},` : ''} }`;
};
const jsonLit = (m) => {
  const images = m.images.filter((p) => existsSync(pub(p)));
  const videos = (m.videos ?? []).filter((p) => existsSync(pub(p)));
  if (!images.length) return null;
  return `"showcase": { "images": ${JSON.stringify(images)}${videos.length ? `, "videos": ${JSON.stringify(videos)}` : ''} }`;
};

for (const [file, make, idPattern, sep] of [
  ['apps/launcher/src/data/mockServers.ts', literal, (id) => `{ id: '${id}', `, ''],
  ['crates/vicem-core/src/mock_servers.json', jsonLit, (id) => `{ "id": "${id}", `, ''],
]) {
  const path = join(root, file);
  let src = readFileSync(path, 'utf8');
  // strip any previous injection FIRST (outside the loop — inside it, each
  // iteration would wipe the ones before it)
  src = src.replace(/(showcase: \{[^}]*\}, )/g, '').replace(/("showcase": \{[^}]*\}, )/g, '');
  let n = 0;
  for (const [id, m] of Object.entries(MAP)) {
    const snippet = make(m);
    if (!snippet) continue;
    const anchor = idPattern(id);
    if (!src.includes(anchor)) throw new Error(`anchor not found: ${anchor} in ${file}`);
    src = src.replace(anchor, `${anchor}${snippet}, `);
    n++;
  }
  writeFileSync(path, src);
  console.log(`${file}: injected ${n}`);
}
