# Brand / domain decision

**Status:** decided / recorded — **2026-12-17** (Europe/Madrid). Supersedes the 2026-12-06 Relicita brand decision.

## Decision

| Choice | Outcome |
|---|---|
| Public host | Keep **eutendersai.com** (and `api.eutendersai.com`) as the permanent public host |
| Product brand | **EU Tenders AI** is the product brand (UI, titles, JSON-LD `Organization.name`) |
| Previous brand | Relicita is retired from user-facing copy. There is no `relicita.` host to migrate |
| Locale | English at `/`. Spanish at `/es`. Legacy `/en` URLs 301 to the English equivalents |
| Machine / catalog ids | Unchanged — see table below |

Entity annotation for listings and schema: “EU Tenders AI on eutendersai.com”.

Independence disclaimer, shown in the footer and on About: “EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.”

## Recorded state (intentional)

| Layer | Value |
|---|---|
| Product brand (UI, titles, JSON-LD `Organization.name`) | **EU Tenders AI** |
| Public HTML host | **eutendersai.com** (and `api.eutendersai.com`) |
| Contact mailbox | `hola@eutendersai.com` |
| Default mail From | `EU Tenders AI <hola@eutendersai.com>` after Resend domain verification |
| MCP / registry machine ids | `licita`, `io.github.gastonrey/licita-app` |
| Package name | `licita-agent` |
| x402 Bazaar `serviceName` | `Licita` (catalog stability) |
| TED harvest | EU-wide award notices (all buyer countries) |

TED is the primary EU source in product copy. Live coverage is a renewal radar for software/IT (CPV 48 and 72): EU-wide TED notices above threshold, plus below-threshold PLACSP Spain and national sources that currently have live records. Coverage counts come from live index metadata. Omitting `region` searches all Europe in one shot, and `region` filters place-of-performance NUTS, not buyer country.

## Alternatives considered (not chosen)

1. ~~Keep Relicita as the customer brand on eutendersai.com~~ — superseded.
2. ~~Acquire and migrate to a `relicita.` domain~~ — rejected; no such production host is in use.

## Related ops (out of scope for this decision)

These remain separate operator workstreams:

| Workstream | Doc | Status |
|---|---|---|
| Google Search Console claim / sitemap | `docs/search-console-checklist.md` | Ops-only checklist |
| MCP directory submissions | `docs/mcp-directory-metadata.md` | Display titles updated; registry ids stay |
| Resend sender domain | production env `RESEND_FROM` | Verify `eutendersai.com` in Resend before sending as `hola@eutendersai.com` |

## Safe prep already in repo

- Human titles / OG site_name / Organization name use EU Tenders AI.
- Machine ids and Bazaar serviceName unchanged (discovery contract).
- Canonicals and OG URLs continue to follow runtime `BASE_URL` (production: eutendersai.com).
