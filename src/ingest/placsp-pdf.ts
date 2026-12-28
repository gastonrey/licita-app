// Official PLACSP PDF (PCAP / Cuadro de Características / Formalización) parser
// with auditable clause provenance.
//
// Deterministic (no LLM), conservative (guards against publication/BOE/LCSP dates),
// rate-limited, and idempotent.

import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Db } from '../db/client.js';
import type {
  ClauseDocumentType,
  ClauseProvenance,
  ExtensionOptions,
  PdfTimingEvidence,
} from '../domain/extension-options.js';

const execFileAsync = promisify(execFile);

export const DEFAULT_MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB
export const DEFAULT_FETCH_TIMEOUT_MS = 15_000;
export const DEFAULT_RATE_LIMIT_MS = 300;
export const MAX_QUOTE_CHARS = 240;

export interface PlacspDocumentRef {
  url: string;
  document_type: ClauseDocumentType;
  document_name: string;
  priority: number;
}

export interface PdfClauseExtraction {
  timing: PdfTimingEvidence | null;
  extensions: {
    allowed: boolean;
    max_extensions: number | null;
    extension_months: number | null;
    text: string;
    provenance: ClauseProvenance;
  } | null;
}

// ---------------------------------------------------------------------------
// 1. Extract prioritized document URLs from PLACSP CODICE raw JSON
// ---------------------------------------------------------------------------

function strVal(v: unknown): string | null {
  if (typeof v === 'string') {
    const s = v.trim();
    return s.length > 0 ? s : null;
  }
  if (v && typeof v === 'object' && '#text' in (v as Record<string, unknown>)) {
    return strVal((v as Record<string, unknown>)['#text']);
  }
  return null;
}

function asArray<T>(v: T | T[] | null | undefined): T[] {
  if (v === null || v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

function classifyDocument(
  rawType: ClauseDocumentType,
  name: string,
): { type: ClauseDocumentType; priority: number } {
  const lower = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/\bformaliz|\bcontrato\s+formalizado|\bdocumento\s+de\s+formaliz/.test(lower)) {
    return { type: 'formalizacion', priority: 1 };
  }
  if (
    rawType === 'pcap' ||
    /\bpcap\b|\bpcp\b|\bcuadro\s+de\s+caracter|\bcaratula\b|\bccc\b|clausulas?\s+administrativas|pliego\s+administrativo/.test(
      lower,
    )
  ) {
    const isSummary = /\bcuadro\s+de\s+caracter|\bcaratula\b|\bccc\b|\bcr_|\bcr\b/.test(lower);
    return { type: 'pcap', priority: isSummary ? 2 : 3 };
  }
  if (/memoria\s+justificativa|\bmemoria\b/.test(lower)) {
    return { type: rawType, priority: 4 };
  }
  if (rawType === 'ppt' || /\bppt\b|prescripciones\s+tecnicas|especificaciones\s+tecnicas/.test(lower)) {
    return { type: 'ppt', priority: 5 };
  }
  return { type: rawType, priority: 6 };
}

export function extractPlacspDocumentRefs(raw: unknown): PlacspDocumentRef[] {
  if (!raw || typeof raw !== 'object') return [];
  const obj = raw as Record<string, unknown>;
  const entry = (obj.entry as Record<string, unknown> | undefined) ?? obj;
  const cfs =
    (entry['cac-place-ext:ContractFolderStatus'] as Record<string, unknown> | undefined) ??
    (obj['cac-place-ext:ContractFolderStatus'] as Record<string, unknown> | undefined) ??
    obj;

  const buckets: Array<{ key: string; rawType: ClauseDocumentType }> = [
    { key: 'cac:LegalDocumentReference', rawType: 'pcap' },
    { key: 'legal_docs', rawType: 'pcap' },
    { key: 'cac:AdditionalDocumentReference', rawType: 'additional' },
    { key: 'add_docs', rawType: 'additional' },
    { key: 'cac-place-ext:GeneralDocument', rawType: 'general' },
    { key: 'general_docs', rawType: 'general' },
    { key: 'cac:TechnicalDocumentReference', rawType: 'ppt' },
    { key: 'tech_docs', rawType: 'ppt' },
  ];

  const seenUrls = new Set<string>();
  const refs: PlacspDocumentRef[] = [];

  for (const { key, rawType } of buckets) {
    for (const item of asArray(cfs[key])) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const ref =
        (rec['cac-place-ext:GeneralDocumentDocumentReference'] as Record<string, unknown> | undefined) ??
        rec;
      const att = ref['cac:Attachment'] as Record<string, unknown> | undefined;
      const ext = att?.['cac:ExternalReference'] as Record<string, unknown> | undefined;
      const uri = strVal(ext?.['cbc:URI']);
      if (!uri || !/^https?:\/\//i.test(uri) || seenUrls.has(uri)) continue;
      seenUrls.add(uri);

      const name = strVal(ext?.['cbc:FileName']) ?? strVal(ref['cbc:ID']) ?? '';
      if (/\.(xlsx?|docx?|zip|rar|xml|csv|json|7z)$/i.test(name)) continue;

      const { type, priority } = classifyDocument(rawType, name);
      refs.push({ url: uri, document_type: type, document_name: name, priority });
    }
  }

  return refs.sort((a, b) => a.priority - b.priority);
}

// ---------------------------------------------------------------------------
// 2. Safe PDF download + text extraction via pdftotext
// ---------------------------------------------------------------------------

export interface FetchPdfOptions {
  timeoutMs?: number;
  maxBytes?: number;
  userAgent?: string;
}

export async function downloadPdfBuffer(
  url: string,
  opts: FetchPdfOptions = {},
): Promise<Buffer | null> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_PDF_BYTES;
  const res = await fetch(url, {
    headers: {
      'User-Agent': opts.userAgent ?? 'EUTendersAI-Bot/1.0 (+https://eutendersai.com)',
      Accept: 'application/pdf,*/*;q=0.5',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return null;

  const contentLength = Number(res.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) return null;

  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const buf = Buffer.concat(chunks, total);
  if (buf.length < 5 || buf.subarray(0, 4).toString('ascii') !== '%PDF') return null;
  return buf;
}

export async function extractPdfPages(pdfBuffer: Buffer): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), 'placsp-pdf-'));
  const filePath = join(dir, 'doc.pdf');
  try {
    await writeFile(filePath, pdfBuffer);
    const { stdout } = await execFileAsync('pdftotext', ['-enc', 'UTF-8', filePath, '-'], {
      maxBuffer: 25 * 1024 * 1024,
      timeout: 15_000,
    });
    const pages = stdout.split('\f');
    if (pages.length > 1 && pages[pages.length - 1].trim() === '') {
      pages.pop();
    }
    return pages;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// 3. Deterministic Spanish clause parsers (anti-false-positive hardened)
// ---------------------------------------------------------------------------

const SPANISH_MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

const SPANISH_NUMBERS: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  catorce: 14, quince: 15, dieciseis: 16, dieciocho: 18, veinte: 20,
  veinticuatro: 24, treinta: 30, 'treinta y seis': 36, cuarenta: 40,
  'cuarenta y ocho': 48, sesenta: 60,
};

const NUM_WORD_RE = new RegExp(
  '\\b(' + Object.keys(SPANISH_NUMBERS).sort((a, b) => b.length - a.length).join('|') + ')\\b',
  'g',
);

function normalizeForMatch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeNumbers(plainText: string): string {
  return plainText
    .replace(NUM_WORD_RE, (w) => String(SPANISH_NUMBERS[w]))
    .replace(/(\d+)\s*\(\s*\1\s*\)/g, '$1');
}

function buildQuote(collapsedRaw: string, matchStart: number, matchLen: number): string {
  const start = Math.max(0, matchStart - 16);
  const end = Math.min(collapsedRaw.length, matchStart + matchLen + 40);
  let quote = collapsedRaw.slice(start, end).trim();
  if (start > 0) quote = quote.replace(/^\S+\s+/, '');
  if (quote.length > MAX_QUOTE_CHARS) {
    quote = quote.slice(0, MAX_QUOTE_CHARS - 1).trimEnd() + '…';
  }
  return quote;
}

function toValidIsoDate(year: number, month: number, day: number): string | null {
  if (year < 2018 || year > 2038 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }
  return String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

export function parseSpanishDate(fragment: string): string | null {
  const plain = normalizeForMatch(fragment);
  const longM = plain.match(
    /\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s+de\s+(20\d{2})\b/,
  );
  if (longM) {
    return toValidIsoDate(Number(longM[3]), SPANISH_MONTHS[longM[2]], Number(longM[1]));
  }
  const slashM = plain.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (slashM) {
    return toValidIsoDate(Number(slashM[3]), Number(slashM[2]), Number(slashM[1]));
  }
  const isoM = plain.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (isoM) {
    return toValidIsoDate(Number(isoM[1]), Number(isoM[2]), Number(isoM[3]));
  }
  return null;
}

const FORBIDDEN_DATE_CONTEXT =
  /\b(?:ley\s+\d+\/20\d{2}|real\s+decreto|decreto\s+ley|boe|doue|bop|dogv|boca|boja|publicad[oa]|aprobaci[oó]n|aprobad[oa]|firmad[oa]|presentaci[oó]n\s+de\s+ofertas|fecha\s+l[ií]mite|resoluci[oó]n\s+de\s+fecha|acuerdo\s+de\s+fecha|directiva\s+20\d{2})\b/i;

function parseDurationMonths(plainWithNums: string): number | null {
  const yr = plainWithNums.match(/\b(\d{1,2})\s+anos?\b/);
  if (yr) {
    const m = Number(yr[1]) * 12;
    if (m >= 6 && m <= 120) return m;
  }
  for (const mo of plainWithNums.matchAll(/\b(\d{1,3})\s+mes(?:es)?\b/g)) {
    const after = plainWithNums.slice((mo.index ?? 0) + mo[0].length, (mo.index ?? 0) + mo[0].length + 25);
    if (/^\s*(?:de\s+antelacion|preaviso|despues\s+de|antes\s+de)/.test(after)) continue;
    const m = Number(mo[1]);
    if (m >= 6 && m <= 120) return m;
  }
  return null;
}

const TIMING_ANCHOR_RE =
  /(?:duracion\s+del\s+(?:contrato|acuerdo\s+marco|servicio)|plazo\s+de\s+(?:ejecucion|duracion|vigencia)|vigencia\s+del\s+(?:contrato|acuerdo\s+marco|am)|fecha\s+de\s+(?:inicio|formalizacion)\s+del\s+contrato)/g;

const FORMALIZATION_START_RE =
  /(?:desde\s+(?:el\s+dia\s+siguiente\s+a\s+)?la\s+(?:fecha\s+de\s+)?formalizacion|a\s+(?:contar|partir)\s+del\s+dia\s+siguiente\s+a\s+la\s+(?:fecha\s+de\s+)?formalizacion|desde\s+su\s+formalizacion|dia\s+siguiente\s+a\s+la\s+firma\s+del\s+contrato)/;

const DATE_PATTERN =
  '(?:\\d{1,2}\\s+de\\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\\s+de\\s+20\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]20\\d{2}|20\\d{2}-\\d{2}-\\d{2})';

const START_DATE_RE = new RegExp(
  '(?:desde\\s+el(?:\\s+dia)?|a\\s+partir\\s+del(?:\\s+dia)?|fecha\\s+de\\s+inicio\\s*[:\\-]?\\s*(?:el\\s+)?|con\\s+inicio\\s+(?:previsto\\s+)?(?:el\\s+)?)\\s*(' + DATE_PATTERN + ')',
);

const END_DATE_RE = new RegExp(
  '(?:hasta\\s+el(?:\\s+dia)?|finalizara\\s+el(?:\\s+dia)?|fecha\\s+de\\s+fin(?:alizacion)?\\s*[:\\-]?\\s*(?:el\\s+)?|con\\s+fecha\\s+de\\s+finalizacion\\s+(?:el\\s+)?)\\s*(' + DATE_PATTERN + ')',
);

const EXTENSION_ANCHOR_RE =
  /(?:posibilidad\s+de\s+prorroga|prorroga\s+del\s+(?:contrato|acuerdo\s+marco|am)|prorrogas?\s*[:\-]|sin\s+posibilidad\s+de\s+prorroga|no\s+(?:se\s+)?(?:preven?|admite(?:n)?|contempla(?:n)?|cabe(?:n)?|procede(?:n)?)\s+(?:la\s+|ninguna\s+)?prorrogas?|no\s+sera\s+prorrogable|podra\s+prorrogarse|prorrogable\s+por|duracion\s+maxima\s+(?:incluidas?\s+(?:las\s+)?)?prorrogas?)/g;

const NEGATIVE_EXTENSION_RE =
  /(?:sin\s+posibilidad\s+de\s+prorroga|no\s+(?:se\s+)?(?:preven?|admite(?:n)?|contempla(?:n)?|cabe(?:n)?|procede(?:n)?)\s+(?:la\s+|ninguna\s+)?prorrogas?|no\s+sera\s+prorrogable|prorrogas?\s*[:\-]\s*no\b|posibilidad\s+de\s+prorroga\s*[:\-]\s*no\b|\bno\s+prorrogable\b)/;

export function parsePlacspPdfPages(
  pages: string[],
  doc: { url: string; document_type: ClauseDocumentType; document_name?: string | null },
): PdfClauseExtraction {
  let bestTiming: PdfTimingEvidence | null = null;
  let bestTimingScore = 0;
  let bestExt: PdfClauseExtraction['extensions'] = null;
  let bestExtScore = 0;

  for (let i = 0; i < pages.length; i += 1) {
    const rawPage = pages[i];
    if (!rawPage || rawPage.trim().length < 20) continue;
    const collapsed = rawPage.replace(/\s+/g, ' ').trim();
    const plain = normalizeForMatch(collapsed);

    // --- A. Timing clauses ---
    TIMING_ANCHOR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TIMING_ANCHOR_RE.exec(plain)) !== null) {
      const windowEnd = Math.min(plain.length, m.index + 320);
      const snippetPlain = plain.slice(m.index, windowEnd);
      if (/\.{4,}\s*\d+/.test(snippetPlain)) continue;
      const snippetNums = normalizeNumbers(snippetPlain);

      let startDate: string | null = null;
      let endDate: string | null = null;

      const sm = snippetPlain.match(START_DATE_RE);
      if (sm && !FORBIDDEN_DATE_CONTEXT.test(snippetPlain.slice(0, (sm.index ?? 0) + 10))) {
        startDate = parseSpanishDate(sm[1]);
      }
      const em = snippetPlain.match(END_DATE_RE);
      if (em && !FORBIDDEN_DATE_CONTEXT.test(snippetPlain.slice(0, (em.index ?? 0) + 10))) {
        endDate = parseSpanishDate(em[1]);
      }
      if (startDate && endDate && endDate <= startDate) endDate = null;

      const durationMonths = parseDurationMonths(snippetNums);
      const startsFromFormalization = FORMALIZATION_START_RE.test(snippetPlain);
      if (!endDate && !startDate && !(durationMonths && startsFromFormalization)) continue;

      const score =
        (endDate ? 10 : 0) +
        (startDate && durationMonths ? 8 : startDate ? 5 : 0) +
        (durationMonths && startsFromFormalization ? 4 : 0);

      if (score > bestTimingScore) {
        bestTimingScore = score;
        bestTiming = {
          start_date: startDate,
          end_date: endDate,
          duration_months: durationMonths,
          ...(startsFromFormalization ? { starts_from_formalization: true } : {}),
          provenance: {
            document_url: doc.url,
            document_type: doc.document_type,
            document_name: doc.document_name ?? null,
            page: i + 1,
            clause_quote: buildQuote(collapsed, m.index, Math.min(180, windowEnd - m.index)),
          },
        };
      }
    }

    // --- B. Extension ('prórroga') clauses ---
    EXTENSION_ANCHOR_RE.lastIndex = 0;
    while ((m = EXTENSION_ANCHOR_RE.exec(plain)) !== null) {
      const windowEnd = Math.min(plain.length, m.index + 320);
      const snippetPlain = plain.slice(m.index, windowEnd);
      if (/\.{4,}\s*\d+/.test(snippetPlain)) continue;
      const snippetNums = normalizeNumbers(snippetPlain);

      if (NEGATIVE_EXTENSION_RE.test(snippetPlain)) {
        const score = 7;
        if (score > bestExtScore) {
          bestExtScore = score;
          const quote = buildQuote(collapsed, m.index, Math.min(180, windowEnd - m.index));
          bestExt = {
            allowed: false,
            max_extensions: 0,
            extension_months: null,
            text: quote,
            provenance: {
              document_url: doc.url,
              document_type: doc.document_type,
              document_name: doc.document_name ?? null,
              page: i + 1,
              clause_quote: quote,
            },
          };
        }
        continue;
      }

      let maxExtensions: number | null = null;
      let extensionMonths: number | null = null;

      const countAndEach = snippetNums.match(
        /\b(\d{1,2})\s+prorrogas?\s+(?:con\s+(?:una|1)\s+duracion\s+de\s+|de\s+|por\s+)?(?:(?:hasta\s+)?(\d{1,2})\s+(mes(?:es)?|anos?)|(anuales?))/,
      );
      if (countAndEach) {
        const count = Number(countAndEach[1]);
        const unitMonths = countAndEach[4]
          ? 12
          : countAndEach[3]?.startsWith('ano')
            ? Number(countAndEach[2]) * 12
            : Number(countAndEach[2]);
        if (count >= 1 && count <= 10 && unitMonths >= 1 && count * unitMonths <= 120) {
          maxExtensions = count;
          extensionMonths = count * unitMonths;
        }
      }

      if (extensionMonths === null) {
        const byDur = snippetNums.match(
          /(?:prorrogable\s+(?:por|hasta)|prorroga(?:s)?\s+(?:por|de|hasta)\s+(?:(?:un|1)\s+plazo\s+(?:maximo\s+)?de\s+|(?:una|1)\s+duracion\s+(?:maxima\s+)?de\s+)?|duracion\s+maxima\s+(?:de\s+las?\s+prorrogas?\s+de\s+|de\s+))\s*(\d{1,2})\s+(mes(?:es)?|anos?)/,
        );
        if (byDur) {
          const val = Number(byDur[1]);
          const months = byDur[2].startsWith('ano') ? val * 12 : val;
          const after = snippetNums.slice(
            (byDur.index ?? 0) + byDur[0].length,
            (byDur.index ?? 0) + byDur[0].length + 30,
          );
          if (!/de\s+antelacion|preaviso/.test(after) && months >= 3 && months <= 60) {
            extensionMonths = months;
          }
        }
      }

      if (extensionMonths === null) {
        const eachDur = snippetNums.match(
          /prorrogas?\s+(?:con\s+(?:una|1)\s+duracion\s+(?:maxima\s+)?de|de\s+hasta)\s+(\d{1,2})\s+(mes(?:es)?|anos?)/,
        );
        if (eachDur) {
          const val = Number(eachDur[1]);
          const months = eachDur[2].startsWith('ano') ? val * 12 : val;
          if (months >= 6 && months <= 60) extensionMonths = months;
        }
      }

      if (extensionMonths === null) {
        const annualMax = snippetNums.match(
          /prorrogas?\s+anuales?[^.]{0,120}?(?:duracion\s+maxima\s+de|maximo\s+de)\s+(\d{1,2})\s+(anos?|mes(?:es)?)/,
        );
        if (annualMax) {
          const val = Number(annualMax[1]);
          const months = annualMax[2].startsWith('ano') ? val * 12 : val;
          if (months >= 12 && months <= 60) {
            extensionMonths = months;
            maxExtensions = Math.floor(months / 12);
          }
        }
      }

      if (extensionMonths === null) continue;

      const score = (extensionMonths ? 6 : 0) + (maxExtensions ? 3 : 0);
      if (score > bestExtScore) {
        bestExtScore = score;
        const quote = buildQuote(collapsed, m.index, Math.min(180, windowEnd - m.index));
        bestExt = {
          allowed: true,
          max_extensions: maxExtensions,
          extension_months: extensionMonths,
          text: quote,
          provenance: {
            document_url: doc.url,
            document_type: doc.document_type,
            document_name: doc.document_name ?? null,
            page: i + 1,
            clause_quote: quote,
          },
        };
      }
    }
  }

  return { timing: bestTiming, extensions: bestExt };
}

export function mergePdfExtraction(
  existing: ExtensionOptions | null | undefined,
  extracted: PdfClauseExtraction,
): ExtensionOptions | null {
  if (!extracted.timing && !extracted.extensions) return existing ?? null;
  const ext = extracted.extensions;
  return {
    allowed: ext ? ext.allowed : (existing?.allowed ?? null),
    max_extensions: ext ? ext.max_extensions : (existing?.max_extensions ?? null),
    extension_months: ext ? ext.extension_months : (existing?.extension_months ?? null),
    text: ext ? ext.text : (existing?.text ?? null),
    provenance: ext?.provenance ?? extracted.timing?.provenance ?? existing?.provenance ?? null,
    pdf_timing: extracted.timing ?? existing?.pdf_timing ?? null,
  };
}

export interface EnrichTenderResult {
  tender_id: number;
  status: 'enriched' | 'no_docs' | 'fetch_failed' | 'no_clauses';
  docs_tried: number;
  extraction: PdfClauseExtraction | null;
  merged: ExtensionOptions | null;
}

export async function extractFromPlacspRaw(
  raw: unknown,
  opts: FetchPdfOptions & { maxDocs?: number; rateLimitMs?: number } = {},
): Promise<{ status: EnrichTenderResult['status']; docs_tried: number; extraction: PdfClauseExtraction | null }> {
  const refs = extractPlacspDocumentRefs(raw);
  if (refs.length === 0) return { status: 'no_docs', docs_tried: 0, extraction: null };

  const maxDocs = opts.maxDocs ?? 2;
  const rateLimitMs = opts.rateLimitMs ?? DEFAULT_RATE_LIMIT_MS;
  let combinedTiming: PdfTimingEvidence | null = null;
  let combinedExt: PdfClauseExtraction['extensions'] = null;
  let fetchedAny = false;
  let tried = 0;

  for (const ref of refs.slice(0, maxDocs)) {
    if (tried > 0 && rateLimitMs > 0) {
      await new Promise((r) => setTimeout(r, rateLimitMs));
    }
    tried += 1;
    try {
      const buf = await downloadPdfBuffer(ref.url, opts);
      if (!buf) continue;
      fetchedAny = true;
      const pages = await extractPdfPages(buf);
      const parsed = parsePlacspPdfPages(pages, {
        url: ref.url,
        document_type: ref.document_type,
        document_name: ref.document_name,
      });
      if (!combinedTiming && parsed.timing) combinedTiming = parsed.timing;
      if (!combinedExt && parsed.extensions) combinedExt = parsed.extensions;
      if (combinedTiming && combinedExt) break;
    } catch {
      // Network/timeout/corrupt PDF: continue to next document ref
    }
  }

  if (!fetchedAny) return { status: 'fetch_failed', docs_tried: tried, extraction: null };
  if (!combinedTiming && !combinedExt) return { status: 'no_clauses', docs_tried: tried, extraction: null };
  return {
    status: 'enriched',
    docs_tried: tried,
    extraction: { timing: combinedTiming, extensions: combinedExt },
  };
}

export interface EnrichBatchOptions {
  limit?: number;
  dryRun?: boolean;
  rateLimitMs?: number;
  timeoutMs?: number;
  maxBytes?: number;
}

export async function enrichPlacspPdfs(
  db: Db,
  opts: EnrichBatchOptions = {},
): Promise<{ scanned: number; enriched: number; failed: number; noDocs: number; noClauses: number }> {
  const limit = opts.limit ?? 50;
  const rows = (
    await db.query(
      `SELECT DISTINCT ON (t.id) t.id, t.raw, t.extension_options
       FROM forecast_signals fs
       JOIN contracts ct ON ct.id = fs.contract_id
       JOIN awards a ON a.id = ct.award_id
       JOIN tenders t ON t.id = a.tender_id
       JOIN sources src ON src.id = t.source_id
       WHERE src.code = 'placsp'
         AND fs.confidence = 'low'
         AND fs.signal_type IN ('duration_expiry', 'framework_expiry')
         AND ct.dup_of IS NULL
         AND (fs.cpv LIKE '48%' OR fs.cpv LIKE '72%')
         AND (t.extension_options IS NULL OR t.extension_options->'provenance' IS NULL)
       ORDER BY t.id, ct.value DESC NULLS LAST
       LIMIT $1`,
      [limit],
    )
  ).rows as Array<{ id: number; raw: unknown; extension_options: ExtensionOptions | null }>;

  let enriched = 0;
  let failed = 0;
  let noDocs = 0;
  let noClauses = 0;

  for (let i = 0; i < rows.length; i += 1) {
    if (i > 0 && (opts.rateLimitMs ?? DEFAULT_RATE_LIMIT_MS) > 0) {
      await new Promise((r) => setTimeout(r, opts.rateLimitMs ?? DEFAULT_RATE_LIMIT_MS));
    }
    const row = rows[i];
    const res = await extractFromPlacspRaw(row.raw, {
      timeoutMs: opts.timeoutMs,
      maxBytes: opts.maxBytes,
      rateLimitMs: opts.rateLimitMs,
    });
    if (res.status === 'no_docs') { noDocs += 1; continue; }
    if (res.status === 'fetch_failed') { failed += 1; continue; }
    if (res.status === 'no_clauses' || !res.extraction) { noClauses += 1; continue; }
    enriched += 1;
    if (!opts.dryRun) {
      const merged = mergePdfExtraction(row.extension_options, res.extraction);
      await db.query('UPDATE tenders SET extension_options = $2 WHERE id = $1', [
        row.id,
        JSON.stringify(merged),
      ]);
    }
  }

  return { scanned: rows.length, enriched, failed, noDocs, noClauses };
}
