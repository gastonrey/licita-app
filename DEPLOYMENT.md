# DEPLOYMENT.md — licita-agent production ops runbook

Single-owner, single-VM deployment for public launch. No Kubernetes, no
microservices, no ORM: one `node:20-alpine` container in front of one
`postgres:16-alpine` container, orchestrated by `docker compose
-f docker-compose.prod.yml`. Total bill of materials: one VM, one domain, one
Postgres data volume.

The whole flow is testable in minutes on a laptop: build, boot, hit `/health`,
run the migrate step, then start the app. This file assumes the app directory
(checkout of `app/`) is present on the VM at `/opt/licita`.

---

## 1. Topology

```
Internet
   │  HTTPS (TLS termination)
   ▼
Reverse proxy (Caddy / nginx / Cloudflare Tunnel)   ← the only public listener
   │  proxies to 127.0.0.1:3000 (X-Forwarded-For)
   ▼
app container  (Fastify, NODE_ENV=production, PAYMENTS_MODE=credits)
   │  connects to `db:5432` over the compose network as role `licita_app`
   ▼
db container  (postgres:16-alpine, volume `pgdata`)
   └─ 127.0.0.1:5432 published for host-side ops only (pg_dump, backfill)
```

- The app binds **127.0.0.1:3000 only**. Postgres binds **127.0.0.1:5432
  only**. Nothing listens on a public interface.
- Migrations are an explicit deploy step: the `migrate` one-shot service
  applies DDL on the admin connection (`DATABASE_URL`) and exits 0; the `app`
  service starts only after `migrate` exits 0. App traffic runs as the
  low-privilege `licita_app` role (no DDL). The app CMD re-runs the idempotent
  migrate on boot as a safety net — it is a no-op when nothing is pending.

---

## 2. Prerequisites

1. **A VM** with Docker Engine + Compose v2 and enough disk for the Postgres
   volume. Sizing guidance in §9 (2 vCPU / 4 GB is comfortable).
2. **The app directory** at `/opt/licita` (this checkout: `docker-compose.prod.yml`,
   `Dockerfile`, `docker/db/init/`, `migrations/`, `.env.example`). A plain
   `git clone`/`scp` is fine; do not add dev-only files.
3. **A Creem account** (Merchant of Record) with live/test API key, webhook
   secret, and one-time products for the $5/$10/$25 prepaid credit packs
   (`CREEM_PRODUCT_ID_CREDITS_5`, `_10`, `_25`). See §2 variables.
4. **DNS + TLS.** Create an `A`/`CNAME` record to the VM and put a reverse
   proxy in front (Caddy with an automatic certificate is the least effort;
   nginx, Traefik or Cloudflare Tunnel also work). The proxy must forward
   `X-Forwarded-For` (Caddy does by default) because `TRUST_PROXY=true`.
   Example Caddyfile:
   ```
   api.yourdomain.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```
5. **Secrets generator**: `openssl rand -hex 32` three times (see below).
6. **A public webhook URL** for Creem (`https://api.yourdomain.com/v1/creem/webhook`)
   and, for test charges, a Creem test-mode API key + product ids.

### Required vs optional variables

Required in the prod profile (compose aborts or the app refuses to boot if
unset — `docker-compose.prod.yml` documents them):

| Var | Meaning |
|---|---|
| `POSTGRES_PASSWORD` | admin DB password (migrations). Random string |
| `LICITA_APP_PASSWORD` | password for the low-privilege `licita_app` role. Random string |
| `OPERATOR_KEY` | `x-operator-key` header value for `GET /v1/stats`. Random string |
| `BASE_URL` | public https origin every served URL is derived from |
| `PAYMENTS_MODE` | set to `credits` by the prod compose profile (card prepaid credit packs via Creem) |

Optional with prod defaults (override in `.env` to change):

| Var | Prod default | Note |
|---|---|---|
| `LOG_LEVEL` | `info` | `debug` for verbose JSON logs |
| `TRUST_PROXY` | `true` | keep `true` behind a reverse proxy |
| `RATE_LIMIT_MAX_KEYS` | `10000` | in-memory rate limiter bucket size |
| `RATE_LIMIT_DENY_IPS` | _(empty)_ | soft denylist of client IPs (comma-separated); immediate 429 |
| `INGEST_MONTHS` | `48` | harvest window in months |
| `INGEST_ON_BOOT` | `true` | arms the daily scheduler (first run at `INGEST_CRON_HOUR`) |
| `INGEST_CRON_HOUR` | `4` | UTC hour of the daily ingest |
| `PLACSP_ENABLED` | `true` | PLACSP on in production |
| `PLACSP_MAX_PAGES` | `5` | RFC 5005 pages per PLACSP feed |
| `PLACSP_DELAY_MS` | `1000` | minimum delay between PLACSP feed requests |
| `PLACSP_SCHEDULE` | `true` | include PLACSP in the daily scheduler run |
| `NATIONAL_ENABLED` | `true` | national below-threshold sources on in production (DE, FR, NL, PL, LV, GR, PT) |
| `NATIONAL_SCHEDULE` | `true` | include those national sources in the daily scheduler run |
| `NATIONAL_LOOKBACK_DAYS` | `14` | publication window for each national harvest |
| `NATIONAL_DELAY_MS` | `500` | minimum delay between national upstream requests |
| `PAY_HMAC_SECRET` | *(empty)* | local dev faucet secret only; surfaced so it can never be `change-me-in-prod` |
| `LEAD_NOTIFY_EMAIL` | `eutendersai@gmail.com` | operator inbox for demo-request mail |
| `RESEND_API_KEY` | *(empty)* | empty disables lead, digest, and trial mail |
| `RESEND_FROM` | `EU Tenders AI <hola@eutendersai.com>` | verified Resend sender on eutendersai.com |
| `DEMO_AUTOREPLY_ENABLED` | `true` | English confirmation to the lead; still needs `RESEND_API_KEY` |
| `DIGEST_ENABLED` | `false` | weekly operator digest and customer radar stay off |
| `DIGEST_CRON` | `0 9 * * 1` | Monday 09:00 UTC, only if the digest gate is open |
| `DIGEST_FROM_EMAIL` | *(empty)* | required in production when `DIGEST_ENABLED=true` |
| `DIGEST_BCC` | *(empty)* | operator-digest recipients; required in production when the digest is on |
| `SCHEDULED_GENERATION_EVENTS` | `true` | master gate. The weekly mail also needs `DIGEST_ENABLED=true` |
| `CREEM_API_BASE_URL` | `https://api.creem.io` | `https://test-api.creem.io` for a test-mode checkout. https only; those two hosts |
| `CREEM_PRODUCT_ID_RADAR_MONTHLY` | *(empty)* | empty records interest instead of checkout. Same for `_RADAR_ANNUAL`, `_PRO_MONTHLY`, `_PRO_ANNUAL`, `_TEAM_MONTHLY` |
| `CREEM_PRODUCT_ID_CREDITS_5` | *(empty)* | one-time product id for the $5 prepaid credit pack (same pattern for `_CREDITS_10`, `_CREDITS_25`); unconfigured packs are not offered at checkout |
| `RESEARCH_PRICE_USD` | `0.50` | `POST /v1/research` price |
| `TRIAL_ENABLED` | `false` | trial `lct_` keys stay inert |

---

## 3. One-time deploy

```bash
cd /opt/licita

# 3a. Environment file (secrets have NO defaults)
cp .env.example .env
#    POSTGRES_PASSWORD=$(openssl rand -hex 32)
#    LICITA_APP_PASSWORD=$(openssl rand -hex 32)
#    OPERATOR_KEY=$(openssl rand -hex 32)
#    BASE_URL=https://yourdomain.com
#    CREEM_ENABLED=true
#    CREEM_API_KEY=creem_<test or live key>
#    CREEM_WEBHOOK_SECRET=whsec_<from Creem dashboard>
#    CREEM_PRODUCT_ID=prod_<legacy single product>
#    CREEM_PRODUCT_ID_CREDITS_5=prod_... CREDITS_10=... CREDITS_25=...

# 3b. Database first — creates roles via docker/db/init/01_roles.sh on first
#     init, then becomes healthy.
docker compose -f docker-compose.prod.yml up -d db

# 3c. Apply migrations as an explicit step (admin connection, DDL). Exits 0
#     when done; the app will not start until it does.
docker compose -f docker-compose.prod.yml up -d migrate
#     watch it:  docker compose -f docker-compose.prod.yml ps migrate
#     (expect "Exited (0)")

# 3d. Start the app. It waits for migrate to exit 0, then serves.
docker compose -f docker-compose.prod.yml up -d app
#     watch it:  docker compose -f docker-compose.prod.yml ps
#     (app should become "healthy" within ~30s)

# 3e. Sanity check from the VM
curl -s http://127.0.0.1:3000/health        # {"status":"ok","db":"up"}
curl -s http://127.0.0.1:3000/v1/pricing    # free endpoint; 200
```

**Every later deploy** (code update, or new `migrations/*.sql`) is the same
two-step: `up -d migrate` then `up -d app`. Migrations are idempotent and
safe to run repeatedly. For a code update, rebuild first:
`docker compose -f docker-compose.prod.yml build`.

> **Existing databases (deployed before this runbook).** If the DB already
> exists and was initialized with an old `01_roles.sh`, the `licita_app` role
> may lack `USAGE` on sequences — without it, observability and payment
> logging fail with `permission denied for sequence ..._id_seq`. The
> `005_sequence_grants.sql` migration fixes that automatically; it is applied
> by the `migrate` step above.

---

## 4. First ingest

The scheduler **arms** when the app boots (`INGEST_ON_BOOT=true`) but does
**not** ingest at boot — it fires at the next `INGEST_CRON_HOUR` (04:00 UTC by
default). The first harvest is therefore a manual, explicit run so data is
usable immediately:

```bash
cd /opt/licita

# 4a. TED full window + PLACSP (both sources). Idempotent and resumable.
docker compose -f docker-compose.prod.yml run --rm app \
  node dist/src/ingest/cli.js --once --source all
#     Expect the final line: {"level":"info","msg":"ingest summary",
#     "notices_seen":..., "upserted":..., ..., "errors":0}
#     Any errors is exit code 1 (see §8, "ingest partial failures").

# 4b. Identity backfill (one-time, host-side — the script is not in the image).
#     Needs Node 20 + dev deps once on the VM, and reaches the DB on loopback:
cd /opt/licita
npm ci
DATABASE_URL="postgres://licita:${POSTGRES_PASSWORD}@127.0.0.1:5432/licita" \
npm run backfill-identity
#     Expect {"level":"info","msg":"identity backfill done",...,"conflicts":0}
```

After 4a/4b the data is live and the scheduler handles everything from the
next 04:00 UTC onward (TED + PLACSP + enabled national sources, idempotent upserts) **only if the app
process has `INGEST_ON_BOOT=true`**. `docker-compose.prod.yml` defaults that
to `true`, plus `PLACSP_ENABLED=true`, `PLACSP_SCHEDULE=true`,
`NATIONAL_ENABLED=true` and `NATIONAL_SCHEDULE=true`, but a host
`.env` value wins. `INGEST_ON_BOOT=false` never arms the scheduler: no new
TED, PLACSP or national notices arrive until the next manual `--once`. The code default
in `src/config.ts` is also `false`. TED harvests EU-wide award notices
(all buyer countries) and open contract notices in CPV 48* and 72* published
in the last `INGEST_MONTHS` (default 48). Production compose sets
`PLACSP_ENABLED=true` and `NATIONAL_ENABLED=true`; `/status` reports whether
PLACSP and the national below-threshold sources are active on that
deployment. Indexed national sources are Germany, France, the Netherlands,
Poland, Latvia, Greece and Portugal. Other EU national portals are not
indexed. The
daily PLACSP crawl is newest-first and stops after `PLACSP_MAX_PAGES` pages
per feed (default 5); `--once --source all` uses the same page cap.
National harvests use `NATIONAL_LOOKBACK_DAYS` (default 14).

```bash
docker compose -f docker-compose.prod.yml exec app printenv \
  INGEST_ON_BOOT PLACSP_ENABLED PLACSP_SCHEDULE NATIONAL_ENABLED NATIONAL_SCHEDULE INGEST_CRON_HOUR INGEST_MONTHS PLACSP_MAX_PAGES

# In the host .env, then recreate:
#   INGEST_ON_BOOT=true
#   PLACSP_ENABLED=true
#   PLACSP_SCHEDULE=true
#   NATIONAL_ENABLED=true
#   NATIONAL_SCHEDULE=true
docker compose -f docker-compose.prod.yml up -d app

# Do not wait for 04:00 UTC. Same command as 4a:
docker compose -f docker-compose.prod.yml run --rm app \
  node dist/src/ingest/cli.js --once --source all
```

A partial or failed
run is safe to re-run.

---

## 5. Smoke tests

### Local dev-mode smoke (before touching Sepolia)

Build and run the stack locally (`PAYMENTS_MODE=dev`, faucet on — never in
production):

```bash
docker compose up --build -d            # dev profile
curl -s http://localhost:3000/health    # {"status":"ok","db":"up"}
BASE_URL=http://localhost:3000 npm run smoke   # 11-step autonomous-agent acceptance test
docker compose down
```

### Credits payment smoke (Creem test mode)

The production flow is prepaid API credits bought by card through Creem. With
`PAYMENTS_MODE=credits` and `CREEM_ENABLED=true` (test API base URL and test
product ids while trying it), smoke-test the checkout and credit grant:

```bash
BASE_URL=https://api.yourdomain.com
curl -s -X POST "$BASE_URL/v1/creem/checkout" \
  -H 'content-type: application/json' \
  -d '{"email":"you@example.com","credits":"10"}'
# → 303 {"data":{"url":"https://checkout.creem.io/..."}}
```

Complete the payment on Creem's test checkout. Creem calls the registered
webhook `POST /v1/creem/webhook`; the account receives the pack credits and the
API key is emailed (or reuses the existing account key). Then verify a priced
call debits the balance with `x-client-key: lct_...` and check `GET /v1/billing`.

Operational rules:

- Keep `CREEM_API_KEY` and the product ids in the same mode (test vs live).
- The webhook secret must match the Creem dashboard for the active mode;
  a bad signature returns 401 and grants nothing.
- A successful payment row is recorded in `payments`; webhook event ids are
  replay-protected in `webhook_events`.
- If the database fails while an event is processed, the webhook answers 500 and
  saves nothing. Creem retries after 30 seconds, 5 minutes, 30 minutes and 6
  hours. After a longer outage, resend the failed events from the Creem
  dashboard. A manual resend carries a new event id, so it is not recognised as
  a duplicate: resend only events that failed. Resending a processed credit-pack
  purchase would add the credits twice.

---

## 6. Daily operations

1. **Nothing to do** — the scheduler ingests TED + PLACSP + enabled national sources daily at
   `INGEST_CRON_HOUR` (04:00 UTC) and recomputes forecast signals.
2. **Health.** `curl https://api.yourdomain.com/health` →
   `{"status":"ok","db":"up"}`. A `503`/`degraded` means the app cannot reach
   Postgres. The container HEALTHCHECK hits the same endpoint.
3. **Usage / revenue.** `GET /v1/stats` with the operator key:
   ```bash
   curl -s https://api.yourdomain.com/v1/stats -H "x-operator-key: $OPERATOR_KEY" | jq .
   ```
   Returns clients, per-endpoint paid counts, `revenue_usd` (prepaid credit and subscription payments),
   repeat clients, top searches, null-data rates, and the in-memory metrics
   snapshot.
4. **Logs.** `docker compose -f docker-compose.prod.yml logs -f app --since 1h`
   — structured JSON on stdout. Watch for `creem webhook product not configured`
   and scheduled ingest lines (`scheduled ingest done` / `failed`).
5. **Deploying updates.** `git pull` on the VM, then
   `docker compose -f docker-compose.prod.yml build && up -d migrate && up -d app`.
   Restarting `app` kills a running ingest. The daily one starts at 04:00 UTC
   and has taken until about 09:45 UTC. The Deploy workflow waits for it
   (`scripts/wait-for-ingest.sh`, up to 5 h 40 min) and then deploys, or fails
   without deploying. For an urgent fix, cancel the waiting run (and any
   queued one) and start the workflow by hand with `force` checked; the next daily ingest catches up. A
   manual deploy on the VM does not wait: check first with
   `docker compose -f docker-compose.prod.yml logs app --since 8h | grep 'scheduled ingest'`
   (ingests started by hand with the CLI do not appear there).
   If `INGEST_CRON_HOUR` changes in the VM `.env`, set the same value for the
   wait step in `deploy.yml`.

---

## 7. Backups

Documented strategy only — implement the cron on the VM host. Postgres data
lives in the `pgdata` volume; the host publishes `127.0.0.1:5432`, so the
host's `pg_dump`/`psql` reach it directly with the `.env` values.

**Volume strategy (first line of defence):** snapshot `pgdata` only while
Postgres is stopped (a filesystem-level copy of a running PG data dir is not
safe). Treat volume snapshots as a last resort; logical dumps below are the
primary backup.

**Logical dumps (primary).** Add to the VM's crontab (`crontab -e`):

```cron
# Daily at 03:10 UTC (before the 04:00 ingest), keep 14 days
10 3 * * * cd /opt/licita && \
  . ./.env 2>/dev/null || true; \
  PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -h 127.0.0.1 -U licita -d licita -Fc \
    -f /var/backups/licita/$(date +\%F).dump && \
  find /var/backups/licita -name '*.dump' -mtime +14 -delete
```

`-Fc` (custom format) gives compressed, restore-able dumps. Test a restore at
least once:
```bash
PGPASSWORD=$POSTGRES_PASSWORD pg_restore -h 127.0.0.1 -U licita -d licita_restore /var/backups/licita/$(date +%F).dump
```
Replicate `/var/backups/licita` off-VM (rsync/scp/object storage) — a disk
failure takes the VM *and* its backups otherwise.

**Migration rollback** is a schema concern, not a data one — see §8.

---

## 8. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `docker compose ... up -d app` hangs at "starting" | app waits for `migrate` to exit 0. Check `docker compose -f docker-compose.prod.yml ps migrate`; if it shows `Exited (1)`, read `docker compose logs migrate`. Most often a wrong `POSTGRES_PASSWORD` (DB reachable, auth fails) |
| `migrate` fails with `database "licita" does not exist` / connection refused | `db` not healthy yet, or `POSTGRES_PASSWORD` mismatch with the existing volume. Never change `POSTGRES_PASSWORD` after first init |
| App logs `creem webhook product not configured` | a Creem checkout product id is not present in `CREEM_PRODUCT_ID*` env; set the matching product id (including `CREEM_PRODUCT_ID_CREDITS_5/_10/_25`) and redeploy |
| Creem webhook returns 401 | `CREEM_WEBHOOK_SECRET` does not match the active Creem mode. Copy the matching secret and redeploy |
| Credit pack checkout returns 409 | that pack's `CREEM_PRODUCT_ID_CREDITS_*` is empty or not configured; add the one-time product id |
| App logs `scheduled ingest failed` | TED/PLACSP endpoint hiccup or a partial harvest. Re-run `docker compose -f docker-compose.prod.yml run --rm app node dist/src/ingest/cli.js --once --source all` — ingests are idempotent upserts |
| **Ingest partial failures** | per-notice errors are counted in the summary (`errors`) and logged with `source_ref`; the harvest continues. Rows already written are kept. Re-running only touches the missing/updated ones. Exit code 1 on any error is the signal to re-run |
| `permission denied for sequence ..._id_seq` | DB initialized with an old role script. Apply the grants (idempotent) and re-run migrate: `docker compose -f docker-compose.prod.yml run --rm migrate`, or run the SQL from `migrations/005_sequence_grants.sql` manually |
| **Migration rollback** | there is no down-migration. Migrations are append-only and idempotent; to roll back a bad release, deploy the previous app image (it never *needs* newer schema to boot) and, if schema must be undone, take a `pg_dump` first and consult the migration SQL to reverse specific DDL manually. Never `DROP` a table from memory |
| Duplicate contracts marked too broadly (`013`, `contracts.dup_of`) | Clear marks with `UPDATE contracts SET dup_of = NULL;` and recompute signals directly. Do not use the ingest CLI for that recompute while this build is deployed: it runs `refresh_contract_dups()` first and marks them again. Revert the app commit and redeploy to stop search and signals from hiding those rows. The column can stay. Restore the pre-dedupe dump only if the column itself must go |
| Postgres down / `pgdata` corrupt | this is the only single point of failure. Restore the latest dump: create a fresh volume (`docker compose -f docker-compose.prod.yml down -v` loses data — do NOT do this casually), start `db`, then `pg_restore`. Volume snapshots (taken with PG stopped) are the fallback |
| Changed `NODE_ENV`/`PAYMENTS_MODE` accidentally | boot fails fast and lists every violation — fix `.env`/compose; production requires `PAYMENTS_MODE=credits` (the dev faucet is gated at code level and the boot check refuses dev anyway) |

---

## 9. Monthly cost estimate (single VM, no Kubernetes)

Assumptions: 1× 2 vCPU / 4 GB VM with 40 GB disk; Postgres 16 in the same
compose stack (self-hosted, `pgdata` volume); harvest window `INGEST_MONTHS`
(default 48) plus PLACSP feeds. A prior 24-month TED window was about 8,000
award notices and ~200–400 MB of data; that figure is not a 48-month size
claim. 1 TB egress/month.

| Item | Cost/month |
|---|---|
| VM (2 vCPU / 4 GB, e.g. Hetzner CPX21, Vultr 2GB/4GB tier, DO Droplet 4GB) | **$12–24** |
| Disk (40 GB) included in most plans; add snapshots if the plan charges per GB | $0–3 |
| Managed Postgres (optional — if you use e.g. Neon/Supabase instead of self-hosted) | $0–19 (free tier up to small) |
| TLS/certs (Caddy auto, Cloudflare free, Let's Encrypt) | $0 |
| Domain | ~$1–2 |

**Total: ≈ $15–45/month.** Self-hosted Postgres on the same VM keeps it at
the bottom of that range; a managed DB roughly doubles it but removes the
`pgdata` single point of failure and the §7 dump burden. If egress or log
volume grows, the levers are the rate limiter (`RATE_LIMIT_MAX_KEYS`), a
smaller `INGEST_MONTHS`, and `PLACSP_MAX_PAGES`.

No Kubernetes, no microservices, no multi-node — this stack fits entirely on
one small VM with the reverse proxy, app and DB colocated.

---

## 10. Creem live-mode flip checklist

Do this only after Creem test-mode checkout + webhook have run clean and you
have the live products ready.

- [ ] Create live one-time products in Creem for the $5 / $10 / $25 prepaid
      credit packs and set `CREEM_PRODUCT_ID_CREDITS_5`, `_10`, `_25` in
      `/opt/licita/.env`.
- [ ] Switch `CREEM_API_KEY` and `CREEM_WEBHOOK_SECRET` to the live-mode values
      from the Creem dashboard (never mix test product ids with a live key).
- [ ] Confirm `CREEM_ENABLED=true` and `PAYMENTS_MODE=credits` (the prod
      compose profile sets `PAYMENTS_MODE=credits`).
- [ ] Register the live webhook `https://api.yourdomain.com/v1/creem/webhook`
      and confirm it delivers `checkout.completed` and `subscription.paid`.
      Without `subscription.paid`, plans lose access when the first period ends.
- [ ] `cd /opt/licita && docker compose -f docker-compose.prod.yml up -d app`
      (env change only; `db`/`migrate` untouched).
- [ ] Verify `/health` reports the database up and Creem enabled, and
      `/v1/pricing` shows the three packs as `available: true`.
- [ ] Purchase a small live pack with a real card, confirm the API key email
      and a priced call debited with `x-client-key`, and check `revenue_usd` in
      `/v1/stats`.
- [ ] Watch `docker compose logs -f app` for 24h for webhook or ingest
      failures before trusting it fully.

### PLACSP WAF / rate throttling

El portal de PLACSP (contrataciondelsectorpublico.gob.es) está detrás de un WAF que puede responder HTTP 200 con una página HTML "Request Rejected" cuando una IP hace ráfagas de peticiones. El harvester detecta esa página y reintenta con backoff largo (30 s, 3 intentos); si persiste, la fuente se aborta y se cuenta en el summary como `waf_blocks > 0` (no en silencio). La ingestión diaria educada (≥500 ms entre peticiones) no debería disparar el bloqueo. Si `waf_blocks > 0` de forma repetida, sube `PLACSP_DELAY_MS` (por ejemplo a 2000).

---

## 11. Custom domain (P1 — production)

The service runs on `https://eutendersai.com` (web) with API/MCP at
`https://api.eutendersai.com` — a dual-origin deployment. Both domains resolve
to the same VM and Caddy reverse-proxies both to the same `app:3000` container:

1. **DNS** — at the registrar/Cloudflare, point both domains at the VM:
   - `eutendersai.com` → `A` record pointing at the VM IP.
   - `api.eutendersai.com` → `A` or `CNAME` record pointing at the same VM.
2. **Reverse proxy** — Caddy serves both domains with automatic TLS. Each
   site block forwards to the same container:
   ```
   eutendersai.com {
       reverse_proxy 127.0.0.1:3000
   }
   api.eutendersai.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```
3. **Environment** — set both origins in the production `.env`:
   ```
   BASE_URL=https://eutendersai.com
   API_BASE_URL=https://api.eutendersai.com
   ```
   `BASE_URL` drives discovery pages, sitemap, canonicals, OG and email links.
   `API_BASE_URL` drives the MCP server card URL and API-facing absolute URLs
   (currently the `url` in `/.well-known/mcp/server-card.json` and the MCP
   endpoint shown on the homepage). When `API_BASE_URL` is unset, MCP/API URLs
   fall back to `BASE_URL` (single-origin mode).
4. **Verify** — `curl https://eutendersai.com/health` and
   `curl https://api.eutendersai.com/health` both return
   `{"status":"ok","db":"up"}`. `curl https://eutendersai.com/.well-known/mcp/server-card.json`
   shows `url` pointing at `https://api.eutendersai.com/mcp`.
5. **Optional** — update any operator-facing copy that references the old URL.
   Public discovery surfaces (`/llms.txt`, `/openapi.json`) are origin-agnostic
   and need no change.
