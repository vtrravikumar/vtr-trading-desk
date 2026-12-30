const fail = (error, status) => Response.json({ error }, { status });
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function validDate(value) {
  if (!DATE.test(value || "")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export async function onRequestGet({ request, env, data }) {
  if (!data?.identity?.email) return fail("authentication_required", 401);
  const origin = request.headers.get("Origin");
  if ((origin && origin !== new URL(request.url).origin) ||
      request.headers.get("Sec-Fetch-Site") !== "same-origin") return fail("same_origin_required", 403);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  const params = new URL(request.url).searchParams;
  const instrumentKey = params.get("instrument_key");
  const fromDate = params.get("from_date"), toDate = params.get("to_date");
  if (!/^NSE_EQ\|[A-Z0-9]{12}$/.test(instrumentKey || "")) return fail("valid_nse_equity_instrument_key_required", 400);
  if (!validDate(fromDate) || !validDate(toDate) || fromDate > toDate) return fail("valid_date_range_required", 400);
  try {
    const result = await env.TRADING_DB.prepare(`
      SELECT candle_date AS date,open_price AS open,high_price AS high,low_price AS low,
        close_price AS close,volume,open_interest AS openInterest,source_sha256 AS fingerprint,
        retrieved_at AS retrievedAt
      FROM upstox_daily_candles
      WHERE instrument_key=? AND candle_date>=? AND candle_date<=?
      ORDER BY candle_date ASC LIMIT 1500
    `).bind(instrumentKey, fromDate, toDate).all();
    const candles = result?.results || [];
    return Response.json({
      provider:"upstox",instrumentKey,fromDate,toDate,count:candles.length,
      firstDate:candles[0]?.date || null,lastDate:candles.at(-1)?.date || null,candles
    });
  } catch (error) {
    console.error("Upstox candle history unavailable", { type:error?.name || "Error" });
    return fail("candle_history_unavailable",503);
  }
}
