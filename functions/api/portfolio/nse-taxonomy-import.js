const fail=(error,status)=>Response.json({error},{status});
const SHA=/^[a-f0-9]{64}$/i,DATE=/^\d{4}-\d{2}-\d{2}$/;
const uuid=()=>crypto.randomUUID();
export async function onRequestPost({request,env,data}){
 if(env.APP_ENV!=="preview")return fail("preview_only",403);
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 if(!request.headers.get("Content-Type")?.toLowerCase().includes("application/json"))return fail("json_required",415);
 const len=Number(request.headers.get("Content-Length")||0);if(len>500000)return fail("payload_too_large",413);
 let b;try{b=await request.json()}catch{return fail("invalid_json",400)}
 const allowed=["taxonomyName","sourceVersion","sourceUrl","sourceSha256","effectiveFrom","effectiveTo","nodes"];
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!allowed.includes(k)))return fail("invalid_payload",400);
 if(typeof b.taxonomyName!=="string"||!b.taxonomyName.trim()||typeof b.sourceVersion!=="string"||!b.sourceVersion.trim()||
 typeof b.sourceUrl!=="string"||!b.sourceUrl.trim()||!SHA.test(b.sourceSha256||"")||
 (b.effectiveFrom!=null&&!DATE.test(b.effectiveFrom))||(b.effectiveTo!=null&&!DATE.test(b.effectiveTo))||
 !Array.isArray(b.nodes)||b.nodes.length<1||b.nodes.length>250)return fail("invalid_taxonomy_source_or_nodes",400);
 const seen=new Set(),errors=[];
 for(let i=0;i<b.nodes.length;i++){const n=b.nodes[i]||{};
  if(!Number.isInteger(n.level)||n.level<1||n.level>4||typeof n.code!=="string"||!n.code.trim()||typeof n.name!=="string"||!n.name.trim()){
   errors.push({row:i+1,error:"invalid_node"});continue}
  if(seen.has(n.code.trim())){errors.push({row:i+1,error:"duplicate_code",code:n.code});continue}seen.add(n.code.trim());
  if(n.level===1&&n.parentCode){errors.push({row:i+1,error:"level1_must_not_have_parent"});}
  if(n.level>1&&(!n.parentCode||typeof n.parentCode!=="string"))errors.push({row:i+1,error:"parent_code_required"});
  if(n.definition!=null&&typeof n.definition!=="string")errors.push({row:i+1,error:"invalid_definition"});
 }
 if(errors.length)return Response.json({error:"validation_failed",rowErrors:errors},{status:422});
 const byCode=new Map(b.nodes.map(n=>[n.code.trim(),n]));
 for(let i=0;i<b.nodes.length;i++){const n=b.nodes[i];if(n.level>1){const parent=byCode.get(n.parentCode);if(!parent||parent.level!==n.level-1)errors.push({row:i+1,error:"parent_not_found_or_wrong_level",parentCode:n.parentCode});}}
 if(errors.length)return Response.json({error:"taxonomy_hierarchy_invalid",rowErrors:errors},{status:422});
 const id=uuid(),now=new Date().toISOString();
 await env.TRADING_DB.prepare(`INSERT INTO nse_industry_taxonomy_versions
 (taxonomy_version_id,provider,taxonomy_name,source_url,source_version,effective_from,effective_to,source_sha256,retrieved_at,status)
 VALUES (?, 'NSE Indices', ?, ?, ?, ?, ?, ?, ?, 'reference_only')`).bind(id,b.taxonomyName.trim(),b.sourceUrl.trim(),b.sourceVersion.trim(),b.effectiveFrom||null,b.effectiveTo||null,b.sourceSha256.toLowerCase(),now).run();
 for(const n of b.nodes)await env.TRADING_DB.prepare(`INSERT INTO nse_industry_taxonomy_nodes
 (taxonomy_node_id,taxonomy_version_id,level,code,name,parent_code,definition) VALUES (?,?,?,?,?,?,?)`)
 .bind(uuid(),id,n.level,n.code.trim(),n.name.trim(),n.parentCode?.trim()||null,n.definition?.trim()||null).run();
 return Response.json({status:"reference_taxonomy_imported",taxonomyVersionId:id,nodeCount:b.nodes.length,sourceVersion:b.sourceVersion,statusForUse:"reference_only"},{status:201});
}
