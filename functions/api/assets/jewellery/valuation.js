function json(data,status=200){return Response.json(data,{status,headers:{"Cache-Control":"no-store"}});}
function round2(n){return Math.round((n+Number.EPSILON)*100)/100;}
function validDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||"") && !Number.isNaN(Date.parse(s+"T00:00:00Z"));}
function purityFactor(row){
  if(row.subtype==="gold"){
    const k=Number(row.metal_karat);
    // The selected 22K/24K rate is already purity-specific; do not discount twice.
    if(k===24||k===22)return 1;
    return null;
  }
  if(row.subtype==="silver"){
    let f=Number(row.silver_fineness);
    if(!Number.isFinite(f)||f<=0) {
      const p=String(row.recorded_purity||"").replace("%","");
      f=Number(p);
    }
    if(!Number.isFinite(f)||f<=0)return null;
    if(f<=1)return f;
    return f<=100?f/100:f/1000;
  }
  return null;
}
function metalCode(row){
  if(row.subtype==="gold"){
    const k=Number(row.metal_karat);
    if(k===24)return "gold_24k";
    if(k===22)return "gold_22k";
  }
  if(row.subtype==="silver")return "silver_999";
  return null;
}
function weightFor(row){
  if(row.net_metal_weight_g!=null && Number(row.net_metal_weight_g)>0)
    return {grams:Number(row.net_metal_weight_g),basis:"net_metal",confidence:"medium"};
  if(row.weight_basis==="gross" && row.recorded_weight_g!=null && Number(row.recorded_weight_g)>0)
    return {grams:Number(row.recorded_weight_g),basis:"gross_weight_indicative",confidence:"low"};
  if(row.physicality==="digital" && row.recorded_weight_g!=null && Number(row.recorded_weight_g)>0)
    return {grams:Number(row.recorded_weight_g),basis:"digital_recorded_weight_unverified",confidence:"low"};
  return null;
}
async function loadRows(db){
 const r=await db.prepare(`SELECT j.jewellery_item_id,j.asset_id,j.subtype,j.physicality,j.recorded_weight_g,j.weight_basis,
   j.net_metal_weight_g,j.metal_karat,j.silver_fineness,j.recorded_purity,j.review_status,j.source_sheet,j.source_row_number,
   j.stone_carat,j.purchase_amount,j.purchase_currency,j.historical_inr_equivalent,a.lifecycle_status
   FROM jewellery_items j JOIN household_assets a ON a.asset_id=j.asset_id
   WHERE a.lifecycle_status='active' ORDER BY j.subtype,j.source_sheet,j.source_row_number`).all();
 return r.results||[];
}
async function ratesFor(db,date){
 const r=await db.prepare(`SELECT rate_date,metal_code,rate_per_gram,currency,source_code,source_reference,observed_at
 FROM jewellery_metal_rates WHERE rate_date=? ORDER BY metal_code, CASE WHEN source_code='goodreturns_chennai' THEN 1 ELSE 0 END`).bind(date).all();
 return r.results||[];
}
function calculate(rows,rates){
 const byCode=new Map(rates.map(r=>[r.metal_code,r]));
 return rows.map(row=>{
   const rate=byCode.get(metalCode(row));
   const weight=weightFor(row);
   const factor=purityFactor(row);
   if(row.subtype==="diamond"){
     const baseline=row.historical_inr_equivalent!=null?Number(row.historical_inr_equivalent):
       (row.purchase_currency==="INR"&&row.purchase_amount!=null?Number(row.purchase_amount):null);
     return {...row,valuation:baseline==null?null:round2(baseline),valuationCurrency:baseline==null?null:"INR",
       valuationDate:null,rateSource:"original_purchase_cost_baseline",weightBasis:"purchase_cost_baseline",
       valuationStatus:baseline==null?"missing_inr_purchase_baseline":"carried_forward_purchase_cost_not_market_appraisal",
       confidence:"unverified"};
   }
   if(!rate||!weight||factor==null)return {...row,valuation:null,valuationStatus:"missing_rate_weight_or_purity",weightBasis:weight?.basis||row.weight_basis||"unknown"};
   const amount=round2(weight.grams*Number(rate.rate_per_gram)*factor);
   const strict=weight.basis==="net_metal";
   return {...row,valuation:amount,valuationCurrency:"INR",valuationDate:rate.rate_date,ratePerGram:Number(rate.rate_per_gram),rateCode:rate.metal_code,
     rateSource:rate.source_code,rateSourceReference:rate.source_reference,weightGrams:weight.grams,weightBasis:weight.basis,
     purityFactor:factor,valuationStatus:strict?"needs_review_net_weight":"needs_review_gross_weight_indicative",confidence:weight.confidence};
 });
}
export async function onRequest({request,env,data}){
 if(!data?.identity?.email)return json({error:"authentication_required"},401);
 if(!env.TRADING_DB)return json({error:"database_unavailable"},503);
 if(request.method!=="GET")return json({error:"method_not_allowed"},405);
 try{
  const url=new URL(request.url);
  const requestedDate=url.searchParams.get("date");
  if(requestedDate&&!validDate(requestedDate))return json({error:"invalid_rate_date"},400);
  const latest=await env.TRADING_DB.prepare("SELECT MAX(rate_date) AS rate_date FROM jewellery_metal_rates").first();
  const date=requestedDate||latest?.rate_date;
  if(!date)return json({error:"no_metal_rates_available"},503);
  const [rows,rates]=await Promise.all([loadRows(env.TRADING_DB),ratesFor(env.TRADING_DB,date)]);
  const requiredCodes=["gold_24k","gold_22k","silver_999"];
  const present=new Set(rates.map(r=>r.metal_code));
  const missingRates=requiredCodes.filter(code=>!present.has(code));
  const items=calculate(rows,rates);
  const summary={gold:0,silver:0,diamond:0,knownItems:0,unknownItems:0,indicativeItems:0,netWeightItems:0,diamondBaselineItems:0};
  for(const item of items){
   if(item.valuation==null){summary.unknownItems++;continue;}
   summary[item.subtype]+=item.valuation;summary.knownItems++;
   if(item.subtype==="diamond")summary.diamondBaselineItems++;
   if(item.weightBasis==="gross_weight_indicative"||item.weightBasis==="digital_recorded_weight_unverified")summary.indicativeItems++;
   if(item.weightBasis==="net_metal")summary.netWeightItems++;
  }
  summary.total=round2(summary.gold+summary.silver+summary.diamond);
  return json({status:"preview",rateDate:date,rates,missingRates,summary,items});
 }catch{return json({error:"jewellery_valuation_unavailable"},503);}
}
