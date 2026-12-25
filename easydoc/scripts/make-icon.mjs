/**
 * Generates the EasyDoc app icon set (build/icon.png + build/icon.ico) with no
 * external dependencies. Usage: node scripts/make-icon.mjs
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'build');

/* ---------- PNG helpers (RGBA) ---------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePngRgba(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- SDF-style drawing (coordinates normalized 0..1) ---------- */

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => a + (b - a) * t;
const cover = (dist, aa) => clamp01(0.5 - dist / aa); // 1 inside, 0 outside

function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

function sdRect(px, py, x0, y0, x1, y1) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return Math.max(Math.abs(px - cx) - (x1 - x0) / 2, Math.abs(py - cy) - (y1 - y0) / 2);
}

function blend(base, rgb, alpha) {
  const a = clamp01(alpha);
  base[0] = mix(base[0], rgb[0], a);
  base[1] = mix(base[1], rgb[1], a);
  base[2] = mix(base[2], rgb[2], a);
  base[3] = Math.max(base[3], a);
}

function iconPixel(x, y) {
  // Premultiplied-free color accumulation over a transparent canvas.
  const base = [0, 0, 0, 0];
  const aa = 0.006;

  // Soft drop shadow under the tile (keeps the silhouette on light backgrounds).
  const shadowD = sdRoundRect(x, y, 0.5, 0.525, 0.452, 0.452, 0.215);
  if (shadowD < 0.04) {
    const sh = 1 - clamp01((shadowD + 0.02) / 0.06);
    base[0] = 0.22;
    base[1] = 0.12;
    base[2] = 0.07;
    base[3] = Math.max(base[3], sh * 0.35);
  }

  // Rounded gradient tile.
  const tileD = sdRoundRect(x, y, 0.5, 0.5, 0.445, 0.445, 0.215);
  const tile = cover(tileD, aa);
  if (tile > 0) {
    const t = clamp01((x * 0.55 + y * 0.85 - 0.08) / 1.1);
    let r = mix(236, 190, t);
    let g = mix(108, 58, t);
    let b = mix(68, 28, t);
    // Warm top-left sheen.
    const sheen = Math.exp(-Math.pow((x - 0.24) / 0.34, 2) - Math.pow((y - 0.16) / 0.26, 2));
    r += sheen * 26;
    g += sheen * 30;
    b += sheen * 22;
    // Subtle inner rim highlight along the top edge.
    const rim = clamp01(1 - Math.abs(tileD + 0.012) / 0.012) * clamp01(0.72 - y) * 0.5;
    r += rim * 255;
    g += rim * 225;
    b += rim * 200;
    blend(base, [r, g, b], tile);
  }

  // Paper sheet shadow + sheet.
  const sheetShadow = sdRoundRect(x, y + 0.022, 0.5, 0.5, 0.238, 0.288, 0.06);
  if (sheetShadow < 0.03) {
    const a = (1 - clamp01((sheetShadow + 0.01) / 0.04)) * 0.3 * tile;
    if (a > 0) blend(base, [88, 28, 12], a);
  }
  const sheetD = sdRoundRect(x, y, 0.5, 0.495, 0.232, 0.282, 0.058);
  const sheet = cover(sheetD, aa) * tile;
  if (sheet > 0) {
    // Slight paper gradient (cream to warm white).
    const t = clamp01((y - 0.22) / 0.6);
    let r = mix(255, 250, t);
    let g = mix(250, 240, t);
    let b = mix(240, 224, t);
    // Soft fold line at the top-right corner of the sheet.
    const fold = Math.abs((x - 0.63) + (y - 0.31)) < 0.007 && x > 0.6 && y < 0.35 && sdRect(x, y, 0.58, 0.2, 0.74, 0.36) < 0;
    if (fold) {
      r -= 15;
      g -= 22;
      b -= 28;
    }
    blend(base, [r, g, b], sheet);
  }

  // Stylised serif-ish "E" in the brand vermilion.
  const eD = Math.min(
    sdRect(x, y, 0.365, 0.305, 0.447, 0.695),
    sdRect(x, y, 0.365, 0.305, 0.648, 0.382),
    sdRect(x, y, 0.365, 0.465, 0.588, 0.539),
    sdRect(x, y, 0.365, 0.618, 0.648, 0.695),
  );
  // Round the four bar ends slightly.
  const eSoft = eD - 0.012;
  const e = cover(eSoft, aa) * sheet;
  if (e > 0) {
    const t = clamp01((y - 0.3) / 0.4);
    blend(base, [mix(214, 188, t), mix(80, 56, t), mix(40, 26, t)], e);
  }

  // Small accent dot in the lower-right of the sheet.
  const dotD = Math.hypot(x - 0.645, y - 0.63) - 0.032;
  const dot = cover(dotD, aa) * sheet;
  if (dot > 0) blend(base, [224, 138, 62], dot);

  return base;
}

function renderIcon(size) {
  const W = size * 4; // 4x supersampling
  const H = size * 4;
  const acc = new Float64Array(size * size * 4);
  for (let y = 0; y < H; y += 1) {
    const yNorm = (y + 0.5) / H;
    for (let x = 0; x < W; x += 1) {
      const xNorm = (x + 0.5) / W;
      const px = iconPixel(xNorm, yNorm);
      const ix = Math.floor(x / 4);
      const iy = Math.floor(y / 4);
      const k = (iy * size + ix) * 4;
      // Accumulate premultiplied color for clean edges.
      acc[k] += px[0] * px[3];
      acc[k + 1] += px[1] * px[3];
      acc[k + 2] += px[2] * px[3];
      acc[k + 3] += px[3];
    }
  }
  const rgba = Buffer.alloc(size * size * 4);
  const n = 16;
  for (let i = 0; i < size * size; i += 1) {
    const a = acc[i * 4 + 3] / n;
    if (a > 0.0001) {
      rgba[i * 4] = Math.round(clamp01(acc[i * 4] / n / a / 255) * 255);
      rgba[i * 4 + 1] = Math.round(clamp01(acc[i * 4 + 1] / n / a / 255) * 255);
      rgba[i * 4 + 2] = Math.round(clamp01(acc[i * 4 + 2] / n / a / 255) * 255);
    }
    rgba[i * 4 + 3] = Math.round(clamp01(a) * 255);
  }
  return rgba;
}

function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + images.length * 16;
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

await fsp.mkdir(outDir, { recursive: true });

const master = renderIcon(512);
await fsp.writeFile(path.join(outDir, 'icon.png'), encodePngRgba(512, master));

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoImages = icoSizes.map((size) => ({
  size,
  data: encodePngRgba(size, size === 512 ? master : renderIcon(size)),
}));
await fsp.writeFile(path.join(outDir, 'icon.ico'), buildIco(icoImages));
// electron-builder looks for a 256/512 px PNG for Linux / macOS.
await fsp.writeFile(path.join(outDir, 'icon-256.png'), encodePngRgba(256, renderIcon(256)));

console.log(`Icons written to ${path.relative(root, outDir)}/ (icon.png 512, icon.ico ${icoSizes.join('/')})`);
if (!fs.existsSync(path.join(outDir, 'icon.ico'))) process.exit(1);
