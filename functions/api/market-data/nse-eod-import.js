const MAX_BYTES = 12 * 1024 * 1024;
const REQUIRED = ["TradDt","BizDt","Sgmt","Src","FinInstrmId","ISIN","TckrSymb","SctySrs","ClsPric","PrvsClsgPric","TtlTradgVol"];
const FILENAME = /^BhavCopy_NSE_CM_0_0_0_(\d{8})_F_0000\.csv\.zip$/i;
const fail = (code,status) => Response.json({error:code},{status});
const sha256 = async bytes => [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
function parse(text,filename){
 const m=FILENAME.exec(filename);if(!m)throw new Error("invalid_final_bhavcopy_filename");
 const fileDate=m[1].replace(/(\d{4})(\d{2})(\d{2})/,"$1-$2-$3");
 const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(Boolean);if(lines.length<2)throw new Error("empty_bhavcopy");
 const headers=lines[0].split(",").map(x=>x.trim());if(REQUIRED.some(x=>!headers.includes(x)))throw new Error("missing_required_columns");
 const ix=Object.fromEntries(REQUIRED.map(x=>[x,headers.indexOf(x)])),rows=[],seen=new Set(),dupes=new Set();
 for(let i=1;i<lines.length;i++){
  const cells=lines[i].split(","),v=k=>(cells[ix[k]]||"").trim().replace(/^"|"$/g,"");
  if(v("Sgmt")!=="CM"||v("Src")!=="NSE")continue;
  const isin=v("ISIN").toUpperCase();if(!isin)continue;if(!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin))throw new Error("invalid_isin");
  const duplicateKey=isin+":"+v("SctySrs").toUpperCase();if(seen.has(duplicateKey))dupes.add(duplicateKey);seen.add(duplicateKey);
  const date=v("TradDt"),close=Number(v("ClsPric")),prevRaw=v("PrvsClsgPric"),prev=prevRaw?Number(prevRaw):null,volume=Number(v("TtlTradgVol"));
  if(date!==fileDate)throw new Error("trade_date_mismatch");
  if(!v("TckrSymb")||!v("SctySrs")||!Number.isFinite(close)||close<=0||(prev!==null&&(!Number.isFinite(prev)||prev<=0))||!Number.isSafeInteger(volume)||volume<0)throw new Error("invalid_market_record");
  rows.push({isin,symbol:v("TckrSymb").toUpperCase(),series:v("SctySrs").toUpperCase(),date,close,previous:prev,volume});
 }
 if(!rows.length)throw new Error("no_nse_cash_records");
 for(const row of rows)row.duplicate=dupes.has(row.isin+":"+row.series);
 return rows;
}
export async function onRequestPost({request,env,data}){
 if(!["preview","production"].includes(env.APP_ENV))return fail("unsupported_environment",403);
 if(env.APP_ENV==="production"&&env.ENABLE_PRODUCTION_NSE_EOD_IMPORT!=="true")return fail("production_import_not_enabled",403);
 if(!data?.identity?.email||String(data.identity.email).toLowerCase()!==String(env.OWNER_EMAIL||"").toLowerCase())return fail("owner_authentication_required",403);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return fail("same_origin_required",403);
 if(!env.TRADING_DB)return fail("database_unavailable",503);
 if(!request.headers.get("Content-Type")?.toLowerCase().startsWith("multipart/form-data;"))return fail("multipart_csv_required",415);
 let form;try{form=await request.formData();}catch{return fail("invalid_multipart_body",400);}
 const file=form.get("csv"),filename=form.get("sourceFilename"),confirm=form.get("confirm"),expectedSha=form.get("expectedSha256"),expectedSnapshot=form.get("snapshotId"),expectedDate=form.get("priceDate");
 if(!file||typeof file.arrayBuffer!=="function"||typeof filename!=="string"||form.getAll("csv").length!==1||[...form.keys()].some(k=>!["csv","sourceFilename","confirm","expectedSha256","snapshotId","priceDate"].includes(k)))return fail("csv_and_confirmation_fields_required",400);
 if(file.size<10||file.size>MAX_BYTES)return fail("invalid_csv_size",413);
 if(confirm!=="yes"||!/^([a-f0-9]{64})$/.test(expectedSha||"")||!expectedSnapshot||!expectedDate)return fail("explicit_confirmation_required",400);
 const bytes=new Uint8Array(await file.arrayBuffer()),actualSha=await sha256(bytes);if(actualSha!==expectedSha)return fail("source_fingerprint_changed",409);
 let rows;try{rows=parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes),filename);}catch(e){return fail(e.message||"invalid_bhavcopy",422);}
 if(rows[0].date!==expectedDate)return fail("price_date_changed",409);
 const db=env.TRADING_DB;
 const snapshot=await db.prepare("SELECT snapshot_id, valuation_date FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1").first();
 if(!snapshot||snapshot.snapshot_id!==expectedSnapshot)return fail("portfolio_snapshot_changed",409);
 const positions=(await db.prepare("SELECT position_id, isin, symbol, quantity FROM portfolio_positions WHERE snapshot_id = ?").bind(snapshot.snapshot_id).all()).results||[];
 if(!positions.length)return fail("portfolio_positions_missing",409);
 const latestImport=await db.prepare("SELECT import_id, source, reconciliation_status, parsed_holding_count FROM portfolio_imports ORDER BY imported_at DESC LIMIT 1").first();
 if(!latestImport||latestImport.source!=="hdfc_sky"||latestImport.reconciliation_status!=="matched"||Number(latestImport.parsed_holding_count)!==positions.length)return fail("matched_hdfc_import_required",409);
 const matched=[];
 for(const p of positions){
  const isin=(p.isin||"").toUpperCase();if(!isin)return fail("portfolio_isin_missing",409);
  const portfolioMatches=positions.filter(x=>(x.isin||"").toUpperCase()===isin);if(portfolioMatches.length!==1)return fail("portfolio_isin_ambiguous",409);
  const priceMatches=rows.filter(x=>x.isin===isin);
  if(priceMatches.length!==1||priceMatches[0].duplicate)return fail("holding_price_missing_or_ambiguous",409);
  const price=priceMatches[0];matched.push({position:p,price});
 }
 const portfolioAlready=await db.prepare("SELECT observation_id FROM portfolio_price_observations WHERE source_sha256 = ? AND price_date = ? LIMIT 1").bind(actualSha,expectedDate).first();
 const valuationId=portfolioAlready?null:crypto.randomUUID(),now=new Date().toISOString();
 const total=matched.reduce((sum,x)=>sum+Number(x.position.quantity)*x.price.close,0);
 const equityRows=rows.filter(row=>row.series==="EQ"&&!row.duplicate);
 if(!equityRows.length)return fail("no_unambiguous_nse_eq_rows",422);
 // Market-wide persistence is independently recoverable when portfolio observations already exist.
 const existingMarket=(await db.prepare("SELECT isin FROM nse_market_eod_prices WHERE source_sha256 = ? AND price_date = ?").bind(actualSha,expectedDate).all()).results||[];
 const existingMarketIsins=new Set(existingMarket.map(row=>(row.isin||"").toUpperCase()));
 const missingEquityRows=equityRows.filter(row=>!existingMarketIsins.has(row.isin));
 if(portfolioAlready&&missingEquityRows.length===0){
  return Response.json({status:"already_imported",environment:env.APP_ENV,priceDate:expectedDate,sourceFilename:filename,sourceSha256:actualSha,pricedPositions:matched.length,marketEquityRows:equityRows.length,marketRowsAdded:0,portfolioAlreadyImported:true,marketAlreadyImported:true});
 }
 const statements=[];
 if(!portfolioAlready){
  for(const x of matched){
   statements.push(db.prepare("INSERT INTO portfolio_price_observations (observation_id,isin,symbol,series,price_date,close_price,previous_close,source,source_filename,source_sha256,observed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(),x.price.isin,x.price.symbol,x.price.series,expectedDate,x.price.close,x.price.previous,"nse_udiff_final_bhavcopy",filename,actualSha,now));
  }
  statements.push(db.prepare("INSERT INTO portfolio_valuations (valuation_id,import_id,valuation_date,calculated_at,total_market_value,valued_position_count,unresolved_position_count,completeness_status,price_source) VALUES (?,?,?,?,?,?,?,?,?)")
   .bind(valuationId,latestImport.import_id,expectedDate,now,total,matched.length,0,"complete","nse_udiff_final_bhavcopy"));
  for(const x of matched){
   statements.push(db.prepare("INSERT INTO portfolio_valuation_lines (valuation_id,position_id,isin,quantity,close_price,price_date,market_value,status) VALUES (?,?,?,?,?,?,?,?)")
    .bind(valuationId,x.position.position_id,x.price.isin,Number(x.position.quantity),x.price.close,expectedDate,Number(x.position.quantity)*x.price.close,"valued"));
  }
 }
 // Store market rows as JSON batches: one bound payload per 500 records keeps the
 // complete Worker invocation well below D1's approximately 5,000-bindings limit.
 for(let offset=0;offset<missingEquityRows.length;offset+=500){
  const chunk=missingEquityRows.slice(offset,offset+500).map(row=>({
   id:crypto.randomUUID(),date:expectedDate,isin:row.isin,symbol:row.symbol,series:"EQ",
   close:row.close,previous:row.previous,volume:row.volume,source:"nse_udiff_final_bhavcopy",
   filename,sha:actualSha,importedAt:now
  }));
  statements.push(db.prepare("INSERT INTO nse_market_eod_prices (market_price_id,price_date,isin,symbol,series,close_price,previous_close,traded_volume,source,source_filename,source_sha256,imported_at) SELECT json_extract(value,'$.id'),json_extract(value,'$.date'),json_extract(value,'$.isin'),json_extract(value,'$.symbol'),json_extract(value,'$.series'),json_extract(value,'$.close'),json_extract(value,'$.previous'),json_extract(value,'$.volume'),json_extract(value,'$.source'),json_extract(value,'$.filename'),json_extract(value,'$.sha'),json_extract(value,'$.importedAt') FROM json_each(?)").bind(JSON.stringify(chunk)));
 }
 try{if(statements.length)await db.batch(statements);}catch(e){console.error("EOD import batch failed",{type:e?.name||"Error",message:e?.message||"unknown"});return fail("eod_import_not_committed",409);}
 return Response.json({status:portfolioAlready?"market_backfilled":"imported",environment:env.APP_ENV,valuationId,priceDate:expectedDate,sourceFilename:filename,sourceSha256:actualSha,pricedPositions:matched.length,marketEquityRows:equityRows.length,marketRowsAdded:missingEquityRows.length,portfolioAlreadyImported:Boolean(portfolioAlready),marketAlreadyImported:missingEquityRows.length===0,duplicateEquityRows:rows.filter(row=>row.series==="EQ"&&row.duplicate).length,totalMarketValue:portfolioAlready?undefined:total,importedAt:now});
}
