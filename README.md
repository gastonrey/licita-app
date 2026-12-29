# licita-agent

[![M8ven Score](https://m8ven.ai/badge/mcp/gastonrey-licita-app-1d0qfs)](https://m8ven.ai/mcp/gastonrey-licita-app-1d0qfs)

Agent-native procurement intelligence API for European software, IT and
cybersecurity SMEs (CPV 72*/48*). TED (Tenders Electronic Daily) is the
primary EU source. The live harvest indexes TED award notices for EU
member-state buyers plus open TED contract notices with submission deadlines.
The United Kingdom is not covered.
Below-threshold national sources are PLACSP for Spain when enabled, plus
national adapters for Germany, France, the Netherlands, Poland, Latvia,
Greece and Portugal when national ingestion is enabled and the live index
has records. Other EU national portals are not indexed. Live counts are on
`/status` and in `GET /v1/demo` `source_metadata`.
To search all Europe in one shot, omit `region` on `GET /v1/search` or MCP
`search_tenders`; `region` filters place-of-performance NUTS, not buyer country.
To prospect open tenders in the next 6 months, use `type=tender` with
`deadline_from` / `deadline_to`; `from` / `to` filter publication date.

An external AI agent can — with **no human operator and no prior knowledge** —
discover the service (`GET /llms.txt`), understand it (`/openapi.json`,
`/docs`), read the price ladder (`GET /v1/pricing`), buy prepaid API credits
by card through Creem (Merchant of Record, $5/$10/$25 packs), and consume data
over **REST** or **MCP** (11 tools at `/mcp`). Every data row carries
provenance (source + source_ref + TED URL). Nulls are never fabricated.

Questions it answers: who bought, who won, for how much, under which CPV codes,
when contracts start/end, which active tenders look similar to a company's
track record, and which contracts are likely to be re-tendered soon.

## Live instance

A public production instance is live — agents can connect right now:

- **MCP (streamable-HTTP):** `https://api.eutendersai.com/mcp`
- **Discovery:** `https://eutendersai.com/llms.txt` · `/openapi.json` · `/v1/pricing` · `/docs`
- **Payments:** prepaid API credits bought by card via Creem ($5/$10/$25
  packs) plus Creem subscriptions for the monthly Radar/Pro/Team plans.
  Paid REST calls send `x-client-key: <API key emailed after purchase>`; unpaid
  calls return a plain 402 JSON envelope with an actionable hint. MCP tool
  calls return `{"payment_required": true, ...}` with `how_to_pay` steps and
  accept `client_key`.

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

For a project, white-label data deal or prepaid plan, contact `eutendersai@gmail.com`.

## Architecture

```
                    ┌──────────────────────────── app (Fastify, src/index.ts) ───────────────────────────┐
                    │                                                                                    │
 TED Search API ──► │ ingestion              REST /v1            payments           MCP            web   │
 v3 (no auth)       │ src/ingest/ted.ts      src/api/server.ts   src/pay/*          src/mcp/       src/   │
 (poll, 48 mo)      │ src/ingest/normalize   src/api/routes/*    middleware 402 →   server.ts      web/   │
 PLACSP ATOM ─────► │ src/ingest/placsp.ts   openapi, ratelimit  credits + Creem   11 tools,       pages   │
 (behind flag)      │ normalize-placsp.ts                                                    │
                    │ src/ingest/scheduler   openapi, ratelimit  credits + Creem   11 tools,       pages   │
                    │ src/forecast/signals   src/obs/* (logs,    x-client-key +       /mcp           /docs   │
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
| `PAYMENTS_MODE` | `dev` | `dev` = built-in HMAC faucet (local/test only); `credits` = prepaid API credits bought by card via Creem (production) |
| `PAY_HMAC_SECRET` | **required in dev mode** | HMAC secret signing local dev payment tokens |
| `OPERATOR_KEY` | **required always** | Header `x-operator-key` required by `GET /v1/stats` |
| `INGEST_MONTHS` | `48` | Harvest window (months back from today) |
| `INGEST_ON_BOOT` | `false` | `true` = start the daily ingest scheduler inside the app process |
| `INGEST_CRON_HOUR` | `4` | Hour (server-local) the scheduler fires the daily ingest |
| `PLACSP_ENABLED` | `false` | `true` = allow PLACSP ingestion via `--source placsp\|all` |
| `PLACSP_MAX_PAGES` | `5` | Max RFC 5005 feed pages fetched per PLACSP feed |
| `PLACSP_DELAY_MS` | `500` | Minimum delay between PLACSP feed requests (politeness) |
| `PLACSP_SCHEDULE` | `false` | `true` = include PLACSP in the daily scheduler run (needs `PLACSP_ENABLED=true`) |
| `STRIPE_ENABLED` | `false` | Fiat subscription arm (Stripe Checkout). **Default off** — nothing is advertised or reachable until you enable it (see the [Fiat revenue enablement checklist](#fiat-revenue-enablement-checklist)) |
| `STRIPE_SECRET_KEY` | — | Stripe secret key (`sk_test_` / `sk_live_`). Required + format-checked when `STRIPE_ENABLED=true` |
| `STRIPE_WEBHOOK_SECRET` | — | Stripe webhook signing secret (`whsec_`). Required + format-checked when `STRIPE_ENABLED=true` |
| `PRICE_CENTS` | `2900` | Monthly subscription price in cents (e.g. `2900` = €29.00). Published on `/docs`, `/v1/pricing` and the Stripe line item — keep them in sync by changing only this var |
| `TRIAL_ENABLED` | `false` | Trial/pro `lct_` api_clients key seam. **Default off** — when off, trial keys are inert and revert to the credit path (purchased Creem keys keep working). Production `true` requires `RESEND_API_KEY` + `BASE_URL` |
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
| `CREEM_PRODUCT_ID_CREDITS_5` | empty | One-time Creem product for the $5 prepaid API credit pack (500¢). Empty → that pack is not offered at checkout |
| `CREEM_PRODUCT_ID_CREDITS_10` | empty | One-time Creem product for the $10 prepaid API credit pack (1000¢) |
| `CREEM_PRODUCT_ID_CREDITS_25` | empty | One-time Creem product for the $25 prepaid API credit pack (2500¢) |

The same webhook (`POST /v1/creem/webhook`, production `https://api.eutendersai.com/v1/creem/webhook`) activates `kind=creem` for the legacy product and for every plan product above. It does not require the event's product id to equal `CREEM_PRODUCT_ID`. An event with no product id still activates. An unknown product id is acknowledged and does not grant a subscription.

A paid plan is active until the period end reported by Creem (one year for annual products or 30 days when it reports none). Each `subscription.paid` event extends it, so the Creem webhook must deliver both `checkout.completed` and `subscription.paid`. `POST /v1/creem/checkout` accepts optional `cpv`, `region` and `locale` for a plan. They travel as Creem checkout metadata and are stored in `demo_requests` only after payment, which puts the buyer on the weekly radar. Every weekly run also adds active plans that have no row yet.

Product ids are not code defaults. Creative Machine, test mode: Radar monthly `prod_DQLeAZkGLgSWSBe79doNr`, Radar annual `prod_39q3c29aWwXvkE4pqU4YUT`, Pro monthly `prod_4Iyrui9hjVwSeftMImc9Yg`, Pro annual `prod_3vkS91sGzp4aueHBuRCNEH`, Team monthly `prod_5z4JBpuINvsVJNU0avrcy0`. Live mode: Radar monthly `prod_6u3gvUJkvWAoGxaTErNAkX`, Radar annual `prod_7gx0yupTdQCxidUSmSdhWx`, Pro monthly `prod_4G9C8ej8VdeZgrWbY3jWYR`, Pro annual `prod_2tukZ9IRVOgeYsZ59Ar59W`, Team monthly `prod_PvJQIwYRo0wbntVsrBQVi`. Put the test ids in the server env only while `CREEM_API_KEY` is a test key.

To try a test payment: set `CREEM_ENABLED=true`, `CREEM_API_BASE_URL=https://test-api.creem.io`, the test API key, the test webhook secret, `CREEM_PRODUCT_ID`, and the five test ids. Open `/pricing?plan=radar&interval=monthly`, enter an email, and continue to payment. Creem's test checkout completes the charge and calls the webhook. The address becomes `kind=creem`, joins the weekly radar and, when Resend is set, receives a welcome email (with the `lct_` key if the account is new). A second click in the same browser session is a new checkout. Unset one plan id and that button goes back to "Guardar mi interés" with no error. Do not mix test product ids with a live API key.

## First ingestion

Either trigger one harvest manually:

```bash
# docker (prod profile): docker compose -f docker-compose.prod.yml run --rm app \
#   node dist/src/ingest/cli.js --once --source all   # compiled CLI, no tsx in the image
npm run ingest -- --once                 # full window (INGEST_MONTHS), TED only
npm run ingest -- --once --max-notices 25   # small slice
npm run ingest -- --once --source placsp --max-notices 25   # PLACSP slice (needs PLACSP_ENABLED=true)
npm run ingest -- --once --source all                       # TED + PLACSP + enabled national
```

Or let the app do it: `INGEST_ON_BOOT=true` arms the daily scheduler, which
fires the first harvest at the next `INGEST_CRON_HOUR` (04:00 UTC by default)
and re-harvests every 24h. It does **not** ingest at boot — the first harvest
is a manual `--once` run (see DEPLOYMENT.md). A host `.env` with
`INGEST_ON_BOOT=false` overrides the production compose default and leaves
TED, PLACSP and national sources frozen. `SCHEDULED_GENERATION_EVENTS` does not start or stop
that harvest; it only gates the weekly digest. See DEPLOYMENT.md §4.

### Data sources

| Source | Status | Notes |
|---|---|---|
| TED Search API v3 | **live** (default) | EU member-state award notices + open `cn-standard` contract notices with deadlines, CPV 72*/48*, `INGEST_MONTHS` window. UK not covered. |
| PLACSP sindicación (CODICE 3.2 over ATOM) | **live behind flag** (`PLACSP_ENABLED=true`) | Licitaciones feed (sindicacion_643) + contratos menores feed (sindicacion_1143), paged via RFC 5005 `rel=next`. Award rows only from TenderResults with awarded/formalized result codes; NIFs only from `schemeName="NIF"` — nothing is fabricated. License: datos abiertos, reuse per [datos.gob.es/avisolegal](https://www.datos.gob.es/avisolegal). |
| National below-threshold adapters | **live behind flag** (`NATIONAL_ENABLED=true`) | CPV 48 and 72 only, for Germany, France, the Netherlands, Poland, Latvia, Greece and Portugal. A country is named in the public offer only when that ingest is on and the live index has records. Other EU national portals are not indexed. Live counts are on `/status` and in `GET /v1/demo` `source_metadata`. |

See [`docs/eu-below-threshold-coverage.md`](docs/eu-below-threshold-coverage.md)
for the national adapters and [`docs/german-below-threshold-source.md`](docs/german-below-threshold-source.md)
for the earlier German evaluation.

Ingestion is idempotent (upserts keyed by `(source_id, source_ref)`) and safe
to kill/re-run. Verified live run against TED (2026-08-13, CPV 72*/48*, Spain,
last 24 months, capped at 25 notices):

```
notices_seen=25 → tenders=25, awards=44, companies=44, buyers=25,
contracts=44, forecast_signals=28, skipped=0, errors=0
```

The harvest window is `INGEST_MONTHS` (default 48). A prior 24-month
harvest saw ~8,000 award notices; that historical count is not a 48-month
coverage claim. After each run the
deterministic forecast signals (`duration_expiry`, `framework_expiry`,
`recurrence`) are deleted and recomputed.

## Using it as an agent

Discovery order: `/llms.txt` → `/openapi.json` → `/v1/pricing` → buy prepaid
credits → paid calls (or MCP at `/mcp`).

### REST: buy credits → pay from balance

Every priced endpoint is paid from a prepaid API credit balance bought by card
through Creem (Merchant of Record). The public credit packs are `$5`, `$10`
and `$25`.

```bash
BASE=http://localhost:3000

# 1. Create a Creem card checkout for a $10 credit pack
curl -s -X POST "$BASE/v1/creem/checkout" \
  -H 'content-type: application/json' \
  -d '{"email":"you@example.com","credits":"10"}'
# → 303 {"data":{"url":"https://checkout.creem.io/..."}}

# 2. Complete the card payment on Creem. Creem calls POST /v1/creem/webhook
#    (signature-verified); credits are added and the API key is emailed on
#    the first purchase (repeat purchases reuse the same key and accumulate).

# 3. Call any priced endpoint with the emailed API key
curl -s "$BASE/v1/search?cpv=72&type=award" -H "x-client-key: lct_<your key>"
# {"data":[...],"meta":{"request_id":"...","price_usd":"0.02","paid":true,"provenance":[...]}}

# 4. Check your prepaid balance at any time (free)
curl -s "$BASE/v1/billing" -H "x-client-key: lct_<your key>"
```

An unpaid or underfunded call returns a plain `HTTP 402` JSON error envelope
`{"error":{"code":"payment_required","message":...,"hint":...}}` pointing at
`POST /v1/creem/checkout`. No crypto wallet or per-call proof is required.
Monthly Radar/Pro/Team subscriptions are also paid through Creem but are
independent of API credits and do not include any.

The full autonomous flow is executable as the acceptance test:

```bash
BASE_URL=http://localhost:3000 npm run smoke   # 11 steps; exits 0 only if all pass
```

### MCP

Streamable-HTTP MCP endpoint at `POST /mcp` (stateless per request). Tools:
`search_tenders`, `get_tender`, `get_company`, `get_company_awards`,
`get_company_opportunities`, `get_buyer_history`, `get_renewals`,
`get_pricing`, `research`, `billing_get_balance`, `billing_purchase_credits`.
Paid tools accept `client_key` (the API key emailed after a Creem
credit-pack purchase). Unpaid paid-tools return
`{"payment_required": true, "price_usd": ..., "how_to_pay": ...}` as normal
content (`isError=false`) — follow `how_to_pay` to buy credits by card, then
retry with `client_key`. `billing_purchase_credits` creates a Creem checkout
(`{email, amount: 5|10|25}`) and `billing_get_balance` reads the balance.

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
                 "arguments":{"cpv":"72","type":"award","client_key":"lct_<your key>"}}}'
```

## Payments

- **`PAYMENTS_MODE=credits` (production).** Prepaid API credits bought by card
  through Creem: `POST /v1/creem/checkout` with `{email, credits:
  "5"|"10"|"25"}` opens a Creem Checkout session; the signature-verified
  `POST /v1/creem/webhook` credits the account and the API key is emailed on
  first purchase. Priced calls send `x-client-key: <API key>`; each call
  atomically debits the balance and records the payment. Insufficient balance
  returns a plain 402 JSON error with a Creem purchase hint. Credits never
  expire. Monthly plans are separate Creem subscriptions and do not include
  API credits.
- **`PAYMENTS_MODE=dev` (local/test only).** Priced endpoints return a dev
  402 shape with proofs minted by `POST /v1/dev-faucet` (HMAC-signed tokens,
  `PAY_HMAC_SECRET`, 5-minute expiry, single-use). The faucet route is removed
  entirely when `NODE_ENV=production`. Fresh databases without Creem product
  ids can still exercise the credit debit path with seeded accounts.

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
   to the credit path exactly like B1 — while purchased `kind='creem'`
   subscribers keep working regardless of the flag.
6. **Weekly digest (optional).** Set `DIGEST_ENABLED=true` plus
   `RESEND_API_KEY`, a verified `DIGEST_FROM_EMAIL` and `DIGEST_BCC` (operator
   digest recipients, delivered as Bcc — set it to your own address first).
   Production requires the Resend sender domain to be verified. `DIGEST_CRON`
   (default `0 9 * * 1`, UTC) controls cadence and
   `SCHEDULED_GENERATION_EVENTS=false` kills the digest scheduler entirely.
   The same timer sends the customer radar: up to 5 real CPV 48/72 renewals
   to a free signup, and up to 25 when that address has an active Radar, Pro
   or Team plan. Rows are contracts ending in 6 to 12 months, nearest
   first, one per procedure; contracts under EUR 15,000 or shorter than 6
   months are left out when the source reports it. The sender is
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
  mode; with `NODE_ENV=production` it requires `PAYMENTS_MODE=credits`, an
  absolute https `BASE_URL`, valid Creem product-id formats when Creem is
  enabled, and rejects known placeholder secrets (`change-me`,
  `change-me-in-prod`). All violations are reported in one error.
- **Faucet gating.** `POST /v1/dev-faucet` exists only when
  `PAYMENTS_MODE=dev` AND `NODE_ENV != 'production'`; otherwise no route is
  registered at all (generic 404 — the faucet is undiscoverable).
- **Rate limit (P1 classes):** in-memory token buckets per client, keyed by
  `x-client-key` (prepaid/trial), else client IP
  (requires `TRUST_PROXY` so `X-Forwarded-For` / CF-Connecting-IP via Caddy is
  correct). Classes: `POST /v1/demo/request` **5/min + 20/hour**; `/mcp`
  **30/min**; free samples `GET /v1/demo` + `GET /v1/radar/preview` **20/min**;
  paid/operator/discovery **60/min**. Soft denylist via `RATE_LIMIT_DENY_IPS`.
  Pure 429s skip `request_logs`. Bucket map bounded (`RATE_LIMIT_MAX_KEYS`,
  default 10,000). Over limit → 429 + `retry-after`. Per-instance; not shared
  across replicas.
- **Replay protection** on Creem webhook events: the event id is stored in
  `webhook_events` in the same transaction as the account change, so a
  duplicate is ignored and a failed delivery is processed when Creem retries
  it. Also single-use payment proofs/5-minute expiry in the local dev seam.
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

- `NODE_ENV=production` + `PAYMENTS_MODE=credits` (card prepaid credit packs
  via Creem); every secret is required via compose `:?` interpolation or
  configured in `.env` and enforced at boot by `validateConfig` — the dev
  faucet route does not exist.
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
  (hashed API key / prepaid account); unpaid requests record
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
- **No LLM anywhere** — search is Postgres FTS (`simple` + unaccent), forecast
  signals are deterministic SQL/date math. Contract-end signals rank ahead of
  buyer award patterns. Zero or negative amounts are null.
- **Creem checkout is validated against its API contract and mocked calls in
  unit tests** — a real card payment and live webhook should be verified once
  against Creem test mode before switching to live keys.
- Framework agreement values are **ceiling amounts**, not actual spend.
- Unit tests use `pg-mem`, which lacks window functions and has
  `count(*) FILTER` / `ON CONFLICT...RETURNING` quirks — full-app SQL is
  therefore only covered by the integration suite against real Postgres.
- `scripts/dev-db.ts` (embedded-postgres) requires system libraries the
  bundled binaries link against (e.g. libicu); if `initdb` fails in your
  environment, use `docker compose up db` instead.
- Single-process in-memory rate limiter (per-instance; not shared across
  replicas).
