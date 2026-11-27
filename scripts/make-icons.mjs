// Рисует иконки Stats (три белых столбика на фиолетовом, макет M-001 «Название и иконка») в PNG.
// Запуск: node scripts/make-icons.mjs  → public/icons/*.png
// Без сторонних пакетов: свой мини-кодировщик PNG на zlib из Node.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const BG = [0x58, 0x47, 0xe0];
const FG = [0xff, 0xff, 0xff];
const SS = 4; // сглаживание: считаем 4×4 точки на пиксель

// Столбики в координатах иконки 120×120 (как на макете): x, y, w, h, радиус
const BARS = [
  { x: 37.5, y: 64, w: 14, h: 26 },
  { x: 60.5, y: 46, w: 14, h: 44 },
  { x: 83.5, y: 30, w: 14, h: 60 },
].map((b) => ({ ...b, x: b.x - 6.5, r: 5 })); // сдвиг, чтобы группа стояла по центру

function inRoundRect(px, py, { x, y, w, h, r }) {
  if (px < x || px > x + w || py < y || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

function draw(size) {
  const k = 120 / size;
  const rows = [];
  for (let j = 0; j < size; j++) {
    const row = Buffer.alloc(1 + size * 4); // байт фильтра 0 + RGBA
    for (let i = 0; i < size; i++) {
      let hit = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const px = (i + (sx + 0.5) / SS) * k;
          const py = (j + (sy + 0.5) / SS) * k;
          if (BARS.some((b) => inRoundRect(px, py, b))) hit++;
        }
      const a = hit / (SS * SS);
      const o = 1 + i * 4;
      for (let c = 0; c < 3; c++) row[o + c] = Math.round(BG[c] * (1 - a) + FG[c] * a);
      row[o + 3] = 255;
    }
    rows.push(row);
  }
  return png(size, size, Buffer.concat(rows));
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // 8 бит
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512], ['favicon-32.png', 32]]) {
  writeFileSync(join(OUT, name), draw(size));
  console.log(`${name} ${size}×${size}`);
}
