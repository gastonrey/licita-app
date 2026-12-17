// Per-page Open Graph cards (1200×630). Solid brand fields with a distinct
// accent bar so home / pricing / radar do not share one social preview URL.
// Generated at module load with zlib — no native image deps.

import { deflateSync } from 'node:zlib';
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from './seo.js';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

const FONT_5X7: Record<string, readonly number[]> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  A: [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  D: [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  I: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b11111],
  N: [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
};

function paint(
  raw: Buffer,
  w: number,
  x: number,
  y: number,
  rgb: readonly [number, number, number],
): void {
  if (x < 0 || y < 0 || x >= w) return;
  const i = y * (w * 3 + 1) + 1 + x * 3;
  raw[i] = rgb[0];
  raw[i + 1] = rgb[1];
  raw[i + 2] = rgb[2];
}

function drawWordmark(
  raw: Buffer,
  w: number,
  text: string,
  originX: number,
  originY: number,
  scale: number,
  rgb: readonly [number, number, number],
): void {
  let cursor = originX;
  for (const ch of text) {
    const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row] ?? 0;
      for (let col = 0; col < 5; col++) {
        if (((bits >> (4 - col)) & 1) === 0) continue;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            paint(raw, w, cursor + col * scale + dx, originY + row * scale + dy, rgb);
          }
        }
      }
    }
    cursor += 6 * scale;
  }
}

function encodePng(w: number, h: number, raw: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** RGB PNG, 8-bit, no alpha. Accent bar and the EU Tenders AI wordmark. */
export function solidOgPng(
  bg: readonly [number, number, number],
  accent: readonly [number, number, number],
  accentHeight = 48,
  caption = 'EU TENDERS AI',
): Buffer {
  const w = OG_IMAGE_WIDTH;
  const h = OG_IMAGE_HEIGHT;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    const useAccent = y >= h - accentHeight;
    const [r, g, b] = useAccent ? accent : bg;
    for (let x = 0; x < w; x++) {
      const i = row + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  drawWordmark(raw, w, caption, 72, 250, 8, [255, 255, 255]);
  return encodePng(w, h, raw);
}

/** Square Organization logo with the EU monogram. */
export function brandLogoPng(size = 512): Buffer {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const bg: readonly [number, number, number] = [8, 18, 36];
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const i = row + 1 + x * 3;
      raw[i] = bg[0];
      raw[i + 1] = bg[1];
      raw[i + 2] = bg[2];
    }
  }
  drawWordmark(raw, size, 'EU', 128, 176, 22, [255, 255, 255]);
  return encodePng(size, size, raw);
}

/** Paper navy / brand blue accents — distinct bytes per surface. */
export const OG_HOME_PNG = solidOgPng([15, 23, 42], [11, 95, 255]);
export const OG_PRICING_PNG = solidOgPng([15, 23, 42], [27, 79, 138]);
export const OG_RADAR_PNG = solidOgPng([8, 18, 36], [14, 165, 233]);

export const OG_VARIANT_PATHS = {
  default: '/og.png',
  home: '/og-home.png',
  pricing: '/og-pricing.png',
  radar: '/og-radar.png',
} as const;

/** Map a localized public path to its OG card (locale-agnostic). */
export function resolveOgImagePath(path: string): string {
  const bare = path.replace(/^\/(?:en|es)(?=\/|$)/, '') || '/';
  if (bare === '/') return OG_VARIANT_PATHS.home;
  if (bare === '/pricing') return OG_VARIANT_PATHS.pricing;
  if (bare === '/radar') return OG_VARIANT_PATHS.radar;
  return OG_VARIANT_PATHS.default;
}

export function ogImageAltForPath(path: string): string {
  const bare = path.replace(/^\/(?:en|es)(?=\/|$)/, '') || '/';
  if (bare === '/') return 'EU Tenders AI — public IT renewal radar';
  if (bare === '/pricing') return 'EU Tenders AI pricing — renewal radar plans';
  if (bare === '/radar') return 'EU Tenders AI radar — contracts approaching re-tender';
  return 'EU Tenders AI';
}
