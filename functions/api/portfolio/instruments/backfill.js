const fail = (error, status) => Response.json({ error }, { status });
const hash = async (value) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
};
async function profile(isin, token) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch("https://api.upstox.com/v2/fundamentals/" + encodeURIComponent(isin) + "/profile", {
      headers: { Accept: "application/json", Authorization: "Bearer " + token }, signal: controller.signal
    });
    const raw = await response.text();
    if (!response.ok) return { ok:false, status:response.status, outcome:response.status===401||response.status===403?"unauthorized":response.status===404?"not_found":response.status===429?"rate_limited":response.status>=500?"provider_error":"invalid_response", raw };
    let body;
    try { body = JSON.parse(raw); } catch { return {ok:false,status:response.status,outcome:"invalid_response",raw}; }
    const d = body?.status === "success" ? body.data : null;
    if (!d || typeof d.sector !== "string" || !d.sector.trim()) return {ok:false,status:response.status,outcome:"invalid_response",raw};
    return {ok:true,status:response.status,outcome:"success",raw,sector:d.sector.trim(),companyProfile:typeof d.company_profile==="string"?d.company_profile:null};
  } catch (e) {
    return {ok:false,status:0,outcome:"provider_error",raw:e?.name==="AbortError"?"timeout":"network_error"};
  } finally { clearTimeout(timer); }
}
export async function onRequestPost({request,env,data}) {
  if (env.APP_ENV !== "preview") return fail("preview_only",403);
  if (!data?.identity?.email) return fail("authentication_required",401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return fail("same_origin_required",403);
  if (!env.TRADING_DB) return fail("database_unavailable",503);
  if (!env.UPSTOX_ANALYTICS_TOKEN) return fail("provider_token_unavailable",503);
  let body;
  try { body = await request.json(); } catch { return fail("invalid_json",400); }
  if (body?.confirm !== true) return fail("explicit_confirmation_required",400);
  const snapshot = await env.TRADING_DB.prepare("SELECT snapshot_id FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1").first();
  if (!snapshot) return fail("opening_snapshot_not_found",404);
  const positions = await env.TRADING_DB.prepare("SELECT isin,instrument_name,asset_class FROM portfolio_positions WHERE snapshot_id=? AND isin IS NOT NULL AND TRIM(isin)<>'' ORDER BY isin").bind(snapshot.snapshot_id).all();
  const results = [];
  for (const p of positions.results || []) {
    const isin = String(p.isin).trim().toUpperCase();
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) { results.push({isin,outcome:"invalid_isin"}); continue; }
    let instrument = await env.TRADING_DB.prepare("SELECT instrument_id FROM portfolio_instruments WHERE isin=?").bind(isin).first();
    let created = false;
    if (!instrument) {
      const id = crypto.randomUUID();
      await env.TRADING_DB.prepare("INSERT INTO portfolio_instruments (instrument_id,isin,exchange,symbol,instrument_name,asset_class,classification_status) VALUES (?,?,'NSE',NULL,?,?, 'pending')").bind(id,isin,p.instrument_name||null,p.asset_class||"equity").run();
      instrument = {instrument_id:id}; created = true;
    }
    const previous = await env.TRADING_DB.prepare("SELECT classification_observation_id FROM portfolio_classification_observations WHERE instrument_id=? ORDER BY retrieved_at DESC LIMIT 1").bind(instrument.instrument_id).first();
    if (previous) { results.push({isin,instrumentId:instrument.instrument_id,outcome:"already_observed",created}); continue; }
    if ((p.asset_class || "equity") !== "equity") { results.push({isin,instrumentId:instrument.instrument_id,outcome:"unsupported_asset_class",created}); continue; }
    const observed = await profile(isin,env.UPSTOX_ANALYTICS_TOKEN);
    const at = new Date().toISOString(), id = crypto.randomUUID();
    await env.TRADING_DB.prepare("INSERT INTO portfolio_classification_observations (classification_observation_id,instrument_id,provider,provider_endpoint,provider_sector,company_profile,response_sha256,provider_schema_version,retrieved_at,http_status,outcome) VALUES (?,?,'upstox','/v2/fundamentals/{isin}/profile',?,?,?,'upstox-company-profile-v2',?,?,?)").bind(id,instrument.instrument_id,observed.ok?observed.sector:null,observed.ok?observed.companyProfile:null,await hash(observed.raw||""),at,observed.status,observed.outcome).run();
    await env.TRADING_DB.prepare("UPDATE portfolio_instruments SET classification_status=?,updated_at=? WHERE instrument_id=?").bind(observed.ok?"classified":observed.outcome==="invalid_response"?"unknown":"unavailable",at,instrument.instrument_id).run();
    results.push({isin,instrumentId:instrument.instrument_id,created,outcome:observed.outcome,sector:observed.ok?observed.sector:null});
  }
  return Response.json({status:"completed",snapshotId:snapshot.snapshot_id,processed:results.length,classified:results.filter(x=>x.outcome==="success").length,results});
}
