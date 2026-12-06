# Brand / domain decision (P2.1)

**Status:** decided / recorded — **2026-12-06** (Europe/Madrid).

## Decision

| Choice | Outcome |
|---|---|
| Public host | Keep **eutendersai.com** (and `api.eutendersai.com`) as the permanent public host for **EU** (not Spain-only) reach |
| Product brand | **Relicita** remains the product brand (UI, titles, JSON-LD `Organization.name`) |
| Domain migration | **No** DNS / 301 migration to a `relicita.` domain |
| Machine / catalog ids | Unchanged — see table below |

Entity annotation for listings and schema: “Relicita on eutendersai.com”.

## Recorded state (intentional)

| Layer | Value |
|---|---|
| Product brand (UI, titles, JSON-LD `Organization.name`) | **Relicita** |
| Public HTML host | **eutendersai.com** (and `api.eutendersai.com`) |
| Contact mailbox | `eutendersai@gmail.com` |
| MCP / registry machine ids | `licita`, `io.github.gastonrey/licita-app` |
| x402 Bazaar `serviceName` | `Licita` (catalog stability) |

Code keeps Relicita naming in human copy and schema. Canonicals and OG URLs continue to follow runtime `BASE_URL` (production: eutendersai.com). Do **not** retarget production DNS, certificates, or canonical hosts to a speculative `relicita.` TLD.

## Alternatives considered (not chosen)

1. ~~Acquire and migrate to a `relicita.` domain with a planned 301 map from eutendersai.com~~ — rejected.
2. ~~Dual-brand period with a later cutover date~~ — not needed; brand + host split is permanent.

## Related ops (out of scope for this decision PR)

These remain separate operator workstreams; this doc only notes status:

| Workstream | Doc | Status |
|---|---|---|
| Google Search Console claim / sitemap | `docs/search-console-checklist.md` | Ops-only checklist; properties not claimed from this PR |
| MCP directory submissions (mcp.so, Smithery, awesome-mcp-servers) | `docs/mcp-directory-metadata.md` | Metadata ready; Glama already live; remaining submissions are maintainer ops |

## Safe prep already in repo

- Human titles / OG site_name / Organization name use Relicita.
- Machine ids and Bazaar serviceName unchanged (discovery contract).
- This document is the gate: host migration PRs are **not** authorized while this decision stands.
