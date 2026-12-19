# EU Tenders AI — MCP distribution quick-wins · ready-to-submit assets

Prepared metadata for listing **EU Tenders AI** (public procurement intelligence MCP server) in the
major MCP directories. Live instance: `https://api.eutendersai.com/mcp`.

The product name in titles and descriptions is EU Tenders AI. The registry `name` fields stay
technical ids (`licita`, `io.github.gastonrey/licita-app`) so an already published listing
does not fork. The x402 Bazaar `serviceName` stays `Licita` for the same reason.

This file is the canonical source for every listing. After a listing is created, note it as
done (check the box) so we track which directories have he server.

---

## The single source of truth for all listings

| Field | Value |
|---|---|
| Server name | `licita` (technical id; display title is EU Tenders AI) |
| Title | EU Tenders AI — public procurement intelligence for AI agents |
| Description | Renewal radar for software/IT (CPV 48 and 72). TED covers the EU above threshold; below-threshold sources are PLACSP Spain plus national adapters with live records. Renewal signals, company opportunities and buyer activity. duration_expiry and framework_expiry are contract-end signals; recurrence is a buyer award pattern, not a contract expiry. Pay per call from prepaid credits. Every finding carries evidence, confidence and provenance. |
| MCP endpoint | `https://api.eutendersai.com/mcp` |
| Transport | `streamable-http` |
| Registration manifest | `server.json` (MCP registry v0.1.1) + `/.well-known/mcp/server-card.json` (static card) |
| Repository | `https://github.com/gastonrey/licita-app` |
| License | MIT |
| Tools (11) | `search_tenders`, `get_tender`, `get_company`, `get_company_awards`, `get_company_opportunities`, `get_buyer_history`, `get_renewals`, `get_pricing`, `research`, `billing_get_balance`, `billing_purchase_credits` |
| Categories / tags | business, data, search; procurement, tenders, eu, spain, contracts, ai, business-intelligence |
| Payment | x402 + USDC (Base); free discovery calls; prepaid credit bundles $5/$10/$25 |
| Maintainer GitHub | `gastonrey` |

---

## 1. awesome-mcp-servers — PR entry (ready to paste)

Repo: `https://github.com/punkpeye/awesome-mcp-servers` (or `appcypher/awesome-mcp-servers` /
`punkpeye/awesome-mcp-servers`). Add **one line** under the appropriate category (e.g.
*Data & Databases* or *Business*), matching the existing list format:

```md
- [EU Tenders AI](https://api.eutendersai.com/mcp) - Public procurement intelligence for AI agents: EU (TED) and Spanish (PLACSP) tenders, renewal signals, company opportunities and buyer activity. Pay per call with USDC via x402 or prepaid bundles.
```

**PR title:** `Add EU Tenders AI — public procurement intelligence MCP server`

**PR body:**

```md
Adds [EU Tenders AI](https://github.com/gastonrey/licita-app), an agent-native public procurement
intelligence server.

- MCP (streamable-HTTP): https://api.eutendersai.com/mcp
- 11 tools: search_tenders, get_tender, get_company, get_company_awards,
  get_company_opportunities, get_buyer_history, get_renewals, get_pricing, research,
  billing_get_balance, billing_purchase_credits
- Data: EU (TED) award notices + Spanish (PLACSP) contracts; every finding carries
  evidence, confidence and provenance.
- Payments: x402 + USDC (Base), free discovery, prepaid bundles.
- MIT licensed. Registry manifest: server.json; static card at /.well-known/mcp/server-card.json
```

---

## 2. mcp.so — submission metadata

URL to submit: `https://mcp.so/submit` (or add via the "Publish" flow).

- **Name:** EU Tenders AI
- **Server URL:** `https://api.eutendersai.com/mcp`
- **Description:** (use the single source of truth above)
- **Tags:** procurement, tenders, eu, spain, contracts, ai, business-intelligence
- **License:** MIT
- **Homepage/GitHub:** https://github.com/gastonrey/licita-app

---

## 3. Smithery — submission metadata

URL: `https://smithery.ai` → "Add server".

- **Server URL / repo:** https://github.com/gastonrey/licita-app (Smithery can pull from the
  repo; ensure `server.json` + README are discoverable at the root, which they are).
- **Runtime connection:** use the **remote streamable-http** URL
   `https://api.eutendersai.com/mcp`.
- **Description:** use the single source of truth.

---

## 4. Glama — submission metadata

The `glama.json` at the repo root is now populated (this is the Glama `server.json` schema
addendum). For the Glama badge/card, point Glama at either:
- the GitHub repo `https://github.com/gastonrey/licita-app`, or
- the live server URL `https://api.eutendersai.com/mcp`.

Glama crawls `server.json` and `glama.json` from the repo. Keep both in sync.

> **BASE_URL note:** `server.json` and `glama.json` are static registry manifests
> crawled by third-party directories — the app never reads them at runtime
> (nothing in `src/` references them). They deliberately carry the **absolute**
> deployment URL because external crawlers require one; keep their URL equal to
> the production `BASE_URL` at deploy time. All *in-app* absolute URLs (sitemap,
> canonicals/OG, `/.well-known/mcp/server-card.json`, email links) are derived
> from `BASE_URL` at runtime instead.

---

## Status

- [ ] mcp.so — submitted
- [ ] Smithery — submitted
- [x] Glama — submitted ✅ live at https://glama.ai/mcp/servers/gastonrey/licita-app (2026-09-10, uses api.eutendersai.com)
- [ ] awesome-mcp-servers — PR opened/merged

## Ops note (P2 / SEO-AEO)

Metadata above is ready to paste. Live submissions for mcp.so, Smithery, and
awesome-mcp-servers are **not** performed from this repo (no directory credentials
or automated submit wiring). A maintainer with access should:

1. Paste the section for each directory.
2. Record the live listing URL next to the checkbox.
3. Tick the box only after the listing is actually live / the PR is opened.

Do not mark pending directories as submitted without evidence.
