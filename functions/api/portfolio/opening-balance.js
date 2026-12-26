export async function onRequestGet({env,data}){
 if(env.ENABLE_INVESTMENT_LEDGER!=="true")return fail("preview_only",403);
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 const snapshot=await env.TRADING_DB.prepare(`SELECT s.snapshot_id,s.valuation_date,s.source,COUNT(p.position_id) AS position_count,
  (SELECT COUNT(*) FROM portfolio_opening_balances b WHERE b.snapshot_id=s.snapshot_id) AS imported_count
  FROM portfolio_snapshots s LEFT JOIN portfolio_positions p ON p.snapshot_id=s.snapshot_id
  GROUP BY s.snapshot_id ORDER BY s.captured_at DESC LIMIT 1`).first();
 return Response.json({status:"ok",latestSnapshot:snapshot||null});
}
const fail=(error,status)=>Response.json({error},{status});
const uuid=()=>crypto.randomUUID();
export async function onRequestPost({request,env,data}){
 if(env.ENABLE_INVESTMENT_LEDGER!=="true")return fail("preview_only",403);
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 if(!request.headers.get("Content-Type")?.toLowerCase().includes("application/json"))return fail("json_required",415);
 let body;try{body=await request.json()}catch{return fail("invalid_json",400)}
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>k!=="snapshotId")||typeof body.snapshotId!=="string"||!body.snapshotId.trim())return fail("invalid_payload",400);
 const existing=await env.TRADING_DB.prepare("SELECT COUNT(*) AS count FROM portfolio_opening_balances").first();
 if(Number(existing?.count||0)>0)return fail("opening_balance_already_imported",409);
 const snapshot=await env.TRADING_DB.prepare("SELECT snapshot_id,valuation_date,source FROM portfolio_snapshots WHERE snapshot_id=?").bind(body.snapshotId).first();
 if(!snapshot)return fail("snapshot_not_found",404);
 const rows=await env.TRADING_DB.prepare(`SELECT p.position_id,p.isin,p.quantity,i.instrument_id,
  c.observation_id,c.artifact_id,c.average_cost,c.provenance,c.confidence
  FROM portfolio_positions p
  LEFT JOIN portfolio_instruments i ON i.isin=p.isin
  LEFT JOIN portfolio_cost_basis_observations c ON c.observation_id=(
    SELECT c2.observation_id FROM portfolio_cost_basis_observations c2
    WHERE c2.snapshot_id=p.snapshot_id AND c2.position_id=p.position_id
    ORDER BY c2.created_at DESC,c2.observation_id DESC LIMIT 1)
  WHERE p.snapshot_id=? ORDER BY p.position_id`).bind(body.snapshotId).all();
 const positions=rows.results||[];
 if(!positions.length)return fail("snapshot_has_no_positions",422);
 const unmatched=positions.filter(p=>!p.instrument_id);
 if(unmatched.length)return Response.json({error:"unmatched_instruments",unmatched:unmatched.map(p=>p.isin)},{status:409});
 const invalid=positions.filter(p=>!Number.isFinite(Number(p.quantity))||Number(p.quantity)<=0);
 if(invalid.length)return Response.json({error:"opening_quantity_invalid",unresolved:invalid.map(p=>({isin:p.isin,hasValidQuantity:false}))},{status:409});
 const now=new Date().toISOString(),owner=data.identity.email;
 const statements=positions.map(p=>{
  // A missing cost observation is valid uncertainty, not a zero-cost holding.
  // Keep the holding quantity and persist NULL cost with explicit unknown provenance.
  const knownCost=p.average_cost!=null&&Number.isFinite(Number(p.average_cost))&&Number(p.average_cost)>0;
  return env.TRADING_DB.prepare(`INSERT INTO portfolio_opening_balances
 (opening_balance_id,snapshot_id,position_id,instrument_id,as_of_date,quantity,average_cost,cost_basis_provenance,cost_basis_confidence,source_artifact_id,imported_at,imported_by)
 VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).bind(uuid(),snapshot.snapshot_id,p.position_id,p.instrument_id,snapshot.valuation_date,p.quantity,
  knownCost?Number(p.average_cost):null,p.provenance||"unknown",p.confidence||"unknown",p.artifact_id||null,now,owner);
 });
 try{await env.TRADING_DB.batch(statements)}catch(error){console.error("Opening balance import failed",{type:error?.name||"Error"});return fail("opening_balance_import_failed",503)}
 return Response.json({status:"opening_balance_imported",snapshotId:snapshot.snapshot_id,asOfDate:snapshot.valuation_date,source:snapshot.source,positionsImported:positions.length,
  costBasisConfidenceCounts:positions.reduce((a,p)=>(a[p.confidence]=(a[p.confidence]||0)+1,a),{}),owner,importedAt:now,
  note:"Opening balances seed the transaction ledger; source confidence is preserved and not promoted."},{status:201});
}
