# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary decision audience: AI agents and integrators — developers building agent workflows or API integrations who discover and consume EU Tenders AI through REST and the MCP server without a human guiding each request. They need machine-readable discovery, stable contracts, and evidence-backed procurement intelligence they can trust programmatically.

Human procurement and business-development professionals are the end beneficiaries and direct audience for the public surfaces; the product exists to help a professional decide where to focus procurement activity next. The operator monitors acquisition, usage, revenue, and data quality.

## Product Purpose

EU Tenders AI (package `licita-agent`, MCP id `licita`) is an agent-native public procurement intelligence product. It indexes TED as its primary EU source above threshold and, when enabled, below-threshold national sources: PLACSP for Spain plus Germany, France, the Netherlands, Poland, Latvia, Greece and Portugal when those adapters have live records. Other EU national portals are not indexed. The product exposes evidence-backed intelligence about tenders, buyers, suppliers, opportunities, and renewal signals through REST and MCP. Success means agents and integrators can discover, query, and pay for decision-ready procurement intelligence with clear provenance, honest confidence, and no fabricated data.

## Positioning

An agent-native, evidence-first layer over public procurement records: it converts notices and awards into decision-oriented intelligence (including deterministic renewal signals and topic research) with provenance (`source`, `source_ref`, upstream URL), explicit nulls, and auditable calculations. Positioned as a renewal radar for software/IT (CPV 48 and 72): TED covers the EU above threshold; below-threshold coverage is Spain plus national sources that the live index actually holds. Coverage figures must always reflect the live index rather than aspirational claims.

## Operating Context

- Agents discover the service through `/llms.txt`, `/openapi.json`, `/v1/pricing`, `/docs`, and the MCP server card, then use the REST API or streamable-HTTP MCP at `/mcp`.
- Public UI and contracts are bilingual Spanish/English; the public brand is EU Tenders AI.
- Production is a Node.js, TypeScript, Fastify, and PostgreSQL service deployed on a single VM with scheduled TED, PLACSP and enabled national ingestion; the operator uses the dashboard and `/v1/stats` to monitor acquisition, usage, revenue, and data quality.
- Paid API calls use prepaid API credits bought by card through Creem; monthly plans are separate Creem subscriptions and do not include API credits.
- Engineering conventions: Node.js 22+, TypeScript, ESM, Fastify, PostgreSQL, raw SQL, and Zod validation; migrations are additive and replay-safe.

## Capabilities and Constraints

- Core intelligence covers tenders, awards, buyers, suppliers, company opportunities, buyer history, renewal signals, and topic research across REST and MCP.
- Renewal signals are deterministic heuristics over historical awards and contract dates; confidence is evidence strength (`low` | `medium` | `high`), never a calibrated probability. Research is deterministic with no LLM.
- Provenance is part of the contract: data rows expose `meta.provenance` with source and source reference (and upstream URL when known). Unknown source values stay `null` / Not reported; framework values are ceiling amounts, not actual spend.
- TED is the primary source above threshold; PLACSP and national below-threshold adapters are optional behind configuration. Public copy names a below-threshold country only when that ingest is on and the live index has records. Public discovery surfaces stay stable: `/llms.txt`, `/openapi.json`, `/v1/pricing`, `/docs`, `/mcp`, the MCP server card, use-case/data routes, and `/robots.txt`.
- Demo leads are personal data: collect only what is necessary, validate and rate-limit public capture, keep operator metrics and lead views server-authorized, and keep payment proofs, wallet details, and secrets out of public logs and UI.
- Production payment flow is credits-only via Creem prepaid packs; legacy x402/USDC and the dev faucet are not public production features.
- Do not invent coverage, certifications, SLAs, testimonials, benchmarks, or procurement data.

## Brand Commitments

- Public brand name: **EU Tenders AI**. Package name remains `licita-agent`; MCP registry id remains `licita`.
- Public surfaces are Spanish and English; existing logo, OG image assets, and brand mark in `src/web/` are part of the identity.
- Voice: direct, evidence-first, honest about limitations and uncertainty; no hype, no fabricated proof, and no AI-generated-template visual sameness.
- The team is actively revising its public typography and visual language away from generic AI-template aesthetics; a final visual system is not yet recorded in `DESIGN.md`.

## Evidence on Hand

- Live production instance at `https://eutendersai.com` with API/MCP at `https://api.eutendersai.com`, real TED ingestion, optional PLACSP ingestion, REST/MCP routes, dashboard, operator stats, and demo-request flow.
- Real source/data evidence: TED notices and awards, PLACSP feed parsing, deterministic forecast signals, provenance fields, migrations, unit/API/integration tests, and bilingual locale dictionaries.
- Existing brand assets and public copy live in `src/web/` (`logo-image.ts`, `og-image.ts`, `og-variants.ts`, `pages.ts`, `locales/`).
- The live deployment's current indexed coverage is narrower than the EU-wide positioning (the README documents a Spain-focused live TED set); always report actual coverage from the live index. No real customer testimonials, case studies, press coverage, certifications, or SLA benchmarks are available and none may be fabricated.

## Product Principles

1. **Agent-first by default**: every capability should be discoverable and usable programmatically with machine-readable contracts and stable envelopes.
2. **Evidence over assertion**: show provenance, keep explicit nulls, make calculations auditable, and treat confidence as evidence strength.
3. **Decision-ready intelligence over raw records**: surface renewal signals, opportunities, and synthesized briefs that answer what a professional should do next.
4. **Honest coverage and operations**: state what the live index actually contains and what the product does not claim; never fill gaps with invented facts.
5. **Least privilege and data minimization**: protect personal data, operator surfaces, and payment details by default.

## Accessibility & Inclusion

Public interfaces must use semantic HTML, keyboard-accessible controls with visible `:focus-visible` states, labels, actionable errors, and `aria-live` for async updates; preserve explicit URL state for shareable tabs, filters, pagination, and views. Dates and numbers use `Intl` formatting. Public pages must work on desktop and mobile with browser-level verification; Spanish and English content must remain usable under zoom and text scaling.
