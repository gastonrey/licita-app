# licita-agent

[![M8ven Score](https://m8ven.ai/badge/mcp/gastonrey-licita-app-1d0qfs)](https://m8ven.ai/mcp/gastonrey-licita-app-1d0qfs)

Agent-native procurement intelligence API for European software, IT and
cybersecurity SMEs (CPV 72*/48*). TED (Tenders Electronic Daily) is the
primary EU source. The live harvest currently indexes TED buyers in Spain.
PLACSP is an optional Spanish national source when enabled.

An external AI agent can — with **no human operator and no prior knowledge** —
discover the service (`GET /llms.txt`), understand it (`/openapi.json`,
`/docs`), read the price ladder (`GET /v1/pricing`), pay per call
(x402-compatible 402 flow with a dev faucet), and consume data over **REST**
or **MCP** (8 tools at `/mcp`). Every data row carries provenance
(source + source_ref + TED URL). Nulls are never fabricated.

Questions it answers: who bought, who won, for how much, under which CPV codes,
when contracts start/end, which active tenders look similar to a company's
track record, and which contracts are likely to be re-tendered soon.

## Live instance

A public production instance is live — agents can connect right now:

- **MCP (streamable-HTTP):** `https://api.eutendersai.com/mcp`
- **Discovery:** `https://eutendersai.com/llms.txt` · `/openapi.json` · `/v1/pricing` · `/docs`
- **Payments:** x402 v2 (USDC on Base), pay-per-call, free discovery calls.
  Unpaid tool calls return `{"payment_required": true, ...}` with `how_to_pay`
  steps; create the payment with an x402 client from the `PAYMENT-REQUIRED`
  requirement and retry with `payment_token`.

Client config snippet for the live instance:

```json
{
  "mcpServers": {
    "eutenders": { "type": "streamable-http", "url": "https://api.eutendersai.com/mcp" }
  }
}
```

## Distribution &amp; contact

EU Tenders AI is listed in MCP registries and directories for agent and human discovery:

- **MCP registry manifest:** [`server.json`](./server.json) — streamable-HTTP at `https://api.eutendersai.com/mcp`.
- **Static server card:** `/.well-known/mcp/server-card.json` (identity, streamable-HTTP URL, all 11 tool schemas).
- **Glama:** [glama.json](./glama.json) + [Glama server](https://glama.ai/mcp/servers) (badge).
- **mcp.so:** [EU Tenders AI on mcp.so](https://mcp.so).
- **x402 Bazaar:** paid 402s carry `extensions.bazaar`, so x402 facilitators catalog EU Tenders AI automatically. The Bazaar `serviceName` stays `Licita` so an existing catalog entry keeps the same id.

For a project, white-label data deal or prepaid plan, contact `eutendersai@gmail.com`.

## Architecture

```
                    ┌──────────────────────────── app (Fastify, src/index.ts) ───────────────────────────┐
                    │                                                                                    │
 TED Search API ──► │ ingestion              REST /v1            payments           MCP            web   │
 v3 (no auth)       │ src/ingest/ted.ts      src/api/server.ts   src/pay/*          src/mcp/       src/   │
 (poll, 24 mo)      │ src/ingest/normalize   src/api/routes/*    middleware 402 →   server.ts      web/   │
 PLACSP ATOM ─────► │ src/ingest/placsp.ts   openapi, ratelimit  X-PAYMENT verify   8 tools,       pages   │
 (behind flag)      │ normalize-placsp.ts                                                    │
                    │ src/ingest/scheduler   openapi, ratelimit  X-PAYMENT verify   8 tools,       pages   │
                    │ src/forecast/signals   src/obs/* (logs,    dev faucet +       /mcp           /docs   │
                    │ (renewal signals)      metrics, request    replay protection                 /llms  │
                    │                        _log rows)                                                  │
                    └──────────────┬─────────────────────────────────────────────────────────────────────┘
                                   │ pg (node-postgres, raw SQL)
                                   ▼
                          PostgreSQL 16+ (migrations/001_core.sql)
```

| Area | Files |
|---|---|
| Wiring / config / DB | `src/index.ts`, `src/config.ts`, `src/config.validate.ts`, `src/db/{client,migrate}.ts`, `migrations/*.sql` |
| Ingestion + scheduler | `src/ingest/{ted,normalize,placsp,placsp-parse,normalize-placsp,identity,scheduler,cli}.ts`, `scripts/ingest-once.ts` |
| Forecast signals | `src/forecast/signals.ts` |
| REST API + observability | `src/api/{server,openapi,validate,ratelimit}.ts`, `src/api/routes/*`, `src/obs/*` |
| Payments | `src/pay/{provider,devProvider,middleware}.ts` |
| MCP | `src/mcp/server.ts` |
| Discovery surfaces | `src/web/pages.ts` (`/`, `/docs`, `/pricing`, `/llms.txt`, `/robots.txt`) |
| Acceptance test | `scripts/smoke-agent.ts`, `test/integration/**` |

## Quickstart (Docker)

```bash
cp .env.example .env          # edit secrets at minimum
docker compose up --build -d  # db (postgres:16-alpine) + app (migrate → start)
docker compose logs -f app
```

The app container runs `node dist/src/db/migrate.js && node dist/src/index.js` on boot;
migrations are idempotent. The API is then at `http://localhost:3000`.

### Without Docker (local dev)

Requires Node 20+ and a PostgreSQL 16+ — or use the bundled embedded Postgres:

```bash
npm install
npx tsx scripts/dev-db.ts &   # embedded postgres on :5433, prints DATABASE_URL
export PGHOST=127.0.0.1 PGPORT=5433 PGUSER=licita PGPASSWORD=licita PGDATABASE=licita
npm run migrate               # idempotent
npm run dev                   # tsx src/index.ts, listens on :3000
```

### Company identity (migration 003)

Companies are deduplicated per source by `source_ref`, and across sources ONLY
by exact normalized NIF (uppercase, no spaces/dots/dashes) — never by name.
`company_identifiers` (schemes `nif`/`ted`/`placsp`) is the cross-source
backbone; `company_aliases` records alternative observed names. Conflicting
late-NIF discoveries are logged as `identity_conflict` and never merged
automatically. For databases ingested before migration 003, run once:

```bash
npm run backfill-identity     # idempotent; registers identifiers/aliases for existing rows
```

## Environment variables

Secrets have **no defaults**. Boot fails fast with an error listing every
missing/invalid variable (`src/config.validate.ts`, called from `src/index.ts`).

| Var | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP listen port |
| `NODE_ENV` | `development` | `production` enables the strict boot checks below |
| `DATABASE_URL` | — | Admin Postgres URL; overrides the PG* parts. Used by migrations |
| `APP_DATABASE_URL` | — | Optional low-privilege role URL for app traffic (falls back to `DATABASE_URL`) |
| `BASE_URL` | `''` (root-relative output) | Public https origin of this deployment. Every server-emitted absolute URL is derived from it: sitemap `<loc>`s, page canonicals/OG, the MCP server card, and email links. **Required (`https://`) in production** — validated at boot |
| `PGHOST` `PGPORT` `PGUSER` `PGPASSWORD` `PGDATABASE` | `db/5432/licita/licita/licita` | Connection parts (compose sets these) |
| `LOG_LEVEL` | `info` | `error`/`info`/`debug` for structured JSON logs |
| `TRUST_PROXY` | `false` | `true`/`false`/hop count → Fastify `trustProxy`. Set `true` only behind a reverse proxy |
| `RATE_LIMIT_MAX_KEYS` | `10000` | Max distinct client keys tracked by the in-memory rate limiter |
| `RATE_LIMIT_DENY_IPS` | _(empty)_ | Soft denylist of client IPs (comma/whitespace-separated); immediate 429 |
| `PAYMENTS_MODE` | `dev` | `dev` = built-in HMAC faucet; `x402` = real facilitator seam (see Payments) |
| `PAY_HMAC_SECRET` | **required in dev mode** | HMAC secret signing dev payment tokens |
| `OPERATOR_KEY` | **required always** | Header `x-operator-key` required by `GET /v1/stats` |
| `INGEST_MONTHS` | `24` | Harvest window (months back from today) |
| `INGEST_ON_BOOT` | `false` | `true` = start the daily ingest scheduler inside the app process |
| `INGEST_CRON_HOUR` | `4` | Hour (server-local) the scheduler fires the daily ingest |
| `PLACSP_ENABLED` | `false` | `true` = allow PLACSP ingestion via `--source placsp\|all` |
| `PLACSP_MAX_PAGES` | `5` | Max RFC 5005 feed pages fetched per PLACSP feed |
| `PLACSP_DELAY_MS` | `500` | Minimum delay between PLACSP feed requests (politeness) |
| `PLACSP_SCHEDULE` | `false` | `true` = include PLACSP in the daily scheduler run (needs `PLACSP_ENABLED=true`) |
| `X402_FACILITATOR_URL` `X402_PAY_TO` `X402_NETWORK` | facilitator/network defaulted; `X402_PAY_TO` required in production | Real x402 facilitator config (CAIP-2 network: `eip155:84532` / `eip155:8453`) |
| `STRIPE_ENABLED` | `false` | Fiat subscription arm (Stripe Checkout). **Default off** — nothing is advertised or reachable until you enable it (see the [Fiat revenue enablement checklist](#fiat-revenue-enablement-checklist)) |
| `STRIPE_SECRET_KEY` | — | Stripe secret key (`sk_test_` / `sk_live_`). Required + format-checked when `STRIPE_ENABLED=true` |
| `STRIPE_WEBHOOK_SECRET` | — | Stripe webhook signing secret (`whsec_`). Required + format-checked when `STRIPE_ENABLED=true` |
| `PRICE_CENTS` | `2900` | Monthly subscription price in cents (e.g. `2900` = €29.00). Published on `/docs`, `/v1/pricing` and the Stripe line item — keep them in sync by changing only this var |
| `TRIAL_ENABLED` | `false` | Trial/pro `lct_` api_clients key seam. **Default off** — when off, trial keys are inert and revert to the legacy credit/x402 path (stripe-subscriber keys keep working: they were purchased). Production `true` requires `RESEND_API_KEY` + `BASE_URL` |
| `SCHEDULED_GENERATION_EVENTS` | `true` | Gates the weekly digest scheduler. The harvest is gated by `INGEST_ON_BOOT`, not by this flag |
| `DIGEST_ENABLED` | `false` | Weekly Renewal Radar digest email. **Default off** — requires `RESEND_API_KEY` and (in production) `DIGEST_FROM_EMAIL` + `DIGEST_BCC` |
| `DIGEST_CRON` | `0 9 * * 1` | Weekly digest schedule (`M H * * DOW`, UTC) — default Monday 09:00 UTC |
| `DIGEST_FROM_EMAIL` | — | Digest sender address (a verified Resend sender domain). Required in production when `DIGEST_ENABLED=true` |
| `DIGEST_BCC` | — | Operator-digest recipients, delivered as Bcc. This list is the only audience of the operator digest. The customer radar does not use it. Required in production when `DIGEST_ENABLED=true` |
| `CREEM_ENABLED` | `false` | Creem checkout and webhook. Off → `/v1/creem/*` is 404 and plan buttons record interest |
| `CREEM_API_BASE_URL` | `https://api.creem.io` | Creem REST origin, no trailing slash. `https://test-api.creem.io` for a test-mode checkout. Host must be `api.creem.io` or `test-api.creem.io` over https |
| `CREEM_API_KEY` | — | Creem API key. Required when `CREEM_ENABLED=true`. Use the test key to try a payment |
| `CREEM_WEBHOOK_SECRET` | — | Signs `POST /v1/creem/webhook`. Required when `CREEM_ENABLED=true` |
| `CREEM_PRODUCT_ID` | — | Legacy single product. Checkout without `plan` still charges this id. Required when `CREEM_ENABLED=true` |
| `CREEM_PRICE_CENTS` | `3900` | Display price of the legacy single product, in cents (3900 = €39.00, the public Radar monthly price). `/docs` and `GET /v1/pricing` mirror this value. The human plan cards use the same €39 figure and do not print this variable name. The charged amount is still the Creem product price |
| `CREEM_PRODUCT_ID_RADAR_MONTHLY` | empty | Radar €39/month. Empty → the Radar monthly button records interest and shows no error |
| `CREEM_PRODUCT_ID_RADAR_ANNUAL` | empty | Radar €390/year. Same graceful fallback |
| `CREEM_PRODUCT_ID_PRO_MONTHLY` | empty | Pro €99/month |
| `CREEM_PRODUCT_ID_PRO_ANNUAL` | empty | Pro €990/year |
| `CREEM_PRODUCT_ID_TEAM_MONTHLY` | empty | Team €199/month. Team has no annual price |

The same webhook (`POST /v1/creem/webhook`, production `https://api.eutendersai.com/v1/creem/webhook`) activates `kind=creem` for the legacy product and for every plan product above. It does not require the event's product id to equal `CREEM_PRODUCT_ID`. An event with no product id still activates. An unknown product id is acknowledged and does not grant a subscription.

Product ids are not code defaults. Creative Machine, test mode: Radar monthly `prod_DQLeAZkGLgSWSBe79doNr`, Radar annual `prod_39q3c29aWwXvkE4pqU4YUT`, Pro monthly `prod_4Iyrui9hjVwSeftMImc9Yg`, Pro annual `prod_3vkS91sGzp4aueHBuRCNEH`, Team monthly `prod_5z4JBpuINvsVJNU0avrcy0`. Live mode: Radar monthly `prod_6u3gvUJkvWAoGxaTErNAkX`, Radar annual `prod_7gx0yupTdQCxidUSmSdhWx`, Pro monthly `prod_4G9C8ej8VdeZgrWbY3jWYR`, Pro annual `prod_2tukZ9IRVOgeYsZ59Ar59W`, Team monthly `prod_PvJQIwYRo0wbntVsrBQVi`. Put the test ids in the server env only while `CREEM_API_KEY` is a test key.

To try a test payment: set `CREEM_ENABLED=true`, `CREEM_API_BASE_URL=https://test-api.creem.io`, the test API key, the test webhook secret, `CREEM_PRODUCT_ID`, and the five test ids. Open `/pricing?plan=radar&interval=monthly`, enter an email, and continue to payment. Creem's test checkout completes the charge and calls the webhook. The address becomes `kind=creem` and, when Resend is set, receives the `lct_` key. A second click in the same browser session is a new checkout. Unset one plan id and that button goes back to "Guardar mi interés" with no error. Do not mix test product ids with a live API key.

## First ingestion

Either trigger one harvest manually:

```bash
# docker (prod profile): docker compose -f docker-compose.prod.yml run --rm app \
#   node dist/src/ingest/cli.js --once --source all   # compiled CLI, no tsx in the image
npm run ingest -- --once                 # full window (INGEST_MONTHS), TED only
npm run ingest -- --once --max-notices 25   # small slice
npm run ingest -- --once --source placsp --max-notices 25   # PLACSP slice (needs PLACSP_ENABLED=true)
npm run ingest -- --once --source all                       # TED + PLACSP
```

Or let the app do it: `INGEST_ON_BOOT=true` arms the daily scheduler, which
fires the first harvest at the next `INGEST_CRON_HOUR` (04:00 UTC by default)
and re-harvests every 24h. It does **not** ingest at boot — the first harvest
is a manual `--once` run (see DEPLOYMENT.md). A host `.env` with
`INGEST_ON_BOOT=false` overrides the production compose default and leaves
TED and PLACSP frozen. `SCHEDULED_GENERATION_EVENTS` does not start or stop
that harvest; it only gates the weekly digest. See DEPLOYMENT.md §4.

### Data sources

| Source | Status | Notes |
|---|---|---|
| TED Search API v3 | **live** (default) | ES award notices, CPV 72*/48*, `INGEST_MONTHS` window |
| PLACSP sindicación (CODICE 3.2 over ATOM) | **live behind flag** (`PLACSP_ENABLED=true`) | Licitaciones feed (sindicacion_643) + contratos menores feed (sindicacion_1143), paged via RFC 5005 `rel=next`. Award rows only from TenderResults with awarded/formalized result codes; NIFs only from `schemeName="NIF"` — nothing is fabricated. License: datos abiertos, reuse per [datos.gob.es/avisolegal](https://www.datos.gob.es/avisolegal). |

Ingestion is idempotent (upserts keyed by `(source_id, source_ref)`) and safe
to kill/re-run. Verified live run against TED (2026-08-13, CPV 72*/48*, Spain,
last 24 months, capped at 25 notices):

```
notices_seen=25 → tenders=25, awards=44, companies=44, buyers=25,
contracts=44, forecast_signals=28, skipped=0, errors=0
```

A full 24-month harvest sees ~8,000 award notices. After each run the
deterministic forecast signals (`duration_expiry`, `framework_expiry`,
`recurrence`) are deleted and recomputed.

## Using it as an agent

Discovery order: `/llms.txt` → `/openapi.json` → `/v1/pricing` → paid calls
(or MCP at `/mcp`).

### REST: the 402 → pay → retry flow

Two payment modes exist. **x402 v2 (production contract)**: a paid endpoint
answered without payment returns HTTP 402 with a base64 `PAYMENT-REQUIRED`
response header — the exact USDC requirement. Sign an EIP-3009
`transferWithAuthorization` with an x402 client (or viem) and retry with that
payload in the `PAYMENT-SIGNATURE` header; the server verifies **and settles**
the payment through its facilitator before serving content. Proofs are
single-use (replay → 402).

**dev (local only)**: mint a single-use HMAC token at the faucet and retry with
the legacy `X-PAYMENT` header:

```bash
BASE=http://localhost:3000

# 1. Paid endpoint without payment → 402 with x402-shaped body
curl -i "$BASE/v1/search?cpv=72&type=award"
# {"x402Version":1,"accepts":[{"scheme":"exact","network":"dev","asset":"USD",
#   "amount":"0.02","payTo":"dev-faucet","resource":"GET /v1/search"}],
#  "hint":"POST /v1/dev-faucet ...","error":{"code":"payment_required",...}}

# 2. Mint a single-use dev token (dev mode only; the faucet 404s in production)
TOKEN=$(curl -s -X POST "$BASE/v1/dev-faucet" \
  -H 'content-type: application/json' \
  -d '{"endpoint":"GET /v1/search"}' | jq -r .token)

# 3. Retry with the proof
curl -s "$BASE/v1/search?cpv=72&type=award" -H "X-PAYMENT: $TOKEN"
# {"data":[...],"meta":{"request_id":"...","price_usd":"0.02","paid":true,"provenance":[...]}}
```

Endpoint keys for the faucet are the `METHOD PATH` strings from
`GET /v1/pricing`, e.g. `"GET /v1/renewals"`. Tokens expire after 5 minutes
and are single-use (replay → 402 with reason `replay`).

The full autonomous flow is executable as the acceptance test:

```bash
BASE_URL=http://localhost:3000 npm run smoke   # 11 steps; exits 0 only if all pass
```

### Run the agent smoke test with real x402 payments

The smoke agent can run the *actual* x402 v2 flow — hitting the 402, signing
EIP-3009 with the official x402 client and viem, and settling real testnet
payments through the server's facilitator — instead of the dev faucet:

```bash
SMOKE_PAY_MODE=x402 \
SMOKE_WALLET_PRIVATE_KEY=0x<64 hex testnet throwaway> \
BASE_URL=http://localhost:3000 npm run smoke
```

Requirements:

1. **Server in x402 mode.** Set `PAYMENTS_MODE=x402`, `X402_PAY_TO` (the
   facilitator's recipient), `X402_FACILITATOR_URL`, `X402_NETWORK`
   (`eip155:84532` for Base Sepolia) and `X402_HMAC_SECRET` in `.env`.
2. **A Base Sepolia wallet.** Generate a throwaway key (e.g. `openssl rand
   -hex 32`). **Never use a production key** — every paid step spends real
   testnet USDC and the key lives in a local `.env` only.
3. **Fund it** (Base Sepolia): send a little ETH for gas plus USDC for the
   payments (~$0.44 per full run: search + tender + company + awards + buyer +
   renewals). Useful tools: the official Base faucet (`faucet.base.org`),
   a USDC faucet (e.g. Circle's testnet faucet, which can airdrop USDC to
   Base Sepolia), and the SEP-24/USDC bridge helper of your choice. Verify with
   `SMOKE_RPC_URL=https://sepolia.base.org` (the smoke agent runs a best-effort
   pre-flight balance check and prints the wallet's USDC before the first paid
   step).
4. **Run.** Missing `SMOKE_WALLET_PRIVATE_KEY` exits with code 2 and a manual
   config message. A wallet with no USDC fails the first paid step with a clear
   `insufficient_funds` message instead of a cryptic 402.

If the facilitator rejects with `insufficient_funds`, fund the wallet and
re-run — every step mints a fresh proof, so there is no state to clean up.

### MCP

Streamable-HTTP MCP endpoint at `POST /mcp` (stateless per request). Tools:
`search_tenders`, `get_tender`, `get_company`, `get_company_awards`,
`get_company_opportunities`, `get_buyer_history`, `get_renewals`,
`get_pricing`. Every tool accepts an optional `payment_token` argument; unpaid
paid-tools return `{"payment_required": true, "price_usd": ..., "how_to_pay": ...}`
as normal content (`isError=false`) — parse it, produce the payment payload
from the `PAYMENT-REQUIRED` requirement (or mint a dev faucet token locally),
retry with `payment_token`. `payment_token` is the same base64 payload a REST
client sends as `PAYMENT-SIGNATURE`.

Client config snippet:

```json
{
  "mcpServers": {
    "licita": { "type": "streamable-http", "url": "http://localhost:3000/mcp" }
  }
}
```

Raw JSON-RPC example:

```bash
curl -s -X POST "$BASE/mcp" \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"search_tenders",
                 "arguments":{"cpv":"72","type":"award","payment_token":"<token>"}}}'
```

## Payments

- **`PAYMENTS_MODE=dev` (default).** Priced endpoints return 402 in x402 shape.
  Proofs are HMAC-signed tokens (`base64url(json).sig`, secret =
  `PAY_HMAC_SECRET`) minted by the open dev faucet `POST /v1/dev-faucet`.
  Verification checks signature, endpoint match, amount match, 5-minute expiry,
  and replay via a unique insert into `payments.proof` (unique violation =
  replay). Every attempt is audit-logged. The faucet exists so agents can
  complete the flow without a human — disable it by leaving dev mode.
- **`PAYMENTS_MODE=x402` (production).** Real x402 v2 payments via the
  official `@x402/core` + `@x402/evm` packages: priced endpoints return 402
  with a base64 `PAYMENT-REQUIRED` header (v2) describing the exact USDC
  requirement (scheme `exact`, EIP-3009 `transferWithAuthorization`, asset and
  amount in base units for the configured CAIP-2 network — `eip155:84532`
  Base Sepolia or `eip155:8453` Base mainnet). Clients pay and retry with the
  base64 payment payload in `PAYMENT-SIGNATURE` (v2) or `X-PAYMENT` (v1
  legacy). The server verifies AND settles through the configured facilitator
  (`X402_FACILITATOR_URL`, default `https://www.x402.org/facilitator`) before
  serving content, fails closed (`facilitator_unavailable`) on facilitator
  errors, and records settled payments with payer address, tx hash and
  network in the `payments` table (unique payload hash = replay protection).
  The dev faucet route is removed entirely in this mode (it 404s like any
  unknown path). No private keys are stored anywhere — settlement is
  gasless for the server; funds go straight to `X402_PAY_TO`.

## Fiat revenue enablement checklist

The fiat arms (Stripe subscriptions, the trial/pro key seam, and the weekly
digest) are **opt-in**: every fiat flag (`STRIPE_ENABLED`, `DIGEST_ENABLED`,
`TRIAL_ENABLED`) defaults to `false`, and with them off the app behaves
exactly like the crypto-only build — nothing fiat is advertised, reachable, or
executed. Flip them in this order and verify each step against the operator
dashboard:

1. **Baseline (mandatory).** `BASE_URL=https://<public-origin>` (https — boot
   fails in production without it; it also builds every absolute URL and email
   link). Run migrations: the container runs `src/db/migrate.ts` on boot, so
   `docker compose up --build -d` applies `migrations/001..013` in order,
   idempotently. `009_trial_api_keys.sql` and `010_webhook_events.sql` are the
   two fiat-critical tables; the operator dashboard "Fiat revenue readiness"
   card lists any still-pending migration explicitly.
2. **Stripe keys.** Set `STRIPE_ENABLED=true`, `STRIPE_SECRET_KEY` and
   `STRIPE_WEBHOOK_SECRET`. Boot then format-checks both (`sk_test_`/`sk_live_`
   and `whsec_`) and requires `PRICE_CENTS` to be a positive integer. With the
   flag on but secrets missing, boot FAILS fast listing every violation — the
   app never half-enables fiat.
3. **Stripe Dashboard setup (one-time, human).** Create the product and a
   **recurring** price of exactly the `PRICE_CENTS` value (default `2900` =
   €29.00/month — the price shown in `/docs` and `/v1/pricing` is always
   `PRICE_CENTS/100`, never a hardcoded number). Register a webhook endpoint
   `POST https://<public-origin>/v1/stripe/webhook` and subscribe it to the
   **`checkout.session.completed`** event — the only event that mutates data
   (other event types are signed-verified and acknowledged `200 {ok:true}`
   with no side effects). Copy the `whsec_…` signing secret into
   `STRIPE_WEBHOOK_SECRET`.
4. **Smoke-test checkout.** `POST /v1/stripe/subscribe` with an email returns
   `303` + a Checkout Session URL (Stripe test mode). Complete the fake
   payment; the webhook upgrades that client to `kind='stripe'` with a 30-day
   period (zero credits granted — calls use separately bought credits).
   `/health` and the dashboard card flip `stripe` to `enabled`, and
   `/v1/pricing` lists the subscription arm as `available:true`. Setting
   `PRICE_CENTS` to the wrong product price creates a Stripe-side mismatch —
   change the env var and redeploy, then keep Dashboard price and env in sync.
5. **Trial/pro key seam (optional).** Set `TRIAL_ENABLED=true`. Production
   `true` requires `RESEND_API_KEY` + `BASE_URL`. On, trial `lct_` api_clients
   keys get the pro/trial quota branch; **off, they are inert** and fall back
   to the legacy credit/x402 path exactly like B1 — while `kind='stripe'`
   subscribers (which were actually purchased) keep working regardless of the
   flag.
6. **Weekly digest (optional).** Set `DIGEST_ENABLED=true` plus
   `RESEND_API_KEY`, a verified `DIGEST_FROM_EMAIL` and `DIGEST_BCC` (operator
   digest recipients, delivered as Bcc — set it to your own address first).
   Production requires the Resend sender domain to be verified. `DIGEST_CRON`
   (default `0 9 * * 1`, UTC) controls cadence and
   `SCHEDULED_GENERATION_EVENTS=false` kills the digest scheduler entirely.
   The same timer sends the customer radar: up to 5 real CPV 48/72 renewals
   to each `demo_requests` address that has not unsubscribed. The sender is
   `DIGEST_FROM_EMAIL`, or `RESEND_FROM` when that is empty. Unsubscribe links
   are signed with the existing `OPERATOR_KEY`. No new environment variables.
   A manual run uses the same env and sends real mail when Resend is set:

   ```bash
   npm run radar:digest
   node dist/src/obs/customer-radar-cli.js   # production image
   ```

   `POST /v1/radar/digest` with header `x-operator-key` does the same job.
   A second run in the same UTC week does not send again. The command still
   works when the timer is unarmed.
7. **Observe.** `GET /v1/stats/readiness` (with `x-operator-key`) is a
   read-only grant document: every fiat switch in tri-state
   (`disabled`/`enabled-dry`/`enabled`), the base URL https status, and the
   migration audit.

Turning a switch OFF is the reverse: unset the flag and redeploy — the app
stops advertising and serving the arm (routes 404, `/v1/pricing` reports
`available:false`, digest scheduling stops) without any data migration. There
is no write path in the API: enabling is a deploy-time env decision, never a
runtime route.

## Security model

- **Fail-fast configuration.** No secret has a default. At boot,
  `validateConfig` requires `OPERATOR_KEY` always and `PAY_HMAC_SECRET` in dev
  mode; with `NODE_ENV=production` it additionally requires
  `PAYMENTS_MODE=x402`, a valid `X402_PAY_TO` (`0x` + 40 hex), an https
  `X402_FACILITATOR_URL`, a CAIP-2 `X402_NETWORK` (`eip155:84532` Base Sepolia
  or `eip155:8453` Base mainnet; other `eip155:<chainId>` values are accepted
  as explicit overrides), and rejects known placeholder secrets
  (`change-me`, `change-me-in-prod`). All violations are reported in one error.
- **Faucet gating.** `POST /v1/dev-faucet` exists only when
  `PAYMENTS_MODE=dev` AND `NODE_ENV != 'production'`; otherwise no route is
  registered at all (generic 404 — the faucet is undiscoverable).
- **Rate limit (P1 classes):** in-memory token buckets per client, keyed by
  `X-PAYMENT` proof hash, else `x-client-key` (prepaid/trial), else client IP
  (requires `TRUST_PROXY` so `X-Forwarded-For` / CF-Connecting-IP via Caddy is
  correct). Classes: `POST /v1/demo/request` **5/min + 20/hour**; `/mcp`
  **30/min**; free samples `GET /v1/demo` + `GET /v1/radar/preview` **20/min**;
  paid/operator/discovery **60/min**. Soft denylist via `RATE_LIMIT_DENY_IPS`.
  Pure 429s skip `request_logs`. Bucket map bounded (`RATE_LIMIT_MAX_KEYS`,
  default 10,000). Over limit → 429 + `retry-after`. Per-instance; not shared
  across replicas.
- **Replay protection** on payment proofs (single-use, unique DB constraint),
  5-minute token expiry, timing-safe HMAC comparison.
- `GET /v1/stats` requires `x-operator-key: $OPERATOR_KEY` (401 otherwise);
  the comparison is constant-time (SHA-256 digests + `crypto.timingSafeEqual`).
- **`GET /health`** is free and unauthenticated: 200 `{status:'ok',db:'up'}`,
  or 503 `{status:'degraded',db:'down'}` when `SELECT 1` fails/times out.
- **Least-privilege DB role.** `docker/db/init/01_roles.sh` creates
  `licita_app` (CONNECT + SELECT/INSERT/UPDATE/DELETE on all tables, no DDL).
  Set `APP_DATABASE_URL` so app traffic uses it; migrations always run on the
  admin `DATABASE_URL`.
- All inputs zod-validated (max lengths, CPV/date formats); parameterized SQL
  only; secrets via env only; no keys in any response body.
- Error envelope `{ "error": { "code", "message", "hint" } }` with an
  agent-actionable hint.

## Deployment

Public-launch production deployment lives in **[DEPLOYMENT.md](DEPLOYMENT.md)**:
exact one-time and daily command sequences, the migration step, first-ingest,
smoke tests, backups, troubleshooting and a mainnet flip checklist.

The production profile (`docker-compose.prod.yml`) is a single-VM compose
stack: the hardened image + `postgres:16-alpine` with a named volume. Its
shape:

- `NODE_ENV=production` + `PAYMENTS_MODE=x402`; every secret is required via
  compose `:?` interpolation and enforced at boot by `validateConfig` —
  nothing has a working default, and the dev faucet route does not exist.
- Migrations are an explicit **`migrate` one-shot service** (admin
  `DATABASE_URL`, exits 0); the **`app` service starts only after it exits
  `service_completed_successfully`**.
- App traffic runs as the low-privilege `licita_app` role
  (`APP_DATABASE_URL`); migrations/DDL always run as the admin user.
- The app publishes **no host port** (compose `app` has no `ports:`): a
  reverse proxy (Caddy/nginx/Cloudflare) reaches it by DNS name over the
  Docker network and terminates TLS in front. Keep `TRUST_PROXY=true`
  (default in the prod file) so rate limiting keys on the real client IP.
- PLACSP and the daily ingest scheduler are **on by default** in prod
  (`PLACSP_ENABLED=true`, `PLACSP_SCHEDULE=true`, `INGEST_ON_BOOT=true`), each
  overridable from `.env`.
- Postgres binds **127.0.0.1:5432** for host-side ops (`pg_dump` cron,
  `backfill-identity` from the VM checkout).
- The image builds with `npm ci`, runs as the `node` user, and carries a
  `HEALTHCHECK` hitting `/health` (busybox wget).

## Observability

- Every REST request and every MCP tool call writes one async, non-blocking
  `request_logs` row: source (`rest`|`mcp`), endpoint, status, latency,
  cpv/buyer/company filters, search query text (`q`), `zero_result` (empty
  result set), `user_agent`, paid flag, error code.
- Data minimization: paid requests record the pseudonymous payment `client_key`
  (dev token HMAC or x402 payer wallet); unpaid requests record
  `sha256(ip + OPERATOR_KEY)` — raw IPs are never stored in new rows.
- Every payment (success/failure/replay) writes a `payments` row.
- Structured JSON logs on stdout (payment events, harvest progress, errors).
- `GET /v1/stats` (operator key) returns: `unique_clients`,
  `requests_by_endpoint` (incl. paid counts), `requests_by_source`,
  `zero_result_queries` (count + rate), `payment_required_responses`,
  `payments` (attempts, successes, `revenue_usd`, by status and by
  network/provider), `repeat_clients` (≥2 paid requests + top repeaters),
  `top_searches`, `unique_user_agents` (count + top), `top_requested`
  (cpvs/buyers/companies), `failed_queries`, `failed_requests_rate`,
  `data_null_rates` (award value/winner null share), and the in-memory metrics
  snapshot.

## Testing

```bash
npm test                 # 567 unit tests (vitest, pg-mem + fixtures)
npm run test:api-smoke   # server wiring smoke (payment middleware stubbed)
npm run test:integration # REAL app + REAL embedded postgres + live TED slice
npm run smoke            # autonomous-agent acceptance test (needs a running,
                         # ingested instance; BASE_URL env, default :3000)
```

The integration suite starts `scripts/dev-db.ts` (embedded Postgres 18 on port
5433), runs migrations, ingests 25 live TED notices, boots
`buildServer → registerWeb → mountMcp` on an ephemeral port, and asserts the
402→faucet→paid flow, envelope shape, replay rejection, renewals and the MCP
tool list. **It skips gracefully if `api.ted.europa.eu` is unreachable.**

## Limitations (honest list)

- **PLACSP ingester is opt-in** (`PLACSP_ENABLED=false` in the code default;
  the production profile flips it on with `PLACSP_ENABLED=true` +
  `PLACSP_SCHEDULE=true`). Enable it explicitly for `--source placsp|all` or
  scheduled runs. TED remains the default source.
- **No LLM anywhere** — search is Postgres FTS (`spanish` config), forecast
  signals are deterministic SQL/date math.
- **x402 settlement is tested against a mock facilitator, not the live one**
  — the server-side verify+settle flow (and the client-side smoke agent) are
  covered by tests, but a run against the public facilitator requires a funded
  Base Sepolia wallet (see "Run the agent smoke test with real x402 payments").
- Framework agreement values are **ceiling amounts**, not actual spend.
- Unit tests use `pg-mem`, which lacks window functions and has
  `count(*) FILTER` / `ON CONFLICT...RETURNING` quirks — full-app SQL is
  therefore only covered by the integration suite against real Postgres.
- `scripts/dev-db.ts` (embedded-postgres) requires system libraries the
  bundled binaries link against (e.g. libicu); if `initdb` fails in your
  environment, use `docker compose up db` instead.
- Single-process in-memory rate limiter (per-instance; not shared across
  replicas).
