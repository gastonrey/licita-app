// migration 019_national_identity_schemes.sql — company_identifiers.scheme
// must accept national source codes (de/fr/nl/pl/lv/gr/pt) while keeping the
// constraint for unknown schemes. (pg-mem does not apply DROP CONSTRAINT on
// an existing CHECK, so this asserts the DDL contract directly and that the
// file applies cleanly through the runner twice.)

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { newDb } from 'pg-mem';

async function makeDb() {
  const mem = newDb({ noAstCoverageCheck: true });
  const { Pool } = mem.adapters.createPg();
  const db = new Pool();
  await db.query(`
    CREATE TABLE companies (id bigserial PRIMARY KEY, name text NOT NULL);
    CREATE TABLE company_identifiers (
      id bigserial PRIMARY KEY,
      company_id bigint NOT NULL REFERENCES companies(id),
      scheme text NOT NULL CHECK (scheme IN ('nif', 'ted', 'placsp')),
      value text NOT NULL,
      created_at timestamptz DEFAULT now(),
      UNIQUE(scheme, value)
    );
  `);
  return db;
}

describe('migration 019_national_identity_schemes.sql', () => {
  it('drops and recreates the scheme CHECK with all national source codes, replay-safely', async () => {
    const sql = readFileSync('migrations/019_national_identity_schemes.sql', 'utf8');
    expect(sql).toMatch(/DROP CONSTRAINT IF EXISTS company_identifiers_scheme_check/);
    expect(sql).toMatch(/ADD CONSTRAINT company_identifiers_scheme_check/);
    for (const scheme of ['nif', 'ted', 'placsp', 'de', 'fr', 'nl', 'pl', 'lv', 'gr', 'pt']) {
      expect(sql).toContain(`'${scheme}'`);
    }

    const db = await makeDb();
    await db.query(sql);
    await db.query(sql);
  });
});
