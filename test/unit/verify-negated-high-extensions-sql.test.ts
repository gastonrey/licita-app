// The production verification query must catch negated ampliación clauses
// and must not flag unless-renewal or sin-perjuicio grants.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEGATIVE_EXTENSION_TEXTS, POSITIVE_EXTENSION_TEXTS } from '../../src/domain/extension-negation-corpus.js';
import { startEmbeddedTestDb } from './embeddedtestdb.js';

const SQL_PATH = new URL('../../scripts/verify-negated-high-extensions.sql', import.meta.url);

function verificationPredicate(sql: string): string {
  const match = sql.match(/AND coalesce\(t\.extension_options->>'text', ''\) <> ''\s+AND \(([\s\S]*?)\)\s+ORDER BY/i);
  if (!match) throw new Error('could not extract the verification predicate');
  return match[1].replaceAll("t.extension_options->>'text'", 'sample.text');
}

describe('verify-negated-high-extensions.sql', () => {
  it('flags negated extensión texts and ignores unless-renewal grants', async () => {
    const sql = readFileSync(SQL_PATH, 'utf8');
    expect(sql).toMatch(/ampliaci/i);
    expect(sql).toMatch(/sin\[\[:space:\]\]\+perjuicio|sin perjuicio/i);
    expect(sql).toMatch(/unless/i);
    expect(sql).toMatch(/salvo/i);
    expect(sql).toMatch(/sofern/i);
    expect(sql).toMatch(/es\[\[:space:\]\]\+sei|es sei denn/i);
    expect(sql).toMatch(/wenn\[\[:space:\]\]\+nicht|wenn nicht/i);
    expect(sql).toMatch(/falls\[\[:space:\]\]\+nicht|falls nicht/i);
    expect(sql).toMatch(/nichtverl/i);

    const pg = await startEmbeddedTestDb(55493, 'licita-neg-sql-');
    try {
      await pg.db.query('CREATE TEMP TABLE sample (id int primary key, text text not null, expect_flag boolean not null)');
      const rows: Array<{ id: number; text: string; expectFlag: boolean }> = [
        { id: 6043533, text: 'No se prevén ampliaciones de plazo en la ejecución del contrato.', expectFlag: true },
        { id: 1, text: 'No se admite prórroga', expectFlag: true },
        { id: 2, text: 'Keine Verlängerungsoptionen', expectFlag: true },
        {
          id: 6080810,
          text: 'Die Vertragslaufzeit beginnt mit Zuschlagserteilung und endet nach Ablauf von 2 (zwei) Jahren. Die Vertragslaufzeit verlängert sich jeweils automatisch um 1 (ein) weiteres Jahr, sofern nicht der Auftraggeber der Vertragsverlängerung mit einer Frist von 6 (sechs) Monaten zum Ablauf des laufenden Vertragsjahres widerspricht. Eine Verlängerung der Vertragslaufzeit gemäß Satz 1 erfolgt höchstens 2 (zwei) Mal, das heißt, eine Vertragsverlängerung über eine Gesamtlaufzeit von 4 (vier) Jahren hinaus erfolgt nicht.',
          expectFlag: false,
        },
        {
          id: 6221542,
          text: 'El plazo de vigencia del contrato será desde la fecha de su formalización, hasta el 31 de diciembre de 2025, sin perjuicio de las prórrogas que pudieran pactarse, previo acuerdo escrito de las partes.',
          expectFlag: false,
        },
        {
          id: 6233336,
          text: 'Neben dem Kauf der Software, wird ein Vertrag über die Pflege und Support für vier Jahre geschlossen. Der Vertrag verlängert sich automatisch um ein Jahr, sofern nicht die Auftragsgeberin, der Vertragsverlängerung, mit einer Frist von zwei Monaten vor Ablauf der jeweiligen Verlängerung widerspricht. Aus vergaberechtlichen Gründen ist der Auftraggeber grundsätzlich gehalten, die Vertragsleistung nach vier Jahren neu zu vergeben. Insoweit muss der Auftragnehmer mit einer entsprechenden ordentlichen Kündigung rechnen.',
          expectFlag: false,
        },
        { id: 3, text: 'The contract renews twice unless either party gives notice.', expectFlag: false },
        { id: 4, text: 'El contrato podrá prorrogarse salvo denuncia de las partes.', expectFlag: false },
        { id: 5, text: 'Der Vertrag verlängert sich um ein Jahr, es sei denn, der Auftraggeber widerspricht.', expectFlag: false },
        { id: 6, text: 'Se prevé una prórroga de 12 meses', expectFlag: false },
        {
          id: 6297222,
          text: 'Die Vertragslaufzeit dieses Rahmenvertrages beginnt am 01.01.2027 und hat eine Laufzeit von zwei Jahren. Nach Ablauf dieser Laufzeit verlängert sich der Rahmenvertrag zweimal automatisch um jeweils ein weiteres Jahr, wenn nicht der Auftraggeber spätestens drei (3) Monate vor Ablauf der jeweiligen Vertragslaufzeit die Nichtverlängerung des Rahmenvertrages in Textform anzeigt. Ohne Anzeige der Nichtverlängerung endet der Vertrag folglich spätestens am 31.12.2030.',
          expectFlag: false,
        },
        { id: 7, text: 'Der Vertrag verlängert sich um ein Jahr, falls nicht der Auftraggeber widerspricht.', expectFlag: false },
        { id: 8, text: 'keine Verlängerung', expectFlag: true },
        // Short forms of the Dataport clause must also stay unflagged.
        {
          id: 9,
          text: 'Der Vertrag verlängert sich um ein Jahr, wenn nicht der Auftraggeber die Nichtverlängerung anzeigt.',
          expectFlag: false,
        },
        {
          id: 10,
          text: 'Der Vertrag verlängert sich um ein Jahr, falls nicht der Auftraggeber die Nicht-Verlängerung schriftlich erklärt.',
          expectFlag: false,
        },
        // Real negations must KEEP being flagged.
        { id: 11, text: 'Eine Verlängerung ist nicht vorgesehen.', expectFlag: true },
        { id: 12, text: 'Eine Verlängerung ist ausgeschlossen', expectFlag: true },
        { id: 13, text: 'Ohne Verlängerungsoption', expectFlag: true },
        { id: 14, text: 'Verlängerung: nein', expectFlag: true },
      ];
      for (const row of rows) {
        await pg.db.query('INSERT INTO sample (id, text, expect_flag) VALUES ($1, $2, $3)', [row.id, row.text, row.expectFlag]);
      }
      const predicate = verificationPredicate(sql);
      const flagged = await pg.db.query(`SELECT sample.id, sample.text, sample.expect_flag FROM sample WHERE ${predicate} ORDER BY sample.id`);
      const flaggedIds = new Set(flagged.rows.map((row) => Number(row.id)));
      for (const row of rows) {
        expect(flaggedIds.has(row.id), `${row.id} ${row.text}`).toBe(row.expectFlag);
      }
      for (const text of POSITIVE_EXTENSION_TEXTS) {
        const res = await pg.db.query(`SELECT (${predicate}) AS flagged FROM (SELECT $1::text AS text) AS sample`, [text]);
        expect(res.rows[0]?.flagged, text).toBe(false);
      }
      // The SQL verification query must flag every real negation in the corpus.
      for (const text of NEGATIVE_EXTENSION_TEXTS) {
        const res = await pg.db.query(`SELECT (${predicate}) AS flagged FROM (SELECT $1::text AS text) AS sample`, [text]);
        expect(res.rows[0]?.flagged, text).toBe(true);
      }
      expect(NEGATIVE_EXTENSION_TEXTS).toContain('No se prevén ampliaciones de plazo en la ejecución del contrato.');
    } finally {
      await pg.stop();
    }
  });
});
