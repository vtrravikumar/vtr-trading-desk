import { parsePortfolioCsv } from "./csv-parser.js";
const MAX=2*1024*1024,err=(error,status)=>Response.json({error},{status});
const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
export async function onRequestPost({request,env,data}){
 if(new URL(request.url).hostname==="trading.vtrrk.in")return err("production_import_disabled",403);
 if(!data?.identity?.email)return err("authentication_required",401);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return err("same_origin_required",403);
 if(!env.TRADING_DB)return err("database_unavailable",503);
 if(!request.headers.get("Content-Type")?.toLowerCase().startsWith("multipart/form-data;"))return err("multipart_csv_required",415);
 let form;try{form=await request.formData();}catch{return err("invalid_multipart_body",400);}
 const file=form.get("csv"),snapshotId=form.get("snapshotId"),expected=form.get("expectedSha256");
 if(!file||typeof file.arrayBuffer!=="function"||typeof snapshotId!=="string"||typeof expected!=="string"||!/^[a-f0-9]{64}$/.test(expected)||form.getAll("csv").length!==1||[...form.keys()].some(k=>!["csv","snapshotId","expectedSha256"].includes(k)))return err("confirmation_fields_required",400);
 if(file.size<10||file.size>MAX)return err("invalid_csv_size",413);
 const bytes=new Uint8Array(await file.arrayBuffer()),actual=await digest(bytes);if(actual!==expected)return err("reviewed_csv_digest_mismatch",409);
 let rows;try{rows=parsePortfolioCsv(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch(e){return err(e.message||"csv_invalid",422);}
 const db=env.TRADING_DB,snapshot=await db.prepare("SELECT snapshot_id FROM portfolio_snapshots WHERE snapshot_id=?").bind(snapshotId).first();if(!snapshot)return err("snapshot_not_found",404);
 const existing=await db.prepare("SELECT artifact_id FROM portfolio_source_artifacts WHERE provider_id='hdfc_sky' AND source_type='ai_analysis_csv' AND source_sha256=?").bind(actual).first();
 if(existing)return Response.json({status:"already_imported",artifactId:existing.artifact_id});
 const positions=(await db.prepare("SELECT position_id,symbol,isin,quantity FROM portfolio_positions WHERE snapshot_id=?").bind(snapshotId).all()).results||[];
 const matched=[];for(const row of rows){if(row.status!=="invalid"&&row.status!=="duplicate"){const p=positions.filter(x=>(x.isin||"").toUpperCase()===row.isin);if(p.length===1&&Math.abs(Number(p[0].quantity)-row.quantity)<=0.000001)matched.push({row,position:p[0]});}}
 if(!matched.length)return err("no_reconcilable_rows",422);
 const artifactId=crypto.randomUUID(),now=new Date().toISOString();
 const stmts=[db.prepare("INSERT INTO portfolio_source_artifacts (artifact_id,provider_id,source_type,source_sha256,source_filename,captured_at,ingested_at,provenance) VALUES (?,'hdfc_sky','ai_analysis_csv',?,'hdfc-sky-ai-analysis.csv',NULL,?,'provider_ai_analysis')").bind(artifactId,actual,now)];
 for(const {row,position} of matched){stmts.push(db.prepare("INSERT INTO portfolio_cost_basis_observations (observation_id,artifact_id,snapshot_id,position_id,average_cost,estimated_invested_value,provenance,confidence,observed_at) VALUES (?,?,?,?,?,?,'provider_ai_analysis','unverified',NULL)").bind(crypto.randomUUID(),artifactId,snapshotId,position.position_id,row.average_buy_price,row.quantity*row.average_buy_price));stmts.push(db.prepare("INSERT INTO portfolio_provider_value_observations (observation_id,artifact_id,snapshot_id,position_id,last_traded_price,reported_current_value,reported_pnl,reported_pnl_percent,provenance,observed_at) VALUES (?,?,?,?,?,?,?,?,'provider_ai_analysis',NULL)").bind(crypto.randomUUID(),artifactId,snapshotId,position.position_id,row.ltp,row.current_value,row.pnl,row.pnl_percent));}
 try{await db.batch(stmts);return Response.json({status:"imported",artifactId,sourceSha256:actual,matched:matched.length,provenance:"provider_ai_analysis",confidence:"unverified"},{status:201});}catch(e){console.error("CSV observations import failed",{type:e?.name||"Error"});return err("csv_observation_import_failed",503);}
}
