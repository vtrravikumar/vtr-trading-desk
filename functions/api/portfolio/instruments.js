const fail = (error, status) => Response.json({ error }, { status });
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const sha256 = async (value) => {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
};
const safeProviderOutcome = (status) => status === 401 || status === 403 ? "unauthorized"
  : status === 404 ? "not_found" : status === 429 ? "rate_limited"
  : status >= 500 ? "provider_error" : "invalid_response";

export async function onRequestGet({ env, data }) {
  if (env.ENABLE_INVESTMENT_LEDGER !== "true") return fail("preview_only", 403);
  if (!data?.identity?.email) return fail("authentication_required", 401);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  const result = await env.TRADING_DB.prepare(`SELECT i.instrument_id,i.isin,i.exchange,i.symbol,i.instrument_name,i.asset_class,i.instrument_status,i.classification_status,
    c.provider_sector,c.provider,c.retrieved_at AS classification_retrieved_at,c.outcome AS classification_outcome
    FROM portfolio_instruments i LEFT JOIN portfolio_classification_observations c
    ON c.classification_observation_id=(SELECT c2.classification_observation_id FROM portfolio_classification_observations c2
      WHERE c2.instrument_id=i.instrument_id ORDER BY c2.retrieved_at DESC LIMIT 1)
    ORDER BY COALESCE(i.symbol,i.isin)`).all();
  return Response.json({status:"ok",count:(result.results||[]).length,instruments:(result.results||[]).map(row=>({
    instrumentId:row.instrument_id,isin:row.isin,exchange:row.exchange,symbol:row.symbol,
    instrumentName:row.instrument_name,assetClass:row.asset_class,instrumentStatus:row.instrument_status,
    classificationStatus:row.classification_status,providerSector:row.provider_sector,
    classificationProvider:row.provider,classificationRetrievedAt:row.classification_retrieved_at,
    classificationOutcome:row.classification_outcome
  }))});
}

async function lookupUpstox(isin, token) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(`https://api.upstox.com/v2/fundamentals/${encodeURIComponent(isin)}/profile`, {
      method: "GET", headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, signal: controller.signal
    });
    const raw = await response.text();
    if (!response.ok) return { ok: false, httpStatus: response.status, outcome: safeProviderOutcome(response.status), raw };
    let body;
    try { body = JSON.parse(raw); } catch { return { ok: false, httpStatus: response.status, outcome: "invalid_response", raw }; }
    const data = body?.status === "success" ? body.data : null;
    if (!data || typeof data.sector !== "string" || !data.sector.trim()) return { ok: false, httpStatus: response.status, outcome: "invalid_response", raw };
    return { ok: true, httpStatus: response.status, outcome: "success", raw, sector: data.sector.trim(),
      profile: typeof data.company_profile === "string" ? data.company_profile : null };
  } catch (error) {
    return { ok: false, httpStatus: 0, outcome: "provider_error", raw: error?.name === "AbortError" ? "timeout" : "network_error" };
  } finally { clearTimeout(timeout); }
}

export async function onRequestPost({ request, env, data }) {
  if (env.ENABLE_INVESTMENT_LEDGER !== "true") return fail("preview_only", 403);
  if (!data?.identity?.email) return fail("authentication_required", 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return fail("same_origin_required", 403);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  if (!request.headers.get("Content-Type")?.toLowerCase().includes("application/json")) return fail("json_required", 415);
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 8192) return fail("payload_too_large", 413);
  let body;
  try { body = await request.json(); } catch { return fail("invalid_json", 400); }
  const allowed = ["isin","symbol","instrumentName","exchange","assetClass"];
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key=>!allowed.includes(key)) ||
      typeof body.isin !== "string" || !ISIN.test(body.isin.toUpperCase()) ||
      (body.symbol != null && (typeof body.symbol !== "string" || body.symbol.length > 40)) ||
      (body.instrumentName != null && (typeof body.instrumentName !== "string" || body.instrumentName.length > 160)) ||
      (body.exchange != null && body.exchange !== "NSE") ||
      (body.assetClass != null && !["equity","etf","reit","invit","debt","other"].includes(body.assetClass))) return fail("invalid_instrument_payload",400);
  const isin=body.isin.toUpperCase();
  const existing=await env.TRADING_DB.prepare("SELECT * FROM portfolio_instruments WHERE isin = ?").bind(isin).first();
  if(existing) return Response.json({status:"exists",instrument:{instrumentId:existing.instrument_id,isin:existing.isin,symbol:existing.symbol,
    instrumentName:existing.instrument_name,assetClass:existing.asset_class,classificationStatus:existing.classification_status},classificationFetched:false});
  const instrumentId=crypto.randomUUID();
  await env.TRADING_DB.prepare(`INSERT INTO portfolio_instruments
    (instrument_id,isin,exchange,symbol,instrument_name,asset_class,classification_status) VALUES (?,?,'NSE',?,?,?,?)`)
    .bind(instrumentId,isin,body.symbol?.trim()||null,body.instrumentName?.trim()||null,body.assetClass||"equity",
      env.UPSTOX_ANALYTICS_TOKEN?"pending":"unavailable").run();
  let lookup={ok:false,httpStatus:0,outcome:"unauthorized",raw:"token_not_configured"};
  if(env.UPSTOX_ANALYTICS_TOKEN&&(body.assetClass||"equity")==="equity") lookup=await lookupUpstox(isin,env.UPSTOX_ANALYTICS_TOKEN);
  else if((body.assetClass||"equity")!=="equity") lookup={ok:false,httpStatus:0,outcome:"invalid_response",raw:"unsupported_asset_class"};
  const retrievedAt=new Date().toISOString(),responseHash=await sha256(lookup.raw||""),observationId=crypto.randomUUID();
  await env.TRADING_DB.prepare(`INSERT INTO portfolio_classification_observations
    (classification_observation_id,instrument_id,provider,provider_endpoint,provider_sector,company_profile,response_sha256,provider_schema_version,retrieved_at,http_status,outcome)
    VALUES (?,?,'upstox','/v2/fundamentals/{isin}/profile',?,?,?,'upstox-company-profile-v2',?,?,?)`)
    .bind(observationId,instrumentId,lookup.ok?lookup.sector:null,lookup.ok?lookup.profile:null,responseHash,retrievedAt,lookup.httpStatus,lookup.outcome).run();
  const classificationStatus=lookup.ok?"classified":lookup.raw==="unsupported_asset_class"?"unsupported":"unavailable";
  await env.TRADING_DB.prepare("UPDATE portfolio_instruments SET classification_status=?,updated_at=? WHERE instrument_id=?")
    .bind(classificationStatus,retrievedAt,instrumentId).run();
  return Response.json({status:"created",instrument:{instrumentId,isin,symbol:body.symbol?.trim()||null,instrumentName:body.instrumentName?.trim()||null,
    assetClass:body.assetClass||"equity",classificationStatus,sector:lookup.ok?lookup.sector:null,classificationProvider:"upstox",
    classificationRetrievedAt:retrievedAt},classificationFetched:true,classificationOutcome:lookup.outcome},{status:201});
}
