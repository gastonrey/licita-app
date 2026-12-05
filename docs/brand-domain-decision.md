# Brand / domain decision (P2.1) — blocker for the user

**Status:** decision required. No DNS or production-host migration was performed in code.

## Current state (intentional)

| Layer | Value |
|---|---|
| Product brand (UI, titles, JSON-LD `Organization.name`) | **Relicita** |
| Public HTML host | **eutendersai.com** (and `api.eutendersai.com`) |
| Contact mailbox | `eutendersai@gmail.com` |
| MCP / registry machine ids | `licita`, `io.github.gastonrey/licita-app` |
| x402 Bazaar `serviceName` | `Licita` (catalog stability) |

Code keeps Relicita naming in human copy and schema. Canonicals and OG URLs continue to follow runtime `BASE_URL` (production: eutendersai.com). Nothing retargets to a speculative `relicita.` TLD.

## Decision the user must make

Choose one preferred public host strategy before any DNS / 301 work:

1. **Keep eutendersai.com** as the permanent public host and treat Relicita as the brand-only name (entity annotation: “Relicita on eutendersai.com”).
2. **Acquire and migrate** to a `relicita.` domain with a planned 301 map from eutendersai.com (and update `BASE_URL`, sitemap, Search Console, MCP directory URLs, Glama listing).
3. **Dual-brand period** with explicit messaging (“Relicita · eutendersai.com”) and a later cutover date.

Until that choice is recorded and approved, do **not** change production DNS, certificates, or canonical hosts.

## Safe prep already in repo

- Human titles / OG site_name / Organization name use Relicita.
- Machine ids and Bazaar serviceName unchanged (discovery contract).
- This document is the checklist gate for any future host migration PR.
