const UPSTOX_LTP_URL = "https://api.upstox.com/v3/market-quote/ltp";
const MAX_INSTRUMENTS = 50;
const fail = (error, status) => Response.json({ error }, { status });

function parseInstrumentKeys(value) {
  if (typeof value !== "string") return null;
  const keys = [...new Set(value.split(",").map(key => key.trim()).filter(Boolean))];
  if (!keys.length || keys.length > MAX_INSTRUMENTS) return null;
  if (keys.some(key => !/^NSE_EQ\|[A-Z0-9]{12}$/.test(key))) return null;
  return keys;
}

export async function onRequestGet({ request, env, data }) {
  // The same live-quote implementation is available in Preview and Production.
  // Each environment controls its own feature flag and secret independently.
  if (env.ENABLE_UPSTOX_LIVE_QUOTES !== "true") return fail("live_quotes_disabled", 503);
  if (!data?.identity?.email) return fail("authentication_required", 401);
  // Same-origin GET requests may omit Origin. Require Fetch Metadata to be
  // same-origin and validate Origin whenever the browser supplies it.
  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if ((origin && origin !== new URL(request.url).origin) || fetchSite !== "same-origin") {
    return fail("same_origin_required", 403);
  }

  const token = env.UPSTOX_ANALYTICS_TOKEN;
  if (typeof token !== "string" || !token.trim()) {
    return fail("upstox_analytics_token_not_configured", 503);
  }

  const keys = parseInstrumentKeys(new URL(request.url).searchParams.get("instrument_key"));
  if (!keys) return fail("valid_nse_equity_instrument_keys_required", 400);

  const url = new URL(UPSTOX_LTP_URL);
  url.searchParams.set("instrument_key", keys.join(","));

  let response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`
      },
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    return fail("upstox_provider_unavailable", 502);
  }

  if (response.status === 401 || response.status === 403) {
    return fail("upstox_credential_rejected", 502);
  }
  if (response.status === 429) return fail("upstox_rate_limited", 503);
  if (!response.ok) return fail("upstox_provider_error", 502);

  let payload;
  try {
    payload = await response.json();
  } catch {
    return fail("upstox_invalid_response", 502);
  }
  if (payload?.status !== "success" || !payload?.data || typeof payload.data !== "object") {
    return fail("upstox_invalid_response", 502);
  }

  const requested = new Set(keys);
  const receivedAt = new Date().toISOString();
  const quotes = [];
  for (const [responseKey, item] of Object.entries(payload.data)) {
    const instrumentKey = typeof item?.instrument_token === "string"
      ? item.instrument_token
      : responseKey.replace(":", "|");
    if (!requested.has(instrumentKey)) continue;
    const lastPrice = Number(item?.last_price);
    const previousClose = item?.cp == null ? null : Number(item.cp);
    const volume = item?.volume == null ? null : Number(item.volume);
    const lastTradedQuantity = item?.ltq == null ? null : Number(item.ltq);
    if (!Number.isFinite(lastPrice) || lastPrice <= 0) {
      return fail("upstox_invalid_quote", 502);
    }
    if (previousClose !== null && (!Number.isFinite(previousClose) || previousClose <= 0)) {
      return fail("upstox_invalid_quote", 502);
    }
    if (volume !== null && (!Number.isSafeInteger(volume) || volume < 0)) {
      return fail("upstox_invalid_quote", 502);
    }
    if (lastTradedQuantity !== null && (!Number.isSafeInteger(lastTradedQuantity) || lastTradedQuantity < 0)) {
      return fail("upstox_invalid_quote", 502);
    }
    quotes.push({
      instrumentKey,
      lastPrice,
      previousClose,
      volume,
      lastTradedQuantity,
      providerTimestamp: null,
      receivedAt,
      source: "upstox_ltp_v3",
      priceType: "intraday_ltp"
    });
  }

  if (quotes.length !== keys.length) {
    return Response.json({
      error: "upstox_quote_set_incomplete",
      requestedCount: keys.length,
      returnedCount: quotes.length,
      missingInstrumentKeys: keys.filter(key => !quotes.some(quote => quote.instrumentKey === key))
    }, { status: 424 });
  }

  return Response.json({
    provider: "upstox",
    endpoint: "v3/market-quote/ltp",
    priceType: "intraday_ltp",
    receivedAt,
    quotes
  });
}
