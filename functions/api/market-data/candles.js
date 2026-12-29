const API_ROOT = "https://api.upstox.com/v3/historical-candle";
const KEY_PATTERN = /^NSE_EQ\|[A-Z0-9]{12}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;
const fail = (error, status) => Response.json({ error }, { status });

function validDate(value) {
  if (!DATE_PATTERN.test(value || "")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validCandle(row, fromDate, toDate) {
  if (!Array.isArray(row) || row.length < 6) return false;
  const [timestamp, open, high, low, close, volume, openInterest] = row;
  const prices = [open, high, low, close].map(Number);
  if (typeof timestamp !== "string" || !Number.isFinite(Date.parse(timestamp))) return false;
  const candleDate = timestamp.slice(0, 10);
  if (!validDate(candleDate) || candleDate < fromDate || candleDate > toDate) return false;
  if (prices.some(value => !Number.isFinite(value) || value <= 0)) return false;
  if (prices[1] < Math.max(prices[0], prices[2], prices[3])) return false;
  if (prices[2] > Math.min(prices[0], prices[1], prices[3])) return false;
  if (volume == null || !Number.isSafeInteger(Number(volume)) || Number(volume) < 0) return false;
  if (openInterest != null && (!Number.isSafeInteger(Number(openInterest)) || Number(openInterest) < 0)) return false;
  return true;
}

export async function onRequestGet({ request, env, data }) {
  if (!["preview", "production"].includes(env.APP_ENV)) return fail("unsupported_environment", 403);
  if (!data?.identity?.email) return fail("authentication_required", 401);
  // Browsers omit Origin on some same-origin GET requests. Fetch Metadata
  // provides the browser-enforced same-origin signal; validate Origin whenever
  // the user agent sends it, and reject cross-site/unknown fetch contexts.
  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if ((origin && origin !== new URL(request.url).origin) || fetchSite !== "same-origin") {
    return fail("same_origin_required", 403);
  }

  const params = new URL(request.url).searchParams;
  const instrumentKey = params.get("instrument_key");
  const fromDate = params.get("from_date");
  const toDate = params.get("to_date");
  if (!KEY_PATTERN.test(instrumentKey || "")) return fail("valid_nse_equity_instrument_key_required", 400);
  if (!validDate(fromDate) || !validDate(toDate) || fromDate > toDate) {
    return fail("valid_from_date_and_to_date_required", 400);
  }
  const span = (Date.parse(toDate + "T00:00:00Z") - Date.parse(fromDate + "T00:00:00Z")) / DAY_MS;
  if (span > 3653) return fail("daily_candle_range_exceeds_ten_years", 400);

  const token = env.UPSTOX_ANALYTICS_TOKEN;
  if (typeof token !== "string" || !token.trim()) return fail("upstox_analytics_token_not_configured", 503);

  const url = new URL([
    API_ROOT,
    encodeURIComponent(instrumentKey),
    "days",
    "1",
    encodeURIComponent(toDate),
    encodeURIComponent(fromDate)
  ].join("/"));

  let response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    return fail("upstox_provider_unavailable", 502);
  }
  if (response.status === 401 || response.status === 403) return fail("upstox_credential_rejected", 502);
  if (response.status === 429) return fail("upstox_rate_limited", 503);
  if (!response.ok) return fail("upstox_provider_error", 502);

  let payload;
  try { payload = await response.json(); } catch { return fail("upstox_invalid_response", 502); }
  const rows = payload?.data?.candles;
  if (payload?.status !== "success" || !Array.isArray(rows) || rows.some(row => !validCandle(row, fromDate, toDate))) {
    return fail("upstox_invalid_candle_response", 502);
  }
  const candleTimestamps = rows.map(row => row[0]);
  if (new Set(candleTimestamps).size !== candleTimestamps.length) {
    return fail("upstox_invalid_candle_response", 502);
  }

  const candles = rows.map(row => ({
    timestamp: row[0],
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
    openInterest: row[6] == null ? null : Number(row[6]),
    source: "upstox_historical_candle_v3",
    priceType: "historical_daily_candle"
  }));

  const receivedAt = new Date().toISOString();
  const db = env.TRADING_DB;
  if (!db) return fail("database_unavailable", 503);
  const statements = await Promise.all(candles.map(async candle => {
    const candleDate = candle.timestamp.slice(0, 10);
    const candleFingerprint = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify({
        instrumentKey, candleDate, open: candle.open, high: candle.high,
        low: candle.low, close: candle.close, volume: candle.volume,
        openInterest: candle.openInterest
      }))
    ).then(bytes => [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join(""));
    return db.prepare(`INSERT OR IGNORE INTO upstox_daily_candles
      (candle_id, instrument_key, candle_date, open_price, high_price, low_price, close_price,
       volume, open_interest, source, source_sha256, retrieved_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'upstox_historical_candle_v3', ?, ?)`)
      .bind(crypto.randomUUID(), instrumentKey, candleDate, candle.open, candle.high, candle.low,
        candle.close, candle.volume, candle.openInterest, candleFingerprint, receivedAt);
  }));
  const sourceSha256 = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(candles))
  ).then(bytes => [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join(""));
  try {
    // Keep each D1 batch bounded; a five-year daily response can contain
    // roughly 1,250 statements for one instrument.
    for (let offset = 0; offset < statements.length; offset += 100) {
      await db.batch(statements.slice(offset, offset + 100));
    }
  } catch (error) {
    console.error("Upstox daily candle persistence failed", { type: error?.name || "Error" });
    return fail("candle_persistence_failed", 503);
  }
  const stored = await db.prepare(
    "SELECT COUNT(*) AS count FROM upstox_daily_candles WHERE instrument_key = ? AND candle_date >= ? AND candle_date <= ?"
  ).bind(instrumentKey, fromDate, toDate).first();
  return Response.json({
    provider: "upstox",
    instrumentKey,
    unit: "days",
    interval: 1,
    fromDate,
    toDate,
    receivedAt,
    sourceSha256,
    candleCount: candles.length,
    persistedCount: Number(stored?.count || 0),
    candles
  });
}
