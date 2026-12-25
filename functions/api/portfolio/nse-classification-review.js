const fail=(error,status)=>Response.json({error},{status});
export async function onRequestGet({request,env,data}){
 if(env.APP_ENV!=="preview")return fail("preview_only",403);
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(request.headers.get("Origin")&&request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 const rows=await env.TRADING_DB.prepare(`SELECT a.assignment_id,a.taxonomy_version_id,a.isin,a.level1_code,a.level2_code,a.level3_code,a.level4_code,
 a.effective_from,a.effective_to,a.source_name,a.source_reference,a.source_sha256,a.imported_at,a.imported_by,a.status AS import_status,a.note AS import_note,
 (SELECT r.decision FROM nse_company_industry_assignment_reviews r WHERE r.assignment_id=a.assignment_id ORDER BY r.reviewed_at DESC,r.review_id DESC LIMIT 1) AS latest_decision,
 (SELECT r.reviewer FROM nse_company_industry_assignment_reviews r WHERE r.assignment_id=a.assignment_id ORDER BY r.reviewed_at DESC,r.review_id DESC LIMIT 1) AS reviewer,
 (SELECT r.reviewed_at FROM nse_company_industry_assignment_reviews r WHERE r.assignment_id=a.assignment_id ORDER BY r.reviewed_at DESC,r.review_id DESC LIMIT 1) AS reviewed_at,
 (SELECT r.evidence_reference FROM nse_company_industry_assignment_reviews r WHERE r.assignment_id=a.assignment_id ORDER BY r.reviewed_at DESC,r.review_id DESC LIMIT 1) AS review_evidence_reference,
 (SELECT r.note FROM nse_company_industry_assignment_reviews r WHERE r.assignment_id=a.assignment_id ORDER BY r.reviewed_at DESC,r.review_id DESC LIMIT 1) AS review_note
 FROM nse_company_industry_assignments a ORDER BY a.imported_at DESC,a.assignment_id LIMIT 500`).all();
 return Response.json({status:"ok",count:(rows.results||[]).length,assignments:rows.results||[]});
}
export async function onRequestPost({request,env,data}){
 if(env.APP_ENV!=="preview")return fail("preview_only",403);
 if(!data?.identity?.email)return fail("authentication_required",401);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 if(!request.headers.get("Content-Type")?.toLowerCase().includes("application/json"))return fail("json_required",415);
 let b;try{b=await request.json()}catch{return fail("invalid_json",400)}
 const keys=["assignmentId","decision","evidenceReference","note"];
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!keys.includes(k))||
 typeof b.assignmentId!=="string"||!b.assignmentId.trim()||!["verified","rejected"].includes(b.decision)||
 typeof b.note!=="string"||!b.note.trim()||b.note.length>500||
 (b.evidenceReference!=null&&(typeof b.evidenceReference!=="string"||b.evidenceReference.length>500)))return fail("invalid_review",400);
 if(b.decision==="verified"&&!b.evidenceReference?.trim())return fail("verification_evidence_required",400);
 const a=await env.TRADING_DB.prepare("SELECT assignment_id,status FROM nse_company_industry_assignments WHERE assignment_id=?").bind(b.assignmentId).first();
 if(!a)return fail("assignment_not_found",404);
 const prior=await env.TRADING_DB.prepare("SELECT review_id FROM nse_company_industry_assignment_reviews WHERE assignment_id=? LIMIT 1").bind(b.assignmentId).first();
 if(prior)return fail("assignment_already_reviewed",409);
 const id=crypto.randomUUID(),at=new Date().toISOString(),reviewer=data.identity.email;
 await env.TRADING_DB.prepare(`INSERT INTO nse_company_industry_assignment_reviews
 (review_id,assignment_id,decision,reviewer,reviewed_at,evidence_reference,note) VALUES (?,?,?,?,?,?,?)`)
 .bind(id,b.assignmentId,b.decision,reviewer,at,b.evidenceReference?.trim()||null,b.note.trim()).run();
 return Response.json({status:"review_recorded",reviewId:id,assignmentId:b.assignmentId,decision:b.decision,reviewer,reviewedAt:at,
 activation:"not_activated",message:"Review recorded append-only. Assignment remains excluded from sector calculations until a separately tested activation path is implemented."},{status:201});
}
