import { parsePortfolioCsv } from "./csv-parser.js";
const MAX=2*1024*1024;
const err=(error,status)=>Response.json({error},{status});
const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
export async function onRequestPost({request,env,data}){
 if(!data?.identity?.email)return err("authentication_required",401);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return err("same_origin_required",403);
 if(!env.TRADING_DB)return err("database_unavailable",503);
 if(!request.headers.get("Content-Type")?.toLowerCase().startsWith("multipart/form-data;"))return err("multipart_csv_required",415);
 let form;try{form=await request.formData();}catch{return err("invalid_multipart_body",400);}
 const file=form.get("csv");let snapshotId=form.get("snapshotId");
 if(!file||typeof file.arrayBuffer!=="function"||(snapshotId!==null&&typeof snapshotId!=="string")||form.getAll("csv").length!==1||[...form.keys()].some(k=>!["csv","snapshotId"].includes(k)))return err("csv_and_snapshot_required",400);
 if(file.size<10||file.size>MAX)return err("invalid_csv_size",413);
 const bytes=new Uint8Array(await file.arrayBuffer());let parsed;
 try{parsed=parsePortfolioCsv(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch(e){return err(e.message||"csv_invalid",422);}
 if(!snapshotId){const latest=await env.TRADING_DB.prepare("SELECT snapshot_id FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1").first();snapshotId=latest?.snapshot_id;}\n const snapshot=snapshotId?await env.TRADING_DB.prepare("SELECT snapshot_id FROM portfolio_snapshots WHERE snapshot_id=?").bind(snapshotId).first():null;
 if(!snapshot)return err("snapshot_not_found",404);
 const result=await env.TRADING_DB.prepare("SELECT position_id,symbol,quantity,isin,instrument_name FROM portfolio_positions WHERE snapshot_id=?").bind(snapshotId).all();
 const positions=result.results||[];
 const rows=parsed.map(row=>{if(row.status==="invalid"||row.status==="duplicate")return row;const matches=positions.filter(p=>(p.symbol||"").toUpperCase()===row.symbol);if(matches.length!==1)return {...row,status:matches.length?"ambiguous":"unmatched",reason:matches.length?"multiple_statement_positions":"no_exact_statement_symbol"};const p=matches[0];if(Math.abs(Number(p.quantity)-row.quantity)>0.000001)return {...row,status:"quantity_mismatch",statementQuantity:p.quantity,positionId:p.position_id};return {...row,status:"matched",positionId:p.position_id,statementQuantity:p.quantity};});
 const sourceSha256=await digest(bytes);
 return Response.json({status:"preview",snapshotId,sourceSha256,provenance:"provider_ai_analysis",matched:rows.filter(r=>r.status==="matched").length,unmatched:rows.filter(r=>r.status==="unmatched").length,exceptions:rows.filter(r=>r.status!=="matched").length,rows});
}
