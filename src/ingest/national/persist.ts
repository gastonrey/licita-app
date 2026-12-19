import type { Db } from '../../db/client.js';
import { resolveBuyer, resolveCompany } from '../identity.js';
import {
  buildAwardInsert,
  buildAwardSelect,
  buildAwardUpdate,
  buildContractEventInsert,
  buildContractEventsDelete,
  buildContractUpsert,
  buildCpvInsert,
  buildTenderUpsert,
  deriveContractDates,
  normalizeName,
  type PersistCounts,
  type Sql,
} from '../normalize.js';
import { matchNoticeAlerts } from '../../api/routes/plans.js';
import { NATIONAL_SOURCES, type NationalSourceCode } from './sources.js';
import type { NationalNotice } from './types.js';

interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

export async function ensureNationalSource(db: Db, code: NationalSourceCode): Promise<number> {
  const meta = NATIONAL_SOURCES[code];
  const found = await db.query('SELECT id FROM sources WHERE code = $1', [meta.code]);
  if (found.rows[0]) return found.rows[0].id as number;
  const res = await db.query(
    `INSERT INTO sources(code, name, base_url, license_note) VALUES ($1, $2, $3, $4)
     ON CONFLICT (code) DO UPDATE SET
       name = EXCLUDED.name, base_url = EXCLUDED.base_url,
       license_note = EXCLUDED.license_note
     RETURNING id`,
    [meta.code, meta.name, meta.baseUrl, meta.licenseNote],
  );
  return res.rows[0].id as number;
}

export async function persistNationalNotice(
  db: Db,
  sourceId: number,
  doc: NationalNotice,
): Promise<PersistCounts> {
  const counts: PersistCounts = { buyers: 0, companies: 0, tenders: 0, awards: 0, contracts: 0 };
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const q = client as unknown as Queryable;
    const run = async (s: Sql): Promise<Record<string, unknown>[]> =>
      (await q.query(s.text, s.values)).rows;

    for (const code of doc.cpvs) await run(buildCpvInsert(code));
    const cpvMain = doc.cpvs.find((c) => c.startsWith('72') || c.startsWith('48')) ?? doc.cpvs[0] ?? null;

    const buyerId = await resolveBuyer(q, {
      sourceId,
      sourceCode: doc.source,
      sourceRef: doc.buyerNif
        ? `nif:${doc.buyerNif}`
        : `name:${normalizeName(doc.buyerName)}|${doc.buyerCountry}`,
      name: doc.buyerName,
      country: doc.buyerCountry,
      nuts: doc.nuts,
      nif: doc.buyerNif,
      raw: { source: doc.source, source_ref: doc.sourceRef },
    });
    counts.buyers += 1;

    const tenderRows = await run(
      buildTenderUpsert({
        sourceId,
        sourceRef: doc.sourceRef,
        noticeType: doc.noticeType,
        publicationDate: doc.publicationDate,
        buyerId,
        title: doc.title,
        description: doc.description,
        cpvMain,
        cpvAll: doc.cpvs,
        nuts: doc.nuts,
        url: doc.url,
        raw: doc.raw,
        procedureType: doc.procedureType,
        deadline: doc.deadline,
        estimatedValue: doc.estimatedValue,
        currency: doc.currency,
      }),
    );
    const tenderId = tenderRows[0].id as number;
    counts.tenders += 1;

    for (const award of doc.awards) {
      let winnerCompanyId: number | null = null;
      if (award.winnerName) {
        winnerCompanyId = await resolveCompany(q, {
          sourceId,
          sourceCode: doc.source,
          sourceRef: award.winnerNif
            ? `nif:${award.winnerNif}`
            : `name:${normalizeName(award.winnerName)}|${award.winnerCountry ?? doc.buyerCountry}`,
          name: award.winnerName,
          country: award.winnerCountry ?? doc.buyerCountry,
          nif: award.winnerNif,
          raw: { source: doc.source, source_ref: award.sourceRef },
        });
        counts.companies += 1;
      }

      const derived = deriveContractDates({
        framework: false,
        durationMonths: doc.durationMonths,
        startDate: doc.startDate,
        endDate: doc.endDate,
        awardDate: award.awardDate,
      });
      const awardPayload = {
        sourceRef: award.sourceRef,
        awardDate: award.awardDate,
        winnerCompanyId,
        lot: award.lot,
        value: award.value,
        currency: award.currency,
        biddersCount: null,
        framework: false,
        durationMonths: doc.durationMonths,
        startDate: derived.startDate,
        endDate: doc.endDate,
        raw: doc.raw,
      };
      const existing = await run(buildAwardSelect(tenderId, award.lot, award.sourceRef));
      let awardId: number;
      if (existing[0]) {
        awardId = existing[0].id as number;
        await run(buildAwardUpdate(awardId, awardPayload));
      } else {
        const ins = await run(buildAwardInsert({ tenderId, ...awardPayload }));
        awardId = ins[0].id as number;
      }
      counts.awards += 1;

      const status =
        derived.endDate && derived.endDate < new Date().toISOString().slice(0, 10)
          ? 'expired'
          : 'active';
      const contractRows = await run(
        buildContractUpsert({
          awardId,
          buyerId,
          companyId: winnerCompanyId,
          cpv: cpvMain,
          title: doc.title,
          value: award.value,
          currency: award.currency,
          startDate: derived.startDate,
          endDate: derived.endDate,
          durationMonths: doc.durationMonths,
          framework: false,
          renewalWindowStart: derived.renewalWindowStart,
          renewalWindowEnd: derived.renewalWindowEnd,
          status,
        }),
      );
      const contractId = contractRows[0].id as number;
      counts.contracts += 1;

      await run(buildContractEventsDelete(contractId));
      const provenance = { source: doc.source, source_ref: award.sourceRef, url: doc.url };
      const awardEventDate = award.awardDate ?? derived.startDate;
      if (awardEventDate) {
        await run(
          buildContractEventInsert({
            contractId,
            eventType: 'award',
            eventDate: awardEventDate,
            details: provenance,
            sourceRef: award.sourceRef,
          }),
        );
      }
      if (derived.endDate) {
        await run(
          buildContractEventInsert({
            contractId,
            eventType: 'expiry',
            eventDate: derived.endDate,
            details: { ...provenance, derived: doc.endDate === null },
            sourceRef: award.sourceRef,
          }),
        );
      }
    }

    await client.query('COMMIT');
    try {
      await matchNoticeAlerts(db, tenderId);
    } catch {
      // Alert matching must not fail a successful ingest.
    }
    return counts;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
