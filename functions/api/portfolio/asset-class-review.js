const fail=(error,status)=>Response.json({error},{status});
const allowed=new Set(["equity","etf","reit","invit","debt","other","unclassified"]);
export async function onRequestPost({request,env,data}){
 if(env.ENABLE_INVESTMENT_LEDGER!=="true")return fail("investment_ledger_disabled",403);
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 if(!request.headers.get("Content-Type")?.toLowerCase().includes("application/json"))return fail("json_required",415);
 let body;try{body=await request.json()}catch{return fail("invalid_json",400)}
 const keys=["instrumentId","assetClass","evidenceType","evidenceReference","note"];
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!keys.includes(k))||
   typeof body.instrumentId!=="string"||!body.instrumentId.trim()||!allowed.has(body.assetClass)||
   !["owner_confirmation","broker_statement_description","provider_instrument_master"].includes(body.evidenceType)||
   (body.evidenceReference!=null&&(typeof body.evidenceReference!=="string"||body.evidenceReference.length>240))||
   (body.note!=null&&(typeof body.note!=="string"||body.note.length>500)))return fail("invalid_asset_class_review",400);
 if(body.evidenceType==="owner_confirmation"&&!body.note?.trim())return fail("owner_confirmation_note_required",400);
 const instrument=await env.TRADING_DB.prepare("SELECT instrument_id FROM portfolio_instruments WHERE instrument_id=?").bind(body.instrumentId).first();
 if(!instrument)return fail("instrument_not_found",404);
 const id=crypto.randomUUID(),at=new Date().toISOString(),reviewer=data.identity.email;
 await env.TRADING_DB.prepare(`INSERT INTO portfolio_asset_class_reviews
 (asset_class_review_id,instrument_id,asset_class,evidence_type,evidence_reference,reviewer,reviewed_at,note)
 VALUES (?,?,?,?,?,?,?,?)`).bind(id,body.instrumentId,body.assetClass,body.evidenceType,
 body.evidenceReference?.trim()||null,reviewer,at,body.note?.trim()||null).run();
 await env.TRADING_DB.prepare("UPDATE portfolio_instruments SET asset_class=?,updated_at=? WHERE instrument_id=?")
 .bind(body.assetClass,at,body.instrumentId).run();
 return Response.json({status:"review_recorded",reviewId:id,instrumentId:body.instrumentId,assetClass:body.assetClass,
 evidenceType:body.evidenceType,reviewer,reviewedAt:at},{status:201});
}
