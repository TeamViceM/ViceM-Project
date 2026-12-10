// Generates placeholder app icons (sunset gradient tiles) as real PNGs with
// zero dependencies — node's zlib + hand-rolled PNG chunks. Replace with real
// artwork before any public release.
//
//   node scripts/gen-icons.mjs
//
// Writes to apps/launcher/src-tauri/icons/.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'launcher', 'src-tauri', 'icons');
mkdirSync(outDir, { recursive: true });

const TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (const b of buf) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([len, typeAndData, crc]);
}

const lerp = (a, b, t) => a + (b - a) * t;
const STOPS = [
  [255, 158, 74],
  [255, 61, 138],
  [178, 107, 255],
];

function grad(t) {
  const [s0, s1, f] = t < 0.5 ? [STOPS[0], STOPS[1], t * 2] : [STOPS[1], STOPS[2], (t - 0.5) * 2];
  return [lerp(s0[0], s1[0], f), lerp(s0[1], s1[1], f), lerp(s0[2], s1[2], f)];
}

function png(size, file) {
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4);
    for (let x = 0; x < size; x++) {
      const [r, g, b] = grad((x + y) / (2 * size));
      const o = 1 + x * 4;
      row[o] = r;
      row[o + 1] = g;
      row[o + 2] = b;
      row[o + 3] = 255;
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const pngBuf = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(join(outDir, file), pngBuf);
  console.log(`wrote ${file} (${size}x${size})`);
}

png(512, 'icon.png');
png(256, '128x128@2x.png');
png(128, '128x128.png');
png(32, '32x32.png');
