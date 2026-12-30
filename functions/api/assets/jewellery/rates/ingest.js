function json(data,status=200){return Response.json(data,{status,headers:{"Cache-Control":"no-store"}});}
const SOURCE="goodreturns_chennai";
const ALLOWED=new Set(["gold_24k","gold_22k","silver_999"]);
function validDate(value){return /^\\d{4}-\\d{2}-\\d{2}$/.test(value||"")&&!Number.isNaN(Date.parse(value+"T00:00:00Z"));}
export async function onRequest({request,env}){
 if(request.method!=="POST")return json({error:"method_not_allowed"},405);
 const secret=env.JEWELLERY_RATE_INGEST_SECRET;
 if(!secret)return json({error:"ingest_not_configured"},503);
 if(request.headers.get("Authorization")!=="Bearer "+secret)return json({error:"unauthorized"},401);
 if(!env.TRADING_DB)return json({error:"database_unavailable"},503);
 try{
  const body=await request.json();
  if(!validDate(body.rateDate)||!Array.isArray(body.rates)||body.rates.length!==3)return json({error:"invalid_payload"},400);
  const seen=new Set();
  for(const row of body.rates){
   if(!ALLOWED.has(row.metalCode)||seen.has(row.metalCode)||!Number.isFinite(row.ratePerGram)||row.ratePerGram<=0||row.ratePerGram>1000000)return json({error:"invalid_rate"},400);
   seen.add(row.metalCode);
  }
  if(seen.size!==3)return json({error:"incomplete_rate_set"},400);
  const observedAt=new Date().toISOString();
  const statements=body.rates.map(row=>env.TRADING_DB.prepare(`INSERT OR IGNORE INTO jewellery_metal_rates
   (rate_id,rate_date,metal_code,rate_per_gram,currency,source_code,source_reference,observed_at)
   VALUES(?,?,?,?,'INR',?,?,?)`).bind("jmr-"+body.rateDate+"-"+row.metalCode+"-goodreturns",body.rateDate,row.metalCode,row.ratePerGram,SOURCE,row.sourceReference,observedAt));
  const results=await env.TRADING_DB.batch(statements);
  return json({status:"ok",rateDate:body.rateDate,inserted:results.reduce((n,r)=>n+(r.meta?.changes||0),0),rates:body.rates.map(({metalCode,ratePerGram})=>({metalCode,ratePerGram}))});
 }catch{return json({error:"rate_ingestion_failed"},500);}
}
