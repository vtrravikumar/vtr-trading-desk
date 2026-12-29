const API_ROOT = "https://api.upstox.com/v3/historical-candle";
const SOURCE = "upstox_historical_candle_v3";
const DAY_MS = 86400000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const isoDate = date => date.toISOString().slice(0, 10);
const sha256 = async value => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value))))]
  .map(byte => byte.toString(16).padStart(2, "0")).join("");

function validCandle(row, fromDate, toDate) {
  if (!Array.isArray(row) || row.length < 6) return false;
  const [timestamp, open, high, low, close, volume, openInterest] = row;
  if (typeof timestamp !== "string" || !Number.isFinite(Date.parse(timestamp))) return false;
  const date = timestamp.slice(0, 10);
  if (date < fromDate || date > toDate) return false;
  const prices = [open, high, low, close].map(Number);
  if (prices.some(value => !Number.isFinite(value) || value <= 0)) return false;
  if (prices[1] < Math.max(prices[0], prices[2], prices[3])) return false;
  if (prices[2] > Math.min(prices[0], prices[1], prices[3])) return false;
  if (!Number.isSafeInteger(Number(volume)) || Number(volume) < 0) return false;
  if (openInterest != null && (!Number.isSafeInteger(Number(openInterest)) || Number(openInterest) < 0)) return false;
  return true;
}

async function fetchInstrument(env, instrument, fromDate, toDate) {
  const url = [API_ROOT, encodeURIComponent(`NSE_EQ|${instrument.isin}`), "days", "1",
    encodeURIComponent(toDate), encodeURIComponent(fromDate)].join("/");
  const response = await fetch(url, {
    headers: { Accept: "application/json", Authorization: `Bearer ${env.UPSTOX_ANALYTICS_TOKEN}` },
    signal: AbortSignal.timeout(12000)
  });
  if (response.status === 429) throw new Error("provider_rate_limited");
  if (response.status === 401 || response.status === 403) throw new Error("credential_rejected");
  if (!response.ok) throw new Error("provider_http_" + response.status);
  const payload = await response.json();
  const rows = payload?.data?.candles;
  if (payload?.status !== "success" || !Array.isArray(rows) ||
      rows.some(row => !validCandle(row, fromDate, toDate))) throw new Error("invalid_provider_candles");
  if (new Set(rows.map(row => row[0])).size !== rows.length) throw new Error("duplicate_provider_candles");
  return rows;
}

async function persistCandles(env, instrument, rows, retrievedAt) {
  const statements = [];
  for (const row of rows) {
    const [timestamp, open, high, low, close, volume, openInterest] = row;
    const candleDate = timestamp.slice(0, 10);
    const fingerprint = await sha256({
      instrumentKey: `NSE_EQ|${instrument.isin}`, candleDate,
      open: Number(open), high: Number(high), low: Number(low), close: Number(close),
      volume: Number(volume), openInterest: openInterest == null ? null : Number(openInterest)
    });
    statements.push(env.TRADING_DB.prepare(`INSERT OR IGNORE INTO upstox_daily_candles
      (candle_id,instrument_key,candle_date,open_price,high_price,low_price,close_price,
       volume,open_interest,source,source_sha256,retrieved_at)
      VALUES (?,?,?,?,?,?,?,?,?,'upstox_historical_candle_v3',?,?)`)
      .bind(crypto.randomUUID(), `NSE_EQ|${instrument.isin}`, candleDate,
        Number(open), Number(high), Number(low), Number(close), Number(volume),
        openInterest == null ? null : Number(openInterest), fingerprint, retrievedAt));
  }
  let inserted = 0;
  for (let offset = 0; offset < statements.length; offset += 100) {
    const results = await env.TRADING_DB.batch(statements.slice(offset, offset + 100));
    inserted += (results || []).reduce((sum, result) => sum + Number(result?.meta?.changes || 0), 0);
  }
  return inserted;
}

async function runIngestion(env, scheduledTime) {
  const db = env.TRADING_DB;
  const runId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  await db.prepare(`INSERT INTO upstox_ingestion_runs
    (run_id,trigger_type,scheduled_at,started_at,run_status)
    VALUES (?,'scheduled',?,?,'running')`).bind(runId, scheduledTime, startedAt).run();

  const summary = { total: 0, succeeded: 0, empty: 0, failed: 0, candles: 0, inserted: 0 };
  const failures = [];
  try {
    const token = env.UPSTOX_ANALYTICS_TOKEN;
    if (typeof token !== "string" || !token.trim()) throw new Error("analytics_token_not_configured");
    const query = await db.prepare(`
      SELECT p.isin, COALESCE(i.symbol,p.symbol) AS symbol
      FROM portfolio_positions p
      JOIN portfolio_instruments i ON i.isin=p.isin
      WHERE p.snapshot_id=(SELECT snapshot_id FROM portfolio_snapshots
        ORDER BY captured_at DESC, created_at DESC LIMIT 1)
        AND p.quantity>0 AND i.exchange='NSE' AND i.instrument_status='active'
      ORDER BY COALESCE(i.symbol,p.symbol),p.isin
    `).all();
    const instruments = query?.results || [];
    summary.total = instruments.length;
    if (!summary.total) throw new Error("no_active_portfolio_instruments");

    // Fetch a rolling seven-calendar-day window. Repeated cron runs catch
    // delayed publications and holidays; candle fingerprints make replays safe.
    const to = new Date(scheduledTime);
    const from = new Date(to.getTime() - 7 * DAY_MS);
    const fromDate = isoDate(from), toDate = isoDate(to);
    for (const instrument of instruments) {
      try {
        const rows = await fetchInstrument(env, instrument, fromDate, toDate);
        summary.candles += rows.length;
        if (!rows.length) {
          summary.empty += 1;
        } else {
          summary.inserted += await persistCandles(env, instrument, rows, new Date().toISOString());
          summary.succeeded += 1;
        }
      } catch (error) {
        summary.failed += 1;
        failures.push({ symbol: instrument.symbol || instrument.isin, code: error?.message || "unknown_error" });
      }
      await sleep(1500);
    }
    const status = summary.failed ? (summary.succeeded || summary.empty ? "partial" : "failed") : "succeeded";
    await db.prepare(`UPDATE upstox_ingestion_runs SET completed_at=?,run_status=?,
      instruments_total=?,instruments_succeeded=?,instruments_empty=?,instruments_failed=?,
      candles_returned=?,candles_inserted=?,error_summary=? WHERE run_id=? AND run_status='running'`)
      .bind(new Date().toISOString(), status, summary.total, summary.succeeded, summary.empty,
        summary.failed, summary.candles, summary.inserted,
        failures.length ? JSON.stringify(failures) : null, runId).run();
    return { runId, status, ...summary };
  } catch (error) {
    await db.prepare(`UPDATE upstox_ingestion_runs SET completed_at=?,run_status='failed',
      instruments_total=?,instruments_succeeded=?,instruments_empty=?,instruments_failed=?,
      candles_returned=?,candles_inserted=?,error_summary=? WHERE run_id=? AND run_status='running'`)
      .bind(new Date().toISOString(), summary.total, summary.succeeded, summary.empty,
        summary.failed, summary.candles, summary.inserted, error?.message || "unknown_error", runId).run();
    throw error;
  }
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runIngestion(env, new Date(controller.scheduledTime).toISOString())
      .then(result => console.log("Upstox scheduled ingestion completed", result))
      .catch(error => console.error("Upstox scheduled ingestion failed", { code: error?.message || "unknown_error" })));
  },
  async fetch() {
    return new Response("Not found", { status: 404 });
  }
};
