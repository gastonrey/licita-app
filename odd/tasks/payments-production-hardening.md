# Payments production hardening

Objective: no request is charged for input we reject, and money is never kept for a request we failed to serve. Production rollout is verified by the operator with the checklist below, because the agent has no production access.
Branch: (not created — changes pending commit)
Delivery strategy: ask-on-risk
Test runner: `npm test` (vitest, unit-only), `npm run test:api-smoke`, `npm run typecheck`, `npm run build`

## Specs

- **S1** Invalid input must never cost money. On every priced REST route the request is validated before any payment gate runs, so `400 invalid_query` leaves `payments` empty, the credit balance untouched, the trial quota untouched, and an x402 proof unspent. The 402 envelope for a valid-but-unpaid request is unchanged.
- **S2** A charged request that we fail to serve (HTTP 5xx) is refunded automatically when the money is reversible: `credit` and `creem` restore `credit_accounts.balance_cents`, `trial` restores one quota unit in `api_clients.calls_remaining`. Exactly once, keyed by the original proof (`payments.proof = 'refund:<original>'`, `status = 'refunded'`), never counted as revenue or as a new attempt. 4xx stays charged: a zero-result or not-found lookup is a delivered, metered query.
- **S3** x402 keeps `verify` + on-chain `settle` before serving (protocol requirement). Because the transfer is irreversible, S1 is the only defence against paying for rejected input; a post-settlement 5xx is an operational incident for the operator, not silently refunded.
- **S4** Paid MCP tools follow S2: the debit is committed before the tool runs, and an internal error refunds it exactly once. A delivered tool answer (`not_found`, empty result, validation) stays metered.
- **S5** The ledger must never read a refunded charge as collected money: `request_logs.refunded` marks the row, the Charge badge reads `refunded`, and every "charged" aggregate excludes it.
- **S6** Production rollout is verifiable without host access: migrations run on boot before `listen`, the deploy order is safe, and the operator has a read-only audit plus smoke commands.

## Tasks

| ID | Specs | Route | Status | Evidence |
| --- | --- | --- | --- | --- |
| T1 | S1 | inline | done | `test/unit/payments.order.test.ts` (4) — 400 leaves payments empty, proof still verifiable, credit balance untouched, invalid body on `/v1/research` no longer 402 |
| T2 | S2, S5 | inline | done | `test/unit/payments.refund.test.ts` (5) — balance restored, trial quota restored, exactly-once, no refund for dev/x402, 4xx untouched, `request_logs.refunded = true` |
| T3 | S3, S6 | inline | done | this document + operator checklist below |
| T4 | S4 | inline | done | `test/unit/mcp.refund.test.ts` (2) — internal error refunds the debit, a delivered empty answer does not |

## Evidence (real PostgreSQL 16 + real app)

```
invalid query + credit key -> 400  balance=100  payments=0
valid query   + credit key -> 200  balance=98   payments=1
valid query, handler 500   -> 500  balance=98   payments=success, refunded
request_logs row           -> GET /v1/search | 500 | 0.02 | credit | refunded=true
dashboard                  -> "$0.02 · refunded"; Paid endpoint calls=3, Charged=2 (refund excluded)
```

## Production checklist (operator-run — the agent has no production access)

Deploy order: the app migrates on boot before listening (`src/index.ts`), so shipping the app and its migrations together is safe. Do not start a second app instance against a database where `015` has not been applied: the request-log INSERT includes `refunded` and a missing column would silently drop rows.

1. `docker compose -f docker-compose.prod.yml up -d --build` (or the deploy workflow), then check the boot log for `migrations applied` including `014_request_price.sql` and `015_request_refunded.sql`.
2. Read-only audit (expect 0 rows for the first, 0 for the second once the deploy is healthy):
   ```sql
   SELECT count(*) FROM request_logs
    WHERE price_usd IS NULL AND endpoint LIKE 'GET /v1/%' AND ts > now() - interval '1 hour';
   SELECT status, count(*) FROM payments
    WHERE created_at > now() - interval '1 day' GROUP BY status ORDER BY status;
   ```
3. Smoke in order: `GET /v1/radar/preview` → 200 free; `GET /v1/search?q=x&size=9999` → 400 with **no** new `payments` row; `GET /v1/search?q=x` without proof → 402; with a funded proof/x-client-key → 200 and one `payments` row.
4. Watch the log for `payment_refund` (expected only after a 5xx) and `payment_refund_failed` (needs manual credit back).
5. x402: a settled transfer cannot be refunded. If a 5xx appears after settlement, refund manually from the operator wallet using `payments.payer_address`/`tx_hash` as evidence.

## Log

### L1 — user request (verbatim)
"Arreglá todo lo que encontraste y asegurate que funcione todo en produccion con respecto a los pagos y los features que ofrecemos"

### L2 — evidence: paid-before-validated
`src/api/server.ts` registered every priced route as `preHandler: [paymentPreHandler(...), <validation>]`, so a 400 was only reachable after the gate charged. `src/pay/x402Provider.ts` runs facilitator `settlePayment` before returning `ok`, so the transfer is final before the handler executes.

### L3 — evidence: migrations on boot
`src/index.ts` calls `runMigrations(adminDb)` before `buildServer`/`listen`.

### L4 — incident found during verification
Editing `014_request_price.sql` after it had been applied added nothing (`runMigrations` keys on file name; the run returned `[]`). The refunded flag therefore shipped as its own additive `015_request_refunded.sql`. Never edit an applied migration.

### L5 — trial refund unit
`tryCreditDebit` decrements `api_clients.calls_remaining` by 1 per accepted call (the price only gates affordability, it is not the unit), so the trial refund adds exactly one unit and writes a `0.00` refund row that matches the original.
