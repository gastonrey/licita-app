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

/** RGB PNG, 8-bit, no alpha. Accent bar along the bottom edge. */
function solidOgPng(
  bg: readonly [number, number, number],
  accent: readonly [number, number, number],
  accentHeight = 48,
): Buffer {
  const w = OG_IMAGE_WIDTH;
  const h = OG_IMAGE_HEIGHT;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0; // filter none
    const useAccent = y >= h - accentHeight;
    const [r, g, b] = useAccent ? accent : bg;
    for (let x = 0; x < w; x++) {
      const i = row + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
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
  const bare = path.replace(/^\/en(?=\/|$)/, '') || '/';
  if (bare === '/') return OG_VARIANT_PATHS.home;
  if (bare === '/pricing') return OG_VARIANT_PATHS.pricing;
  if (bare === '/radar') return OG_VARIANT_PATHS.radar;
  return OG_VARIANT_PATHS.default;
}

export function ogImageAltForPath(path: string): string {
  const bare = path.replace(/^\/en(?=\/|$)/, '') || '/';
  if (bare === '/') return 'Relicita — public IT renewal radar';
  if (bare === '/pricing') return 'Relicita pricing — renewal radar plans';
  if (bare === '/radar') return 'Relicita radar — contracts approaching re-tender';
  return 'Relicita';
}
