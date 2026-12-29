# Upstox scheduled EOD ingestion Worker

This is a separate Cloudflare Worker because Pages Functions do not expose a Cron Trigger `scheduled()` handler.

## Schedule

The Cron Trigger runs every 30 minutes from 19:30 through 23:00 India time, Monday through Saturday (UTC expression: `*/30 14-17 * * 1-6`). Each invocation requests a rolling seven-calendar-day daily-candle window for the latest active NSE portfolio holdings. This catches delayed publication and naturally spans weekends and exchange holidays. Content fingerprints make repeated pulls idempotent.

## Production prerequisites

1. Apply migration `0023_upstox_ingestion_runs.sql` to the Production D1 database before deploying the Worker.
2. Configure the Worker-specific secret. The Pages secret is not shared with this separate Worker:
   ```sh
   cd workers/upstox-eod-cron
   npx wrangler secret put UPSTOX_ANALYTICS_TOKEN
   ```
   Paste the existing Upstox Analytics Token when prompted. Never place it in source control, wrangler.toml, command-line arguments, or logs.
3. Deploy:
   ```sh
   npx wrangler deploy
   ```
4. Confirm the Cron Trigger is visible in Cloudflare and inspect the authenticated Market Data → Scheduled ingestion health panel after the first run.

## Behaviour and safety

- Fetches only active NSE instruments in the latest portfolio snapshot.
- Uses Upstox Historical Candle V3 and the same per-candle SHA-256 fingerprint as the manual endpoint.
- Writes only to `upstox_daily_candles`; it never updates NSE EOD prices, portfolio holdings, valuations, orders or fills.
- Persists run-level success/partial/failure counts in `upstox_ingestion_runs`.
- Repeated schedule runs are safe. Empty responses are recorded as empty, not converted into zero-price candles.
- Failed instruments are recorded and retried by later scheduled runs through the rolling window.
- No notification or alert channel is configured in this phase; failures are visible in the run-history panel.
