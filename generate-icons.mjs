import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createIconPng(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const cx = size / 2;
  const cy = size / 2;
  const pad = size * 0.08;
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const idx = y * (size * 4 + 1) + 1 + x * 4;
      // Rounded rect SDF
      const dx = Math.max(Math.abs(x + 0.5 - cx) - (size / 2 - pad - radius), 0);
      const dy = Math.max(Math.abs(y + 0.5 - cy) - (size / 2 - pad - radius), 0);
      const dist = Math.hypot(dx, dy) - radius;

      if (dist > 0.6) {
        raw[idx] = 0; raw[idx + 1] = 0; raw[idx + 2] = 0; raw[idx + 3] = 0;
        continue;
      }

      const alpha = dist > -0.6 ? Math.round((0.6 - dist) / 1.2 * 255) : 255;

      // Subtle 2x2 chess board motif inside rounded badge + golden diamond crown center
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      const isDarkSq = ((nx < 0.5) !== (ny < 0.5));
      let r = isDarkSq ? 22 : 31;
      let g = isDarkSq ? 27 : 38;
      let b = isDarkSq ? 34 : 49;

      // Golden king/crown emblem in center
      const gx = (nx - 0.5) * 2;
      const gy = (ny - 0.5) * 2;
      const inBase = Math.abs(gx) < 0.44 && gy > 0.26 && gy < 0.44;
      const inCrownBody =
        gy >= -0.22 &&
        gy <= 0.24 &&
        Math.abs(gx) <= 0.36 + (0.24 - gy) * 0.16 &&
        gy >= -0.06 + Math.abs(Math.sin(gx * 7.2)) * 0.22 - 0.14;
      const inCrossV = Math.abs(gx) < 0.07 && gy >= -0.46 && gy <= -0.10;
      const inCrossH = Math.abs(gx) < 0.18 && Math.abs(gy + 0.32) < 0.065;

      if (inBase || inCrownBody || inCrossV || inCrossH) {
        r = 218;
        g = 168;
        b = 91;
      } else if (Math.abs(dist) < Math.max(1.2, size * 0.03)) {
        // Subtle brass rim
        r = 168;
        g = 128;
        b = 68;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = alpha;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const s of [16, 48, 128]) {
  writeFileSync(resolve(__dirname, 'public/icons', `icon${s}.png`), createIconPng(s));
}
console.log('Generated icons: 16, 48, 128');
