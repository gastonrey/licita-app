/** Normalized national notice shared by every below-threshold adapter. */
export interface NationalAward {
  sourceRef: string;
  winnerName: string | null;
  winnerNif: string | null;
  winnerCountry: string | null;
  value: number | null;
  currency: string | null;
  awardDate: string | null;
  lot: string | null;
}

export interface NationalNotice {
  source: string;
  sourceRef: string;
  noticeType: string | null;
  publicationDate: string | null;
  deadline: string | null;
  title: string | null;
  description: string | null;
  buyerName: string;
  buyerCountry: string;
  buyerNif: string | null;
  cpvs: string[];
  nuts: string | null;
  url: string | null;
  estimatedValue: number | null;
  currency: string | null;
  procedureType: string | null;
  durationMonths: number | null;
  startDate: string | null;
  endDate: string | null;
  awards: NationalAward[];
  raw: unknown;
}
