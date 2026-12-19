# German below-threshold source evaluation

Date of first evaluation: 18 December 2026.
Date of 90-day recheck: 18 December 2026.

## Decision

**Index** the German national publication feed.

The source is official and reusable (CC0). A seven-day sample in mid-December
2026 was too thin (4 national CPV 48/72 notices). A 90-day recheck from
2026-09-19 to 2026-12-17 found enough national CPV 48/72 volume to index.
The seven-day sample is not the coverage decision.

## Source

- Portal: [oeffentlichevergabe.de](https://oeffentlichevergabe.de) —
  Bekanntmachungsservice / Datenservice Öffentlicher Einkauf.
- Open Data API: `GET https://oeffentlichevergabe.de/api/notice-exports?pubDay=YYYY-MM-DD&format=csv.zip`
- Documentation: [Open Data Richtlinie](https://oeffentlichevergabe.de/ui/en/Open-Data-Richtlinie)
  and the [Open Data swagger](https://oeffentlichevergabe.de/documentation/swagger-ui/opendata/index.html).

## License

The Open Data Richtlinie states that the published data is under
**Creative Commons CC Zero**:
https://opendefinition.org/licenses/cc-zero/

Reuse, including commercial reuse, is allowed. Attribution is still good
practice; the license does not require it.

## CPV cut

Keep the same product cut as TED and the public radar: **CPV divisions 48
and 72 only**.

National below-threshold notices are those whose `procedureLegalBasis` is
not an EU directive (`320…`). EU-directive notices in this feed overlap TED
and are skipped. Empty legal basis is kept: the 90-day sample showed those
rows are legacy national notices with numeric identifiers, not TED
publications.

## Seven-day sample (not the decision)

| Publication day (Europe/Berlin) | Notices in export | CPV 48/72 notices | National (non-`320…`) CPV 48/72 |
|---|---:|---:|---:|
| 2026-12-11 | 720 | 61 | 1 |
| 2026-12-12 | 159 | 17 | 0 |
| 2026-12-13 | 654 | 39 | 0 |
| 2026-12-14 | 72 | 1 | 0 |
| 2026-12-15 | 386 | 13 | 1 |
| 2026-12-16 | 1180 | 76 | 0 |
| 2026-12-17 | 802 | 62 | 2 |
| **Seven-day total** | **3973** | **269** | **4** |

December was thin. October and November were not.

## Ninety-day recheck

Window: 2026-09-19 through 2026-12-17 (90/90 daily exports downloaded).

| Slice | Count |
|---|---:|
| Notices in export | 67,365 |
| Any CPV 48/72 | 3,982 |
| Main CPV 48/72 | 3,522 |
| National any-CPV 48/72 | 866 |
| National main-CPV 48/72 | 816 |
| National main CPV 48/72 competition or result | 807 |
| Explicit national legal bases | 316 (`de-vol` 153, `de-uvgo` 111, `other` 26, `de-vob` 25, `de-hhr` 1) |
| Empty legal basis, national CPV 48/72 | 550 |

These counts are sample facts from the live exports, not a portal-wide
coverage percentage.

## Indexing rules

- Source code `de`.
- Provenance `{ source, source_ref, url }` with explicit nulls.
- Zero, negative or non-numeric amounts stored as null.
- A contract that also appears on TED is marked duplicate; the national row
  is preferred over TED.
- Ingest stays behind `NATIONAL_ENABLED`, same pattern as PLACSP.
