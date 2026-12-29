import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { dateStr, num, publicNoticeUrl } from '../api/routes/common.js';
import { radarPreviewData } from '../api/routes/radar.js';

export const EARLY_ACCESS_MEDIA = {
  videoUrl: '/media/eu-tenders-ai-walkthrough-v3.mp4',
  posterUrl: '/media/eu-tenders-ai-walkthrough-v3-poster.png',
  videoFile: 'eu-tenders-ai-walkthrough-v3.mp4',
  posterFile: 'eu-tenders-ai-walkthrough-v3-poster.png',
} as const;

const MEDIA_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';

export interface EarlyAccessProvenance {
  document_url: string;
  document_type?: string;
  page?: number | null;
  clause_quote?: string;
}

export interface EarlyAccessContractRow {
  country: string;
  buyer: string;
  title: string;
  cpv: string;
  valueEur: number | null;
  currency?: string | null;
  endDate: string;
  endDateKind?: string | null;
  windowLabel: string;
  windowStart?: string | null;
  windowEnd?: string | null;
  /** 1-bit teaser for the locked extension-terms column (true / false / null = not reported). */
  hasExtension?: boolean | null;
  sourceRef: string;
  sourceUrl: string;
  confidence: 'high' | 'medium';
  verificationMethod: string;
  provenance?: EarlyAccessProvenance | null;
}

export const EARLY_ACCESS_FALLBACK_CONTRACTS: readonly EarlyAccessContractRow[] = [
  {
    country: 'ES',
    buyer: 'CTTI · Generalitat de Catalunya',
    title: 'Oracle software maintenance & technical support',
    cpv: '72260000',
    valueEur: 3964510,
    endDate: '2027-06-30',
    windowLabel: 'Apr – Sep 2027',
    hasExtension: false,
    sourceRef: '266383-2026',
    sourceUrl: 'https://ted.europa.eu/en/notice/-/detail/266383-2026',
    confidence: 'high',
    verificationMethod: 'pdf_clause_verified',
    provenance: {
      document_url: 'https://contrataciondelestado.es/wps/portal/plataforma',
      document_type: 'pcap',
      page: 9,
      clause_quote: 'La duración del contrato será desde el día 30 de diciembre de 2026 hasta el día 31 de mayo de 2029, sin posibilidad de prórroga.',
    },
  },
  {
    country: 'NL',
    buyer: 'Provincie Drenthe',
    title: 'Softwarebroker framework agreement',
    cpv: '72260000',
    valueEur: 12000000,
    endDate: '2027-06-30',
    windowLabel: 'Apr – Sep 2027',
    sourceRef: '415921-2025',
    sourceUrl: 'https://ted.europa.eu/en/notice/-/detail/415921-2025',
    confidence: 'high',
    verificationMethod: 'explicit_end_date',
    provenance: null,
  },
  {
    country: 'DE',
    buyer: 'Land Hessen (HZD)',
    title: 'Network operations IT support services',
    cpv: '72000000',
    valueEur: 2851200,
    endDate: '2027-06-30',
    windowLabel: 'Apr – Sep 2027',
    sourceRef: '423709-2025',
    sourceUrl: 'https://ted.europa.eu/en/notice/-/detail/423709-2025',
    confidence: 'medium',
    verificationMethod: 'explicit_start_and_duration',
    provenance: null,
  },
  {
    country: 'ES',
    buyer: 'Gobierno Vasco — Seguridad',
    title: 'CCTV systems & infrastructure for courthouses',
    cpv: '48000000',
    valueEur: 1275000,
    endDate: '2027-06-30',
    windowLabel: 'Apr – Sep 2027',
    sourceRef: '604884-2026',
    sourceUrl: 'https://ted.europa.eu/en/notice/-/detail/604884-2026',
    confidence: 'medium',
    verificationMethod: 'explicit_end_date',
    provenance: null,
  },
  {
    country: 'FR',
    buyer: 'Vallée Sud — Grand Paris (92)',
    title: 'IT managed services & L1 systems support framework',
    cpv: '72510000',
    valueEur: 1082589,
    endDate: '2027-07-01',
    windowLabel: 'Apr – Sep 2027',
    sourceRef: '467756-2025',
    sourceUrl: 'https://ted.europa.eu/en/notice/-/detail/467756-2025',
    confidence: 'medium',
    verificationMethod: 'explicit_start_and_duration',
    provenance: null,
  },
  {
    country: 'PT',
    buyer: 'Instituto de Informática, I.P.',
    title: 'Central hardware maintenance & technical assistance',
    cpv: '72611000',
    valueEur: 913036,
    endDate: '2027-07-04',
    windowLabel: 'Apr – Oct 2027',
    sourceRef: '485124-2024',
    sourceUrl: 'https://ted.europa.eu/en/notice/-/detail/485124-2024',
    confidence: 'medium',
    verificationMethod: 'explicit_end_date',
    provenance: null,
  },
];

const ISO3_TO_ISO2: Record<string, string> = {
  AUT: 'AT', BEL: 'BE', BGR: 'BG', CYP: 'CY', CZE: 'CZ', DEU: 'DE',
  DNK: 'DK', ESP: 'ES', EST: 'EE', FIN: 'FI', FRA: 'FR', GRC: 'GR',
  HRV: 'HR', HUN: 'HU', IRL: 'IE', ITA: 'IT', LTU: 'LT', LUX: 'LU',
  LVA: 'LV', MLT: 'MT', NLD: 'NL', POL: 'PL', PRT: 'PT', ROU: 'RO',
  SVK: 'SK', SVN: 'SI', SWE: 'SE',
};

function normalizeCountry(raw: unknown): string {
  if (typeof raw !== 'string') return 'EU';
  const code = raw.trim().toUpperCase();
  if (code.length === 2) return code;
  if (code.length === 3 && ISO3_TO_ISO2[code]) return ISO3_TO_ISO2[code];
  return code.slice(0, 2) || 'EU';
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c));
}

function formatMonthRange(startIso: string | null, endIso: string | null, locale: EarlyAccessLocale = 'en'): string {
  const fmt = (iso: string | null): string => {
    if (!iso) return '';
    const d = new Date(iso + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat(locale === 'es' ? 'es-ES' : 'en-GB', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(d);
  };
  const a = fmt(startIso);
  const b = fmt(endIso);
  if (a && b && a !== b) return a + ' – ' + b;
  return a || b || (locale === 'es' ? 'Próximos 12 meses' : 'Next 12 mo');
}

function extractRowProvenance(
  basis: unknown,
  extensionOptions: unknown,
): EarlyAccessProvenance | null {
  const pick = (candidate: unknown): EarlyAccessProvenance | null => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
    const obj = candidate as Record<string, unknown>;
    const url = typeof obj.document_url === 'string' && obj.document_url.trim() ? obj.document_url.trim() : '';
    const quote = typeof obj.clause_quote === 'string' && obj.clause_quote.trim() ? obj.clause_quote.trim() : '';
    if (!url && !quote) return null;
    return {
      document_url: url,
      document_type: typeof obj.document_type === 'string' ? obj.document_type : undefined,
      page: typeof obj.page === 'number' && Number.isFinite(obj.page) ? obj.page : null,
      clause_quote: quote || undefined,
    };
  };
  const b = basis && typeof basis === 'object' ? (basis as Record<string, unknown>) : null;
  const fromBasis = pick(b?.provenance);
  if (fromBasis) return fromBasis;
  const ext = extensionOptions && typeof extensionOptions === 'object'
    ? (extensionOptions as Record<string, unknown>)
    : null;
  const pdfTiming = ext?.pdf_timing && typeof ext.pdf_timing === 'object'
    ? (ext.pdf_timing as Record<string, unknown>)
    : null;
  return pick(pdfTiming?.provenance) ?? pick(ext?.provenance) ?? null;
}

function extractVerificationMethod(basis: unknown, hasProvenance: boolean): string {
  if (hasProvenance) return 'pdf_clause_verified';
  if (basis && typeof basis === 'object' && !Array.isArray(basis)) {
    const b = basis as Record<string, unknown>;
    if (typeof b.rule === 'string' && b.rule.trim()) return b.rule.trim();
    if (typeof b.confidence_rule === 'string' && b.confidence_rule.trim()) return b.confidence_rule.trim();
  }
  return 'explicit_end_date';
}

function formatMethodLabel(method: string, locale: EarlyAccessLocale): string {
  const es = locale === 'es';
  if (method === 'pdf_clause_verified') return es ? 'Cláusula PDF verificada' : 'PDF clause verified';
  if (method === 'explicit_end_date') return es ? 'Fecha fin explícita' : 'Explicit end date';
  if (method === 'explicit_start_and_duration') return es ? 'Inicio + duración' : 'Start + duration';
  if (method.includes('recurrence')) return es ? 'Recurrencia histórica' : 'Buyer recurrence';
  return method.replace(/_/g, ' ');
}

function formatDocType(docType: string | undefined, locale: EarlyAccessLocale): string {
  const raw = (docType ?? '').toLowerCase();
  if (raw === 'pcap') return 'PCAP';
  if (raw === 'ppt') return 'PPT';
  return locale === 'es' ? 'Pliego oficial' : 'Official tender PDF';
}

const PREVIEW_CACHE_MS = 60_000;
let previewCache: { at: number; rows: EarlyAccessContractRow[] } | null = null;

function previewRowFromRadar(row: Record<string, unknown>): EarlyAccessContractRow | null {
  const buyer = row.buyer && typeof row.buyer === 'object' ? (row.buyer as Record<string, unknown>) : null;
  const contract = row.contract && typeof row.contract === 'object' ? (row.contract as Record<string, unknown>) : null;
  const buyerName = typeof buyer?.name === 'string' ? buyer.name.trim() : '';
  const endDate = typeof contract?.end_date === 'string' ? contract.end_date : '';
  if (!buyerName || !endDate) return null;
  const sourceRef = typeof row.source_ref === 'string' ? row.source_ref : '';
  const sourceCode = typeof row.source === 'string' ? row.source : 'ted';
  const sourceUrl =
    publicNoticeUrl(sourceCode, sourceRef, typeof row.url === 'string' ? row.url : null) ??
    (typeof row.url === 'string' ? row.url : 'https://ted.europa.eu');
  const provenance = extractRowProvenance(row.basis, contract?.extension);
  const value = typeof contract?.value === 'number' ? contract.value : num(contract?.value);
  return {
    country: normalizeCountry(buyer?.country),
    buyer: buyerName,
    title: typeof contract?.title === 'string' && contract.title.trim() ? contract.title.trim() : 'Public IT contract',
    cpv: typeof row.cpv === 'string' ? row.cpv : '72000000',
    valueEur: value,
    currency: typeof contract?.currency === 'string' ? contract.currency : 'EUR',
    endDate,
    endDateKind: typeof contract?.end_date_kind === 'string' ? contract.end_date_kind : null,
    windowLabel: formatMonthRange(dateStr(row.window_start), dateStr(row.window_end)),
    windowStart: dateStr(row.window_start),
    windowEnd: dateStr(row.window_end),
    hasExtension: (() => {
      const ext = contract?.extension && typeof contract.extension === 'object' ? (contract.extension as Record<string, unknown>) : null;
      if (!ext) return null;
      return ext.allowed === true ? true : ext.allowed === false ? false : null;
    })(),
    sourceRef: sourceRef || sourceCode.toUpperCase(),
    sourceUrl,
    confidence: row.confidence === 'high' ? 'high' : 'medium',
    verificationMethod: extractVerificationMethod(row.basis, Boolean(provenance)),
    provenance,
  };
}

export async function loadEarlyAccessPreviewRows(
  db?: Db,
): Promise<{ rows: EarlyAccessContractRow[]; live: boolean }> {
  if (!db) {
    return { rows: [...EARLY_ACCESS_FALLBACK_CONTRACTS], live: false };
  }
  const now = Date.now();
  if (!process.env.VITEST && previewCache && now - previewCache.at < PREVIEW_CACHE_MS) {
    return { rows: previewCache.rows, live: true };
  }
  try {
    const data = await radarPreviewData(db, { window_months: 12, min_confidence: 'medium' });
    const renewals = data.renewals as { rows: Array<Record<string, unknown>> };
    const mapped = renewals.rows.map(previewRowFromRadar).filter((row): row is EarlyAccessContractRow => row !== null);
    previewCache = { at: now, rows: mapped };
    return { rows: mapped, live: true };
  } catch {
    // Fall back to curated real TED/PLACSP medium/high contracts when local DB has no data.
  }
  return { rows: [...EARLY_ACCESS_FALLBACK_CONTRACTS], live: false };
}

export type EarlyAccessLocale = 'en' | 'es';

const LOCK_SVG =
  '<svg class="ea-lock" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" fill="none"><rect x="3.1" y="7.1" width="9.8" height="6.6" rx="1.2" stroke="currentColor" stroke-width="1.4"/><path d="M5.3 7.1V5.3a2.7 2.7 0 0 1 5.4 0v1.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';

const COPY = {
  en: {
    h1: 'Your competitors&rsquo; EU public IT contracts are expiring. See them before the tender drops.',
    subtitle: 'Deterministic renewal radar for European software, IT, and cybersecurity teams (CPV 48 &amp; 72), delivered every Monday or live via MCP',
    email: 'Work email',
    emailPh: 'Work email (name@company.eu)',
    region: 'Country or region',
    euWide: 'EU-wide',
    spain: 'ES — Spain',
    germany: 'DE — Germany',
    france: 'FR — France',
    netherlands: 'NL — Netherlands',
    portugal: 'PT — Portugal',
    cpv: 'CPV sector',
    both: 'Both (48 &amp; 72)',
    cpv48: 'CPV 48 — Software',
    cpv72: 'CPV 72 — IT &amp; Cyber',
    submit: 'Start 14-day free trial',
    scarcity: 'No credit card required · 25 live REST &amp; MCP calls and the weekly medium/high radar email for 14 days, also emailed to you.',
    received: 'Request received. Check your email for next steps.',
    videoTitle: 'See the 46-second walkthrough',
    videoLead: 'Real TED contracts in EUR, deterministic end-date rules, weekly Monday digest, and live MCP queries.',
    videoLabel: 'EU Tenders AI 46-second product walkthrough',
    videoFallback: 'Your browser does not support embedded video.',
    videoDownload: 'Download the walkthrough (MP4)',
    previewTitle: 'Verified expiring EU public IT contracts',
    previewLive: 'Live medium & high confidence sample from /v1/radar/preview',
    previewFallback: 'Verified medium & high confidence notices (TED & PLACSP)',
    previewLock: 'Start the 14-day free trial to unlock the 3 trial columns and full MCP access.',
    radar: 'Open public radar',
    radarHref: '/radar',
    caption: 'Preview of verified medium and high confidence expiring European public IT contracts in EUR; trial columns (buyer re-buy history, current incumbent, extension terms) stay locked.',
    country: 'Country',
    buyer: 'Public buyer & verification',
    value: 'Value (EUR)',
    window: 'End / confidence',
    buyerHistory: 'Buyer re-buy history',
    incumbent: 'Current incumbent',
    extensions: 'Extension terms',
    lockedBadge: 'Trial',
    extensionYes: 'With extension',
    extensionNo: 'No extension',
    extensionUnknown: 'Not reported',
    unlockBuyerHistory: 'Start the 14-day free trial to reveal the buyer re-buy history',
    unlockIncumbent: 'Start the 14-day free trial to reveal the current incumbent',
    unlockExtensions: 'Start the 14-day free trial to reveal the verified extension terms',
    foot: '3 columns unlock with the 14-day trial, no card: buyer re-buy history, current incumbent, and verified extension terms (clause text, count, months). Everything else is public and verifiable from each source link.',
    weeklyKicker: 'Weekly radar',
    weeklyTitle: 'Every Monday in your inbox',
    weeklyBody: 'A focused digest of public IT and software contracts expiring in 6–12 months across your selected countries and CPV codes, with auditable provenance back to TED and national tender PDFs.',
    mcpKicker: 'Agent-native MCP',
    mcpTitle: 'Live queries via',
    mcpBody: 'Connect Claude, Cursor, or your internal sales copilot directly to',
    mcpDocs: 'Read API and MCP docs',
    docsHref: '/docs',
    requesting: 'Creating key…',
    error: 'Could not start your trial. Please check your email and try again.',
    network: 'Network error. Please try again in a moment.',
    conflict: 'This email already has an active trial or API key. Check your inbox for your existing key.',
    demoDup: 'You are already registered. We will reach out by email shortly.',
    demoOk: 'Request received. We will email you your sample renewals shortly.',
    trialReady: 'Your 14-day free trial key is ready — we also emailed a copy to your inbox.',
    trialMeta: '14 days · 25 live calls · weekly medium/high radar email · Store this key now (shown once).',
    copyKey: 'Copy key',
    copyCurl: 'Copy curl',
    copied: 'Copied',
    curlLabel: 'REST quickstart (curl)',
    mcpLabel: 'MCP endpoint',
    openDocs: 'Open API & MCP docs',
    locale: 'en',
  },
  es: {
    h1: 'Los contratos públicos de IT de tu competencia en la UE están venciendo. Míralos antes de que salga la licitación.',
    subtitle: 'Radar determinista de renovaciones para equipos europeos de software, IT y ciberseguridad (CPV 48 y 72), cada lunes por email o en vivo por MCP',
    email: 'Email de trabajo',
    emailPh: 'Email de trabajo (nombre@empresa.eu)',
    region: 'País o región',
    euWide: 'Toda la UE',
    spain: 'ES — España',
    germany: 'DE — Alemania',
    france: 'FR — Francia',
    netherlands: 'NL — Países Bajos',
    portugal: 'PT — Portugal',
    cpv: 'Sector CPV',
    both: 'Ambos (48 y 72)',
    cpv48: 'CPV 48 — Software',
    cpv72: 'CPV 72 — IT y ciberseguridad',
    submit: 'Empezar trial gratis de 14 días',
    scarcity: 'Sin tarjeta de crédito · 25 consultas REST y MCP y el email semanal del radar medium/high durante 14 días, también enviado a tu email.',
    received: 'Solicitud recibida. Revisa tu email para los siguientes pasos.',
    videoTitle: 'Mira el recorrido de 46 segundos',
    videoLead: 'Contratos TED reales en EUR, reglas deterministas de fecha de fin, resumen semanal de los lunes y consultas MCP en vivo.',
    videoLabel: 'Recorrido de 46 segundos de EU Tenders AI',
    videoFallback: 'Tu navegador no puede reproducir el vídeo.',
    videoDownload: 'Descargar el recorrido (MP4)',
    previewTitle: 'Contratos públicos de IT verificados que vencen',
    previewLive: 'Muestra en vivo medium y high desde /v1/radar/preview',
    previewFallback: 'Anuncios verificados medium y high (TED y PLACSP)',
    previewLock: 'Empieza el trial gratis de 14 días para desbloquear las 3 columnas y el acceso MCP completo.',
    radar: 'Abrir el radar público',
    radarHref: '/es/radar',
    caption: 'Vista previa de contratos públicos europeos de IT verificados (medium y high) que vencen, en EUR; las columnas de trial (recompra del comprador, adjudicatario actual, prórrogas) siguen bloqueadas.',
    country: 'País',
    buyer: 'Organismo público y verificación',
    value: 'Importe (EUR)',
    window: 'Fin / confianza',
    buyerHistory: 'Recompra del comprador',
    incumbent: 'Adjudicatario actual',
    extensions: 'Prórrogas',
    lockedBadge: 'Trial',
    extensionYes: 'Con prórroga',
    extensionNo: 'Sin prórroga',
    extensionUnknown: 'No reportada',
    unlockBuyerHistory: 'Empezar el trial gratis de 14 días para ver la recompra del comprador',
    unlockIncumbent: 'Empezar el trial gratis de 14 días para ver el adjudicatario actual',
    unlockExtensions: 'Empezar el trial gratis de 14 días para ver las prórrogas verificadas',
    foot: '3 columnas se desbloquean con el trial de 14 días, sin tarjeta: recompra del comprador, adjudicatario actual y prórrogas verificadas (texto, número y meses). El resto es público y lo podés verificar en cada enlace.',
    weeklyKicker: 'Radar semanal',
    weeklyTitle: 'Cada lunes en tu bandeja',
    weeklyBody: 'Un resumen de contratos públicos de IT y software que vencen en 6–12 meses, filtrado por los países y CPV que elijas, con cita auditable en TED y pliegos oficiales.',
    mcpKicker: 'MCP para agentes',
    mcpTitle: 'Consultas en vivo con',
    mcpBody: 'Conecta Claude, Cursor o tu copiloto comercial directamente a',
    mcpDocs: 'Leer la documentación de la API y MCP',
    docsHref: '/docs',
    requesting: 'Generando clave…',
    error: 'No se pudo iniciar el trial. Revisa el email e inténtalo de nuevo.',
    network: 'Error de red. Inténtalo de nuevo en un momento.',
    conflict: 'Este email ya tiene un trial o clave API activa. Revisa tu bandeja de entrada para usar tu clave actual.',
    demoDup: 'Ya estás registrado. Te escribiremos por email muy pronto.',
    demoOk: 'Solicitud recibida. Te enviaremos tus renovaciones de muestra por email.',
    trialReady: 'Tu clave de trial de 14 días está lista — también enviamos una copia a tu email.',
    trialMeta: '14 días · 25 consultas en vivo · email semanal medium/high · Guarda esta clave ahora (se muestra una sola vez).',
    copyKey: 'Copiar clave',
    copyCurl: 'Copiar curl',
    copied: 'Copiado',
    curlLabel: 'Inicio rápido REST (curl)',
    mcpLabel: 'Endpoint MCP',
    openDocs: 'Abrir docs de API y MCP',
    locale: 'es',
  },
} as const;

const ES_MONTHS: Record<string, string> = {
  Jan: 'ene', Feb: 'feb', Mar: 'mar', Apr: 'abr', May: 'may', Jun: 'jun',
  Jul: 'jul', Aug: 'ago', Sep: 'sept', Sept: 'sept', Oct: 'oct', Nov: 'nov', Dec: 'dic',
};

function localizeWindow(label: string, locale: EarlyAccessLocale, row?: EarlyAccessContractRow): string {
  if (row?.windowStart || row?.windowEnd) return formatMonthRange(row.windowStart ?? null, row.windowEnd ?? null, locale);
  if (locale !== 'es') return label;
  return label.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\b/g, (m) => ES_MONTHS[m] ?? m);
}

function formatMoney(value: number | null, locale: EarlyAccessLocale, currency = 'EUR'): string {
  if (value == null) return '—';
  try {
    return new Intl.NumberFormat(locale === 'es' ? 'es-ES' : 'en-IE', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}

export function renderEarlyAccessBody(opts: {
  locale?: EarlyAccessLocale;
  demoStatus: boolean;
  checkoutBanner?: string;
  rows: EarlyAccessContractRow[];
  live: boolean;
  mcpEndpoint: string;
}): string {
  const locale: EarlyAccessLocale = opts.locale ?? 'en';
  const c = COPY[locale];
  const statusBanner = opts.demoStatus
    ? '<p id="early-access-status" class="ea-form-status is-success" role="status" aria-live="polite">' + c.received + '</p>'
    : '<p id="early-access-status" class="ea-form-status" role="status" aria-live="polite"></p>';

  const tableRows = opts.rows
    .map((row) => {
      const confClass = row.confidence === 'high' ? 'ea-conf ea-conf-high' : 'ea-conf ea-conf-medium';
      const confLabel = row.confidence === 'high' ? 'HIGH' : 'MEDIUM';
      const methodLabel = formatMethodLabel(row.verificationMethod, locale);
      let quoteHtml = '';
      if (row.provenance?.clause_quote) {
        const docLabel = formatDocType(row.provenance.document_type, locale);
        const pageLabel = row.provenance.page != null ? ' · p. ' + String(row.provenance.page) : '';
        const srcLink = row.provenance.document_url
          ? ' <a class="ea-quote-src" href="' + escapeHtml(row.provenance.document_url) + '" target="_blank" rel="noreferrer">' + escapeHtml(docLabel + pageLabel) + ' ↗</a>'
          : '';
        quoteHtml = '\n    <blockquote class="ea-quote">&ldquo;' + escapeHtml(row.provenance.clause_quote) + '&rdquo;' + srcLink + '</blockquote>';
      }
      // Trial columns are locked server-side: no value for these cells exists in
      // the page or in the anonymous /v1/radar/preview response.
      const lockedCell = (label: string, ariaLabel: string) =>
        [
          '  <td class="ea-td-locked" data-label="' + escapeHtml(label) + '">',
          '    <a class="ea-locked-cell" href="#alta" aria-label="' + escapeHtml(ariaLabel) + '">' + LOCK_SVG + ' <span>' + escapeHtml(c.lockedBadge) + '</span></a>',
          '  </td>',
        ].join('\n');
      const extensionCell =
        row.hasExtension === true
          ? '  <td class="ea-td-locked" data-label="' + escapeHtml(c.extensions) + '"><span class="ea-ext-chip">' + escapeHtml(c.extensionYes) + '</span> <a class="ea-locked-cell" href="#alta" aria-label="' + escapeHtml(c.unlockExtensions) + '">' + LOCK_SVG + ' <span>' + escapeHtml(c.lockedBadge) + '</span></a></td>'
          : '  <td class="ea-td-locked" data-label="' + escapeHtml(c.extensions) + '"><span class="ea-ext-none">' + escapeHtml(row.hasExtension === false ? c.extensionNo : c.extensionUnknown) + '</span></td>';
      return [
        '<tr>',
        '  <td data-label="' + escapeHtml(c.country) + '"><span class="ea-country">' + escapeHtml(row.country) + '</span></td>',
        '  <td data-label="' + escapeHtml(c.buyer) + '">',
        '    <span class="ea-buyer">' + escapeHtml(row.buyer) + '</span>',
        '    <span class="ea-title">' + escapeHtml(row.title) + ' · <a class="ea-ref" href="' + escapeHtml(row.sourceUrl) + '" target="_blank" rel="noreferrer">' + escapeHtml(row.sourceRef) + '</a></span>' + quoteHtml,
        '  </td>',
        '  <td data-label="CPV"><span class="ea-mono">' + escapeHtml(row.cpv) + '</span></td>',
        '  <td class="num" data-label="' + escapeHtml(c.value) + '"><span class="ea-mono ea-value">' + escapeHtml(formatMoney(row.valueEur, locale, row.currency ?? 'EUR')) + '</span></td>',
        '  <td data-label="' + escapeHtml(c.window) + '">',
        '    <span class="ea-mono">' + escapeHtml(row.endDate) + (row.endDateKind === 'estimated' ? (locale === 'es' ? ' (estimado)' : ' (estimated)') : row.endDateKind === 'verified' ? (locale === 'es' ? ' (verificado)' : ' (verified)') : '') + '</span>',
        '    <span class="ea-window">' + escapeHtml(localizeWindow(row.windowLabel, locale, row)) + '</span>',
        '    <span class="ea-conf-row"><span class="' + confClass + '">' + confLabel + '</span><span class="ea-method">' + escapeHtml(methodLabel) + '</span></span>',
        '  </td>',
        lockedCell(c.buyerHistory, c.unlockBuyerHistory),
        lockedCell(c.incumbent, c.unlockIncumbent),
        extensionCell,
        '</tr>',
      ].join('\n');
    })
    .join('\n');

  const provenanceLabel = opts.live ? c.previewLive : c.previewFallback;
  const mcpLabel = opts.mcpEndpoint.replace(/^https?:\/\//, '') || 'api.eutendersai.com/mcp';
  const localeField = locale === 'es' ? '<input type="hidden" name="locale" value="es">' : '';

  const es = locale === 'es';
  const soundOn = es ? 'Activar audio' : 'Sound on';
  const watchMeta = es ? 'Ver con audio · 0:46' : 'Watch with sound · 0:46';
  const jumpAccess = es ? 'Empezar trial gratis ↓' : 'Start 14-day trial ↓';
  const stageAccess = es ? 'Trial gratis 14 días' : '14-day free trial';
  const watchAgain = es ? 'Volver a ver' : 'Watch again';
  const playLabel = es ? 'Reproducir' : 'Play';
  const overlaySubmit = c.submit;
  const chapters = es
    ? [['0', '0:00', 'Señales TED'], ['8', '0:08', 'Radar de renovaciones'], ['29', '0:29', 'Consulta MCP']]
    : [['0', '0:00', 'TED signals'], ['8', '0:08', 'Renewal radar'], ['29', '0:29', 'MCP query']];

  const fields = (prefix: string, emailId: string, submitLabel: string, statusHtml: string) => [
    '      <form ' + (prefix === 'alta' ? 'id="early-access-form" ' : '') + 'class="ea-form" method="post" action="/v1/demo/request?source=early-access" data-trial-endpoint="/v1/trial" data-locale="' + locale + '">',
    localeField,
    '        <div class="ea-form-row">',
    '          <label class="ea-field ea-field-email">',
    '            <span class="visually-hidden">' + c.email + '</span>',
    '            <input ' + (emailId ? 'id="' + emailId + '" ' : '') + 'name="email" type="email" required autocomplete="email" placeholder="' + escapeHtml(c.emailPh) + '">',
    '          </label>',
    '          <label class="ea-field ea-field-select">',
    '            <span class="visually-hidden">' + c.region + '</span>',
    '            <select name="region" aria-label="' + escapeHtml(c.region) + '">',
    '              <option value="">' + c.euWide + '</option>',
    '              <option value="ES">' + c.spain + '</option>',
    '              <option value="DE">' + c.germany + '</option>',
    '              <option value="FR">' + c.france + '</option>',
    '              <option value="NL">' + c.netherlands + '</option>',
    '              <option value="PT">' + c.portugal + '</option>',
    '            </select>',
    '          </label>',
    '          <label class="ea-field ea-field-select">',
    '            <span class="visually-hidden">' + c.cpv + '</span>',
    '            <select name="cpv" aria-label="' + escapeHtml(c.cpv) + '">',
    '              <option value="">' + c.both + '</option>',
    '              <option value="48">' + c.cpv48 + '</option>',
    '              <option value="72">' + c.cpv72 + '</option>',
    '            </select>',
    '          </label>',
    '          <button class="ea-submit" type="submit">' + submitLabel + '</button>',
    '        </div>',
    '        ' + statusHtml,
    '        <div class="ea-trial-result" data-ea-trial-result hidden></div>',
    '      </form>',
  ].join('\n');

  const overlayStatus = '<p class="ea-form-status" data-ea-status role="status" aria-live="polite"></p>';

  return [
    opts.checkoutBanner || '',
    '<section class="ea-hero" id="demo-stage" aria-labelledby="hero-heading">',
    '  <div class="ea-container">',
    '    <div class="ea-hero-copy">',
    '      <h1 id="hero-heading">' + c.h1 + '</h1>',
    '      <p class="ea-subtitle">' + c.subtitle + '.</p>',
    '      <p class="ea-hero-meta">',
    '        <button type="button" class="ea-meta-sound" data-ea-sound-meta>' + watchMeta + '</button>',
    '        <a class="ea-meta-access" href="#alta">' + jumpAccess + '</a>',
    '      </p>',
    '    </div>',
    '    <div class="ea-stage" data-ea-stage>',
    '      <video id="ea-video" autoplay muted playsinline preload="metadata" poster="' + EARLY_ACCESS_MEDIA.posterUrl + '" aria-label="' + escapeHtml(c.videoLabel) + '">',
    '        <source src="' + EARLY_ACCESS_MEDIA.videoUrl + '" type="video/mp4">',
    '        ' + c.videoFallback + ' <a href="' + EARLY_ACCESS_MEDIA.videoUrl + '">' + c.videoDownload + '</a>.',
    '      </video>',
    '      <div class="ea-progress" aria-hidden="true"><span data-ea-progress></span></div>',
    '      <button type="button" class="ea-sound" data-ea-sound aria-pressed="false">' + soundOn + '</button>',
    '      <button type="button" class="ea-stage-access" data-ea-open-access>' + stageAccess + '</button>',
    '      <button type="button" class="ea-play" data-ea-play hidden>' + playLabel + '</button>',
    '      <div class="ea-end" data-ea-end hidden>',
    '        <div class="ea-end-panel">',
    fields('overlay', '', overlaySubmit, overlayStatus),
    '          <p class="ea-scarcity">' + c.scarcity + '</p>',
    '          <button type="button" class="ea-again" data-ea-again>' + watchAgain + '</button>',
    '        </div>',
    '      </div>',
    '    </div>',
    '    <div class="ea-chapters" aria-label="' + (es ? 'Capítulos del recorrido' : 'Walkthrough chapters') + '">',
    chapters.map((ch) => '      <button type="button" class="ea-chapter" data-ea-chapter="' + ch[0] + '"><span class="ea-mono">' + ch[1] + '</span> ' + ch[2] + '</button>').join('\n'),
    '    </div>',
    '  </div>',
    '</section>',
    '<section class="ea-section ea-preview-section" id="signals" aria-labelledby="preview-heading">',
    '  <div class="ea-container">',
    '    <div class="ea-section-head ea-section-head-split">',
    '      <div>',
    '        <h2 id="preview-heading">' + c.previewTitle + '</h2>',
    '        <p data-ea-signals-sub>' + escapeHtml(provenanceLabel) + ' · ' + c.previewLock + '</p>',
    '      </div>',
    '      <a class="ea-ghost-link" href="#alta">' + c.submit + ' →</a>',
    '    </div>',
    '    <div class="ea-table-card">',
    '      <div class="ea-table-scroll">',
    '        <table class="ea-table">',
    '          <caption class="visually-hidden">' + c.caption + '</caption>',
    '          <thead>',
    '            <tr>',
    '              <th scope="col">' + c.country + '</th>',
    '              <th scope="col">' + c.buyer + '</th>',
    '              <th scope="col">CPV</th>',
    '              <th scope="col" class="num">' + c.value + '</th>',
    '              <th scope="col">' + c.window + '</th>',
    '              <th scope="col" class="ea-th-locked">' + c.buyerHistory + '</th>',
    '              <th scope="col" class="ea-th-locked">' + c.incumbent + '</th>',
    '              <th scope="col" class="ea-th-locked">' + c.extensions + '</th>',
    '            </tr>',
    '          </thead>',
    '          <tbody data-ea-signals-body>',
    tableRows,
    '          </tbody>',
    '        </table>',
    '      </div>',
    '      <div class="ea-table-foot">',
    '        <p>' + c.foot + '</p>',
    '        <a class="ea-submit ea-submit-sm" href="#alta">' + c.submit + ' →</a>',
    '      </div>',
    '    </div>',
    '  </div>',
    '</section>',
    '<section class="ea-section ea-channels" id="mcp" aria-labelledby="channels-heading">',
    '  <div class="ea-container">',
    '    <h2 id="channels-heading" class="visually-hidden">' + (es ? 'Canales de entrega' : 'Delivery channels') + '</h2>',
    '    <div class="ea-channel-grid">',
    '      <article class="ea-channel">',
    '        <p class="ea-channel-label">' + c.weeklyKicker + '</p>',
    '        <h3>' + c.weeklyTitle + '</h3>',
    '        <p>' + c.weeklyBody + '</p>',
    '      </article>',
    '      <article class="ea-channel">',
    '        <p class="ea-channel-label">' + c.mcpKicker + '</p>',
    '        <h3>' + c.mcpTitle + ' <code>get_renewals</code></h3>',
    '        <p>' + c.mcpBody + ' <code>' + escapeHtml(mcpLabel) + '</code> (<code>POST /mcp</code>). <a href="' + c.docsHref + '">' + c.mcpDocs + ' →</a></p>',
    '      </article>',
    '    </div>',
    '  </div>',
    '</section>',
    '<section class="ea-section ea-alta" id="alta" aria-labelledby="alta-heading">',
    '  <div class="ea-container">',
    '    <div class="ea-form-shell">',
    '      <h2 id="alta-heading">' + (es ? 'Empieza tu trial gratis de 14 días' : 'Start your 14-day free trial') + '</h2>',
    fields('alta', 'demo-request-email', c.submit, statusBanner),
    '      <p class="ea-scarcity">' + c.scarcity + '</p>',
    '    </div>',
    '  </div>',
    '</section>',
    '<script>',
    '(function(){',
    '  var locale = document.documentElement.lang === "es" ? "es" : "en";',
    '  var copy = locale === "es" ? {',
    '    submit: ' + JSON.stringify(COPY.es.submit) + ',',
    '    requesting: ' + JSON.stringify(COPY.es.requesting) + ',',
    '    error: ' + JSON.stringify(COPY.es.error) + ',',
    '    network: ' + JSON.stringify(COPY.es.network) + ',',
    '    conflict: ' + JSON.stringify(COPY.es.conflict) + ',',
    '    demoDup: ' + JSON.stringify(COPY.es.demoDup) + ',',
    '    demoOk: ' + JSON.stringify(COPY.es.demoOk) + ',',
    '    trialReady: ' + JSON.stringify(COPY.es.trialReady) + ',',
    '    trialMeta: ' + JSON.stringify(COPY.es.trialMeta) + ',',
    '    copyKey: ' + JSON.stringify(COPY.es.copyKey) + ',',
    '    copyCurl: ' + JSON.stringify(COPY.es.copyCurl) + ',',
    '    copied: ' + JSON.stringify(COPY.es.copied) + ',',
    '    curlLabel: ' + JSON.stringify(COPY.es.curlLabel) + ',',
    '    mcpLabel: ' + JSON.stringify(COPY.es.mcpLabel) + ',',
    '    openDocs: ' + JSON.stringify(COPY.es.openDocs) + ',',
    '    lockSvg: ' + JSON.stringify(LOCK_SVG) + ',',
    '    lockedBadge: ' + JSON.stringify(COPY.es.lockedBadge) + ',',
    '    country: ' + JSON.stringify(COPY.es.country) + ',',
    '    buyer: ' + JSON.stringify(COPY.es.buyer) + ',',
    '    value: ' + JSON.stringify(COPY.es.value) + ',',
    '    window: ' + JSON.stringify(COPY.es.window) + ',',
    '    buyerHistory: ' + JSON.stringify(COPY.es.buyerHistory) + ',',
    '    incumbent: ' + JSON.stringify(COPY.es.incumbent) + ',',
    '    extensions: ' + JSON.stringify(COPY.es.extensions) + ',',
    '    extensionYes: ' + JSON.stringify(COPY.es.extensionYes) + ',',
    '    extensionNo: ' + JSON.stringify(COPY.es.extensionNo) + ',',
    '    extensionUnknown: ' + JSON.stringify(COPY.es.extensionUnknown) + ',',
    '    unlockBuyerHistory: ' + JSON.stringify(COPY.es.unlockBuyerHistory) + ',',
    '    unlockIncumbent: ' + JSON.stringify(COPY.es.unlockIncumbent) + ',',
    '    unlockExtensions: ' + JSON.stringify(COPY.es.unlockExtensions) + ',',
    '    soundOn: "Activar audio", mute: "Silenciar"',
    '  } : {',
    '    submit: ' + JSON.stringify(COPY.en.submit) + ',',
    '    requesting: ' + JSON.stringify(COPY.en.requesting) + ',',
    '    error: ' + JSON.stringify(COPY.en.error) + ',',
    '    network: ' + JSON.stringify(COPY.en.network) + ',',
    '    conflict: ' + JSON.stringify(COPY.en.conflict) + ',',
    '    demoDup: ' + JSON.stringify(COPY.en.demoDup) + ',',
    '    demoOk: ' + JSON.stringify(COPY.en.demoOk) + ',',
    '    trialReady: ' + JSON.stringify(COPY.en.trialReady) + ',',
    '    trialMeta: ' + JSON.stringify(COPY.en.trialMeta) + ',',
    '    copyKey: ' + JSON.stringify(COPY.en.copyKey) + ',',
    '    copyCurl: ' + JSON.stringify(COPY.en.copyCurl) + ',',
    '    copied: ' + JSON.stringify(COPY.en.copied) + ',',
    '    curlLabel: ' + JSON.stringify(COPY.en.curlLabel) + ',',
    '    mcpLabel: ' + JSON.stringify(COPY.en.mcpLabel) + ',',
    '    openDocs: ' + JSON.stringify(COPY.en.openDocs) + ',',
    '    lockSvg: ' + JSON.stringify(LOCK_SVG) + ',',
    '    lockedBadge: ' + JSON.stringify(COPY.en.lockedBadge) + ',',
    '    country: ' + JSON.stringify(COPY.en.country) + ',',
    '    buyer: ' + JSON.stringify(COPY.en.buyer) + ',',
    '    value: ' + JSON.stringify(COPY.en.value) + ',',
    '    window: ' + JSON.stringify(COPY.en.window) + ',',
    '    buyerHistory: ' + JSON.stringify(COPY.en.buyerHistory) + ',',
    '    incumbent: ' + JSON.stringify(COPY.en.incumbent) + ',',
    '    extensions: ' + JSON.stringify(COPY.en.extensions) + ',',
    '    extensionYes: ' + JSON.stringify(COPY.en.extensionYes) + ',',
    '    extensionNo: ' + JSON.stringify(COPY.en.extensionNo) + ',',
    '    extensionUnknown: ' + JSON.stringify(COPY.en.extensionUnknown) + ',',
    '    unlockBuyerHistory: ' + JSON.stringify(COPY.en.unlockBuyerHistory) + ',',
    '    unlockIncumbent: ' + JSON.stringify(COPY.en.unlockIncumbent) + ',',
    '    unlockExtensions: ' + JSON.stringify(COPY.en.unlockExtensions) + ',',
    '    soundOn: "Sound on", mute: "Mute"',
    '  };',
    '  function bindCopy(btn, text, idleLabel){',
    '    btn.addEventListener("click", function(){',
    '      if (navigator.clipboard && navigator.clipboard.writeText) {',
    '        navigator.clipboard.writeText(text).then(function(){',
    '          btn.textContent = copy.copied;',
    '          setTimeout(function(){ btn.textContent = idleLabel; }, 1800);',
    '        }).catch(function(){});',
    '      }',
    '    });',
    '  }',
    '  function renderTrialCard(box, data){',
    '    box.innerHTML = "";',
    '    var card = document.createElement("div");',
    '    card.className = "ea-trial-card";',
    '    var head = document.createElement("p");',
    '    head.className = "ea-trial-head";',
    '    head.textContent = copy.trialReady;',
    '    card.appendChild(head);',
    '    var keyRow = document.createElement("div");',
    '    keyRow.className = "ea-trial-key-row";',
    '    var keyEl = document.createElement("code");',
    '    keyEl.className = "ea-trial-key";',
    '    keyEl.textContent = data.api_key || "";',
    '    var copyBtn = document.createElement("button");',
    '    copyBtn.type = "button";',
    '    copyBtn.className = "ea-copy-btn";',
    '    copyBtn.textContent = copy.copyKey;',
    '    bindCopy(copyBtn, data.api_key || "", copy.copyKey);',
    '    keyRow.appendChild(keyEl);',
    '    keyRow.appendChild(copyBtn);',
    '    card.appendChild(keyRow);',
    '    var meta = document.createElement("p");',
    '    meta.className = "ea-trial-meta";',
    '    meta.textContent = copy.trialMeta;',
    '    card.appendChild(meta);',
    '    var qs = data.quickstart || {};',
    '    var qsWrap = document.createElement("div");',
    '    qsWrap.className = "ea-trial-qs";',
    '    if (qs.rest && qs.rest.curl) {',
    '      var curlLbl = document.createElement("p");',
    '      curlLbl.className = "ea-trial-qs-label";',
    '      curlLbl.textContent = copy.curlLabel;',
    '      var curlRow = document.createElement("div");',
    '      curlRow.className = "ea-trial-key-row";',
    '      var curlCode = document.createElement("code");',
    '      curlCode.className = "ea-trial-key";',
    '      curlCode.textContent = qs.rest.curl;',
    '      var curlBtn = document.createElement("button");',
    '      curlBtn.type = "button";',
    '      curlBtn.className = "ea-copy-btn";',
    '      curlBtn.textContent = copy.copyCurl;',
    '      bindCopy(curlBtn, qs.rest.curl, copy.copyCurl);',
    '      curlRow.appendChild(curlCode);',
    '      curlRow.appendChild(curlBtn);',
    '      qsWrap.appendChild(curlLbl);',
    '      qsWrap.appendChild(curlRow);',
    '    }',
    '    if (qs.mcp && qs.mcp.url) {',
    '      var mcpLbl = document.createElement("p");',
    '      mcpLbl.className = "ea-trial-qs-label";',
    '      mcpLbl.textContent = copy.mcpLabel;',
    '      var mcpPre = document.createElement("pre");',
    '      mcpPre.className = "ea-trial-code";',
    '      mcpPre.textContent = qs.mcp.url + "  (" + (qs.mcp.header || "header") + ": " + (data.api_key || "") + ")";',
    '      qsWrap.appendChild(mcpLbl);',
    '      qsWrap.appendChild(mcpPre);',
    '    }',
    '    card.appendChild(qsWrap);',
    '    var links = document.createElement("p");',
    '    links.className = "ea-trial-links";',
    '    var docA = document.createElement("a");',
    '    docA.href = (qs.docs || "/docs");',
    '    docA.textContent = copy.openDocs + " →";',
    '    links.appendChild(docA);',
    '    card.appendChild(links);',
    '    box.appendChild(card);',
    '    box.hidden = false;',
    '  }',
    '  document.querySelectorAll("form.ea-form").forEach(function(form){',
    '    var status = form.querySelector("[data-ea-status], #early-access-status");',
    '    var resultBox = form.querySelector("[data-ea-trial-result]");',
    '    form.addEventListener("submit", function(e){',
    '      e.preventDefault();',
    '      var btn = form.querySelector("button[type=submit]");',
    '      var emailInput = form.querySelector("input[name=email]");',
    '      var regionInput = form.querySelector("select[name=region]");',
    '      var cpvInput = form.querySelector("select[name=cpv]");',
    '      var email = emailInput ? emailInput.value.trim() : "";',
    '      if (!email) return;',
    '      var region = regionInput && regionInput.value ? regionInput.value : "";',
    '      var cpv = cpvInput && cpvInput.value ? cpvInput.value : "";',
    '      var trialPayload = { email: email };',
    '      if (region) trialPayload.countries = [region];',
    '      if (cpv) trialPayload.cpv = [cpv];',
    '      var idle = btn ? btn.textContent : copy.submit;',
    '      if (btn) { btn.disabled = true; btn.textContent = copy.requesting; }',
    '      if (status) { status.className = "ea-form-status"; status.textContent = ""; }',
    '      if (resultBox) { resultBox.hidden = true; resultBox.innerHTML = ""; }',
    '      fetch("/v1/trial", {',
    '        method: "POST",',
    '        headers: { "content-type": "application/json", "accept": "application/json" },',
    '        body: JSON.stringify(trialPayload)',
    '      }).then(function(res){',
    '        if (res.status === 404) {',
    '          var demoPayload = { email: email, locale: locale };',
    '          if (region) demoPayload.region = region;',
    '          if (cpv) demoPayload.cpv = cpv;',
    '          return fetch("/v1/demo/request?source=early-access", {',
    '            method: "POST",',
    '            headers: { "content-type": "application/json", "accept": "application/json" },',
    '            body: JSON.stringify(demoPayload)',
    '          }).then(function(dr){',
    '            return dr.json().then(function(db){ return { mode: "demo", status: dr.status, ok: dr.ok, body: db }; });',
    '          });',
    '        }',
    '        return res.json().then(function(body){ return { mode: "trial", status: res.status, ok: res.ok, body: body }; });',
    '      }).then(function(result){',
    '        if (result.mode === "demo") {',
    '          if (!status) return;',
    '          if (!result.ok) {',
    '            status.className = "ea-form-status is-error";',
    '            status.textContent = (result.body && result.body.error && result.body.error.message) || copy.error;',
    '            return;',
    '          }',
    '          var dup = result.body && result.body.data && result.body.data.already_requested;',
    '          status.className = "ea-form-status is-success";',
    '          status.textContent = dup ? copy.demoDup : copy.demoOk;',
    '          form.reset();',
    '          return;',
    '        }',
    '        if (result.status === 409) {',
    '          if (status) {',
    '            status.className = "ea-form-status is-error";',
    '            status.textContent = copy.conflict;',
    '          }',
    '          return;',
    '        }',
    '        if (!result.ok || !result.body || !result.body.data || !result.body.data.api_key) {',
    '          if (status) {',
    '            status.className = "ea-form-status is-error";',
    '            status.textContent = (result.body && result.body.error && result.body.error.message) || copy.error;',
    '          }',
    '          return;',
    '        }',
    '        if (resultBox) renderTrialCard(resultBox, result.body.data);',
    '        form.reset();',
    '      }).catch(function(){',
    '        if (!status) return;',
    '        status.className = "ea-form-status is-error";',
    '        status.textContent = copy.network;',
    '      }).finally(function(){',
    '        if (btn) { btn.disabled = false; btn.textContent = idle; }',
    '      });',
    '    });',
    '  });',
    '  var tbody = document.querySelector("[data-ea-signals-body]");',
    '  if (tbody && typeof fetch === "function") {',
    '    fetch("/v1/radar/preview", { headers: { "accept": "application/json" } })',
    '      .then(function(r){ return r.ok ? r.json() : null; })',
    '      .then(function(payload){',
    '        var block = payload && payload.data && payload.data.renewals;',
    '        var list = block && Array.isArray(block.rows) ? block.rows : [];',
    '        if (!list.length) return;',
    '        var frag = document.createDocumentFragment();',
    '        var nf = new Intl.NumberFormat(locale === "es" ? "es-ES" : "en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });',
    '        var lockedCell = function(label, aria){',
    '          var td = document.createElement("td"); td.className = "ea-td-locked"; td.setAttribute("data-label", label);',
    '          var a = document.createElement("a"); a.className = "ea-locked-cell"; a.href = "#alta"; a.setAttribute("aria-label", aria);',
    '          a.innerHTML = copy.lockSvg;',
    '          var sp = document.createElement("span"); sp.textContent = copy.lockedBadge; a.appendChild(sp);',
    '          td.appendChild(a); return td;',
    '        };',
    '        list.slice(0, 6).forEach(function(item){',
    '          var conf = item.confidence === "high" ? "high" : "medium";',
    '          var tr = document.createElement("tr");',
    '          var tdC = document.createElement("td"); tdC.setAttribute("data-label", copy.country);',
    '          var spC = document.createElement("span"); spC.className = "ea-country"; spC.textContent = ((item.buyer && item.buyer.country) || "EU").slice(0, 2).toUpperCase();',
    '          tdC.appendChild(spC); tr.appendChild(tdC);',
    '          var tdB = document.createElement("td"); tdB.setAttribute("data-label", copy.buyer);',
    '          var spB = document.createElement("span"); spB.className = "ea-buyer"; spB.textContent = (item.buyer && item.buyer.name) || "Public buyer";',
    '          var spT = document.createElement("span"); spT.className = "ea-title"; spT.textContent = ((item.contract && item.contract.title) || "Public IT contract") + " · ";',
    '          var aRef = document.createElement("a"); aRef.className = "ea-ref"; aRef.target = "_blank"; aRef.rel = "noreferrer";',
    '          aRef.href = item.url || "https://ted.europa.eu"; aRef.textContent = item.source_ref || (item.source || "TED").toUpperCase();',
    '          spT.appendChild(aRef); tdB.appendChild(spB); tdB.appendChild(spT);',
    '          if (item.provenance && item.provenance.clause_quote) {',
    '            var bq = document.createElement("blockquote"); bq.className = "ea-quote";',
    '            bq.textContent = "\u201C" + item.provenance.clause_quote + "\u201D ";',
    '            if (item.provenance.document_url) {',
    '              var qa = document.createElement("a"); qa.className = "ea-quote-src"; qa.target = "_blank"; qa.rel = "noreferrer";',
    '              qa.href = item.provenance.document_url;',
    '              var dt = (item.provenance.document_type || "PDF").toUpperCase();',
    '              qa.textContent = dt + (item.provenance.page != null ? " · p. " + item.provenance.page : "") + " ↗";',
    '              bq.appendChild(qa);',
    '            }',
    '            tdB.appendChild(bq);',
    '          }',
    '          tr.appendChild(tdB);',
    '          var tdCpv = document.createElement("td"); tdCpv.setAttribute("data-label", "CPV");',
    '          var spCpv = document.createElement("span"); spCpv.className = "ea-mono"; spCpv.textContent = item.cpv || "72000000";',
    '          tdCpv.appendChild(spCpv); tr.appendChild(tdCpv);',
    '          var tdV = document.createElement("td"); tdV.className = "num"; tdV.setAttribute("data-label", copy.value);',
    '          var spV = document.createElement("span"); spV.className = "ea-mono ea-value";',
    '          var val = item.contract && typeof item.contract.value === "number" ? item.contract.value : null;',
    '          spV.textContent = val != null ? nf.format(val) : "—";',
    '          tdV.appendChild(spV); tr.appendChild(tdV);',
    '          var tdW = document.createElement("td"); tdW.setAttribute("data-label", copy.window);',
    '          var spEnd = document.createElement("span"); spEnd.className = "ea-mono"; spEnd.textContent = (item.contract && item.contract.end_date) || item.window_end || "—";',
    '          var spWin = document.createElement("span"); spWin.className = "ea-window"; spWin.textContent = (item.window_start || "") + (item.window_end ? " – " + item.window_end : "");',
    '          var spRow = document.createElement("span"); spRow.className = "ea-conf-row";',
    '          var spConf = document.createElement("span"); spConf.className = "ea-conf ea-conf-" + conf; spConf.textContent = conf.toUpperCase();',
    '          var spM = document.createElement("span"); spM.className = "ea-method";',
    '          var rule = (item.provenance && item.provenance.clause_quote) ? (locale === "es" ? "Cláusula PDF verificada" : "PDF clause verified") : ((item.basis && item.basis.rule) || "explicit_end_date").replace(/_/g, " ");',
    '          spM.textContent = rule;',
    '          spRow.appendChild(spConf); spRow.appendChild(spM);',
    '          tdW.appendChild(spEnd); tdW.appendChild(spWin); tdW.appendChild(spRow); tr.appendChild(tdW);',
    '          tr.appendChild(lockedCell(copy.buyerHistory, copy.unlockBuyerHistory));',
    '          tr.appendChild(lockedCell(copy.incumbent, copy.unlockIncumbent));',
    '          var tdE = document.createElement("td"); tdE.className = "ea-td-locked"; tdE.setAttribute("data-label", copy.extensions);',
    '          var ext = item.contract && item.contract.extension;',
    '          if (ext && ext.allowed === true) {',
    '            var chip = document.createElement("span"); chip.className = "ea-ext-chip"; chip.textContent = copy.extensionYes; tdE.appendChild(chip);',
    '            tdE.appendChild(document.createTextNode(" "));',
    '            var extLock = document.createElement("a"); extLock.className = "ea-locked-cell"; extLock.href = "#alta"; extLock.setAttribute("aria-label", copy.unlockExtensions);',
    '            extLock.innerHTML = copy.lockSvg; var extSp = document.createElement("span"); extSp.textContent = copy.lockedBadge; extLock.appendChild(extSp); tdE.appendChild(extLock);',
    '          } else {',
    '            var extNone = document.createElement("span"); extNone.className = "ea-ext-none";',
    '            extNone.textContent = ext && ext.allowed === false ? copy.extensionNo : copy.extensionUnknown; tdE.appendChild(extNone);',
    '          }',
    '          tr.appendChild(tdE);',
    '          frag.appendChild(tr);',
    '        });',
    '        tbody.innerHTML = "";',
    '        tbody.appendChild(frag);',
    '      }).catch(function(){});',
    '  }',
    '  var video = document.getElementById("ea-video");',
    '  var stage = document.querySelector("[data-ea-stage]");',
    '  var end = document.querySelector("[data-ea-end]");',
    '  var bar = document.querySelector("[data-ea-progress]");',
    '  var playBtn = document.querySelector("[data-ea-play]");',
    '  if (!video || !stage || !end) return;',
    '  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;',
    '  function showEnd(){',
    '    video.pause();',
    '    end.hidden = false;',
    '    stage.classList.add("is-ended");',
    '    var email = end.querySelector("input[name=email]");',
    '    if (email) email.focus();',
    '  }',
    '  function hideEnd(restart){',
    '    end.hidden = true;',
    '    stage.classList.remove("is-ended");',
    '    if (restart) {',
    '      video.currentTime = 0;',
    '      var p = video.play();',
    '      if (p && p.catch) p.catch(function(){});',
    '    }',
    '  }',
    '  function setSound(on){',
    '    video.muted = !on;',
    '    video.controls = on;',
    '    document.querySelectorAll("[data-ea-sound]").forEach(function(b){',
    '      b.textContent = on ? copy.mute : copy.soundOn;',
    '      b.setAttribute("aria-pressed", on ? "true" : "false");',
    '    });',
    '  }',
    '  if (reduce) {',
    '    video.removeAttribute("autoplay");',
    '    video.pause();',
    '    if (playBtn) playBtn.hidden = false;',
    '  }',
    '  video.addEventListener("timeupdate", function(){',
    '    if (!bar || !video.duration) return;',
    '    bar.style.width = Math.min(100, (video.currentTime / video.duration) * 100) + "%";',
    '  });',
    '  video.addEventListener("ended", showEnd);',
    '  video.addEventListener("play", function(){ if (playBtn) playBtn.hidden = true; });',
    '  if (playBtn) playBtn.addEventListener("click", function(){',
    '    playBtn.hidden = true;',
    '    var p = video.play();',
    '    if (p && p.catch) p.catch(function(){});',
    '  });',
    '  document.querySelectorAll("[data-ea-sound], [data-ea-sound-meta]").forEach(function(btn){',
    '    btn.addEventListener("click", function(){',
    '      var turnOn = video.muted;',
    '      if (turnOn) video.currentTime = 0;',
    '      setSound(turnOn);',
    '      hideEnd(false);',
    '      var p = video.play();',
    '      if (p && p.catch) p.catch(function(){});',
    '    });',
    '  });',
    '  document.querySelectorAll("[data-ea-chapter]").forEach(function(btn){',
    '    btn.addEventListener("click", function(){',
    '      hideEnd(false);',
    '      video.currentTime = Number(btn.getAttribute("data-ea-chapter") || "0");',
    '      var p = video.play();',
    '      if (p && p.catch) p.catch(function(){});',
    '    });',
    '  });',
    '  var openAccess = document.querySelector("[data-ea-open-access]");',
    '  if (openAccess) openAccess.addEventListener("click", showEnd);',
    '  var again = document.querySelector("[data-ea-again]");',
    '  if (again) again.addEventListener("click", function(){ hideEnd(true); });',
    '})();',
    '<\/script>',
  ].join('\n');
}

function defaultMediaDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, '../../public/media'),
    resolve(here, '../../../public/media'),
    resolve(process.cwd(), 'public/media'),
  ];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  return candidates[0];
}

function parseByteRange(rangeHeader: string, totalSize: number): { start: number; end: number } | 'invalid' {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return 'invalid';
  const [, startStr, endStr] = match;
  if (startStr === '' && endStr === '') return 'invalid';

  let start: number;
  let end: number;
  if (startStr === '') {
    const suffix = Number(endStr);
    if (!Number.isInteger(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? totalSize - 1 : Math.min(Number(endStr), totalSize - 1);
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= totalSize || end < start) {
    return 'invalid';
  }
  return { start, end };
}

function serveMediaFile(filePath: string, contentType: string, req: FastifyRequest, reply: FastifyReply) {
  if (!existsSync(filePath)) {
    return reply.code(404).type('text/plain; charset=utf-8').send('Not found');
  }
  const { size } = statSync(filePath);
  reply
    .header('Content-Type', contentType)
    .header('Cache-Control', MEDIA_CACHE_CONTROL)
    .header('Accept-Ranges', 'bytes');

  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
  if (rangeHeader) {
    const parsed = parseByteRange(rangeHeader, size);
    if (parsed === 'invalid') {
      return reply
        .code(416)
        .header('Content-Range', 'bytes */' + size)
        .send();
    }
    const { start, end } = parsed;
    const chunkSize = end - start + 1;
    reply
      .code(206)
      .header('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
      .header('Content-Length', String(chunkSize));
    if (req.method === 'HEAD') return reply.send();
    return reply.send(createReadStream(filePath, { start, end }));
  }

  reply.header('Content-Length', String(size));
  if (req.method === 'HEAD') return reply.send();
  return reply.send(createReadStream(filePath));
}

export function registerMediaRoutes(app: FastifyInstance, mediaDir = defaultMediaDir()): void {
  const videoPath = resolve(mediaDir, EARLY_ACCESS_MEDIA.videoFile);
  const posterPath = resolve(mediaDir, EARLY_ACCESS_MEDIA.posterFile);

  app.get(EARLY_ACCESS_MEDIA.videoUrl, async (req, reply) =>
    serveMediaFile(videoPath, 'video/mp4', req, reply),
  );
  app.get(EARLY_ACCESS_MEDIA.posterUrl, async (req, reply) =>
    serveMediaFile(posterPath, 'image/png', req, reply),
  );
}

export const EARLY_ACCESS_CSS = [
  '/* === EARLY ACCESS LANDING — dark editorial, EU Tenders AI type === */',
  'body.early-access-landing { color-scheme: dark; background: #081224; color: #F4F7FB; font-family: "Public Sans", system-ui, -apple-system, sans-serif; }',
  'body.early-access-landing ::selection { background: #0B5FFF; color: #FFFFFF; }',
  'body.early-access-landing .site-header { background: #081224; border-bottom: 1px solid rgba(148, 179, 220, 0.18); backdrop-filter: none; }',
  'body.early-access-landing .site-header.is-scrolled { background: #081224; box-shadow: none; }',
  'body.early-access-landing .site-brand, body.early-access-landing .site-nav a { color: #E6EDF6; }',
  'body.early-access-landing .site-nav a:hover, body.early-access-landing .site-brand:hover { color: #FFFFFF; }',
  'body.early-access-landing .lang-switch, body.early-access-landing .burger { background: #10203C; color: #F4F7FB; border-color: rgba(148, 179, 220, 0.34); box-shadow: none; }',
  'body.early-access-landing .lang-switch:hover, body.early-access-landing .burger:hover { background: #173056; color: #FFFFFF; border-color: #7EA6E0; }',
  'body.early-access-landing .site-nav.open { background: #081224; border-bottom-color: rgba(148, 179, 220, 0.22); }',
  'body.early-access-landing .site-nav.open a { color: #E6EDF6; border-bottom: 1px solid rgba(148, 179, 220, 0.14); }',
  'body.early-access-landing .btn { background: #0B5FFF; border-color: #0B5FFF; color: #FFFFFF; box-shadow: none; }',
  'body.early-access-landing .btn:hover { background: #0047CC; border-color: #0047CC; color: #FFFFFF; }',
  'body.early-access-landing .btn-secondary { background: #10203C; color: #F4F7FB; border-color: rgba(148, 179, 220, 0.38); box-shadow: none; }',
  'body.early-access-landing .btn-secondary:hover { background: #173056; color: #FFFFFF; border-color: #7EA6E0; box-shadow: none; }',
  'body.early-access-landing .header-cta { background: #10203C; color: #F4F7FB; border-color: rgba(148, 179, 220, 0.34); box-shadow: none; }',
  'body.early-access-landing .header-cta:hover { background: #173056; color: #FFFFFF; border-color: #7EA6E0; box-shadow: none; }',
  'body.early-access-landing .consent-banner { background: #10203C; color: #F4F7FB; border-color: rgba(148, 179, 220, 0.28); box-shadow: 0 16px 36px rgba(4, 10, 22, 0.45); }',
  'body.early-access-landing .consent-banner h2 { color: #F7F9FC; }',
  'body.early-access-landing .consent-banner p { color: #C5D0DE; }',
  'body.early-access-landing code { color: #E6EDF6; background: rgba(148, 179, 220, 0.12); border-color: rgba(148, 179, 220, 0.22); }',
  'body.early-access-landing .checkout-return { background: #10203C; color: #F4F7FB; border: 1px solid rgba(148, 179, 220, 0.28); border-radius: 10px; }',
  'body.early-access-landing .checkout-return a { color: #9EC5FF; }',
  'body.early-access-landing main { max-width: none; padding: 0; margin: 0; }',
  'body.early-access-landing input:-webkit-autofill, body.early-access-landing select:-webkit-autofill { -webkit-box-shadow: 0 0 0 1000px #10203C inset; -webkit-text-fill-color: #F4F7FB; caret-color: #F4F7FB; }',
  '.ea-container { max-width: 1120px; margin: 0 auto; padding: 0 1.5rem; }',
  '.ea-hero { padding: 4.5rem 0 3.5rem; background: #081224; border-bottom: 1px solid rgba(148, 179, 220, 0.16); }',
  '.ea-hero h1 { margin: 0; max-width: 24ch; font-family: "Newsreader", "Iowan Old Style", "Palatino Linotype", Georgia, serif; font-size: clamp(2.5rem, 5vw, 4.15rem); font-weight: 500; line-height: 1.06; letter-spacing: -0.018em; color: #F7F9FC; text-wrap: balance; }',
  '.ea-subtitle { margin: 1.15rem 0 0; max-width: 62ch; font-size: 1.0625rem; line-height: 1.62; color: #C5D0DE; }',
  '.ea-subtitle code, .ea-channel code { font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.86em; color: #E6EDF6; background: transparent; border: 0; padding: 0; }',
  '.ea-form-shell { margin-top: 1.75rem; max-width: 920px; }',
  '.ea-form-row { display: grid; grid-template-columns: minmax(220px, 1.8fr) minmax(140px, 0.95fr) minmax(150px, 1fr) auto; gap: 0.55rem; padding: 0.5rem; background: #0C1A30; border: 1px solid rgba(148, 179, 220, 0.24); border-radius: 10px; }',
  '.ea-field { margin: 0; display: flex; }',
  '.ea-field input, .ea-field select { width: 100%; min-height: 44px; height: 44px; padding: 0 0.85rem; font-family: "Public Sans", system-ui, sans-serif; font-size: 0.9375rem; color: #F4F7FB; background-color: #10203C; border: 1px solid rgba(148, 179, 220, 0.28); border-radius: 6px; box-shadow: none; outline: none; }',
  '.ea-field select { padding-right: 2.4rem; background-image: url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\' viewBox=\'0 0 16 16\' fill=\'none\'%3E%3Cpath d=\'M4 6.25L8 10.25L12 6.25\' stroke=\'%23C5D0DE\' stroke-width=\'1.65\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E"); }',
  '.ea-field input::placeholder { color: #A9B7C9; opacity: 1; }',
  '.ea-field input:focus, .ea-field select:focus, .ea-field input:focus-visible, .ea-field select:focus-visible { border-color: #6EA0FF; box-shadow: 0 0 0 3px rgba(11, 95, 255, 0.35); }',
  '.ea-field select option { background: #10203C; color: #F4F7FB; }',
  '.ea-submit { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 1.15rem; font-family: "Public Sans", system-ui, sans-serif; font-size: 0.9375rem; font-weight: 600; color: #FFFFFF; background: #0B5FFF; border: 1px solid #0B5FFF; border-radius: 6px; cursor: pointer; text-decoration: none; white-space: nowrap; }',
  '.ea-submit:hover { background: #0047CC; border-color: #0047CC; color: #FFFFFF; }',
  '.ea-submit:disabled { opacity: 0.65; cursor: wait; }',
  '.ea-submit:focus-visible, .ea-locked-cell:focus-visible, .ea-ghost-link:focus-visible { outline: 2px solid #9EC5FF; outline-offset: 3px; }',
  '.ea-submit-sm { min-height: 40px; padding: 0 0.95rem; font-size: 0.875rem; }',
  '.ea-form-status { margin: 0.7rem 0 0; font-size: 0.9rem; color: #C5D0DE; }',
  '.ea-form-status:empty { display: none; }',
  '.ea-form-status.is-success { color: #7DDBB0; }',
  '.ea-form-status.is-error { color: #FFB4AB; }',
  '.ea-scarcity { margin: 0.8rem 0 0; max-width: 68ch; font-size: 0.9rem; line-height: 1.5; color: #C5D0DE; }',
  '.ea-section { padding: 3.75rem 0; }',
  '.ea-section-head { margin-bottom: 1.35rem; }',
  '.ea-section-head h2, .ea-channel h3 { margin: 0; font-family: "Newsreader", "Iowan Old Style", Georgia, serif; font-weight: 550; letter-spacing: -0.015em; color: #F7F9FC; text-wrap: balance; }',
  '.ea-section-head h2 { font-size: clamp(1.7rem, 2.6vw, 2.2rem); line-height: 1.15; }',
  '.ea-section-head p { margin: 0.4rem 0 0; max-width: 68ch; color: #C5D0DE; font-size: 1rem; line-height: 1.55; }',
  '.ea-section-head-split { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }',
  '.ea-ghost-link { color: #9EC5FF; text-decoration: none; font-size: 0.9375rem; font-weight: 500; }',
  '.ea-ghost-link:hover { color: #FFFFFF; text-decoration: underline; text-underline-offset: 0.18em; }',
  '.ea-video-frame { border-radius: 10px; overflow: hidden; background: #0C1A30; border: 1px solid rgba(148, 179, 220, 0.24); }',
  '.ea-video-frame video { display: block; width: 100%; aspect-ratio: 16 / 9; background: #081224; }',
  '.ea-table-card { background: #0C1A30; border: 1px solid rgba(148, 179, 220, 0.22); border-radius: 10px; overflow: hidden; }',
  '.ea-table-scroll { overflow-x: auto; }',
  '.ea-table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }',
  '.ea-table th { text-align: left; padding: 0.75rem 0.7rem; font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.68rem; font-weight: 600; letter-spacing: 0.04em; color: #B7C4D6; background: #10203C; border-bottom: 1px solid rgba(148, 179, 220, 0.18); white-space: nowrap; }',
  '.ea-table th.num, .ea-table td.num { text-align: right; }',
  '.ea-table td { padding: 0.85rem 0.7rem; border-bottom: 1px solid rgba(148, 179, 220, 0.12); vertical-align: middle; color: #E6EDF6; }',
  '.ea-table td.ea-td-locked { padding-left: 0.5rem; padding-right: 0.5rem; white-space: nowrap; }',
  '.ea-table tbody tr:hover { background: rgba(148, 179, 220, 0.05); }',
  '.ea-country { font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.78rem; font-weight: 600; color: #D5E4F7; }',
  '.ea-buyer { display: block; font-weight: 600; color: #F7F9FC; }',
  '.ea-title { display: block; margin-top: 0.2rem; font-size: 0.82rem; color: #B7C4D6; }',
  '.ea-ref { color: #9EC5FF; text-decoration: none; font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.74rem; }',
  '.ea-ref:hover { text-decoration: underline; text-underline-offset: 0.16em; }',
  '.ea-mono { font-family: "Azeret Mono", ui-monospace, monospace; font-variant-numeric: tabular-nums; font-size: 0.84rem; }',
  '.ea-value { color: #F7F9FC; font-weight: 600; }',
  '.ea-window { display: block; margin-top: 0.18rem; font-size: 0.76rem; color: #B7C4D6; }',
  '.ea-locked-cell { display: inline-flex; align-items: center; gap: 0.26rem; padding: 0.2rem 0.42rem; font-family: "Public Sans", system-ui, sans-serif; font-size: 0.72rem; font-weight: 600; color: #E6EDF6; background: #10203C; border: 1px solid rgba(148, 179, 220, 0.32); border-radius: 6px; text-decoration: none; white-space: nowrap; }',
  '.ea-locked-cell:hover { border-color: #7EA6E0; color: #FFFFFF; }',
  '.ea-locked-cell:focus-visible { outline: 2px solid #9EC5FF; outline-offset: 2px; }',
  '.ea-table th.ea-th-locked { color: #9EC5FF; white-space: normal; line-height: 1.3; min-width: 5.2rem; }',
  '.ea-ext-chip { display: inline-flex; align-items: center; padding: 0.12rem 0.38rem; margin-right: 0.25rem; border-radius: 4px; font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.66rem; font-weight: 600; color: #6EE7B7; background: rgba(16, 185, 129, 0.16); border: 1px solid rgba(110, 231, 183, 0.35); white-space: nowrap; }',
  '.ea-ext-none { font-size: 0.74rem; color: #A9B7C9; white-space: nowrap; }',
  '.ea-lock { display: block; flex: none; }',
  '.ea-table-foot { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; padding: 0.95rem 1.15rem; background: #10203C; border-top: 1px solid rgba(148, 179, 220, 0.16); }',
  '.ea-table-foot p { margin: 0; font-size: 0.9rem; color: #C5D0DE; }',
  '.ea-channel-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0; border-top: 1px solid rgba(148, 179, 220, 0.2); }',
  '.ea-channel { padding: 1.5rem 1.75rem 0.25rem 0; }',
  '.ea-channel + .ea-channel { padding-left: 1.75rem; border-left: 1px solid rgba(148, 179, 220, 0.2); }',
  '.ea-channel-label { margin: 0 0 0.45rem; font-family: "Public Sans", system-ui, sans-serif; font-size: 0.8125rem; font-weight: 600; color: #9EC5FF; }',
  '.ea-channel h3 { font-size: 1.35rem; line-height: 1.2; margin-bottom: 0.45rem; }',
  '.ea-channel p { margin: 0; color: #C5D0DE; font-size: 0.98rem; line-height: 1.58; max-width: 52ch; }',
  '.ea-channel a { color: #9EC5FF; text-decoration: underline; text-underline-offset: 0.16em; }',
  '.ea-channel a:hover { color: #FFFFFF; }',
  'body.early-access-landing .site-footer { background: #081224; border-top: 1px solid rgba(148, 179, 220, 0.16); color: #C5D0DE; }',
  'body.early-access-landing .footer-brand { color: #F7F9FC; }',
  'body.early-access-landing .footer-desc { color: #C5D0DE; }',
  'body.early-access-landing .site-footer h3 { color: #F4F7FB; }',
  'body.early-access-landing .footer-bottom { color: #B7C4D6; border-top-color: rgba(148, 179, 220, 0.16); }',
  'body.early-access-landing .footer-bottom code { color: #E6EDF6; background: none; }',
  'body.early-access-landing .site-footer a, body.early-access-landing .footer-link-btn { color: #C5D0DE; }',
  'body.early-access-landing .site-footer a:hover, body.early-access-landing .footer-link-btn:hover { color: #FFFFFF; }',
  'body.early-access-landing .footer-bottom { border-top-color: rgba(148, 179, 220, 0.16); }',
  'body.early-access-landing .footer-disclaimer { color: #A9B7C9; }',
  '@media (max-width: 860px) { .ea-hero { padding: 3.25rem 0 2.5rem; } .ea-form-row { grid-template-columns: 1fr; } .ea-channel-grid { grid-template-columns: 1fr; } .ea-channel + .ea-channel { padding-left: 0; border-left: 0; border-top: 1px solid rgba(148, 179, 220, 0.2); margin-top: 1.25rem; padding-top: 1.25rem; } }',
  '@media (prefers-reduced-motion: reduce) { body.early-access-landing * { scroll-behavior: auto; } }',
  'body.early-access-landing .site-header-minimal .header-bar { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; max-width: 1120px; }',
  'body.early-access-landing .ea-header-nav { justify-self: center; gap: 1.5rem; }',
  'body.early-access-landing .header-actions { justify-self: end; display: flex; align-items: center; gap: 0.55rem; }',
  'body.early-access-landing .header-actions .lang-switch { margin: 0; }',
  'body.early-access-landing .header-cta a.btn, body.early-access-landing .header-cta a.btn-sm { background: #10203C; color: #F4F7FB; border: 1px solid rgba(148, 179, 220, 0.34); box-shadow: none; }',
  'body.early-access-landing .header-cta a.btn:hover, body.early-access-landing .header-cta a.btn-sm:hover { background: #173056; color: #FFFFFF; border-color: #7EA6E0; box-shadow: none; }',
  'body.early-access-landing .header-cta a.btn:focus-visible, body.early-access-landing .lang-switch:focus-visible, body.early-access-landing .ea-header-nav a:focus-visible { outline: 2px solid #9EC5FF; outline-offset: 3px; }',
  '.ea-hero { padding: 2.1rem 0 2.4rem; }',
  '.ea-hero-copy { max-width: 46rem; margin: 0 auto 1.35rem; text-align: center; }',
  '.ea-hero h1 { margin-left: auto; margin-right: auto; max-width: 24ch; }',
  '.ea-subtitle { margin-left: auto; margin-right: auto; max-width: 68ch; }',
  '.ea-hero-meta { display: flex; justify-content: center; align-items: center; gap: 1.1rem; flex-wrap: wrap; margin: 0.85rem 0 0; }',
  '.ea-meta-sound, .ea-meta-access { appearance: none; display: inline-flex; align-items: center; justify-content: center; margin: 0; height: 44px; line-height: 1; vertical-align: middle; background: transparent; border: 0; padding: 0; min-height: 44px; font-family: "Public Sans", system-ui, sans-serif; font-size: 0.9375rem; font-weight: 500; color: #C5D0DE; cursor: pointer; text-decoration: none; }',
  '.ea-meta-access { color: #9EC5FF; }',
  '.ea-meta-sound:hover, .ea-meta-access:hover { color: #FFFFFF; }',
  '.ea-meta-sound:focus-visible, .ea-meta-access:focus-visible, .ea-sound:focus-visible, .ea-stage-access:focus-visible, .ea-chapter:focus-visible, .ea-again:focus-visible, .ea-play:focus-visible { outline: 2px solid #9EC5FF; outline-offset: 3px; }',
  '.ea-stage { position: relative; max-width: 1120px; margin: 0 auto; border: 1px solid rgba(148, 179, 220, 0.24); border-radius: 10px; overflow: hidden; background: #0C1A30; }',
  '.ea-stage video { display: block; width: 100%; aspect-ratio: 16 / 9; background: #081224; }',
  '.ea-progress { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: rgba(148, 179, 220, 0.18); pointer-events: none; z-index: 2; }',
  '.ea-progress span { display: block; height: 2px; width: 0; background: #0B5FFF; }',
  '.ea-sound, .ea-stage-access, .ea-play { position: absolute; z-index: 3; min-height: 36px; padding: 0 0.75rem; border-radius: 999px; border: 1px solid rgba(148, 179, 220, 0.38); background: #10203C; color: #F4F7FB; font-family: "Public Sans", system-ui, sans-serif; font-size: 0.8125rem; font-weight: 600; cursor: pointer; }',
  '.ea-sound { top: 0.75rem; right: 0.75rem; }',
  '.ea-stage-access { top: 0.75rem; left: 0.75rem; }',
  '.ea-play { left: 50%; top: 50%; transform: translate(-50%, -50%); min-height: 44px; padding: 0 1.1rem; }',
  '.ea-sound:hover, .ea-stage-access:hover, .ea-play:hover { background: #173056; color: #FFFFFF; border-color: #7EA6E0; }',
  '.ea-end { position: absolute; inset: 0; z-index: 4; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(8, 18, 36, 0.90); }',
  '.ea-end[hidden] { display: none; }',
  '.ea-end-panel { width: min(920px, 100%); }',
  '.ea-end .ea-form-row { background: #0C1A30; }',
  '.ea-again { display: inline-flex; align-items: center; justify-content: center; margin-top: 0.75rem; min-height: 44px; padding: 0 1rem; border-radius: 6px; border: 1px solid rgba(148, 179, 220, 0.38); background: #10203C; color: #F4F7FB; font-family: "Public Sans", system-ui, sans-serif; font-size: 0.9375rem; font-weight: 600; cursor: pointer; }',
  '.ea-again:hover { background: #173056; color: #FFFFFF; border-color: #7EA6E0; }',
  '.ea-chapters { display: flex; justify-content: center; flex-wrap: wrap; gap: 0.35rem 1.25rem; margin-top: 0.85rem; }',
  '.ea-chapter { appearance: none; background: transparent; border: 0; min-height: 44px; padding: 0; color: #C5D0DE; font-family: "Public Sans", system-ui, sans-serif; font-size: 0.9rem; cursor: pointer; }',
  '.ea-chapter .ea-mono { color: #9EC5FF; margin-right: 0.35rem; }',
  '.ea-chapter:hover { color: #FFFFFF; }',
  '.ea-alta h2 { margin: 0 0 1rem; font-family: "Newsreader", "Iowan Old Style", Georgia, serif; font-weight: 500; font-size: clamp(1.7rem, 2.6vw, 2.2rem); color: #F7F9FC; }',
  '.ea-alta .ea-form-shell { max-width: 920px; }',
  '@media (max-width: 860px) { body.early-access-landing .site-header-minimal .header-bar { grid-template-columns: 1fr auto; height: auto; row-gap: 0.35rem; padding-top: 0.65rem; padding-bottom: 0.65rem; } body.early-access-landing .ea-header-nav { display: flex; grid-column: 1 / -1; justify-content: flex-start; gap: 1rem; } body.early-access-landing .header-cta { display: inline-flex; } .ea-hero { padding: 1.4rem 0 1.8rem; } .ea-stage-access { display: none; } }',
  '@media (prefers-reduced-motion: reduce) { .ea-progress span { transition: none; } }',
  '.footer-minimal-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 1.5rem; flex-wrap: wrap; }',
  '.footer-minimal-links { display: flex; flex-wrap: wrap; gap: 0.85rem 1.25rem; align-items: center; }',
  '.footer-minimal-links a, .site-footer-minimal .footer-desc a { color: #C5D0DE; text-decoration: none; }',
  '.footer-minimal-links a:hover, .site-footer-minimal .footer-desc a:hover { color: #FFFFFF; }',
  'body.docs-page main { max-width: 860px; margin: 0 auto; padding: 2.5rem 1.5rem 3.5rem; color: #E6EDF6; }',
  'body.docs-page h1, body.docs-page h2, body.docs-page h3 { font-family: "Newsreader", "Iowan Old Style", Georgia, serif; color: #F7F9FC; font-weight: 500; }',
  'body.docs-page p, body.docs-page li { color: #C5D0DE; }',
  'body.docs-page a { color: #9EC5FF; }',
  'body.docs-page a:hover { color: #FFFFFF; }',
  'body.docs-page code, body.docs-page .mono { background: #10203C; color: #E6EDF6; border: 1px solid rgba(148, 179, 220, 0.22); }',
  'body.docs-page pre { background: #0C1A30; color: #E6EDF6; border: 1px solid rgba(148, 179, 220, 0.22); }',
  'body.docs-page table, body.docs-page .data-table, body.docs-page .data-table.stack { background: #0C1A30; color: #E6EDF6; border-color: rgba(148, 179, 220, 0.22); }',
  'body.docs-page th, body.docs-page td, body.docs-page .data-table th, body.docs-page .data-table td { border-color: rgba(148, 179, 220, 0.18); color: #E6EDF6; }',
  'body.docs-page thead th, body.docs-page .data-table th { background: #10203C; color: #B7C4D6; }',
  'body.docs-page .data-table.stack tr, body.docs-page .data-table tr { background: #0C1A30; border-color: rgba(148, 179, 220, 0.22); }',
  'body.docs-page .data-table.stack tbody tr:nth-child(even), body.docs-page .data-table.stack tbody tr:hover, body.docs-page tbody tr:hover { background: #10203C; }',
  'body.docs-page .data-table .row-title { color: #F7F9FC; }',
  'body.docs-page .data-table .row-meta, body.docs-page caption { color: #C5D0DE; }',
  'body.docs-page .tag { background: #10203C; color: #9EC5FF; border-color: rgba(148, 179, 220, 0.34); }',
  'body.docs-page .empty-note, body.docs-page .historical-example { background: #0C1A30; border-color: rgba(148, 179, 220, 0.22); color: #C5D0DE; }',
  'body.docs-page .btn { background: #0B5FFF; color: #FFFFFF; border-color: #0B5FFF; }',
  'body.docs-page .btn-secondary { background: #10203C; color: #F4F7FB; border-color: rgba(148, 179, 220, 0.38); }',


  '.ea-conf-row { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; margin-top: 0.3rem; }',
  '.ea-conf { display: inline-flex; align-items: center; padding: 0.12rem 0.45rem; border-radius: 4px; font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.68rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; }',
  '.ea-conf-high { background: rgba(16, 185, 129, 0.16); color: #6EE7B7; border: 1px solid rgba(110, 231, 183, 0.35); }',
  '.ea-conf-medium { background: rgba(11, 95, 255, 0.18); color: #9EC5FF; border: 1px solid rgba(158, 197, 255, 0.35); }',
  '.ea-method { font-size: 0.74rem; color: #A9B7C9; }',
  '.ea-quote { margin: 0.45rem 0 0; padding: 0.4rem 0.65rem; border-left: 2px solid #0B5FFF; background: rgba(16, 32, 60, 0.7); border-radius: 0 6px 6px 0; font-size: 0.78rem; line-height: 1.45; color: #D5E4F7; }',
  '.ea-quote-src { display: inline-block; margin-left: 0.35rem; font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.7rem; color: #9EC5FF; text-decoration: none; white-space: nowrap; }',
  '.ea-quote-src:hover { color: #FFFFFF; text-decoration: underline; }',
  '.ea-trial-result { margin-top: 0.9rem; }',
  '.ea-trial-result[hidden] { display: none; }',
  '.ea-trial-card { padding: 1.1rem 1.2rem; background: #0C1A30; border: 1px solid rgba(148, 179, 220, 0.32); border-radius: 10px; color: #F4F7FB; }',
  '.ea-trial-head { margin: 0 0 0.65rem; font-size: 0.95rem; font-weight: 600; color: #7DDBB0; }',
  '.ea-trial-key-row { display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap; padding: 0.55rem 0.7rem; background: #081224; border: 1px solid rgba(148, 179, 220, 0.24); border-radius: 6px; }',
  '.ea-trial-key { flex: 1 1 220px; font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.84rem; color: #F7F9FC; background: transparent; border: 0; padding: 0; word-break: break-all; }',
  '.ea-copy-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 34px; padding: 0 0.75rem; font-family: "Public Sans", system-ui, sans-serif; font-size: 0.8125rem; font-weight: 600; color: #F4F7FB; background: #10203C; border: 1px solid rgba(148, 179, 220, 0.38); border-radius: 6px; cursor: pointer; white-space: nowrap; }',
  '.ea-copy-btn:hover { background: #173056; color: #FFFFFF; border-color: #7EA6E0; }',
  '.ea-copy-btn:focus-visible { outline: 2px solid #9EC5FF; outline-offset: 2px; }',
  '.ea-trial-meta { margin: 0.6rem 0 0.85rem; font-size: 0.84rem; color: #C5D0DE; }',
  '.ea-trial-qs { display: grid; gap: 0.6rem; }',
  '.ea-trial-qs-label { margin: 0 0 0.25rem; font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; color: #9EC5FF; }',
  '.ea-trial-code { margin: 0; padding: 0.55rem 0.7rem; background: #081224; border: 1px solid rgba(148, 179, 220, 0.2); border-radius: 6px; font-family: "Azeret Mono", ui-monospace, monospace; font-size: 0.78rem; color: #E6EDF6; overflow-x: auto; white-space: pre-wrap; word-break: break-all; }',
  '.ea-trial-links { margin: 0.75rem 0 0; font-size: 0.84rem; color: #C5D0DE; }',
  '.ea-trial-links a { color: #9EC5FF; text-decoration: underline; text-underline-offset: 0.16em; }',
  '.ea-trial-links a:hover { color: #FFFFFF; }',
  'body.pricing-page main { max-width: 1120px; }',
  'body.pricing-page .price-card, body.pricing-page .price-card.featured { background: #0C1A30; border-color: rgba(148, 179, 220, 0.28); box-shadow: none; color: #E6EDF6; }',
  'body.pricing-page .price-card.featured { border-color: #0B5FFF; }',
  'body.pricing-page .price-card h3, body.pricing-page .price-card .plan, body.pricing-page .price-card .amount, body.pricing-page .price-card .n { color: #F7F9FC; }',
  'body.pricing-page .price-card .desc, body.pricing-page .price-card .u, body.pricing-page .pricing-note, body.pricing-page .muted { color: #C5D0DE; }',
  'body.pricing-page .plan-intervals { background: #0C1A30; border-color: rgba(148, 179, 220, 0.28); }',
  'body.pricing-page .plan-intervals a, body.pricing-page main .plan-intervals a { background: #10203C; border-color: rgba(148, 179, 220, 0.34); color: #E6EDF6; box-shadow: none; }',
  'body.pricing-page .plan-intervals a:hover, body.pricing-page main .plan-intervals a:hover { background: #173056; border-color: #7EA6E0; color: #FFFFFF; }',
  'body.pricing-page .plan-intervals a[aria-current="true"], body.pricing-page main .plan-intervals a[aria-current="true"] { background: #0B5FFF; border-color: #0B5FFF; color: #FFFFFF; }',
  'body.pricing-page .billing-interval-switch { background: #0C1A30; border-color: rgba(148, 179, 220, 0.28); }',
  'body.pricing-page .billing-interval-switch .billing-opt { background: #10203C; color: #E6EDF6; }',
  'body.pricing-page .billing-interval-switch .billing-opt[aria-pressed="true"] { background: #0B5FFF; color: #FFFFFF; }',
  'body.pricing-page .price-card .btn { background: #0B5FFF; color: #FFFFFF; border-color: #0B5FFF; }',
  'body.pricing-page .price-card .btn-secondary { background: #10203C; color: #F4F7FB; border-color: rgba(148, 179, 220, 0.38); }',
  'body.pricing-page .cta-form-shell, body.pricing-page .split-cta { background: transparent; }',
  'body.pricing-page .signup-form input, body.pricing-page .signup-form select, body.pricing-page .signup-form textarea { background: #10203C; color: #F4F7FB; border: 1px solid rgba(148, 179, 220, 0.34); }',
  'body.pricing-page .signup-form label, body.pricing-page .form-field label { color: #E6EDF6; }',
  'body.pricing-page .signup-form button[type="submit"] { background: #0B5FFF; color: #FFFFFF; border-color: #0B5FFF; }',
  'body.pricing-page table { background: #0C1A30; color: #E6EDF6; }',
  'body.pricing-page th, body.pricing-page td { border-color: rgba(148, 179, 220, 0.18); color: #E6EDF6; background: transparent; }',
  'body.pricing-page .pricing-trial { margin: 0.4rem 0 1.2rem; }',
  '@media (max-width: 980px) { body.pricing-page .pricing-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
  '@media (max-width: 640px) { body.pricing-page .pricing-grid { grid-template-columns: 1fr; } }',
].join('\n');
