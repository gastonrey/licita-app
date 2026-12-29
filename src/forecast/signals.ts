// Forecast signals (SPEC §8): deterministic, SQL + pure functions, no LLM.
//
// signal types:
// - duration_expiry  : non-framework contract with an end_date → end ± 90d.
//                      confidence medium when the award carried an explicit
//                      end date, low when it was derived from duration.
// - framework_expiry : framework contract. Explicit end → end ± 90d (medium);
//                      otherwise LCSP 48-month cap from award date ± 90d (low).
// - recurrence       : same buyer + same CPV division (first 2 digits) with
//                      >= 2 dated notices (lots of one notice count once) →
//                      window = last award + median interval ± 25%. This is
//                      buyer cadence, not a contract expiry. A median below
//                      MIN_RECURRENCE_INTERVAL_DAYS is not a credible cadence
//                      and emits no signal.
//
// Recompute strategy per SPEC: delete all forecast_signals, then rebuild.
// Date arithmetic is done in JS (keeps this correct on Postgres and pg-mem).
// Every signal's `basis` jsonb carries the full evidence trail (basis_version: 1)
// so consumers can audit exactly why a signal exists and why its confidence
// is low/medium/high — heuristic evidence, never a calibrated probability.

import type { Db } from '../db/client.js';
import { hasExplicitExtensionTerms, type ClauseProvenance, type ExtensionOptions } from '../domain/extension-options.js';
import {
  FRAMEWORK_MAX_MONTHS,
  RENEWAL_WINDOW_DAYS,
  addDaysIso,
  addMonthsIso,
  isoDate,
} from '../ingest/normalize.js';

export type Confidence = 'low' | 'medium' | 'high';
export type SignalType = 'duration_expiry' | 'framework_expiry' | 'recurrence';

export interface SignalInsert {
  buyer_id: number | null;
  cpv: string | null;
  incumbent_company_id: number | null;
  contract_id: number | null;
  signal_type: SignalType;
  window_start: string;
  window_end: string;
  confidence: Confidence;
  basis: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested without a database)
// ---------------------------------------------------------------------------

export function confidenceForEvidence(count: number): Confidence {
  if (count >= 3) return 'high';
  if (count === 2) return 'medium';
  return 'low';
}

/** DB date → "YYYY-MM-DD". node-pg returns DATE as local-midnight Date,
 *  pg-mem as UTC-midnight Date; both are detected via UTC time-of-day. */
export function toIsoDate(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return isoDate(v);
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    const utc = v.getUTCHours() === 0 && v.getUTCMinutes() === 0 && v.getUTCSeconds() === 0;
    const y = utc ? v.getUTCFullYear() : v.getFullYear();
    const m = (utc ? v.getUTCMonth() : v.getMonth()) + 1;
    const d = utc ? v.getUTCDate() : v.getDate();
    return isoDate(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return null;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function daysBetween(aIso: string, bIso: string): number {
  return Math.round((Date.parse(`${bIso}T00:00:00Z`) - Date.parse(`${aIso}T00:00:00Z`)) / 86_400_000);
}

/** Median interval (days) between consecutive sorted award dates. */
export function intervalDays(sortedDates: string[]): number[] {
  const gaps: number[] = [];
  for (let i = 1; i < sortedDates.length; i += 1) {
    gaps.push(daysBetween(sortedDates[i - 1], sortedDates[i]));
  }
  return gaps;
}

export function medianIntervalDays(sortedDates: string[]): number | null {
  if (sortedDates.length < 2) return null;
  return median(intervalDays(sortedDates));
}

/** Rule string recorded in recurrence basis so the window is auditable. */
export const RECURRENCE_WINDOW_RULE = 'last_award + median_interval ± 25%';

/** Shortest median gap treated as a buyer retender cadence, in days. */
export const MIN_RECURRENCE_INTERVAL_DAYS = 90;

/** Notice key: lots `#n` of the same publication are one award event. */
export function noticeKey(sourceRef: string): string {
  return sourceRef.replace(/#\d+$/, '');
}

/** last award + median interval, ±25%. */
export function recurrenceWindow(
  lastAwardIso: string,
  medianDays: number,
): { windowStart: string; windowEnd: string; predictedDate: string } {
  const predicted = Date.parse(`${lastAwardIso}T00:00:00Z`) + medianDays * 86_400_000;
  if (!Number.isFinite(predicted)) {
    throw new TypeError(`invalid recurrence date: ${lastAwardIso} + ${medianDays}d`);
  }
  const start = new Date(predicted - medianDays * 0.25 * 86_400_000);
  const end = new Date(predicted + medianDays * 0.25 * 86_400_000);
  const predictedDate = new Date(predicted);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || Number.isNaN(predictedDate.getTime())) {
    throw new RangeError(`recurrence date out of range: ${lastAwardIso} + ${medianDays}d`);
  }
  return {
    windowStart: start.toISOString().slice(0, 10),
    windowEnd: end.toISOString().slice(0, 10),
    predictedDate: predictedDate.toISOString().slice(0, 10),
  };
}

// ---------------------------------------------------------------------------
// Signal derivation from contract/award rows (pure)
// ---------------------------------------------------------------------------

/** Version of the basis jsonb contract; bump on any shape change. */
export const BASIS_VERSION = 1;

export interface ContractSignalRow {
  contract_id: number;
  buyer_id: number | null;
  company_id: number | null;
  cpv: string | null;
  framework: boolean;
  end_date: string | null; // derived end on contracts
  award_date: string | null;
  explicit_end_date: string | null; // awards.end_date (from the notice)
  explicit_start_date?: string | null; // explicit start date published in notice
  start_date: string | null; // contracts.start_date
  duration_months: number | null; // contracts.duration_months
  extension_options?: ExtensionOptions | null; // tenders.extension_options
  source_ref: string; // award notice ref
  tender_source_ref: string | null; // tender publication ref
}

function pdfProvenanceOf(ext: ExtensionOptions | null | undefined): ClauseProvenance | null {
  if (!ext || typeof ext !== 'object') return null;
  return ext.pdf_timing?.provenance ?? ext.provenance ?? null;
}

function contractBasis(
  row: ContractSignalRow,
  rule: string,
  endDate: string,
  confidenceRule: string,
): Record<string, unknown> {
  const provenance = pdfProvenanceOf(row.extension_options);
  return {
    basis_version: BASIS_VERSION,
    rule,
    confidence_rule: confidenceRule,
    end_date: endDate,
    award_date: row.award_date,
    start_date: row.start_date,
    duration_months: row.duration_months,
    framework: row.framework,
    buyer_id: row.buyer_id,
    cpv: row.cpv,
    incumbent_company_id: row.company_id,
    source_ref: row.source_ref,
    tender_source_ref: row.tender_source_ref,
    ...(provenance ? { provenance } : {}),
  };
}

const CONFIDENCE_RULES = {
  explicit_end_date: 'medium: the award notice carried an explicit end date',
  explicit_end_date_with_extensions:
    'high: the award notice carried an explicit end date and explicit extension terms',
  explicit_start_and_duration:
    'medium: the notice published both an explicit start date and contract duration',
  pdf_explicit_end_date:
    'medium: official tender PDF states an explicit contract end date',
  pdf_explicit_end_date_with_extensions:
    'high: official tender PDF states an explicit contract end date and explicit extension terms',
  pdf_explicit_start_and_duration:
    'medium: official tender PDF states an explicit start date and contract duration',
  pdf_explicit_start_and_duration_with_extensions:
    'high: official tender PDF states an explicit start date, contract duration, and explicit extension terms',
  pdf_verified_duration_and_extensions:
    'medium: official tender PDF verifies formalization-anchored duration and explicit extension terms',
  derived_from_duration:
    'low: end date derived from contract duration; the notice had no explicit end date',
  lcsp_cap:
    `low: LCSP ${FRAMEWORK_MAX_MONTHS}-month framework cap from award date; ` +
    'the notice had no explicit end date',
} as const;

export { hasExplicitExtensionTerms };

export function extractRawStartDate(rawStart: unknown): string | null {
  if (rawStart === null || rawStart === undefined) return null;
  if (typeof rawStart === 'string') return isoDate(rawStart);
  if (Array.isArray(rawStart)) {
    for (const item of rawStart) {
      const d = extractRawStartDate(item);
      if (d) return d;
    }
    return null;
  }
  if (typeof rawStart === 'object' && '#text' in (rawStart as Record<string, unknown>)) {
    return isoDate((rawStart as Record<string, unknown>)['#text']);
  }
  return null;
}

export function contractSignals(row: ContractSignalRow): SignalInsert[] {
  const out: SignalInsert[] = [];
  const base = {
    buyer_id: row.buyer_id,
    cpv: row.cpv,
    incumbent_company_id: row.company_id,
    contract_id: row.contract_id,
  };
  const classifyDated = (
    endDate: string,
    isFramework: boolean,
  ): { rule: string; confidence: Confidence; confidenceRule: string; effectiveEnd: string } => {
    const explicitEnd = row.explicit_end_date !== null;
    const hasPublishedDuration = isFramework
      ? row.duration_months !== null && row.duration_months <= FRAMEWORK_MAX_MONTHS
      : row.duration_months !== null;
    const explicitStartAndDur = !explicitEnd && hasPublishedDuration && Boolean(row.explicit_start_date);
    const fullExt = hasExplicitExtensionTerms(row.extension_options);
    const pdfTiming = row.extension_options?.pdf_timing ?? null;
    const effectiveDur = pdfTiming?.duration_months ?? row.duration_months;
    if (explicitEnd) {
      return { rule: 'explicit_end_date', confidence: fullExt ? 'high' : 'medium', confidenceRule: fullExt ? CONFIDENCE_RULES.explicit_end_date_with_extensions : CONFIDENCE_RULES.explicit_end_date, effectiveEnd: endDate };
    }
    if (pdfTiming?.end_date) {
      return { rule: 'pdf_explicit_end_date', confidence: fullExt ? 'high' : 'medium', confidenceRule: fullExt ? CONFIDENCE_RULES.pdf_explicit_end_date_with_extensions : CONFIDENCE_RULES.pdf_explicit_end_date, effectiveEnd: pdfTiming.end_date };
    }
    if (explicitStartAndDur) {
      return { rule: 'explicit_start_and_duration', confidence: 'medium', confidenceRule: CONFIDENCE_RULES.explicit_start_and_duration, effectiveEnd: endDate };
    }
    if (pdfTiming?.start_date && effectiveDur !== null) {
      return { rule: 'pdf_explicit_start_and_duration', confidence: fullExt ? 'high' : 'medium', confidenceRule: fullExt ? CONFIDENCE_RULES.pdf_explicit_start_and_duration_with_extensions : CONFIDENCE_RULES.pdf_explicit_start_and_duration, effectiveEnd: endDate };
    }
    if (pdfTiming?.starts_from_formalization && effectiveDur !== null && fullExt) {
      return { rule: 'pdf_verified_duration_and_extensions', confidence: 'medium', confidenceRule: CONFIDENCE_RULES.pdf_verified_duration_and_extensions, effectiveEnd: endDate };
    }
    if (hasPublishedDuration) {
      return { rule: 'derived_from_duration', confidence: 'low', confidenceRule: CONFIDENCE_RULES.derived_from_duration, effectiveEnd: endDate };
    }
    return { rule: isFramework ? `lcsp_${FRAMEWORK_MAX_MONTHS}m_cap` : 'derived_from_duration', confidence: 'low', confidenceRule: isFramework ? CONFIDENCE_RULES.lcsp_cap : CONFIDENCE_RULES.derived_from_duration, effectiveEnd: endDate };
  };

  if (row.framework) {
    if (row.end_date) {
      const { rule, confidence, confidenceRule, effectiveEnd } = classifyDated(row.end_date, true);
      out.push({ ...base, signal_type: 'framework_expiry', window_start: addDaysIso(effectiveEnd, -RENEWAL_WINDOW_DAYS), window_end: addDaysIso(effectiveEnd, RENEWAL_WINDOW_DAYS), confidence, basis: contractBasis(row, rule, effectiveEnd, confidenceRule) });
    } else if (row.award_date) {
      const end = addMonthsIso(row.award_date, FRAMEWORK_MAX_MONTHS);
      out.push({ ...base, signal_type: 'framework_expiry', window_start: addDaysIso(end, -RENEWAL_WINDOW_DAYS), window_end: addDaysIso(end, RENEWAL_WINDOW_DAYS), confidence: 'low', basis: contractBasis(row, `lcsp_${FRAMEWORK_MAX_MONTHS}m_cap`, end, CONFIDENCE_RULES.lcsp_cap) });
    }
    return out;
  }
  if (row.end_date) {
    const { rule, confidence, confidenceRule, effectiveEnd } = classifyDated(row.end_date, false);
    out.push({ ...base, signal_type: 'duration_expiry', window_start: addDaysIso(effectiveEnd, -RENEWAL_WINDOW_DAYS), window_end: addDaysIso(effectiveEnd, RENEWAL_WINDOW_DAYS), confidence, basis: contractBasis(row, rule, effectiveEnd, confidenceRule) });
  }
  return out;
}

export interface RecurrenceAwardRow {
  buyer_id: number;
  cpv_main: string;
  award_date: string;
  winner_company_id: number | null;
  contract_id: number | null;
  source_ref: string;
  end_date?: string | null;
}

type RecurrenceAwardQueryRow = Omit<RecurrenceAwardRow, 'award_date' | 'end_date'> & {
  award_date: string | null;
  end_date: string | null;
};

export function recurrenceSignals(rows: RecurrenceAwardRow[]): SignalInsert[] {
  const groups = new Map<string, RecurrenceAwardRow[]>();
  for (const r of rows) {
    // Ignore upstream date typos / unparseable values instead of letting
    // them poison a buyer+division group and crash Date.toISOString().
    const awardDate = isoDate(r.award_date);
    if (!awardDate) continue;
    const key = `${r.buyer_id}|${r.cpv_main.slice(0, 2)}`;
    const g = groups.get(key) ?? [];
    g.push({ ...r, award_date: awardDate });
    groups.set(key, g);
  }
  const out: SignalInsert[] = [];
  for (const group of groups.values()) {
    const byNotice = new Map<string, RecurrenceAwardRow>();
    for (const row of group) {
      const key = noticeKey(row.source_ref);
      const prev = byNotice.get(key);
      if (!prev || row.award_date < prev.award_date) byNotice.set(key, row);
    }
    const collapsed = [...byNotice.values()];
    if (collapsed.length < 2) continue;
    const sorted = [...collapsed].sort((a, b) => a.award_date.localeCompare(b.award_date));
    const dates = sorted.map((r) => r.award_date);
    const gaps = intervalDays(dates);
    const medianDays = median(gaps);
    if (medianDays === null || medianDays < MIN_RECURRENCE_INTERVAL_DAYS) continue;
    const last = sorted[sorted.length - 1];
    let confidence = confidenceForEvidence(sorted.length);
    if (medianDays < 180 && confidence === 'high') confidence = 'medium';
    const { windowStart, windowEnd, predictedDate } = recurrenceWindow(last.award_date, medianDays);
    const endDate = last.end_date ?? null;
    const incumbentFar =
      endDate !== null && daysBetween(windowEnd, endDate) > 365;
    out.push({
      buyer_id: last.buyer_id,
      cpv: last.cpv_main.slice(0, 2),
      incumbent_company_id: incumbentFar ? null : last.winner_company_id,
      contract_id: incumbentFar ? null : last.contract_id,
      signal_type: 'recurrence',
      window_start: windowStart,
      window_end: windowEnd,
      confidence,
      basis: {
        basis_version: BASIS_VERSION,
        evidence_count: sorted.length,
        signal_role: 'buyer_award_pattern',
        confidence_rule:
          `${confidence}: ${sorted.length} dated notices for this buyer + CPV division ` +
          `(2 → medium, ≥ 3 → high; median below ${MIN_RECURRENCE_INTERVAL_DAYS} days emits no signal)`,
        window_rule: RECURRENCE_WINDOW_RULE,
        predicted_date: predictedDate,
        median_interval_days: medianDays,
        intervals_days: gaps,
        last_award_date: last.award_date,
        award_refs: sorted.map((r) => r.source_ref),
        award_history: sorted.map((r) => ({
          source_ref: r.source_ref,
          award_date: r.award_date,
        })),
      },
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// DB recompute
// ---------------------------------------------------------------------------

export interface RecomputeResult {
  total: number;
  byType: Record<SignalType, number>;
}

const SIGNAL_INSERT_BATCH = 200;

interface SignalInsertClient {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
}

async function insertSignalBatches(client: SignalInsertClient, signals: SignalInsert[]): Promise<void> {
  for (let offset = 0; offset < signals.length; offset += SIGNAL_INSERT_BATCH) {
    const batch = signals.slice(offset, offset + SIGNAL_INSERT_BATCH);
    const values: unknown[] = [];
    const tuples = batch.map((s, i) => {
      const base = i * 9;
      values.push(
        s.buyer_id,
        s.cpv,
        s.incumbent_company_id,
        s.contract_id,
        s.signal_type,
        s.window_start,
        s.window_end,
        s.confidence,
        JSON.stringify(s.basis),
      );
      return `(${Array.from({ length: 9 }, (_, j) => `$${base + j + 1}`).join(', ')})`;
    });
    await client.query(
      `INSERT INTO forecast_signals(buyer_id, cpv, incumbent_company_id, contract_id,
         signal_type, window_start, window_end, confidence, basis)
       VALUES ${tuples.join(', ')}`,
      values,
    );
  }
}

export async function recomputeSignals(db: Db): Promise<RecomputeResult> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    // Keep recompute off parallel hash/sort so a 64MB Docker /dev/shm cannot
    // starve concurrent API queries with "No space left on device".
    await client.query('SET LOCAL max_parallel_workers_per_gather = 0');
    await client.query("SET LOCAL work_mem = '8MB'");
    await client.query('DELETE FROM forecast_signals');

    const contractRows = (
      (
        await client.query(
          `SELECT c.id AS contract_id, c.buyer_id, c.company_id, c.cpv, c.framework,
                  c.end_date, c.start_date, c.duration_months,
                  a.award_date, a.end_date AS explicit_end_date, a.source_ref,
                  t.source_ref AS tender_source_ref, t.extension_options,
                  CASE
                    WHEN s.code = 'ted' THEN t.raw->'contract-duration-start-date-lot'
                    WHEN s.code = 'placsp' THEN t.raw->'entry'->'cac-place-ext:ContractFolderStatus'->'cac:ProcurementProject'->'cac:PlannedPeriod'->'cbc:StartDate'
                    WHEN s.code = 'nl' THEN t.raw->'aanvangOpdrachtDatum'
                    ELSE NULL
                  END AS raw_start_date
           FROM contracts c
           JOIN awards a ON a.id = c.award_id
           JOIN tenders t ON t.id = a.tender_id
           LEFT JOIN sources s ON s.id = t.source_id
           WHERE c.dup_of IS NULL`,
        )
      ).rows as Array<Record<string, unknown>>
    ).map((r) => ({
      contract_id: r.contract_id as number,
      buyer_id: (r.buyer_id as number | null) ?? null,
      company_id: (r.company_id as number | null) ?? null,
      cpv: (r.cpv as string | null) ?? null,
      framework: Boolean(r.framework),
      end_date: toIsoDate(r.end_date),
      award_date: toIsoDate(r.award_date),
      explicit_end_date: toIsoDate(r.explicit_end_date),
      explicit_start_date: extractRawStartDate(r.raw_start_date),
      start_date: toIsoDate(r.start_date),
      duration_months:
        r.duration_months === null || r.duration_months === undefined
          ? null
          : Number(r.duration_months),
      extension_options: (r.extension_options as ExtensionOptions | null) ?? null,
      source_ref: String(r.source_ref),
      tender_source_ref: (r.tender_source_ref as string | null) ?? null,
    })) as ContractSignalRow[];

    const recurrenceRows = (
      (
        await client.query(
          `SELECT t.buyer_id, t.cpv_main, a.award_date,
                  a.winner_company_id, c.id AS contract_id, a.source_ref, c.end_date
           FROM awards a
           JOIN tenders t ON t.id = a.tender_id
           LEFT JOIN contracts c ON c.award_id = a.id
           WHERE a.award_date IS NOT NULL AND t.buyer_id IS NOT NULL AND t.cpv_main IS NOT NULL
             AND (c.id IS NULL OR c.dup_of IS NULL)
           ORDER BY t.buyer_id, t.cpv_main, a.award_date`,
        )
      ).rows as Array<Record<string, unknown>>
    ).map((r) => ({
      buyer_id: r.buyer_id as number,
      cpv_main: r.cpv_main as string,
      award_date: toIsoDate(r.award_date),
      winner_company_id: (r.winner_company_id as number | null) ?? null,
      contract_id: (r.contract_id as number | null) ?? null,
      source_ref: String(r.source_ref),
      end_date: toIsoDate(r.end_date),
    }));

    const signals: SignalInsert[] = [
      ...contractRows.flatMap(contractSignals),
      ...recurrenceSignals(
        (recurrenceRows as RecurrenceAwardQueryRow[])
          .filter((r) => typeof r.award_date === 'string')
          .map((r) => ({ ...r, award_date: r.award_date as string })),
      ),
    ];

    const byType: Record<SignalType, number> = {
      duration_expiry: 0,
      framework_expiry: 0,
      recurrence: 0,
    };
    for (const s of signals) byType[s.signal_type] += 1;
    await insertSignalBatches(client as unknown as SignalInsertClient, signals);
    await client.query('COMMIT');
    return { total: signals.length, byType };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve the original failure.
    }
    throw err;
  } finally {
    client.release();
  }
}
