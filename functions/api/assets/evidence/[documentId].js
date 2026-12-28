import { decryptSensitiveField } from "../../../lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../../../lib/asset-key-provider.js";

const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function onRequestGet({params,env,data}) {
  if(!data?.identity?.email) return json({error:"authentication_required"},401);
  if(!env.TRADING_DB||!env.ASSET_EVIDENCE_BUCKET) return json({error:"evidence_storage_unavailable"},503);
  const documentId=String(params?.documentId||"");
  if(!/^[0-9a-f-]{36}$/i.test(documentId)) return json({error:"document_not_found"},404);
  try {
    const row=await env.TRADING_DB.prepare(`SELECT document_id,storage_object_key,filename_envelope,metadata_envelope
      FROM asset_evidence_documents WHERE document_id=?`).bind(documentId).first();
    if(!row) return json({error:"document_not_found"},404);
    const object=await env.ASSET_EVIDENCE_BUCKET.get(row.storage_object_key);
    if(!object) return json({error:"document_content_unavailable"},404);
    const key=buildAssetEncryptionOptions(env,{entityType:"asset_evidence_document",entityId:documentId,fieldName:"file_content"});
    const filenameKey=buildAssetEncryptionOptions(env,{entityType:"asset_evidence_document",entityId:documentId,fieldName:"filename"});
    const metadataKey=buildAssetEncryptionOptions(env,{entityType:"asset_evidence_document",entityId:documentId,fieldName:"metadata"});
    const [envelope,filename,metadataText]=await Promise.all([
      object.json(),
      decryptSensitiveField(JSON.parse(row.filename_envelope),filenameKey),
      decryptSensitiveField(JSON.parse(row.metadata_envelope),metadataKey)
    ]);
    const clear=await decryptSensitiveField(envelope,key);
    const bytes=Uint8Array.from(atob(clear),c=>c.charCodeAt(0));
    const metadata=JSON.parse(metadataText);
    await env.TRADING_DB.prepare(`INSERT INTO asset_audit_events
      (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
      VALUES (?,'owner','evidence_document_downloaded','asset_evidence_document',?,'success',?,'{}')`)
      .bind(crypto.randomUUID(),documentId,new Date().toISOString()).run();
    const safeName=filename.replace(/[\\r\\n"]/g,"_");
    return new Response(bytes,{status:200,headers:{
      "Content-Type":metadata.mimeType,
      "Content-Length":String(bytes.byteLength),
      "Content-Disposition":`attachment; filename="${safeName}"`,
      "Cache-Control":"private, no-store",
      "X-Content-Type-Options":"nosniff"
    }});
  } catch { return json({error:"document_download_failed"},503); }
}
export async function onRequest({request,...context}) {
  if(request.method!=="GET") return new Response(null,{status:405,headers:{Allow:"GET"}});
  return onRequestGet(context);
}
