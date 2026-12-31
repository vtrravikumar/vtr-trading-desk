const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status)=>json({error},status);
export async function onRequestPost({request,env,data}){
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 if(!request.headers.get("Content-Type")?.toLowerCase().includes("application/json"))return fail("json_required",415);
 let body;try{body=await request.json();}catch{return fail("invalid_json",400);}
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!["assetId","decision","note"].includes(k))||typeof body.assetId!=="string"||!body.assetId.trim()||body.decision!=="accepted"||typeof body.note!=="string"||!body.note.trim()||body.note.length>1000)return fail("invalid_review",400);
 const db=env.TRADING_DB;
 try{
  const item=await db.prepare("SELECT j.jewellery_item_id,j.review_status FROM jewellery_items j JOIN household_assets a ON a.asset_id=j.asset_id WHERE j.asset_id=? AND a.module='jewellery' AND a.lifecycle_status='active'").bind(body.assetId).first();
  if(!item)return fail("active_jewellery_item_not_found",404);
  if(item.review_status==="accepted")return fail("item_already_reviewed",409);
  const now=new Date().toISOString(),reviewer=String(data.identity.email).trim().toLowerCase(),id=crypto.randomUUID();
  await db.batch([
   db.prepare("UPDATE jewellery_items SET review_status='accepted',updated_at=? WHERE asset_id=? AND review_status IN ('needs_review','rejected')").bind(now,body.assetId),
   db.prepare("INSERT INTO asset_audit_events (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json) VALUES (?,'owner','jewellery_item_reviewed','jewellery_item',?,'success',?,?)").bind(id,item.jewellery_item_id,now,JSON.stringify({decision:"accepted",reviewer,note:body.note.trim(),previousStatus:item.review_status,marketValuationApproved:false}))
  ]);
  return json({status:"accepted",assetId:body.assetId,reviewer,reviewedAt:now,marketValuationApproved:false},201);
 }catch(error){console.error("jewellery_review_failed",{name:String(error?.name||"Error")});return fail("jewellery_review_save_failed",503);}
}
export async function onRequest({request,env,data}){if(request.method!=="POST")return new Response(null,{status:405,headers:{Allow:"POST"}});return onRequestPost({request,env,data});}
