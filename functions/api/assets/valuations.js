import { decryptSensitiveField } from "../../lib/field-encryption.js";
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
export async function onRequest({request,env,data}) {
 if(request.method!=="GET")return Response.json({error:"method_not_allowed"},{status:405,headers:{Allow:"GET"}});
 return onRequestGet({request,env,data});
}
