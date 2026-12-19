export const NATIONAL_SOURCE_CODES = ['de', 'fr', 'nl', 'pl', 'lv', 'gr', 'pt'] as const;
export type NationalSourceCode = (typeof NATIONAL_SOURCE_CODES)[number];

export interface NationalSourceMeta {
  code: NationalSourceCode;
  name: string;
  baseUrl: string;
  licenseNote: string;
  country: string;
}

export const NATIONAL_SOURCES: Record<NationalSourceCode, NationalSourceMeta> = {
  de: {
    code: 'de',
    name: 'oeffentlichevergabe.de Bekanntmachungsservice',
    baseUrl: 'https://oeffentlichevergabe.de',
    licenseNote:
      'Open Data under Creative Commons CC Zero (https://oeffentlichevergabe.de/ui/en/Open-Data-Richtlinie).',
    country: 'DE',
  },
  fr: {
    code: 'fr',
    name: 'BOAMP (Bulletin officiel des annonces des marchés publics)',
    baseUrl: 'https://www.boamp.fr',
    licenseNote:
      'Licence Ouverte / Open Licence 2.0. Attribute DILA and the BOAMP dataset (https://www.data.gouv.fr/datasets/boamp/).',
    country: 'FR',
  },
  nl: {
    code: 'nl',
    name: 'TenderNed',
    baseUrl: 'https://www.tenderned.nl',
    licenseNote:
      'CC0 1.0 (https://data.overheid.nl/dataset/aankondigingen-van-overheidsopdrachten---tenderned).',
    country: 'NL',
  },
  pl: {
    code: 'pl',
    name: 'Biuletyn Zamówień Publicznych (BZP)',
    baseUrl: 'https://ezamowienia.gov.pl',
    licenseNote:
      'Official BZP API is free, public, and does not require an additional license (https://ezamowienia.gov.pl/pl/integracja/).',
    country: 'PL',
  },
  lv: {
    code: 'lv',
    name: 'Iepirkumu uzraudzības birojs (IUB)',
    baseUrl: 'https://open.iub.gov.lv',
    licenseNote:
      'CC0 1.0 (https://data.gov.lv/dati/dataset/publisko-iepirkumu-pazinojumi).',
    country: 'LV',
  },
  gr: {
    code: 'gr',
    name: 'KHMDHS Open Data',
    baseUrl: 'https://cerpp.eprocurement.gov.gr',
    licenseNote:
      'CC BY 4.0 (https://cerpp.eprocurement.gov.gr/khmdhs-opendata/help). Attribute KHMDHS.',
    country: 'GR',
  },
  pt: {
    code: 'pt',
    name: 'Portal BASE (IMPIC)',
    baseUrl: 'https://www.base.gov.pt',
    licenseNote:
      'Public domain / domínio público on dados.gov.pt (Contratos Públicos – Portal Base – IMPIC).',
    country: 'PT',
  },
};

export function isNationalSource(code: string): code is NationalSourceCode {
  return (NATIONAL_SOURCE_CODES as readonly string[]).includes(code);
}
