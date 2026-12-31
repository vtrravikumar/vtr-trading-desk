import { encryptSensitiveField } from "../../../lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../../../lib/asset-key-provider.js";

const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status)=>json({error},status);
const currencies=new Set(["INR","AED"]);
const subtypes=new Set(["gold","silver","diamond"]);
const nullableText=(v,max)=>v==null||v===""?null:(typeof v==="string"&&v.length<=max?v.trim():undefined);
const nullableNumber=(v,min=0)=>v==null||v===""?null:(typeof v==="number"&&Number.isFinite(v)&&v>=min?v:undefined);
const validDate=v=>v==null||v===""?null:(typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v?v:undefined);
async function envelope(env,id,field,value){
 if(value==null)return null;
 return JSON.stringify(await encryptSensitiveField(value,buildAssetEncryptionOptions(env,{entityType:"jewellery_item",entityId:id,fieldName:field})));
}
function validate(body){
 if(!body||typeof body!=="object"||!subtypes.has(body.subtype))return null;
 const label=nullableText(body.label,180),description=nullableText(body.description,4000),brand=nullableText(body.brand,120);
 const recordedWeightG=nullableNumber(body.recordedWeightG),grossWeightG=nullableNumber(body.grossWeightG),netMetalWeightG=nullableNumber(body.netMetalWeightG);
 const metalKarat=nullableNumber(body.metalKarat,0.0001),silverFineness=nullableNumber(body.silverFineness,0.0001),stoneCarat=nullableNumber(body.stoneCarat);
 const purchaseAmount=nullableNumber(body.purchaseAmount),purchaseDate=validDate(body.purchaseDate);
 if(label===undefined||description===undefined||brand===undefined||recordedWeightG===undefined||grossWeightG===undefined||netMetalWeightG===undefined||metalKarat===undefined||silverFineness===undefined||stoneCarat===undefined||purchaseAmount===undefined||purchaseDate===undefined)return null;
 if(body.physicality!=null&&!["physical","digital"].includes(body.physicality))return null;
 if(body.purchaseCurrency!=null&&!currencies.has(body.purchaseCurrency))return null;
 const fields=["metalType","recordedPurity","diamondColour","diamondClarity","diamondCut"];
 const text={};for(const key of fields){text[key]=nullableText(body[key],80);if(text[key]===undefined)return null;}
 return {subtype:body.subtype,physicality:body.physicality||"physical",label,description,brand,recordedWeightG,grossWeightG,netMetalWeightG,metalKarat,silverFineness,stoneCarat,purchaseAmount,purchaseCurrency:body.purchaseCurrency||"INR",purchaseDate,...text};
}
export async function onRequestPost({request,env,data}){
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 let body;try{body=await request.json();}catch{return fail("invalid_json",400);}
 const item=validate(body);if(!item)return fail("invalid_jewellery_item",400);
 const db=env.TRADING_DB,now=new Date().toISOString();
 try{
  if(body.assetId){
   if(typeof body.assetId!=="string"||body.assetId.length>80)return fail("invalid_asset_id",400);
   const existing=await db.prepare("SELECT j.jewellery_item_id FROM jewellery_items j JOIN household_assets a ON a.asset_id=j.asset_id WHERE j.asset_id=? AND a.module='jewellery' AND a.lifecycle_status='active'").bind(body.assetId).first();
   if(!existing)return fail("active_jewellery_item_not_found",404);
   const id=existing.jewellery_item_id;
   const [label,description,brand]=await Promise.all([envelope(env,id,"display_label",item.label),envelope(env,id,"description",item.description),envelope(env,id,"brand",item.brand)]);
   await db.batch([
    db.prepare(`UPDATE jewellery_items SET subtype=?,physicality=?,display_label_envelope=?,description_envelope=?,brand_envelope=?,recorded_weight_g=?,gross_weight_g=?,net_metal_weight_g=?,metal_type=?,metal_karat=?,silver_fineness=?,stone_carat=?,diamond_colour=?,diamond_clarity=?,diamond_cut=?,recorded_purity=?,purchase_amount=?,purchase_currency=?,purchase_date=?,review_status='needs_review',updated_at=? WHERE asset_id=?`).bind(item.subtype,item.physicality,label,description,brand,item.recordedWeightG,item.grossWeightG,item.netMetalWeightG,item.metalType,item.metalKarat,item.silverFineness,item.stoneCarat,item.diamondColour,item.diamondClarity,item.diamondCut,item.recordedPurity,item.purchaseAmount,item.purchaseCurrency,item.purchaseDate,now,body.assetId),
    db.prepare(`INSERT INTO asset_audit_events (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json) VALUES (?,'owner','jewellery_item_updated','jewellery_item',?,'success',?,?)`).bind(crypto.randomUUID(),id,now,JSON.stringify({fields:["details","purchase","weight","purity"],reviewStatusReset:true}))
   ]);
   return json({status:"updated",assetId:body.assetId,itemId:id,reviewStatus:"needs_review"});
  }
  const assetId=crypto.randomUUID(),itemId=crypto.randomUUID(),eventId=crypto.randomUUID();
  const [label,description,brand]=await Promise.all([envelope(env,itemId,"display_label",item.label),envelope(env,itemId,"description",item.description),envelope(env,itemId,"brand",item.brand)]);
  const row=await db.prepare("SELECT COALESCE(MAX(source_row_number),0)+1 AS next_row FROM jewellery_items WHERE source_sheet='Manual'").first();
  const sourceRow=Number(row?.next_row||1);
  await db.batch([
   db.prepare("INSERT INTO household_assets (asset_id,module,asset_class,lifecycle_status,source_type,source_reference) VALUES (?,'jewellery',?,'active','manual_owner',?)").bind(assetId,item.subtype,"manual:"+itemId),
   db.prepare(`INSERT INTO jewellery_items (jewellery_item_id,asset_id,subtype,physicality,display_label_envelope,description_envelope,brand_envelope,recorded_weight_g,gross_weight_g,net_metal_weight_g,metal_type,metal_karat,silver_fineness,stone_carat,diamond_colour,diamond_clarity,diamond_cut,recorded_purity,purchase_amount,purchase_currency,purchase_date,source_sheet,source_row_number,source_mapping_version,review_status,quality_flags_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Manual',?,'manual-owner-v1','needs_review','[]')`).bind(itemId,assetId,item.subtype,item.physicality,label,description,brand,item.recordedWeightG,item.grossWeightG,item.netMetalWeightG,item.metalType,item.metalKarat,item.silverFineness,item.stoneCarat,item.diamondColour,item.diamondClarity,item.diamondCut,item.recordedPurity,item.purchaseAmount,item.purchaseCurrency,item.purchaseDate,sourceRow),
   db.prepare("INSERT INTO asset_events (event_id,asset_id,event_type,effective_date,quantity,amount,currency) VALUES (?,?,'acquired',?,?,?,?)").bind(eventId,assetId,item.purchaseDate,item.recordedWeightG,item.purchaseAmount,item.purchaseCurrency),
   db.prepare("INSERT INTO asset_audit_events (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json) VALUES (?,'owner','jewellery_item_created','jewellery_item',?,'success',?,?)").bind(crypto.randomUUID(),itemId,now,JSON.stringify({sourceType:"manual_owner",subtype:item.subtype}))
  ]);
  return json({status:"created",assetId,itemId,reviewStatus:"needs_review"},201);
 }catch(error){
  console.error("jewellery_item_manage_failed",{name:String(error?.name||"Error")});
  return fail("jewellery_item_save_failed",503);
 }
}
export async function onRequest({request,env,data}){
 if(request.method!=="POST")return new Response(null,{status:405,headers:{Allow:"POST"}});
 return onRequestPost({request,env,data});
}
