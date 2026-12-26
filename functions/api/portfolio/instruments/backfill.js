const fail=(error,status)=>Response.json({error},{status});
export async function onRequestPost({request,env,data}){
 if(env.ENABLE_INVESTMENT_LEDGER!=="true")return fail("investment_ledger_disabled",403);
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 if(!request.headers.get("Content-Type")?.toLowerCase().includes("application/json"))return fail("json_required",415);
 let body;try{body=await request.json()}catch{return fail("invalid_json",400)}
 if(!body||body.confirm!==true||Object.keys(body).some(k=>k!=="confirm"))return fail("explicit_confirmation_required",400);
 if(!env.UPSTOX_ANALYTICS_TOKEN)return fail("provider_unavailable",503);
 const snapshot=await env.TRADING_DB.prepare("SELECT snapshot_id FROM portfolio_snapshots ORDER BY imported_at DESC LIMIT 1").first();
 if(!snapshot)return fail("opening_snapshot_not_found",404);
 const rows=await env.TRADING_DB.prepare(`SELECT isin,instrument_name,asset_class FROM portfolio_positions WHERE snapshot_id=? AND isin IS NOT NULL`).bind(snapshot.snapshot_id).all();
 const results=[];
 for(const row of rows.results||[]){
  if(row.asset_class!=="unclassified"){results.push({isin:row.isin,outcome:"skipped",reason:"already_classified"});continue;}
  try{
   const response=await fetch("https://api.upstox.com/v2/market-quote/quotes?instrument_key="+encodeURIComponent("NSE_EQ|"+row.isin),{headers:{Authorization:"Bearer "+env.UPSTOX_ANALYTICS_TOKEN,Accept:"application/json"}});
   if(!response.ok){results.push({isin:row.isin,outcome:"provider_error",status:response.status});continue;}
   const payload=await response.json();const data=payload?.data||{};const quote=Object.values(data)[0]||{};
   const sector=quote?.sector||quote?.company_profile?.sector||null;
   results.push({isin:row.isin,outcome:sector?"success":"no_classification",sector});
   if(sector)await env.TRADING_DB.prepare(`INSERT INTO portfolio_classification_observations (classification_observation_id,isin,provider,provider_version,asset_class,sector,raw_payload,observed_at) VALUES (?,?,?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(),row.isin,"upstox","v2","equity",sector,JSON.stringify(payload),new Date().toISOString()).run();
  }catch{results.push({isin:row.isin,outcome:"provider_error"});}
 }
 return Response.json({status:"completed",processed:results.length,classified:results.filter(x=>x.outcome==="success").length,results});
}
