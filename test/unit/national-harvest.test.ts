import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { harvestNational, iterateJsonArrayStream } from '../../src/ingest/national/harvest.js';
import type { NationalNotice } from '../../src/ingest/national/types.js';

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'national');
const harvestSrcPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'ingest', 'national', 'harvest.ts');
const REAL_UNZIP = '/usr/bin/unzip';
const NOW = new Date('2026-10-16T12:00:00Z');

const savedPath = process.env.PATH;

afterEach(() => {
  if (savedPath === undefined) delete process.env.PATH;
  else process.env.PATH = savedPath;
});

function u16(n: number): Buffer {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(n);
  return buf;
}

function u32(n: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(n >>> 0);
  return buf;
}

function zipStore(files: Array<{ name: string; data: Buffer }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.data);
    const local = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(file.data.length),
      u32(file.data.length),
      u16(name.length),
      u16(0),
      name,
      file.data,
    ]);
    const central = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x01, 0x02]),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(file.data.length),
      u32(file.data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x05, 0x06]),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locals, centralDir, eocd]);
}

function csvEscape(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function tablesToCsvFiles(tables: Record<string, Array<Record<string, string>>>): Array<{ name: string; data: Buffer }> {
  return Object.entries(tables).map(([name, rows]) => {
    const header = rows[0] ? Object.keys(rows[0]) : [];
    const lines = [
      header.join(','),
      ...rows.map((row) => header.map((key) => csvEscape(row[key] ?? '')).join(',')),
    ];
    return { name, data: Buffer.from(`${lines.join('\n')}\n`, 'utf8') };
  });
}

async function collect(code: 'de' | 'pt', fetchFn: typeof fetch, lookbackDays: number): Promise<NationalNotice[]> {
  const out: NationalNotice[] = [];
  for await (const doc of harvestNational(code, { lookbackDays, delayMs: 0, fetchFn, now: NOW })) {
    out.push(doc);
  }
  return out;
}

async function withUnzipShim(script: string, run: () => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'unzip-shim-'));
  const shim = join(dir, 'unzip');
  try {
    await writeFile(shim, script);
    await chmod(shim, 0o755);
    process.env.PATH = `${dir}:${savedPath ?? ''}`;
    await run();
  } finally {
    if (savedPath === undefined) delete process.env.PATH;
    else process.env.PATH = savedPath;
    await rm(dir, { recursive: true, force: true });
  }
}

function busyBoxLikeUnzipScript(): string {
  return `#!/bin/sh
# Production Alpine unzip is BusyBox, which rejects Info-ZIP zipinfo mode.
for arg in "$@"; do
  case "$arg" in
    -Z|-Z*)
      echo "unzip: invalid option -- 'Z'" >&2
      exit 1
      ;;
  esac
done
exec '${REAL_UNZIP}' "$@"
`;
}

function busyBoxUnzipScript(busyboxPath: string): string {
  return `#!/bin/sh
exec '${busyboxPath}' unzip "$@"
`;
}

function deFetch(zip: Buffer): typeof fetch {
  return (async (input) => {
    const url = String(input);
    if (url.includes('pubDay=2026-10-16')) {
      return new Response('The specified pubDay exceeds the allowed range. It must lie in the past.', {
        status: 400,
      });
    }
    if (url.includes('pubDay=2026-10-15') && url.includes('format=csv.zip')) {
      return new Response(zip, { status: 200, headers: { 'content-type': 'application/zip' } });
    }
    return new Response('unexpected url', { status: 404 });
  }) as typeof fetch;
}

function ptFetch(zip: Buffer): typeof fetch {
  return (async (input) => {
    const url = String(input);
    if (url.includes('dados.gov.pt/api/1/datasets/contratos-publicos-portal-base-impic-contratos-de-2012-a-2026/')) {
      return Response.json({
        resources: [
          {
            title: 'contratos2026.zip',
            url: 'https://example.test/contratos2026.zip',
            format: 'zip',
          },
        ],
      });
    }
    if (url === 'https://example.test/contratos2026.zip') {
      return new Response(zip, { status: 200, headers: { 'content-type': 'application/zip' } });
    }
    return new Response('unexpected url', { status: 404 });
  }) as typeof fetch;
}

async function loadDeZip(): Promise<Buffer> {
  const tables = JSON.parse(await readFile(join(fixtureDir, 'de-export.json'), 'utf8')) as Record<
    string,
    Array<Record<string, string>>
  >;
  return zipStore(tablesToCsvFiles(tables));
}

async function loadPtZip(): Promise<Buffer> {
  const row = JSON.parse(await readFile(join(fixtureDir, 'pt-base.json'), 'utf8')) as Record<string, unknown>;
  return zipStore([{ name: 'contratos2026.json', data: Buffer.from(`${JSON.stringify([row])}\n`, 'utf8') }]);
}

describe('national harvest zip listing', () => {
  it('does not list zip members with Info-ZIP unzip -Z', async () => {
    const src = await readFile(harvestSrcPath, 'utf8');
    expect(src).not.toMatch(/['"]-Z1?['"]/);
    expect(src).not.toMatch(/unzip['"`\s,]+-Z/);
  });

  it('harvests Germany and Portugal when unzip rejects -Z like BusyBox', async () => {
    const deZip = await loadDeZip();
    const ptZip = await loadPtZip();
    await withUnzipShim(busyBoxLikeUnzipScript(), async () => {
      const de = await collect('de', deFetch(deZip), 2);
      expect(de).toHaveLength(1);
      expect(de[0]?.sourceRef).toBe('de:63e74c26-ad69-4bbe-b6a1-e97855198ff1');
      expect(de[0]?.title).toBe('Software Niederspannungsleitsystem');

      const pt = await collect('pt', ptFetch(ptZip), 400);
      expect(pt).toHaveLength(1);
      expect(pt[0]?.sourceRef).toBe('pt:12014814');
      expect(pt[0]?.buyerName).toContain('Universidade Politécnica de Coimbra');
    });
  });

  it('still swallows Germany HTTP 400 for the current day', async () => {
    const deZip = await loadDeZip();
    const seen: string[] = [];
    const fetchFn = (async (input) => {
      const url = String(input);
      seen.push(url);
      return deFetch(deZip)(input);
    }) as typeof fetch;
    await withUnzipShim(busyBoxLikeUnzipScript(), async () => {
      const de = await collect('de', fetchFn, 2);
      expect(de).toHaveLength(1);
    });
    expect(seen.some((url) => url.includes('pubDay=2026-10-16'))).toBe(true);
    expect(seen.some((url) => url.includes('pubDay=2026-10-15'))).toBe(true);
  });

  const busyboxPath = ['/bin/busybox', '/usr/bin/busybox'].find((path) => existsSync(path));
  it.skipIf(!busyboxPath)('harvests Germany and Portugal with BusyBox unzip on PATH', async () => {
    const deZip = await loadDeZip();
    const ptZip = await loadPtZip();
    await withUnzipShim(busyBoxUnzipScript(busyboxPath!), async () => {
      const de = await collect('de', deFetch(deZip), 2);
      expect(de[0]?.sourceRef).toBe('de:63e74c26-ad69-4bbe-b6a1-e97855198ff1');
      const pt = await collect('pt', ptFetch(ptZip), 400);
      expect(pt[0]?.sourceRef).toBe('pt:12014814');
    });
  });
});

describe('Portugal JSON array streaming (no readline line buffering)', () => {
  it('does not use readline/createInterface to parse the PT stream', async () => {
    const src = await readFile(harvestSrcPath, 'utf8');
    expect(src).not.toMatch(/node:readline/);
    expect(src).not.toMatch(/createInterface\s*\(/);
  });

  it('streams a single-line JSON array split mid-token and mid-UTF8 without newlines', async () => {
    const rows = [
      { id: 1, name: 'Universidade Politécnica de Coimbra', nested: { braces: '}{"' } },
      { id: 2, name: 'Câmara Municipal de Évora', list: [1, 2, 3] },
    ];
    const bytes = Buffer.from(`\uFEFF  ${JSON.stringify(rows)}  `, 'utf8');
    const chunks: Buffer[] = [];
    for (let i = 0; i < bytes.length; i += 5) {
      chunks.push(bytes.subarray(i, Math.min(i + 5, bytes.length)));
    }
    const stream = Readable.from(chunks, { objectMode: false });
    const out: Array<Record<string, unknown>> = [];
    for await (const row of iterateJsonArrayStream(stream)) out.push(row);
    expect(out).toEqual(rows);
  });
});
