const fail=(error,status)=>Response.json({error},{status});
const ISIN=/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const SHA=/^[a-f0-9]{64}$/i;
const DATE=/^\\d{4}-\\d{2}-\\d{2}$/;
const levels=["level1Code","level2Code","level3Code","level4Code"];
const uuid=()=>crypto.randomUUID();
export async function onRequestPost({request,env,data}){
 if(env.APP_ENV!=="preview")return fail("preview_only",403);
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 if(!request.headers.get("Content-Type")?.toLowerCase().includes("application/json"))return fail("json_required",415);
 const length=Number(request.headers.get("Content-Length")||0);if(length>500000)return fail("payload_too_large",413);
 let body;try{body=await request.json()}catch{return fail("invalid_json",400)}
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!["taxonomyVersionId","sourceName","sourceReference","sourceSha256","effectiveFrom","effectiveTo","note","rows"].includes(k)))return fail("invalid_payload",400);
 if(typeof body.taxonomyVersionId!=="string"||typeof body.sourceName!=="string"||!body.sourceName.trim()||
 typeof body.sourceReference!=="string"||!body.sourceReference.trim()||!SHA.test(body.sourceSha256||"")||
 !DATE.test(body.effectiveFrom||"")||(body.effectiveTo!=null&&!DATE.test(body.effectiveTo))||
 !Array.isArray(body.rows)||body.rows.length<1||body.rows.length>1000)return fail("invalid_source_or_rows",400);
 const version=await env.TRADING_DB.prepare("SELECT taxonomy_version_id,status FROM nse_industry_taxonomy_versions WHERE taxonomy_version_id=?").bind(body.taxonomyVersionId).first();
 if(!version)return fail("taxonomy_version_not_found",404);
 const codes=await env.TRADING_DB.prepare("SELECT level,code,parent_code FROM nse_industry_taxonomy_nodes WHERE taxonomy_version_id=?").bind(body.taxonomyVersionId).all();
 const byCode=new Map((codes.results||[]).map(x=>[x.code,x]));
 const seen=new Set(),errors=[];
 for(let i=0;i<body.rows.length;i++){
  const row=body.rows[i]||{},isin=String(row.isin||"").toUpperCase().trim();
  if(!ISIN.test(isin)){errors.push({row:i+1,error:"invalid_isin"});continue}
  if(seen.has(isin)){errors.push({row:i+1,isin,error:"duplicate_isin"});continue}seen.add(isin);
  if(levels.some(k=>row[k]!=null&&typeof row[k]!=="string")){errors.push({row:i+1,isin,error:"invalid_code_type"});continue}
  const vals=levels.map(k=>row[k]?.trim()||null);
  if(!vals[1]){errors.push({row:i+1,isin,error:"sector_level_2_required"});continue}
  let invalid=false;
  for(let n=0;n<4;n++){if(!vals[n])continue;const node=byCode.get(vals[n]);if(!node||node.level!==n+1){errors.push({row:i+1,isin,error:"unknown_taxonomy_code",level:n+1,code:vals[n]});invalid=true;break}
   if(n>0&&vals[n-1]&&node.parent_code!==vals[n-1]){errors.push({row:i+1,isin,error:"taxonomy_parent_mismatch",level:n+1,code:vals[n]});invalid=true;break}}
  if(invalid)continue;
 }
 if(errors.length)return Response.json({error:"validation_failed",rowErrors:errors},{status:422});
 const importedAt=new Date().toISOString(),importedBy=data.identity.email,assignments=[];
 for(const row of body.rows){
  const isin=String(row.isin).toUpperCase().trim();
  const existing=await env.TRADING_DB.prepare("SELECT instrument_id FROM portfolio_instruments WHERE isin=?").bind(isin).first();
  if(!existing){assignments.push({isin,status:"unmatched_instrument"});continue}
  const id=uuid();
  await env.TRADING_DB.prepare(`INSERT INTO nse_company_industry_assignments
   (assignment_id,taxonomy_version_id,isin,level1_code,level2_code,level3_code,level4_code,effective_from,effective_to,source_name,source_reference,source_sha256,imported_at,imported_by,status,note)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,body.taxonomyVersionId,isin,row.level1Code?.trim()||null,row.level2Code?.trim()||null,row.level3Code?.trim()||null,row.level4Code?.trim()||null,body.effectiveFrom,body.effectiveTo||null,body.sourceName.trim(),body.sourceReference.trim(),body.sourceSha256.toLowerCase(),importedAt,importedBy,"pending_review",body.note?.trim()||null).run();
  assignments.push({isin,assignmentId:id,status:"pending_review"});
 }
 return Response.json({status:"imported_pending_review",taxonomyVersionId:body.taxonomyVersionId,rowsReceived:body.rows.length,assignmentsCreated:assignments.filter(x=>x.assignmentId).length,unmatchedInstruments:assignments.filter(x=>x.status==="unmatched_instrument").length,assignments},{status:201});
}
