/** Broad positive/negative extension phrasings for ES/EN/DE/FR/IT/PT/NL/PL. */

export const NEGATIVE_EXTENSION_TEXTS = [
  // Live misses, verbatim
  'No procede la prórroga',
  'No se prevén prórrogas del contrato.',
  'Se prevén prórrogas: No.',
  'The contract is not subject to renewal.',
  'Keine Verlängerungsoptionen',
  'Ohne Verlängerungsoption',
  'Eine Verlängerung ist nicht vorgesehen.',
  'No se prevén ampliaciones de plazo en la ejecución del contrato.',
  // ES
  'No se admite prórroga',
  'Sin posibilidad de prórroga',
  'No habrá prórrogas',
  'Prórrogas: No',
  // EN
  'No extensions are permitted',
  'The contract cannot be extended',
  'Renewal: No',
  'Variants: No',
  'No renewal option',
  // DE
  'keine Verlängerung',
  'Eine Verlängerung ist ausgeschlossen',
  // FR
  'Aucune prolongation',
  'Pas de reconduction',
  'Reconduction : non',
  // IT
  'Nessuna proroga',
  'Non è previsto il rinnovo',
  'Proroga: No',
  // PT
  'Não se admite prorrogação',
  'Sem prorrogação',
  // NL
  'Geen verlenging',
  'Verlenging: nee',
  // PL
  'Nie przewiduje się przedłużenia',
  'Brak przedłużenia',
] as const;

export const POSITIVE_EXTENSION_TEXTS = [
  'Se prevé una prórroga de 12 meses',
  'may be renewed twice',
  'Verlängerung um 1 Jahr möglich',
  'Drie maal 12 maanden.',
  'Two optional extensions of 12 months',
  'Possibilité de reconduction pour 12 mois',
  'Proroga di 12 mesi prevista',
  'Prorrogação de 12 meses prevista',
  'Verlenging met 12 maanden mogelijk',
  'Możliwe przedłużenie o 12 miesięcy',
  'El contrato podrá prorrogarse por un año',
  'Se prevé una ampliación de plazo de 12 meses',
  // Clauses matching the live SQL false positives: these allow extensions.
  'Die Vertragslaufzeit beginnt mit Zuschlagserteilung und endet nach Ablauf von 2 (zwei) Jahren. Die Vertragslaufzeit verlängert sich jeweils automatisch um 1 (ein) weiteres Jahr, sofern nicht der Auftraggeber der Vertragsverlängerung mit einer Frist von 6 (sechs) Monaten zum Ablauf des laufenden Vertragsjahres widerspricht. Eine Verlängerung der Vertragslaufzeit gemäß Satz 1 erfolgt höchstens 2 (zwei) Mal, das heißt, eine Vertragsverlängerung über eine Gesamtlaufzeit von 4 (vier) Jahren hinaus erfolgt nicht.',
  'El plazo de vigencia del contrato será desde la fecha de su formalización, hasta el 31 de diciembre de 2025, sin perjuicio de las prórrogas que pudieran pactarse, previo acuerdo escrito de las partes.',
  'Neben dem Kauf der Software, wird ein Vertrag über die Pflege und Support für vier Jahre geschlossen. Der Vertrag verlängert sich automatisch um ein Jahr, sofern nicht die Auftragsgeberin, der Vertragsverlängerung, mit einer Frist von zwei Monaten vor Ablauf der jeweiligen Verlängerung widerspricht. Aus vergaberechtlichen Gründen ist der Auftraggeber grundsätzlich gehalten, die Vertragsleistung nach vier Jahren neu zu vergeben. Insoweit muss der Auftragnehmer mit einer entsprechenden ordentlichen Kündigung rechnen.',
  'Die Vertragslaufzeit dieses Rahmenvertrages beginnt am 01.01.2027 und hat eine Laufzeit von zwei Jahren. Nach Ablauf dieser Laufzeit verlängert sich der Rahmenvertrag zweimal automatisch um jeweils ein weiteres Jahr, wenn nicht der Auftraggeber spätestens drei (3) Monate vor Ablauf der jeweiligen Vertragslaufzeit die Nichtverlängerung des Rahmenvertrages in Textform anzeigt. Ohne Anzeige der Nichtverlängerung endet der Vertrag folglich spätestens am 31.12.2030.',
  // Short forms of the same German renewal-unless construction: the negator
  // sits within the negation window of "verlängert" and must stay positive.
  'Der Vertrag verlängert sich um ein Jahr, wenn nicht der Auftraggeber die Nichtverlängerung anzeigt.',
  'Der Vertrag verlängert sich um ein Jahr, falls nicht der Auftraggeber die Nichtverlängerung erklärt.',
] as const;
