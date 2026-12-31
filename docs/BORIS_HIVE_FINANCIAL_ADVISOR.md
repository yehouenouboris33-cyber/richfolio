# BORIS HIVE Financial Advisor

## Scope

This layer adds a deterministic advisory review on top of the existing Kraken market and risk engines. It is advisory-only: it does not submit orders, change Kraken balances, or grant execution authority.

## Current flow

1. Kraken market data and closed-candle technicals are collected by the existing monitor.
2. The existing `evaluateKrakenOpportunity` and `makeDecision` functions calculate the source decision and position size.
3. `advise()` runs three independent deterministic reviews:
   - **Data verifier**: freshness, data-quality score, news, fee, balance, and exposure verification.
   - **Risk critic**: risk-engine veto, zero/insufficient capital, position sizing, and false-signal risk.
   - **Decision reviewer**: confirms the source engine actually issued a BUY and that both preceding reviews passed.
4. Any failed gate downgrades a potential BUY to WAIT; a source NO TRADE remains NO TRADE.
5. The report is recorded in the bounded local advisor history and the monitor sends the advisor report rather than the raw engine message.

## Recommendation contract

- `BUY`: only when the source engine says BUY/STRONG BUY, the risk engine permits a positive size, data quality is at least 75/100, false-signal risk is below 60/100, and every required verification is present and fresh.
- `WAIT`: any incomplete evidence, stale data, high false-signal risk, or non-buy source decision that is not a hard NO TRADE.
- `NO TRADE`: source/risk engine explicitly blocks trading, including zero verified available capital.

The current Kraken spot engine does not produce a validated SELL/HOLD exit signal. This advisor intentionally does not invent one. Exit recommendations require a separate position-aware exit model and verified holdings/entry-cost data.

## Memory

`JsonAdvisorMemory` stores only recommendation metadata: timestamp, pair, source decision, final advisory action, scores, recommended size, and reasons. It does not store API keys, account credentials, or raw account balances. History is capped at 500 records and written via a temporary file followed by rename.

The crypto GitHub Actions cache now includes `state/boris-advisor-history.json` so the local JSON history can survive scheduled runner instances. This cache is operational history, not a durable database: GitHub cache eviction or workflow/cache failures can remove it. A future durable store should use a properly authenticated Supabase table or Cloudflare storage binding with explicit retention and access controls.

## Validation

Run from the repository root:

```bash
npm ci
npm run typecheck
npm test
```

The new tests cover successful gated BUY review, missing balance verification, zero-capital veto, and stale-data rejection.

## Not yet implemented

- Authenticated dashboard/API for reading advisor history.
- Persistent database-backed memory with user-scoped access control.
- Position-aware HOLD/SELL exit analysis.
- Cross-asset portfolio allocation and exposure aggregation.
- Real-world performance attribution and calibration of signal confidence.
- Additional asset classes (equities/ETFs) in this advisor pipeline.

These are intentionally separate follow-up milestones; they must not be represented as operational until implemented and tested.


## Durable advisor memory and dashboard

The \`advisor_history\` table stores recommendation metadata only: timestamp, market pair,
source decision, final advisory action, scores, indicative amount, risk approval, agent
findings, and short reasons. It never stores API keys, credentials, raw account balances,
or transaction instructions.

Rows are scoped to the configured BORIS HIVE owner in \`HIVE_OWNER_USER_ID\`. Supabase RLS
allows an authenticated user to read only rows whose \`user_id = auth.uid()\`. Browser
clients receive SELECT only; they cannot insert, update, or delete advisor records.
A database trigger retains at most 500 rows per user.

The scheduled GitHub runner sends a report to the \`boris-hive-ingest\` Edge Function using
the \`x-boris-hive-secret\` header. The function validates the payload, derives the owner
from its server-side \`HIVE_OWNER_USER_ID\` secret, and writes with the Supabase service role.
The owner ID is never accepted from the request body.

Configure these values only in secret/variable settings (never commit them):

- GitHub repository variable \`SUPABASE_URL\`: the Supabase project URL.
- GitHub repository secret \`BORIS_HIVE_INGEST_SECRET\`: a long random shared secret.
- Supabase Edge Function secret \`HIVE_INGEST_SECRET\`: the same shared secret.
- Supabase Edge Function secret \`HIVE_OWNER_USER_ID\`: the UUID of the intended BORIS HIVE account.

Supabase supplies \`SUPABASE_URL\` and \`SUPABASE_SERVICE_ROLE_KEY\` to deployed Edge Functions.
Never place the service-role key in GitHub, the browser, or source control.

Activation is intentionally separate from code delivery: apply migration
\`20261231000007_boris_advisor_history.sql\`, deploy the Edge Function, set its secrets,
add the GitHub variable/secret, then run the monitor once. Until then, the local JSON
history remains the fallback and the dashboard can legitimately be empty.
