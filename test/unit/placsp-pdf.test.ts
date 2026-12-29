import { describe, expect, it } from 'vitest';
import {
  extractPlacspDocumentRefs,
  mergePdfExtraction,
  parsePlacspPdfPages,
  parseSpanishDate,
  MAX_QUOTE_CHARS,
} from '../../src/ingest/placsp-pdf.js';
import { contractSignals } from '../../src/forecast/signals.js';
import { buildRenewalCountQuery, radarPreviewQuerySchema } from '../../src/api/routes/radar.js';

const DOC = {
  url: 'https://contrataciondelestado.es/FileSystem/servlet/GetDocumentByIdServlet?DocumentIdParam=TEST',
  document_type: 'pcap' as const,
  document_name: 'PCAP_TEST.pdf',
};

describe('PLACSP PDF parser — document URL prioritization', () => {
  it('prioritizes formalización > cuadro de características > PCAP > PPT and skips non-PDF extensions', () => {
    const raw = {
      entry: {
        'cac-place-ext:ContractFolderStatus': {
          'cac:TechnicalDocumentReference': {
            'cbc:ID': 'PPT_tecnico.pdf',
            'cac:Attachment': { 'cac:ExternalReference': { 'cbc:URI': 'https://contrataciondelestado.es/doc/ppt' } },
          },
          'cac:LegalDocumentReference': {
            'cbc:ID': 'PCAP_general.pdf',
            'cac:Attachment': { 'cac:ExternalReference': { 'cbc:URI': 'https://contrataciondelestado.es/doc/pcap' } },
          },
          'cac:AdditionalDocumentReference': [
            {
              'cbc:ID': 'Cuadro de Caracteristicas.pdf',
              'cac:Attachment': { 'cac:ExternalReference': { 'cbc:URI': 'https://contrataciondelestado.es/doc/ccc' } },
            },
            {
              'cbc:ID': 'Anexo_precios.xlsx',
              'cac:Attachment': { 'cac:ExternalReference': { 'cbc:URI': 'https://contrataciondelestado.es/doc/xlsx' } },
            },
          ],
          'cac-place-ext:GeneralDocument': [
            {
              'cac-place-ext:GeneralDocumentDocumentReference': {
                'cbc:ID': 'Documento de formalizacion del contrato.pdf',
                'cac:Attachment': {
                  'cac:ExternalReference': {
                    'cbc:URI': 'https://contrataciondelestado.es/doc/form',
                    'cbc:FileName': 'Documento de formalización del contrato.pdf',
                  },
                },
              },
            },
          ],
        },
      },
    };
    const refs = extractPlacspDocumentRefs(raw);
    expect(refs.map((r) => r.document_type)).toEqual(['formalizacion', 'pcap', 'pcap', 'ppt']);
    expect(refs[0].url).toBe('https://contrataciondelestado.es/doc/form');
    expect(refs[1].url).toBe('https://contrataciondelestado.es/doc/ccc');
    expect(refs.some((r) => r.url.endsWith('/xlsx'))).toBe(false);
  });
});

describe('PLACSP PDF parser — real Spanish PCAP / formalización clauses', () => {
  it('extracts explicit start+end date and keeps a negative extension clause at medium', () => {
    const pages = [
      'ÍNDICE\n8.- DURACIÓN DEL CONTRATO ............ 9',
      '8.- DURACIÓN DEL CONTRATO Y PLAZO DE EJECUCIÓN. La duración del contrato será desde el día 30 de diciembre de 2026 hasta el día 31 de mayo de 2029, sin posibilidad de prórroga.',
    ];
    const parsed = parsePlacspPdfPages(pages, DOC);
    expect(parsed.timing).not.toBeNull();
    expect(parsed.timing?.start_date).toBe('2026-12-30');
    expect(parsed.timing?.end_date).toBe('2029-05-31');
    expect(parsed.timing?.provenance.page).toBe(2);
    expect(parsed.timing?.provenance.clause_quote.length).toBeLessThanOrEqual(MAX_QUOTE_CHARS);
    expect(parsed.extensions?.allowed).toBe(false);
    expect(parsed.extensions?.max_extensions).toBe(0);

    const merged = mergePdfExtraction(null, parsed);
    const [sig] = contractSignals({
      contract_id: 1, buyer_id: 1, company_id: 1, cpv: '72000000', framework: false,
      end_date: '2027-11-30', award_date: '2026-11-30', explicit_end_date: null, explicit_start_date: null,
      start_date: '2026-11-30', duration_months: 12, extension_options: merged,
      source_ref: 'placsp:1', tender_source_ref: 'placsp:1',
    });
    expect(sig.confidence).toBe('medium');
    expect(String(sig.basis.confidence_rule)).not.toMatch(/explicit extension terms/);
    expect(sig.basis.rule).toBe('pdf_explicit_end_date');
    expect(sig.basis.end_date).toBe('2029-05-31');
    expect((sig.basis.provenance as any).document_url).toBe(DOC.url);
    expect((sig.basis.provenance as any).page).toBe(2);
  });

  it('extracts explicit start date + duration + extension clause -> upgrades signal to high', () => {
    const pages = [
      '9. Duración del contrato/Plazo de Ejecución 12 meses, desde el 1 de mayo de 2026, o desde el día siguiente a la fecha de formalización del contrato si ésta fuera posterior (cláusula 3)',
      '10. Posibilidad de prórroga: servicios de prestación sucesiva, prórrogas con una duración de 12 meses cada una (cláusula 3).',
    ];
    const parsed = parsePlacspPdfPages(pages, DOC);
    expect(parsed.timing?.start_date).toBe('2026-05-01');
    expect(parsed.timing?.duration_months).toBe(12);
    expect(parsed.extensions?.allowed).toBe(true);
    expect(parsed.extensions?.extension_months).toBe(12);

    const merged = mergePdfExtraction(null, parsed);
    const [sig] = contractSignals({
      contract_id: 2, buyer_id: 1, company_id: 1, cpv: '72000000', framework: false,
      end_date: '2027-05-01', award_date: '2026-04-20', explicit_end_date: null, explicit_start_date: null,
      start_date: '2026-05-01', duration_months: 12, extension_options: merged,
      source_ref: 'placsp:2', tender_source_ref: 'placsp:2',
    });
    expect(sig.confidence).toBe('high');
    expect(sig.basis.rule).toBe('pdf_explicit_start_and_duration');
  });

  it('extracts formalization-anchored duration + positive annual extensions -> upgrades signal to medium', () => {
    const pages = [
      '6.1 Duración del contrato El plazo de duración del contrato será de DOS (2) años a contar desde el día siguiente a la fecha de formalización del mismo. 6.2 Prórroga del contrato Dicho plazo podrá prorrogarse con una o varias prórrogas anuales antes de su finalización con una duración máxima de TRES (3) AÑOS.',
    ];
    const parsed = parsePlacspPdfPages(pages, DOC);
    expect(parsed.timing?.duration_months).toBe(24);
    expect(parsed.timing?.starts_from_formalization).toBe(true);
    expect(parsed.extensions?.allowed).toBe(true);
    expect(parsed.extensions?.extension_months).toBe(36);

    const merged = mergePdfExtraction(null, parsed);
    const [sig] = contractSignals({
      contract_id: 3, buyer_id: 1, company_id: 1, cpv: '72000000', framework: false,
      end_date: '2027-10-29', award_date: '2025-10-29', explicit_end_date: null, explicit_start_date: null,
      start_date: '2025-10-29', duration_months: 24, extension_options: merged,
      source_ref: 'placsp:3', tender_source_ref: 'placsp:3',
    });
    expect(sig.confidence).toBe('medium');
    expect(sig.basis.rule).toBe('pdf_verified_duration_and_extensions');
  });

  it('recognizes explicit negative extensions (PRÓRROGAS: NO / No se prevén prórrogas)', () => {
    const pages = [
      'C. PLAZO DE EJECUCIÓN El plazo de ejecución del presente AM será de 1 año desde su formalización. PRÓRROGAS: NO.',
    ];
    const parsed = parsePlacspPdfPages(pages, DOC);
    expect(parsed.timing?.duration_months).toBe(12);
    expect(parsed.extensions?.allowed).toBe(false);
    expect(parsed.extensions?.max_extensions).toBe(0);
  });

  it('guards against false positives: publication/BOE/LCSP dates, 1-month start deadlines, and 2-month preaviso', () => {
    const pages = [
      'Plazo de ejecución conforme a la Ley 9/2017, de 8 de noviembre, publicado en el BOE el 15 de marzo de 2026. Fecha límite de presentación de ofertas hasta el 30 de abril de 2026.',
      'Relativo al plazo de ejecución, en el plazo máximo de un mes desde la formalización del presente contrato. La prórroga deberá comunicarse con un preaviso de 2 meses de antelación.',
      'DURACIÓN DEL CONTRATO ................................... 14',
    ];
    const parsed = parsePlacspPdfPages(pages, DOC);
    expect(parsed.timing).toBeNull();
    expect(parsed.extensions).toBeNull();
  });

  it('parses Spanish long, slash, and ISO dates and rejects invalid calendar dates', () => {
    expect(parseSpanishDate('1 de mayo de 2026')).toBe('2026-05-01');
    expect(parseSpanishDate('31/12/2027')).toBe('2027-12-31');
    expect(parseSpanishDate('2028-02-29')).toBe('2028-02-29');
    expect(parseSpanishDate('31 de febrero de 2026')).toBeNull();
  });
});

describe('Phase 2 — Radar default min_confidence=medium', () => {
  it('defaults radarPreviewQuerySchema to medium and allows explicit opt-in to low', () => {
    const qDefault = radarPreviewQuerySchema.parse({});
    expect(qDefault.min_confidence).toBe('medium');
    const sqlDefault = buildRenewalCountQuery(qDefault);
    expect(sqlDefault.text).toContain('CASE fs.confidence');
    expect(sqlDefault.values).toContain(2);

    const qLow = radarPreviewQuerySchema.parse({ min_confidence: 'low' });
    expect(qLow.min_confidence).toBe('low');
    expect(buildRenewalCountQuery(qLow).text).not.toContain('CASE fs.confidence');
  });
});
