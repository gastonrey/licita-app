// Weekly-radar membership for paid plans. demo_requests is the only recipient
// list of the weekly radar (it also stores the unsubscribe flag), so a paid
// plan has to own a row there.

import type { Db } from '../db/client.js';
import { DEMO_REGION_CODE_SET } from './regions.js';

/** api_clients rows whose Radar, Pro or Team period is still running. */
export const ACTIVE_PLAN_SQL =
  "plan IN ('radar', 'pro', 'team') AND (current_period_end IS NULL OR current_period_end > now())";

/**
 * Rows the retention sweep must keep: active plans, and plans that ended less
 * than 30 days ago. A renewal event arrives after the period ends (days later
 * when a card is retried), and the row holds the filters and the unsubscribe.
 */
export const RETAINED_PLAN_SQL =
  "plan IN ('radar', 'pro', 'team') AND (current_period_end IS NULL OR current_period_end > now() - interval '30 days')";

/**
 * Radar filters chosen by a buyer. For cpv and region, an empty string is an
 * explicit "any" and is stored as such, so it is not mistaken for a legacy row
 * whose filters still live in source_url. undefined means "not stated".
 */
export interface RadarSelection {
  cpv?: string;
  region?: string;
  locale?: 'en' | 'es';
}

const ANY = 'any';

/** Checkout metadata for the stated fields, or undefined when there are none. */
export function radarMetadata(selection: RadarSelection): Record<string, string> | undefined {
  const { cpv, region, locale } = selection;
  const metadata = {
    ...(cpv === undefined ? {} : { radar_cpv: cpv || ANY }),
    ...(region === undefined ? {} : { radar_region: region || ANY }),
    ...(locale ? { radar_locale: locale } : {}),
  };
  return Object.keys(metadata).length > 0 ? metadata : undefined;
}

/** Selection carried back by checkout metadata. Unsupported values are dropped. */
export function radarSelectionFrom(metadata: unknown): RadarSelection {
  if (!metadata || typeof metadata !== 'object') return {};
  const { radar_cpv: cpv, radar_region: region, radar_locale: locale } = metadata as Record<string, unknown>;
  const out: RadarSelection = {};
  if (cpv === ANY) out.cpv = '';
  else if (cpv === '48' || cpv === '72') out.cpv = cpv;
  if (region === ANY) out.region = '';
  else if (typeof region === 'string' && DEMO_REGION_CODE_SET.has(region)) out.region = region;
  if (locale === 'en' || locale === 'es') out.locale = locale;
  return out;
}

/**
 * Put a paying address on the weekly radar. Buying is a new opt-in, so an old
 * unsubscribe is cleared. Filters the purchase did not state are kept.
 */
export async function enrolPlanBuyer(db: Db, email: string, selection: RadarSelection): Promise<void> {
  const values = [
    email.trim().toLowerCase(),
    selection.cpv ?? null,
    selection.region ?? null,
    selection.locale ?? null,
  ];
  await db.query(
    `INSERT INTO demo_requests (email, channel, status, cpv, region, locale)
     VALUES ($1, 'creem', 'paid', $2, $3, $4)
     ON CONFLICT DO NOTHING`,
    values,
  );
  await db.query(
    `UPDATE demo_requests
     SET status = 'paid', unsubscribed_at = NULL,
         cpv = COALESCE($2, cpv), region = COALESCE($3, region), locale = COALESCE($4, locale)
     WHERE lower(email) = $1`,
    values,
  );
}

/**
 * Add every active plan that has no row yet: buyers from before enrolment
 * existed, or an enrolment that failed. Existing rows, including unsubscribed
 * ones, are never touched.
 */
export async function enrolMissingPlans(db: Db): Promise<void> {
  await db.query(
    `INSERT INTO demo_requests (email, channel, status)
     SELECT lower(email), 'creem', 'paid' FROM api_clients
     WHERE email IS NOT NULL AND ${ACTIVE_PLAN_SQL}
       AND lower(email) NOT IN (SELECT lower(email) FROM demo_requests)
     ON CONFLICT DO NOTHING`,
  );
}

/** Active trial keys: kind=trial and the 14-day window is still open. */
export const ACTIVE_TRIAL_SQL =
  "kind = 'trial' AND email IS NOT NULL AND (expires_at IS NULL OR expires_at > now())";

/**
 * Put a trial address on the weekly radar. An existing unsubscribe is kept:
 * starting a trial is not treated as a new marketing opt-in.
 */
export async function enrolTrialBuyer(db: Db, email: string, selection: RadarSelection = {}): Promise<void> {
  const values = [
    email.trim().toLowerCase(),
    selection.cpv ?? null,
    selection.region ?? null,
    selection.locale ?? null,
  ];
  await db.query(
    `INSERT INTO demo_requests (email, channel, status, cpv, region, locale)
     VALUES ($1, 'trial', 'used', $2, $3, $4)
     ON CONFLICT DO NOTHING`,
    values,
  );
}

/** Existing trial keys issued before digest enrolment. Unsubscribed rows stay untouched. */
export async function enrolMissingTrials(db: Db): Promise<void> {
  await db.query(
    `INSERT INTO demo_requests (email, channel, status)
     SELECT lower(email), 'trial', 'used' FROM api_clients
     WHERE ${ACTIVE_TRIAL_SQL}
       AND lower(email) NOT IN (SELECT lower(email) FROM demo_requests)
     ON CONFLICT DO NOTHING`,
  );
}
