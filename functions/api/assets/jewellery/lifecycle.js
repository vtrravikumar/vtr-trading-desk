import { encryptSensitiveField } from "../../../lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../../../lib/asset-key-provider.js";
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status)=>json({error},status);
const id=()=>crypto.randomUUID();
const currencies=new Set(["INR","AED"]);

export async function onRequestPost({request,env,data}) {
  if(!data?.identity?.email) return fail("authentication_required",401);
  if(!env.TRADING_DB) return fail("database_unavailable",503);
  if(request.headers.get("Origin")!==new URL(request.url).origin) return fail("same_origin_required",403);
  let body; try{body=await request.json();}catch{return fail("invalid_json",400);}
  const {assetId,action,effectiveDate,amount,currency,reference,notes,relatedAssetId}=body||{};
  if(typeof assetId!=="string"||assetId.length>80) return fail("invalid_asset_id",400);
  if(!["sell","exchange"].includes(action)) return fail("invalid_lifecycle_action",400);
  if(typeof effectiveDate!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(effectiveDate)||!Number.isFinite(Date.parse(effectiveDate+"T00:00:00Z"))) return fail("invalid_effective_date",400);
  if(typeof amount!=="number"||!Number.isFinite(amount)||amount<0) return fail("invalid_amount",400);
  if(!currencies.has(currency)) return fail("invalid_currency",400);
  if(reference!=null&&(typeof reference!=="string"||reference.length>1600)) return fail("invalid_reference",400);
  if(notes!=null&&(typeof notes!=="string"||notes.length>4000)) return fail("invalid_notes",400);
  if(action==="sell"&&relatedAssetId) return fail("related_asset_not_allowed_for_sale",400);
  if(relatedAssetId!=null&&(typeof relatedAssetId!=="string"||relatedAssetId.length>80)) return fail("invalid_related_asset",400);
  if(action==="exchange"&&relatedAssetId===assetId) return fail("invalid_related_asset",400);
  const db=env.TRADING_DB, eventId=id(), auditId=id(), now=new Date().toISOString();
  const status=action==="sell"?"disposed":"exchanged", eventType=action==="sell"?"sold":"exchanged_out";
  try {
    const notesEnvelope=await encryptSensitiveField(JSON.stringify({reference:reference||null,notes:notes||null}),buildAssetEncryptionOptions(env,{entityType:"asset_event",entityId:eventId,fieldName:"notes"}));
    const asset=await db.prepare("SELECT asset_id FROM household_assets WHERE asset_id=? AND module='jewellery' AND lifecycle_status='active'").bind(assetId).first();
    if(!asset) return fail("active_jewellery_item_not_found",404);
    if(relatedAssetId){const related=await db.prepare("SELECT asset_id FROM household_assets WHERE asset_id=? AND module='jewellery'").bind(relatedAssetId).first();if(!related)return fail("related_jewellery_item_not_found",404);}
    await db.batch([
      db.prepare("UPDATE household_assets SET lifecycle_status=? WHERE asset_id=? AND module='jewellery' AND lifecycle_status='active'").bind(status,assetId),
      db.prepare("INSERT INTO asset_events (event_id,asset_id,event_type,effective_date,amount,currency,related_asset_id,notes_envelope) VALUES (?,?,?,?,?,?,?,?)").bind(eventId,assetId,eventType,effectiveDate,amount,currency,relatedAssetId||null,JSON.stringify(notesEnvelope)),
      db.prepare("INSERT INTO asset_audit_events (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json) VALUES (?,'owner',?,'household_asset',?,'success',?,?)").bind(auditId,action==="sell"?"jewellery_sold":"jewellery_exchanged",assetId,now,JSON.stringify({eventId,effectiveDate,amount,currency,relatedAssetId:relatedAssetId||null}))
    ]);
    const check=await db.prepare("SELECT lifecycle_status FROM household_assets WHERE asset_id=?").bind(assetId).first();
    if(check?.lifecycle_status!==status) return fail("lifecycle_transition_not_confirmed",409);
    return json({status:"recorded",assetId,lifecycleStatus:status,eventId},201);
  } catch { return fail("jewellery_lifecycle_record_failed",503); }
}
export async function onRequest({request,env,data}) {
 if(request.method!=="POST")return new Response(null,{status:405,headers:{Allow:"POST"}});
 return onRequestPost({request,env,data});
}
