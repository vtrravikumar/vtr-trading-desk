import { encryptSensitiveField, decryptSensitiveField } from "../../../lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../../../lib/asset-key-provider.js";

const MAX_FILE_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/pdf","image/jpeg","image/png","image/heic","image/heif"]);
const RELATIONSHIPS = new Set(["purchase_evidence","purity_certificate","valuation_evidence","other"]);
const json = (body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail = (code,status)=>json({error:code},status);
const b64 = bytes => { let s=""; for (const b of bytes) s+=String.fromCharCode(b); return btoa(s); };
const unb64 = value => Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const id = () => crypto.randomUUID();
const SAFE_SQLITE_CODES = new Set([
  "SQLITE_CONSTRAINT","SQLITE_CONSTRAINT_CHECK","SQLITE_CONSTRAINT_FOREIGNKEY",
  "SQLITE_CONSTRAINT_NOTNULL","SQLITE_CONSTRAINT_PRIMARYKEY","SQLITE_CONSTRAINT_UNIQUE",
  "SQLITE_BUSY","SQLITE_LOCKED","SQLITE_READONLY","SQLITE_FULL","SQLITE_IOERR",
  "SQLITE_CORRUPT","SQLITE_SCHEMA","SQLITE_MISMATCH","SQLITE_MISUSE","SQLITE_ABORT",
  "SQLITE_ERROR","D1_ERROR","D1_TYPE_ERROR"
]);
export function safeDatabaseErrorCode(error) {
  const candidates=[error?.code,error?.cause?.code,error?.message,error?.cause?.message];
  const matches=[];
  for(const candidate of candidates) {
    if(typeof candidate!=="string") continue;
    for(const match of candidate.toUpperCase().matchAll(/\b(?:SQLITE_[A-Z_]+|D1_ERROR|D1_TYPE_ERROR)\b/g)) {
      if(SAFE_SQLITE_CODES.has(match[0])) matches.push(match[0]);
    }
  }
  // Prefer the specific SQLite cause over Cloudflare's generic D1 wrapper code.
  return matches.find(code=>code.startsWith("SQLITE_"))||matches[0]||"UNCLASSIFIED";
}
function encryption(env,documentId,fieldName) {
  return buildAssetEncryptionOptions(env,{entityType:"asset_evidence_document",entityId:documentId,fieldName});
}
function detectType(bytes) {
  if(bytes.length>=5 && bytes[0]===0x25 && bytes[1]===0x50 && bytes[2]===0x44 && bytes[3]===0x46 && bytes[4]===0x2d) return "application/pdf";
  if(bytes.length>=3 && bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff) return "image/jpeg";
  if(bytes.length>=8 && [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)) return "image/png";
  if(bytes.length>=12 && String.fromCharCode(...bytes.slice(4,8))==="ftyp") {
    const brand=String.fromCharCode(...bytes.slice(8,12));
    if(["heic","heix","hevc","hevx","mif1","msf1"].includes(brand)) return "image/heic";
    if(brand==="heif") return "image/heif";
  }
  return null;
}
async function audit(db,docId,action,metadata={}) {
  await db.prepare(`INSERT INTO asset_audit_events
    (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
    VALUES (?,'owner',?,'asset_evidence_document',?,'success',?,?)`)
    .bind(id(),action,docId,new Date().toISOString(),JSON.stringify(metadata)).run();
}
async function decryptText(env,docId,field,value) {
  if(!value) return null;
  return decryptSensitiveField(JSON.parse(value),encryption(env,docId,field));
}
export async function onRequestGet({request,env,data}) {
  if(!data?.identity?.email) return fail("authentication_required",401);
  if(!env.TRADING_DB) return fail("database_unavailable",503);
  const assetId=new URL(request.url).searchParams.get("assetId");
  try {
    const sql=assetId
      ? `SELECT d.document_id,d.filename_envelope,d.metadata_envelope,d.document_type,d.uploaded_at,d.review_status,l.asset_id,l.relationship_type
           FROM asset_evidence_documents d JOIN asset_evidence_links l ON l.document_id=d.document_id
          WHERE l.asset_id=? ORDER BY d.uploaded_at DESC`
      : `SELECT d.document_id,d.filename_envelope,d.metadata_envelope,d.document_type,d.uploaded_at,d.review_status,
                GROUP_CONCAT(l.asset_id) AS linked_asset_ids,COUNT(l.asset_id) AS linked_asset_count
           FROM asset_evidence_documents d LEFT JOIN asset_evidence_links l ON l.document_id=d.document_id
          GROUP BY d.document_id ORDER BY d.uploaded_at DESC`;
    const result=assetId?await env.TRADING_DB.prepare(sql).bind(assetId).all():await env.TRADING_DB.prepare(sql).all();
    const documents=[];
    for(const row of result.results||[]) {
      const filename=await decryptText(env,row.document_id,"filename",row.filename_envelope);
      const metadata=await decryptText(env,row.document_id,"metadata",row.metadata_envelope);
      documents.push({id:row.document_id,filename,metadata:metadata?JSON.parse(metadata):{},documentType:row.document_type,
        uploadedAt:row.uploaded_at,reviewStatus:row.review_status,
        assetId:row.asset_id||null,relationshipType:row.relationship_type||null,
        linkedAssetIds:row.linked_asset_ids?row.linked_asset_ids.split(","):[],
        linkedAssetCount:Number(row.linked_asset_count||0),
        downloadUrl:`/api/assets/evidence/${encodeURIComponent(row.document_id)}`});
    }
    return json({documents});
  } catch { return fail("evidence_list_unavailable",503); }
}
export async function onRequestPost({request,env,data}) {
  if(!data?.identity?.email) return fail("authentication_required",401);
  if(!env.TRADING_DB || !env.ASSET_EVIDENCE_BUCKET) return fail("evidence_storage_unavailable",503);
  if(request.headers.get("Origin")!==new URL(request.url).origin) return fail("same_origin_required",403);
  if(!request.headers.get("Content-Type")?.toLowerCase().startsWith("multipart/form-data;")) return fail("multipart_required",415);
  const length=Number(request.headers.get("Content-Length")||0);
  if(length>MAX_FILE_BYTES+128*1024) return fail("file_too_large",413);
  let form; try{form=await request.formData();}catch{return fail("invalid_multipart",400);}
  const file=form.get("file");
  if(!file||typeof file.arrayBuffer!=="function"||form.getAll("file").length!==1) return fail("file_required",400);
  if(file.size<1||file.size>MAX_FILE_BYTES) return fail("invalid_file_size",413);
  const name=String(file.name||"").normalize("NFKC").replace(/[\\/\x00-\x1f\x7f]/g,"_").slice(0,180);
  if(!name || name==="." || name==="..") return fail("invalid_filename",400);
  const documentType=String(form.get("documentType")||"invoice");
  if(!["invoice","purity_certificate","valuation_report","other"].includes(documentType)) return fail("invalid_document_type",400);
  let assetIds;
  try{assetIds=JSON.parse(String(form.get("assetIds")||"[]"));}catch{return fail("invalid_asset_links",400);}
  if(!Array.isArray(assetIds)||assetIds.length<1||assetIds.length>48||assetIds.some(x=>typeof x!=="string"||x.length>80)||new Set(assetIds).size!==assetIds.length) return fail("invalid_asset_links",400);
  const relationship=String(form.get("relationshipType")||"purchase_evidence");
  if(!RELATIONSHIPS.has(relationship)) return fail("invalid_relationship_type",400);
  const bytes=new Uint8Array(await file.arrayBuffer());
  const detected=detectType(bytes);
  if(bytes.length!==file.size||!detected||!ALLOWED_TYPES.has(detected)) return fail("unsupported_or_invalid_file_type",415);
  const declared=String(file.type||"").toLowerCase();
  if(declared && declared!==detected && !(declared==="image/heif"&&detected==="image/heic")) return fail("content_type_mismatch",415);
  let stage="validate_assets";
  try {
    const placeholders=assetIds.map(()=>"?").join(",");
    const assets=await env.TRADING_DB.prepare(`SELECT asset_id FROM household_assets WHERE module IN ('jewellery','real_estate') AND lifecycle_status='active' AND asset_id IN (${placeholders})`).bind(...assetIds).all();
    if((assets.results||[]).length!==assetIds.length) return fail("asset_not_found",404);
    const documentId=id();
    const objectKey=`evidence/${documentId}`;
    stage="encrypt";
    const [contentEnvelope,filenameEnvelope,metadataEnvelope]=await Promise.all([
      encryptSensitiveField(b64(bytes),encryption(env,documentId,"file_content")),
      encryptSensitiveField(name,encryption(env,documentId,"filename")),
      encryptSensitiveField(JSON.stringify({mimeType:detected,sizeBytes:bytes.length,originalMimeType:declared||null}),encryption(env,documentId,"metadata"))
    ]);
    const now=new Date().toISOString();
    stage="r2_put";
    await env.ASSET_EVIDENCE_BUCKET.put(objectKey,JSON.stringify(contentEnvelope),{httpMetadata:{contentType:"application/octet-stream",cacheControl:"private, no-store"}});
    try {
      stage="d1_batch";
      const statements=[
        env.TRADING_DB.prepare(`INSERT INTO asset_evidence_documents
          (document_id,asset_id,storage_object_key,filename_envelope,metadata_envelope,document_type,content_encryption_version,uploaded_at,uploaded_by,review_status)
          VALUES (?,NULL,?,?,?,?,?,?,?,'needs_review')`)
          .bind(documentId,objectKey,JSON.stringify(filenameEnvelope),JSON.stringify(metadataEnvelope),documentType,"aes-256-gcm-dek-v1",now,"owner"),
        ...assetIds.map(assetId=>env.TRADING_DB.prepare(`INSERT INTO asset_evidence_links
          (evidence_link_id,document_id,asset_id,relationship_type,created_at,created_by)
          VALUES (?,?,?,?,?,'owner')`).bind(id(),documentId,assetId,relationship,now)),
        env.TRADING_DB.prepare(`INSERT INTO asset_audit_events
          (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
          VALUES (?,'owner','evidence_document_uploaded','asset_evidence_document',?,'success',?,?)`)
          .bind(id(),documentId,now,JSON.stringify({linkedAssetCount:assetIds.length,documentType,bytes:bytes.length}))
      ];
      await env.TRADING_DB.batch(statements);
    } catch(error) {
      // Preserve the D1 failure as the primary error. A cleanup failure must not
      // replace it and hide the reason the database batch failed.
      try {
        await env.ASSET_EVIDENCE_BUCKET.delete(objectKey);
      } catch(cleanupError) {
        console.error("evidence_upload_cleanup_failed",{
          stage:"r2_delete_after_d1_failure",
          errorName:String(cleanupError?.name||"Error")
        });
      }
      throw error;
    }
    return json({status:"uploaded",documentId,linkedAssetCount:assetIds.length,reviewStatus:"needs_review"},201);
  } catch(error) {
    const message=String(error?.message||"");
    if(message==="asset_encryption_key_unavailable"||message==="asset_encryption_environment_invalid") return fail("evidence_encryption_unavailable",503);
    const diagnosticCode=stage==="d1_batch"?safeDatabaseErrorCode(error):null;
    console.error("evidence_upload_failed",{
      stage,
      errorName:String(error?.name||"Error"),
      databaseErrorCode:diagnosticCode||undefined
    });
    // Return only a strict allowlisted category to the authenticated owner.
    // Never expose raw D1 exceptions or bound row values.
    return json({error:`evidence_upload_failed_${stage}`,...(stage==="d1_batch"?{diagnosticCode}:{})},503);
  }
}
export async function onRequest({request,env,data}) {
  if(request.method==="GET") return onRequestGet({request,env,data});
  if(request.method==="POST") return onRequestPost({request,env,data});
  return new Response(null,{status:405,headers:{Allow:"GET, POST"}});
}
