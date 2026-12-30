import { decryptSensitiveField, encryptSensitiveField } from "../../lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../../lib/asset-key-provider.js";
export async function onRequestGet({request,env,data}) {
 if(!data?.identity?.email)return Response.json({error:"authentication_required"},{status:401});
 if(!env.TRADING_DB)return Response.json({error:"database_unavailable"},{status:503});
 const url=new URL(request.url),assetId=url.searchParams.get("assetId");
 if(!assetId)return Response.json({error:"asset_id_required"},{status:400});
 try {
  const rows=await env.TRADING_DB.prepare(`SELECT o.observation_id,s.value_type,s.currency,s.unit_basis,s.method_code,
    o.value_amount,o.as_of_date,o.observed_at,o.source_code,o.source_reference,o.confidence,o.quality_status
    FROM asset_valuation_series s JOIN asset_valuation_observations o ON o.series_id=s.series_id
    WHERE s.asset_id=? ORDER BY o.as_of_date DESC,o.observed_at DESC`).bind(assetId).all();
  const observations = [];
  for (const x of rows.results || []) {
   let sourceReference = null;
   if (x.source_reference) {
    sourceReference = await decryptSensitiveField(JSON.parse(x.source_reference), buildAssetEncryptionOptions(env, { entityType: "asset_valuation_observation", entityId: x.observation_id, fieldName: "source_reference" }));
   }
   observations.push({
   valueType:x.value_type,currency:x.currency,unitBasis:x.unit_basis,methodCode:x.method_code,
   amount:x.value_amount==null?null:Number(x.value_amount),asOfDate:x.as_of_date,observedAt:x.observed_at,
   sourceCode:x.source_code,sourceReference,confidence:x.confidence,qualityStatus:x.quality_status
   });
  }
  return Response.json({status:"available",observations},{headers:{"Cache-Control":"no-store"}});
 } catch(error) {
  console.error("Asset valuation history unavailable",{type:error?.name||"Error"});
  return Response.json({error:"valuation_history_unavailable"},{status:503});
 }
}

function validDate(value) {
 if(typeof value!=="string"||!/^\\d{4}-\\d{2}-\\d{2}$/.test(value))return false;
 const d=new Date(value+"T00:00:00Z");
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
export async function onRequestPost({request,env,data}) {
 const origin=request.headers.get("Origin");
 if((origin&&origin!==new URL(request.url).origin)||request.headers.get("Sec-Fetch-Site")!=="same-origin")
  return Response.json({error:"same_origin_required"},{status:403});
 if(!data?.identity?.email)return Response.json({error:"authentication_required"},{status:401});
 if(!env.TRADING_DB)return Response.json({error:"database_unavailable"},{status:503});
 let body;try{body=await request.json();}catch{return Response.json({error:"invalid_json"},{status:400});}
 const {assetId,valueType="market",amount,currency="INR",asOfDate,sourceCode,sourceReference,confidence="unverified",qualityStatus="needs_review",unitBasis="per_item",methodCode="manual_owner_estimate"}=body||{};
 if(typeof assetId!=="string"||!assetId.trim()||!["market","realisable","appraisal"].includes(valueType)||
  typeof amount!=="number"||!Number.isFinite(amount)||amount<0||!["INR","AED"].includes(currency)||!validDate(asOfDate)||
  typeof sourceCode!=="string"||!sourceCode.trim()||sourceCode.length>80||
  (sourceReference!=null&&(typeof sourceReference!=="string"||sourceReference.length>500))||
  !["high","medium","low","unverified","unknown"].includes(confidence)||!["needs_review","accepted"].includes(qualityStatus)||
  typeof unitBasis!=="string"||!unitBasis.trim()||unitBasis.length>80||typeof methodCode!=="string"||!methodCode.trim()||methodCode.length>80)
  return Response.json({error:"invalid_valuation"},{status:400});
 try {
  const asset=await env.TRADING_DB.prepare("SELECT asset_id FROM household_assets WHERE asset_id=? AND lifecycle_status='active'").bind(assetId).first();
  if(!asset)return Response.json({error:"active_asset_not_found"},{status:404});
  const existing=await env.TRADING_DB.prepare("SELECT series_id FROM asset_valuation_series WHERE asset_id=? AND value_type=? AND currency=? AND unit_basis=? AND method_code=?").bind(assetId,valueType,currency,unitBasis,methodCode).first();
  const seriesId=existing?.series_id||crypto.randomUUID(),observationId=crypto.randomUUID(),now=new Date().toISOString();
  const sourceReferenceEnvelope=sourceReference?.trim()?JSON.stringify(await encryptSensitiveField(sourceReference.trim(),buildAssetEncryptionOptions(env,{entityType:"asset_valuation_observation",entityId:observationId,fieldName:"source_reference"}))):null;
  const statements=[];
  if(!existing)statements.push(env.TRADING_DB.prepare("INSERT OR IGNORE INTO asset_valuation_series (series_id,asset_id,value_type,currency,unit_basis,method_code,created_at) VALUES (?,?,?,?,?,?,?)").bind(seriesId,assetId,valueType,currency,unitBasis,methodCode,now));
  statements.push(env.TRADING_DB.prepare("INSERT INTO asset_valuation_observations (observation_id,series_id,value_amount,as_of_date,observed_at,source_code,source_reference,confidence,quality_status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(observationId,seriesId,amount,asOfDate,now,sourceCode.trim(),sourceReferenceEnvelope,confidence,qualityStatus,now));
  await env.TRADING_DB.batch(statements);
  return Response.json({status:"recorded",observationId,seriesId,qualityStatus,includedInOverview:qualityStatus==="accepted"&&valueType==="market"&&currency==="INR"},{status:201});
 }catch(error){console.error("Asset valuation record failed",{type:error?.name||"Error"});return Response.json({error:"valuation_record_failed"},{status:503});}
}
export async function onRequest({request,env,data}) {
 if(request.method==="GET")return onRequestGet({request,env,data});
 if(request.method==="POST")return onRequestPost({request,env,data});
 return Response.json({error:"method_not_allowed"},{status:405,headers:{Allow:"GET, POST"}});
}
