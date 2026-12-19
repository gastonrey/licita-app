import { execFile, spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { promisify } from 'node:util';
import { parseDeExport } from './parse-de.js';
import { parseFrBoamp } from './parse-fr.js';
import { parseGrKhmdhs } from './parse-gr.js';
import { parseLvIub } from './parse-lv.js';
import { parseNlTenderNed } from './parse-nl.js';
import { parsePlBzp } from './parse-pl.js';
import { parsePtBase } from './parse-pt.js';
import { isoDate } from './scope.js';
import type { NationalSourceCode } from './sources.js';
import type { NationalNotice } from './types.js';

const execFileAsync = promisify(execFile);
const UA = 'EU-Tenders-AI/1.0 (https://eutendersai.com)';

export interface NationalHarvestOptions {
  lookbackDays: number;
  delayMs: number;
  maxNotices?: number;
  fetchFn?: typeof fetch;
  now?: Date;
}

function log(entry: Record<string, unknown>): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), ...entry }));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function daysBack(lookbackDays: number, now: Date): string[] {
  const out: string[] = [];
  for (let i = 0; i < lookbackDays; i += 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    out.push(isoDay(d));
  }
  return out;
}

async function fetchOk(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit | undefined,
  delayMs: number,
): Promise<Response> {
  if (delayMs > 0) await sleep(delayMs);
  const res = await fetchFn(url, {
    ...init,
    headers: { 'user-agent': UA, accept: '*/*', ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res;
}

/** BusyBox unzip (Alpine runtime) has no -Z; -l lists members on BusyBox and Info-ZIP. */
function zipMemberNames(listing: string): string[] {
  const names: string[] = [];
  for (const line of listing.split('\n')) {
    const match = line.match(/^\s*\d+\s+\S+\s+\d{1,2}:\d{2}\s+(.+)$/);
    if (!match) continue;
    const name = match[1].trim();
    if (name) names.push(name);
  }
  return names;
}

async function listZipMembers(zipPath: string): Promise<string[]> {
  const { stdout } = await execFileAsync('unzip', ['-l', zipPath], {
    maxBuffer: 10_000_000,
    encoding: 'utf8',
  });
  return zipMemberNames(stdout);
}

async function unzipCsvTables(buf: Buffer): Promise<Record<string, Array<Record<string, string>>>> {
  const dir = await mkdtemp(join(tmpdir(), 'de-export-'));
  const zipPath = join(dir, 'export.zip');
  try {
    await writeFile(zipPath, buf);
    const names = (await listZipMembers(zipPath)).filter((s) => s.endsWith('.csv'));
    const tables: Record<string, Array<Record<string, string>>> = {};
    for (const name of names) {
      const file = await execFileAsync('unzip', ['-p', zipPath, name], {
        maxBuffer: 80_000_000,
        encoding: 'utf8',
      });
      tables[basename(name)] = parseCsv(file.stdout);
    }
    return tables;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const header = rows.shift() ?? [];
  return rows
    .filter((r) => r.some((c) => c))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

async function* harvestDe(opts: NationalHarvestOptions): AsyncGenerator<NationalNotice> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? new Date();
  for (const day of daysBack(opts.lookbackDays, now)) {
    try {
      const res = await fetchOk(
        fetchFn,
        `https://oeffentlichevergabe.de/api/notice-exports?pubDay=${day}&format=csv.zip`,
        undefined,
        opts.delayMs,
      );
      const tables = await unzipCsvTables(Buffer.from(await res.arrayBuffer()));
      for (const doc of parseDeExport(tables)) yield doc;
    } catch (err) {
      log({ level: 'warn', msg: 'de export failed', day, error: String(err) });
    }
  }
}

async function* harvestFr(opts: NationalHarvestOptions): AsyncGenerator<NationalNotice> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? new Date();
  for (const day of daysBack(opts.lookbackDays, now)) {
    let offset = 0;
    const limit = 100;
    while (true) {
      const where = encodeURIComponent(
        `dateparution >= "${day}" AND dateparution <= "${day}" AND famille != "JOUE"`,
      );
      const url =
        `https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records` +
        `?limit=${limit}&offset=${offset}&where=${where}`;
      try {
        const res = await fetchOk(fetchFn, url, undefined, opts.delayMs);
        const body = (await res.json()) as { results?: Array<Record<string, unknown>> };
        const rows = body.results ?? [];
        if (rows.length === 0) break;
        for (const row of rows) {
          const doc = parseFrBoamp(row);
          if (doc) yield doc;
        }
        if (rows.length < limit) break;
        offset += limit;
        if (offset >= 9900) {
          log({ level: 'warn', msg: 'fr harvest stopped at ODS offset cap', day, offset });
          break;
        }
      } catch (err) {
        log({ level: 'warn', msg: 'fr day failed', day, error: String(err) });
        break;
      }
    }
  }
}

async function* harvestNl(opts: NationalHarvestOptions): AsyncGenerator<NationalNotice> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? new Date();
  const cutoff = daysBack(opts.lookbackDays, now).at(-1) ?? isoDay(now);
  let page = 0;
  while (page < 200) {
    const url = `https://www.tenderned.nl/papi/tenderned-rs-tns/v2/publicaties?page=${page}&size=50`;
    const res = await fetchOk(fetchFn, url, undefined, opts.delayMs);
    const body = (await res.json()) as {
      content?: Array<Record<string, unknown>>;
      last?: boolean;
    };
    const rows = body.content ?? [];
    if (rows.length === 0) break;
    let older = false;
    for (const row of rows) {
      const published = String(row.publicatieDatum ?? '').slice(0, 10);
      if (published && published < cutoff) {
        older = true;
        continue;
      }
      const id = row.publicatieId;
      if (id === undefined || id === null) continue;
      try {
        const detailRes = await fetchOk(
          fetchFn,
          `https://www.tenderned.nl/papi/tenderned-rs-tns/v2/publicaties/${id}`,
          undefined,
          opts.delayMs,
        );
        const detail = (await detailRes.json()) as Record<string, unknown>;
        const doc = parseNlTenderNed(detail);
        if (doc) yield doc;
      } catch (err) {
        log({ level: 'warn', msg: 'nl detail failed', id, error: String(err) });
      }
    }
    if (body.last || older) break;
    page += 1;
  }
}

async function* harvestPl(opts: NationalHarvestOptions): AsyncGenerator<NationalNotice> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? new Date();
  const days = daysBack(opts.lookbackDays, now);
  const from = days[days.length - 1];
  const to = days[0];
  const delay = Math.max(opts.delayMs, 2100);
  for (const noticeType of ['ContractNotice', 'TenderResultNotice']) {
    for (const cpv of ['72000000', '48000000']) {
      let searchAfter: string | null = null;
      for (let page = 0; page < 40; page += 1) {
        const params = new URLSearchParams({
          NoticeType: noticeType,
          PublicationDateFrom: from,
          PublicationDateTo: to,
          CpvCode: cpv,
          PageSize: '50',
        });
        if (searchAfter) params.set('SearchAfter', searchAfter);
        const res = await fetchOk(
          fetchFn,
          `https://ezamowienia.gov.pl/mo-board/api/v1/notice?${params}`,
          undefined,
          delay,
        );
        const rows = (await res.json()) as Array<Record<string, unknown>>;
        if (!Array.isArray(rows) || rows.length === 0) break;
        for (const row of rows) {
          const doc = parsePlBzp(row);
          if (doc) yield doc;
        }
        const last = rows[rows.length - 1];
        const next = typeof last?.objectId === 'string' ? last.objectId : null;
        if (!next || next === searchAfter) break;
        searchAfter = next;
      }
    }
  }
}

async function* harvestLv(opts: NationalHarvestOptions): AsyncGenerator<NationalNotice> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? new Date();
  for (const day of daysBack(opts.lookbackDays, now)) {
    const [y, m, d] = day.split('-');
    const url = `https://open.iub.gov.lv/data/notice/${y}/${m}/${d}-${m}-${y}.json`;
    try {
      const res = await fetchOk(fetchFn, url, undefined, opts.delayMs);
      const rows = (await res.json()) as Array<Record<string, unknown>>;
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        const doc = parseLvIub(row);
        if (doc) {
          if (!doc.publicationDate) doc.publicationDate = day;
          yield doc;
        }
      }
    } catch (err) {
      log({ level: 'warn', msg: 'lv day failed', day, error: String(err) });
    }
  }
}

async function* harvestGr(opts: NationalHarvestOptions): AsyncGenerator<NationalNotice> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? new Date();
  const days = daysBack(opts.lookbackDays, now);
  const dateFrom = days[days.length - 1];
  const dateTo = days[0];
  for (const cpv of ['72000000-5', '48000000-8']) {
    for (let page = 0; page < 40; page += 1) {
      try {
        const res = await fetchOk(
          fetchFn,
          `https://cerpp.eprocurement.gov.gr/khmdhs-opendata/notice?page=${page}`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ dateFrom, dateTo, cpvItems: [cpv] }),
          },
          opts.delayMs,
        );
        const body = (await res.json()) as {
          content?: Array<Record<string, unknown>>;
          last?: boolean;
        };
        const rows = body.content ?? [];
        if (rows.length === 0) break;
        for (const row of rows) {
          const doc = parseGrKhmdhs(row);
          if (doc) yield doc;
        }
        if (body.last) break;
      } catch (err) {
        log({ level: 'warn', msg: 'gr page failed', cpv, page, error: String(err) });
        break;
      }
    }
  }
}

/**
 * Incremental JSON-array object parser. The PT BASE export is a single
 * minified array line; readline buffers the whole line and crashes with
 * RangeError: Invalid string length once it exceeds V8's string cap. This
 * scanner only buffers one object at a time and tolerates arbitrary chunks,
 * including split UTF-8/JSON tokens and pretty-printed input.
 */
export async function* iterateJsonArrayStream(
  stream: NodeJS.ReadableStream,
): AsyncGenerator<Record<string, unknown>> {
  const decoder = new StringDecoder('utf8');
  let started = false;
  let done = false;
  let inObject = false;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  let parts: string[] = [];

  function* consume(text: string): Generator<Record<string, unknown>> {
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (!started) {
        if (ch === '[') started = true;
        continue;
      }
      if (done) return;
      if (!inObject) {
        if (ch === ']') {
          done = true;
          return;
        }
        if (ch === '{') {
          inObject = true;
          depth = 1;
          quoted = false;
          escaped = false;
          parts = [ch];
        }
        continue;
      }
      parts.push(ch);
      if (quoted) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') quoted = false;
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          const raw = parts.join('');
          parts = [];
          inObject = false;
          yield JSON.parse(raw) as Record<string, unknown>;
        }
      }
    }
  }

  for await (const chunk of stream as AsyncIterable<Buffer | string>) {
    const text = typeof chunk === 'string' ? chunk : decoder.write(chunk);
    if (text) yield* consume(text);
    if (done) return;
  }
  const tail = decoder.end();
  if (tail) yield* consume(tail);
}

async function* harvestPt(opts: NationalHarvestOptions): AsyncGenerator<NationalNotice> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? new Date();
  const cutoff = daysBack(opts.lookbackDays, now).at(-1) ?? isoDay(now);
  const metaRes = await fetchOk(
    fetchFn,
    'https://dados.gov.pt/api/1/datasets/contratos-publicos-portal-base-impic-contratos-de-2012-a-2026/',
    undefined,
    opts.delayMs,
  );
  const meta = (await metaRes.json()) as {
    resources?: Array<{ title?: string; url?: string; format?: string }>;
  };
  const year = String(now.getUTCFullYear());
  const resource = (meta.resources ?? []).find(
    (r) => (r.format ?? '').toLowerCase() === 'zip' && (r.title ?? '').includes(year),
  ) ?? (meta.resources ?? []).find((r) => (r.url ?? '').includes(`contratos${year}`));
  if (!resource?.url) throw new Error('pt base zip resource not found');
  const zipRes = await fetchOk(fetchFn, resource.url, undefined, opts.delayMs);
  const dir = await mkdtemp(join(tmpdir(), 'pt-base-'));
  const zipPath = join(dir, 'contratos.zip');
  try {
    await writeFile(zipPath, Buffer.from(await zipRes.arrayBuffer()));
    const jsonName = (await listZipMembers(zipPath)).find((s) => s.endsWith('.json'));
    if (!jsonName) throw new Error('pt base json missing from zip');
    const child = spawn('unzip', ['-p', zipPath, jsonName], { stdio: ['ignore', 'pipe', 'inherit'] });
    if (!child.stdout) throw new Error('pt base unzip produced no stdout');
    const done = new Promise<void>((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`unzip exit ${code}`))));
    });
    try {
      for await (const row of iterateJsonArrayStream(child.stdout)) {
        const published = isoDate(row.dataPublicacao) ?? isoDate(row.dataCelebracaoContrato);
        if (published && published < cutoff) continue;
        const doc = parsePtBase(row);
        if (doc) yield doc;
      }
      await done;
    } catch (err) {
      child.kill();
      throw err;
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function* harvestNational(
  code: NationalSourceCode,
  opts: NationalHarvestOptions,
): AsyncGenerator<NationalNotice> {
  const stream =
    code === 'de'
      ? harvestDe(opts)
      : code === 'fr'
        ? harvestFr(opts)
        : code === 'nl'
          ? harvestNl(opts)
          : code === 'pl'
            ? harvestPl(opts)
            : code === 'lv'
              ? harvestLv(opts)
              : code === 'gr'
                ? harvestGr(opts)
                : harvestPt(opts);
  let seen = 0;
  for await (const doc of stream) {
    yield doc;
    seen += 1;
    if (opts.maxNotices !== undefined && seen >= opts.maxNotices) return;
  }
}
