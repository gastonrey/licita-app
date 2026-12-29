import { describe, expect, it } from 'vitest';
import { contractSignals } from '../../src/forecast/signals.js';
import { hasExplicitExtensionTerms, isNegatedExtensionText } from '../../src/domain/extension-options.js';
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
});
