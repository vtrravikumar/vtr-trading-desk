const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(code,status)=>json({error:code},status);
const allowed=new Set(["purchase_evidence","purity_certificate","valuation_evidence","other"]);
export async function onRequestPost({request,env,data}) {
  if(!data?.identity?.email) return fail("authentication_required",401);
  if(!env.TRADING_DB) return fail("database_unavailable",503);
  if(request.headers.get("Origin")!==new URL(request.url).origin) return fail("same_origin_required",403);
  let body;try{body=await request.json();}catch{return fail("invalid_json",400);}
  const {action,documentId,assetIds,relationshipType="purchase_evidence"}=body||{};
  if(!["link","unlink"].includes(action)||typeof documentId!=="string"||!Array.isArray(assetIds)||assetIds.length<1||assetIds.length>48||assetIds.some(x=>typeof x!=="string")||!allowed.has(relationshipType)) return fail("invalid_link_request",400);
  try {
    const doc=await env.TRADING_DB.prepare("SELECT document_id FROM asset_evidence_documents WHERE document_id=?").bind(documentId).first();
    if(!doc) return fail("document_not_found",404);
    const unique=[...new Set(assetIds)];
    if(unique.length!==assetIds.length) return fail("duplicate_asset_ids",400);
    const placeholders=unique.map(()=>"?").join(",");
    const assets=await env.TRADING_DB.prepare(`SELECT asset_id FROM household_assets WHERE module IN ('jewellery','real_estate') AND lifecycle_status='active' AND asset_id IN (${placeholders})`).bind(...unique).all();
    if((assets.results||[]).length!==unique.length) return fail("asset_not_found",404);
    const now=new Date().toISOString();
    const statements=unique.map(assetId=>action==="link"
      ? env.TRADING_DB.prepare(`INSERT OR IGNORE INTO asset_evidence_links
          (evidence_link_id,document_id,asset_id,relationship_type,created_at,created_by)
          VALUES (?,?,?,?,?,'owner')`).bind(crypto.randomUUID(),documentId,assetId,relationshipType,now)
      : env.TRADING_DB.prepare("DELETE FROM asset_evidence_links WHERE document_id=? AND asset_id=?").bind(documentId,assetId));
    statements.push(env.TRADING_DB.prepare(`INSERT INTO asset_audit_events
      (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
      VALUES (?,'owner',?,'asset_evidence_document',?,'success',?,?)`)
      .bind(crypto.randomUUID(),action==="link"?"evidence_document_linked":"evidence_document_unlinked",documentId,now,JSON.stringify({assetCount:unique.length})));
    await env.TRADING_DB.batch(statements);
    const remaining=await env.TRADING_DB.prepare("SELECT COUNT(*) AS n FROM asset_evidence_links WHERE document_id=?").bind(documentId).first();
    return json({status:action==="link"?"linked":"unlinked",changedAssetCount:unique.length,remainingLinks:Number(remaining?.n||0),documentRetained:true});
  } catch { return fail("evidence_link_update_failed",503); }
}
export async function onRequest({request,...context}) {
  if(request.method!=="POST") return new Response(null,{status:405,headers:{Allow:"POST"}});
  return onRequestPost({request,...context});
}
