# German below-threshold source evaluation

Date of evaluation: 18 December 2026.

## Decision

**Do not index** the German national publication feed in this change.

The source is official and reusable. The CPV 48/72 slice that TED does not
already cover is too thin, on the sampled days, to claim German
below-threshold IT coverage. Indexing it now would mostly duplicate TED and
would invite a coverage claim the counts do not support.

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

If this source is indexed later, keep the same product cut as TED and the
public radar: **CPV divisions 48 and 72 only**. Do not ingest the rest of
the German notice stream.

National below-threshold notices are those whose `procedureLegalBasis` is
not an EU directive (`320…`). EU-directive notices in this feed overlap TED.

## Sample counts (not a coverage claim)

These counts are from the live CSV exports. They are sample facts, not a
portal-wide volume.

| Publication day (Europe/Berlin) | Notices in export | CPV 48/72 notices | National (non-`320…`) CPV 48/72 |
|---|---:|---:|---:|
| 2026-12-11 | 720 | 61 | 1 (`de-uvgo`, `cn-standard` change) |
| 2026-12-12 | 159 | 17 | 0 |
| 2026-12-13 | 654 | 39 | 0 |
| 2026-12-14 | 72 | 1 | 0 |
| 2026-12-15 | 386 | 13 | 1 (`other`, `cn-standard` competition) |
| 2026-12-16 | 1180 | 76 | 0 |
| 2026-12-17 | 802 | 62 | 2 (`pmc` consultation, `can-modif`) |
| **Seven-day total** | **3973** | **269** | **4** |

On 2026-12-17 the CPV 48/72 legal bases were 52× `32014L0024`, 7×
`32014L0025`, 1× `32009L0081`, and 2× `other`. The same day's full export
did contain national bases (`de-vob` 14, `de-uvgo` 13, `other` 6, `de-hhr` 1),
but those rows were almost entirely outside CPV 48/72.

Destatis 2024 reports that about 88% of German contracts were below the EU
threshold. That national fact does not mean this Open Data feed currently
publishes a usable CPV 48/72 below-threshold stream.

## Why the bar is not met

The competitive plan indexes a German below-threshold source only after the
TED renewal signal is usable, and only when the source is officially
reusable. The license test passes. The coverage test does not: in the
sampled week, 265 of 269 CPV 48/72 notices were EU-directive notices already
in the TED harvest, and only two national rows were competition or change
contract notices.

`/data` and `/status` therefore continue to report TED and PLACSP only. No
German record counts are published.

## What would reopen indexing

A later sample in which national CPV 48/72 competition or result notices
appear in useful volume, with the same provenance and explicit nulls as TED
and PLACSP. Until then the German below-threshold gap stays documented and
unindexed.
