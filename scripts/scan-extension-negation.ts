// Scan the extension-negation fixture corpus. Read-only; no database.
//
//   npx tsx scripts/scan-extension-negation.ts

import { hasExplicitExtensionTerms, isNegatedExtensionText } from '../src/domain/extension-options.js';
import { NEGATIVE_EXTENSION_TEXTS, POSITIVE_EXTENSION_TEXTS } from '../test/fixtures/extension-negation-corpus.js';

let failed = 0;

for (const text of NEGATIVE_EXTENSION_TEXTS) {
  const negated = isNegatedExtensionText(text);
  const high = hasExplicitExtensionTerms({
    allowed: true,
    max_extensions: 1,
    extension_months: null,
    text,
  });
  const ok = negated && !high;
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK' : 'FAIL'} negative  ${JSON.stringify(text)}`);
}

for (const text of POSITIVE_EXTENSION_TEXTS) {
  const negated = isNegatedExtensionText(text);
  const high = hasExplicitExtensionTerms({
    allowed: true,
    max_extensions: 1,
    extension_months: 12,
    text,
  });
  const ok = !negated && high;
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK' : 'FAIL'} positive  ${JSON.stringify(text)}`);
}

if (failed > 0) {
  console.error(`extension negation corpus failed: ${failed}`);
  process.exit(1);
}
console.log(`extension negation corpus passed: ${NEGATIVE_EXTENSION_TEXTS.length + POSITIVE_EXTENSION_TEXTS.length}`);
