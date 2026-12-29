import { describe, expect, it } from 'vitest';
import { contractSignals } from '../../src/forecast/signals.js';
import {
  hasExplicitExtensionTerms,
  isNegatedExtensionText,
  parseFreeTextExtensionOptions,
} from '../../src/domain/extension-options.js';
import { NEGATIVE_EXTENSION_TEXTS, POSITIVE_EXTENSION_TEXTS } from '../../src/domain/extension-negation-corpus.js';

describe('extension negation scope', () => {
  it.each(NEGATIVE_EXTENSION_TEXTS)('treats %s as a negated extension', (text) => {
    expect(isNegatedExtensionText(text)).toBe(true);
    expect(
      hasExplicitExtensionTerms({
        allowed: true,
        max_extensions: 1,
        extension_months: null,
        text,
      }),
    ).toBe(false);
    const [signal] = contractSignals({
      contract_id: 1,
      buyer_id: 1,
      company_id: 1,
      cpv: '72000000',
      framework: false,
      end_date: '2027-06-29',
      award_date: '2024-07-04',
      explicit_end_date: '2027-06-29',
      start_date: '2023-08-01',
      duration_months: null,
      extension_options: { allowed: true, max_extensions: 1, extension_months: null, text },
      source_ref: 'neg-1',
      tender_source_ref: 'neg-1',
    });
    expect(signal.confidence).toBe('medium');
    expect(String(signal.basis.confidence_rule)).not.toMatch(/explicit extension terms/);
  });

  it.each(POSITIVE_EXTENSION_TEXTS)('keeps %s as positive extension evidence', (text) => {
    expect(isNegatedExtensionText(text)).toBe(false);
    expect(
      hasExplicitExtensionTerms({
        allowed: true,
        max_extensions: 1,
        extension_months: 12,
        text,
      }),
    ).toBe(true);
  });

  it('does not keep high confidence for signal 6043533 negated ampliación text', () => {
    const text = 'No se prevén ampliaciones de plazo en la ejecución del contrato.';
    expect(isNegatedExtensionText(text)).toBe(true);
    expect(
      hasExplicitExtensionTerms({
        allowed: true,
        max_extensions: null,
        extension_months: null,
        text,
      }),
    ).toBe(false);
    const [signal] = contractSignals({
      contract_id: 1,
      buyer_id: 1,
      company_id: 1,
      cpv: '72000000',
      framework: false,
      end_date: '2027-06-29',
      award_date: '2024-07-04',
      explicit_end_date: '2027-06-29',
      start_date: '2023-08-01',
      duration_months: null,
      extension_options: { allowed: true, max_extensions: null, extension_months: null, text },
      source_ref: '6043533',
      tender_source_ref: '6043533',
    });
    expect(signal.confidence).toBe('medium');
    expect(String(signal.basis.confidence_rule)).not.toMatch(/explicit extension terms/);
  });

  it.each([
    'No se admite prolongación',
    'Sin extensión del plazo',
    'No habrá ampliaciones',
  ])('treats Spanish synonym %s as a negated extension', (text) => {
    expect(isNegatedExtensionText(text)).toBe(true);
    expect(
      hasExplicitExtensionTerms({
        allowed: true,
        max_extensions: null,
        extension_months: null,
        text,
      }),
    ).toBe(false);
  });

  it.each([
    [
      6080810,
      'Die Vertragslaufzeit beginnt mit Zuschlagserteilung und endet nach Ablauf von 2 (zwei) Jahren. Die Vertragslaufzeit verlängert sich jeweils automatisch um 1 (ein) weiteres Jahr, sofern nicht der Auftraggeber der Vertragsverlängerung mit einer Frist von 6 (sechs) Monaten zum Ablauf des laufenden Vertragsjahres widerspricht. Eine Verlängerung der Vertragslaufzeit gemäß Satz 1 erfolgt höchstens 2 (zwei) Mal, das heißt, eine Vertragsverlängerung über eine Gesamtlaufzeit von 4 (vier) Jahren hinaus erfolgt nicht.',
    ],
    [
      6221542,
      'El plazo de vigencia del contrato será desde la fecha de su formalización, hasta el 31 de diciembre de 2025, sin perjuicio de las prórrogas que pudieran pactarse, previo acuerdo escrito de las partes.',
    ],
    [
      6233336,
      'Neben dem Kauf der Software, wird ein Vertrag über die Pflege und Support für vier Jahre geschlossen. Der Vertrag verlängert sich automatisch um ein Jahr, sofern nicht die Auftragsgeberin, der Vertragsverlängerung, mit einer Frist von zwei Monaten vor Ablauf der jeweiligen Verlängerung widerspricht. Aus vergaberechtlichen Gründen ist der Auftraggeber grundsätzlich gehalten, die Vertragsleistung nach vier Jahren neu zu vergeben. Insoweit muss der Auftragnehmer mit einer entsprechenden ordentlichen Kündigung rechnen.',
    ],
    [
      6297222,
      'Die Vertragslaufzeit dieses Rahmenvertrages beginnt am 01.01.2027 und hat eine Laufzeit von zwei Jahren. Nach Ablauf dieser Laufzeit verlängert sich der Rahmenvertrag zweimal automatisch um jeweils ein weiteres Jahr, wenn nicht der Auftraggeber spätestens drei (3) Monate vor Ablauf der jeweiligen Vertragslaufzeit die Nichtverlängerung des Rahmenvertrages in Textform anzeigt. Ohne Anzeige der Nichtverlängerung endet der Vertrag folglich spätestens am 31.12.2030.',
    ],
    [
      6297222,
      'Der Vertrag verlängert sich um ein Jahr, wenn nicht der Auftraggeber die Nichtverlängerung anzeigt.',
    ],
    [
      6297222,
      'Der Vertrag verlängert sich um ein Jahr, falls nicht der Auftraggeber die Nichtverlängerung schriftlich erklärt.',
    ],
  ] as const)('keeps live signal %s allowed and high', (_id, text) => {
    expect(isNegatedExtensionText(text)).toBe(false);
    expect(
      hasExplicitExtensionTerms({
        allowed: true,
        max_extensions: null,
        extension_months: null,
        text,
      }),
    ).toBe(true);
    const [signal] = contractSignals({
      contract_id: 1,
      buyer_id: 1,
      company_id: 1,
      cpv: '72000000',
      framework: false,
      end_date: '2027-06-29',
      award_date: '2024-07-04',
      explicit_end_date: '2027-06-29',
      start_date: '2023-08-01',
      duration_months: null,
      extension_options: { allowed: true, max_extensions: 1, extension_months: null, text },
      source_ref: String(_id),
      tender_source_ref: String(_id),
    });
    expect(signal.confidence).toBe('high');
    expect(String(signal.basis.confidence_rule)).toMatch(/explicit extension terms/);
  });

  it('keeps short German wenn/falls-nicht auto-renewal clauses allowed on free-text parsing', () => {
    const texts = [
      'Der Vertrag verlängert sich um ein Jahr, wenn nicht der Auftraggeber die Nichtverlängerung anzeigt.',
      'Der Vertrag verlängert sich um ein Jahr, falls nicht der Auftraggeber die Nicht-Verlängerung erklärt.',
    ];
    for (const text of texts) {
      expect(isNegatedExtensionText(text), text).toBe(false);
      expect(parseFreeTextExtensionOptions([text])?.allowed, text).toBe(true);
    }
    // Real negations must keep their original verdict.
    for (const neg of [
      'keine Verlängerung',
      'Eine Verlängerung ist nicht vorgesehen.',
      'Ohne Verlängerungsoption',
    ]) {
      expect(isNegatedExtensionText(neg), neg).toBe(true);
    }
  });
});
