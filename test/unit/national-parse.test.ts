// National below-threshold parsers. Fixtures are real upstream slices
// downloaded 2026-12-18; personal contact fields were redacted.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contractAmount } from '../../src/domain/amounts.js';
import { parseDeExport } from '../../src/ingest/national/parse-de.js';
import { parseFrBoamp } from '../../src/ingest/national/parse-fr.js';
import { parseGrKhmdhs } from '../../src/ingest/national/parse-gr.js';
import { parseLvIub } from '../../src/ingest/national/parse-lv.js';
import { parseNlTenderNed } from '../../src/ingest/national/parse-nl.js';
import { parsePlBzp } from '../../src/ingest/national/parse-pl.js';
import { parsePtBase } from '../../src/ingest/national/parse-pt.js';
import { cpvInProductScope, isEuDirectiveBasis } from '../../src/ingest/national/scope.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'national');
const read = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'));

describe('national product scope', () => {
  it('keeps CPV divisions 48 and 72 only', () => {
    expect(cpvInProductScope(['72260000'])).toBe(true);
    expect(cpvInProductScope(['48000000-8'])).toBe(true);
    expect(cpvInProductScope(['45000000'])).toBe(false);
    expect(cpvInProductScope([])).toBe(false);
  });

  it('treats EU directive legal bases as TED overlap', () => {
    expect(isEuDirectiveBasis('32014L0024')).toBe(true);
    expect(isEuDirectiveBasis('de-uvgo')).toBe(false);
    expect(isEuDirectiveBasis('')).toBe(false);
    expect(isEuDirectiveBasis(null)).toBe(false);
  });
});

describe('parseDeExport', () => {
  const notices = parseDeExport(read('de-export.json'));

  it('keeps a national CPV 48 result and records the winner from the export', () => {
    expect(notices).toHaveLength(1);
    const doc = notices[0];
    expect(doc.source).toBe('de');
    expect(doc.sourceRef).toBe('de:63e74c26-ad69-4bbe-b6a1-e97855198ff1');
    expect(doc.buyerName).toBe('Stadtwerke Jena Netze GmbH');
    expect(doc.buyerCountry).toBe('DE');
    expect(doc.cpvs.some((c) => c.startsWith('48'))).toBe(true);
    expect(doc.title).toBe('Software Niederspannungsleitsystem');
    expect(doc.publicationDate).toBe('2026-10-15');
    expect(doc.awards[0]?.winnerName).toBe('ACP IT Solutions AG');
    expect(doc.awards[0]?.value).toBe(45600);
    expect(doc.awards[0]?.currency).toBe('EUR');
  });

  it('drops EU-directive notices that overlap TED', () => {
    const eu = read('de-export.json');
    eu['notice.csv'][0].procedureLegalBasis = '32014L0024';
    expect(parseDeExport(eu)).toEqual([]);
  });
});

describe('parseFrBoamp', () => {
  it('keeps a national FNS notice and reads CPV from donnees', () => {
    const doc = parseFrBoamp(read('fr-boamp.json'));
    expect(doc?.source).toBe('fr');
    expect(doc?.sourceRef).toBe('fr:26-92958');
    expect(doc?.buyerName).toBe('Syndicat Mixte e-Collectivités');
    expect(doc?.cpvs).toContain('48000000');
    expect(doc?.url).toBe('https://www.boamp.fr/pages/avis/?q=idweb:26-92958');
    expect(doc?.deadline).toBe('2026-10-14');
  });

  it('skips JOUE notices that are the TED publication', () => {
    const row = read('fr-boamp.json');
    row.famille = 'JOUE';
    expect(parseFrBoamp(row)).toBeNull();
  });
});

describe('parseNlTenderNed', () => {
  it('keeps a national notice and leaves a missing amount null', () => {
    const doc = parseNlTenderNed(read('nl-tenderned.json'));
    expect(doc?.sourceRef).toBe('nl:454691');
    expect(doc?.buyerName).toContain('Bedrijfsvoeringspartner');
    expect(doc?.cpvs).toContain('72260000');
    expect(doc?.url).toBe('https://www.tenderned.nl/aankondigingen/overzicht/454691');
    expect(doc?.estimatedValue).toBeNull();
  });

  it('skips European notices', () => {
    const row = read('nl-tenderned.json');
    row.nationaalOfEuropeesCode = { code: 'EU', omschrijving: 'Europees' };
    expect(parseNlTenderNed(row)).toBeNull();
  });
});

describe('parsePlBzp', () => {
  it('keeps a below-EU BZP notice and extracts the CPV code', () => {
    const doc = parsePlBzp(read('pl-bzp.json'));
    expect(doc?.sourceRef).toBe('pl:2026/BZP 00590303/01');
    expect(doc?.buyerCountry).toBe('PL');
    expect(doc?.cpvs[0]).toMatch(/^72/);
    expect(doc?.deadline).toBe('2026-12-18');
    expect(doc?.estimatedValue).toBeNull();
  });

  it('skips notices that are not below the EU threshold', () => {
    const row = read('pl-bzp.json');
    row.isTenderAmountBelowEU = false;
    expect(parsePlBzp(row)).toBeNull();
  });
});

describe('parseLvIub', () => {
  it('keeps a law-9 notice and the declared winner amount', () => {
    const doc = parseLvIub(read('lv-iub.json'));
    expect(doc?.sourceRef).toBe('lv:7a3c0e02-3ffe-41e6-be4d-a80bb46c2ed7');
    expect(doc?.cpvs).toContain('72230000-6');
    expect(doc?.awards[0]?.winnerName).toBe('SIA "Apptron"');
    expect(doc?.awards[0]?.value).toBe(31000);
    expect(doc?.awards[0]?.awardDate).toBe('2025-03-26');
  });

  it('skips above-threshold PIL notices that overlap TED', () => {
    const row = read('lv-iub.json');
    row.procedureLegalBasis = 'pil-over';
    expect(parseLvIub(row)).toBeNull();
  });
});

describe('parseGrKhmdhs', () => {
  it('keeps a below-threshold notice and uses the amount without VAT', () => {
    const doc = parseGrKhmdhs(read('gr-khmdhs.json'));
    expect(doc?.sourceRef).toBe('gr:26PROC020478977');
    expect(doc?.buyerName).toContain('ΥΠΟΥΡΓΕΙΟ');
    expect(doc?.cpvs.some((c) => c.startsWith('72'))).toBe(true);
    expect(doc?.estimatedValue).toBe(40000);
    expect(doc?.currency).toBe('EUR');
  });

  it('skips above-threshold legal contexts', () => {
    const row = read('gr-khmdhs.json');
    row.legalContext = { key: '4', value: 'άνω των ορίων' };
    expect(parseGrKhmdhs(row)).toBeNull();
  });
});

describe('parsePtBase', () => {
  it('keeps a CPV 72 contract and applies amount hygiene', () => {
    const doc = parsePtBase(read('pt-base.json'));
    expect(doc?.sourceRef).toBe('pt:12014814');
    expect(doc?.buyerName).toContain('Universidade Politécnica de Coimbra');
    expect(doc?.cpvs[0]).toMatch(/^72/);
    expect(doc?.awards[0]?.winnerName).toContain('XpertGo');
    expect(doc?.awards[0]?.value).toBe(9000);
    expect(contractAmount(0)).toBeNull();
  });

  it('stores a zero contract price as null', () => {
    const row = read('pt-base.json');
    row.precoContratual = 0;
    expect(parsePtBase(row)?.awards[0]?.value).toBeNull();
  });
});
