import { replayLedger } from "../portfolio/transactions.js";
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});

async function stockInvestedTotal(db) {
 const snapshot=await db.prepare("SELECT snapshot_id FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1").first();
 if(!snapshot)return null;
 const statement=db.prepare(`SELECT p.position_id,p.isin,p.quantity,p.average_cost,i.instrument_id,
   (SELECT c.average_cost FROM portfolio_cost_basis_observations c
     JOIN portfolio_source_artifacts a ON a.artifact_id=c.artifact_id
     WHERE c.snapshot_id=p.snapshot_id AND c.position_id=p.position_id
     ORDER BY a.ingested_at DESC,c.observation_id DESC LIMIT 1) AS imported_average_cost,
   (SELECT c.estimated_invested_value FROM portfolio_cost_basis_observations c
     JOIN portfolio_source_artifacts a ON a.artifact_id=c.artifact_id
     WHERE c.snapshot_id=p.snapshot_id AND c.position_id=p.position_id
     ORDER BY a.ingested_at DESC,c.observation_id DESC LIMIT 1) AS imported_invested_value
   FROM portfolio_positions p LEFT JOIN portfolio_instruments i ON i.isin=p.isin
   WHERE p.snapshot_id=? AND p.quantity>0`);
 if(typeof statement.bind!=="function"||typeof statement.all!=="function")return null;
 const result=await statement.bind(snapshot.snapshot_id).all();
 const positions=result?.results||[];
 let total=0,matched=0;
 for(const row of positions) {
  const ledger=row.instrument_id?await replayLedger(db,row.instrument_id):null;
  const active=Boolean(ledger&&(ledger.openingBalance||ledger.transactionCount>0));
  const quantity=active?Number(ledger.quantity):Number(row.quantity);
  if(quantity<=0)continue;
  const averageCost=active?(ledger.averageCost??row.imported_average_cost??row.average_cost??null)
    :(row.imported_average_cost??row.average_cost??null);
  const invested=active?(ledger.investedValue??row.imported_invested_value??(averageCost==null?null:quantity*Number(averageCost)))
    :(row.imported_invested_value??(averageCost==null?null:quantity*Number(averageCost)));
  if(invested!=null&&Number.isFinite(Number(invested))){total+=Number(invested);matched++;}
 }
 const instrumentQuery=db.prepare(`SELECT instrument_id FROM portfolio_instruments WHERE instrument_id IN (
   SELECT instrument_id FROM portfolio_opening_balances UNION SELECT instrument_id FROM portfolio_transactions
 )`);
 const instruments=typeof instrumentQuery.all==="function"?await instrumentQuery.all():{results:[]};
 const included=new Set(positions.map(x=>x.instrument_id).filter(Boolean));
 for(const row of instruments?.results||[]) {
  if(included.has(row.instrument_id))continue;
  const ledger=await replayLedger(db,row.instrument_id);
  if(ledger.quantity<=1e-8)continue;
  if(ledger.investedValue!=null){total+=Number(ledger.investedValue);matched++;}
 }
 return matched?total:null;
}

async function livePortfolioEstimate(db,env) {
 if(env.ENABLE_UPSTOX_LIVE_QUOTES!=="true" || !env.UPSTOX_ANALYTICS_TOKEN) return null;
 const snapshot=await db.prepare("SELECT snapshot_id FROM portfolio_snapshots ORDER BY captured_at DESC,created_at DESC LIMIT 1").first();
 if(!snapshot)return null;
 const statement=db.prepare(`SELECT p.position_id,p.quantity,i.instrument_id,i.isin,i.symbol
   FROM portfolio_positions p JOIN portfolio_instruments i ON i.isin=p.isin
   WHERE p.snapshot_id=? AND p.quantity>0 AND i.exchange='NSE' AND i.instrument_status='active'
   ORDER BY i.symbol`);
 if(typeof statement.bind!=="function"||typeof statement.all!=="function")return null;
 const result=await statement.bind(snapshot.snapshot_id).all();
 const rows=result?.results||[];
 if(!rows.length||rows.length>50)return null;
 const holdings=[];
 for(const row of rows) {
  const ledger=await replayLedger(db,row.instrument_id);
  const active=Boolean(ledger&&(ledger.openingBalance||ledger.transactionCount>0));
  const quantity=active?Number(ledger.quantity):Number(row.quantity);
  if(quantity>0)holdings.push({...row,quantity});
 }
 if(!holdings.length)return null;
 const keys=holdings.map(x=>"NSE_EQ|"+x.isin);
 const url=new URL("https://api.upstox.com/v3/market-quote/ltp");
 url.searchParams.set("instrument_key",keys.join(","));
 let response;
 try { response=await fetch(url,{headers:{Accept:"application/json",Authorization:"Bearer "+env.UPSTOX_ANALYTICS_TOKEN},signal:AbortSignal.timeout(8000)}); }
 catch { return null; }
 if(!response.ok)return null;
 let payload;try{payload=await response.json();}catch{return null;}
 if(payload?.status!=="success"||!payload?.data)return null;
 const quotes=new Map();
 for(const [key,item] of Object.entries(payload.data)) {
  const instrumentKey=typeof item?.instrument_token==="string"?item.instrument_token:key.replace(":","|");
  const price=Number(item?.last_price);
  if(Number.isFinite(price)&&price>0)quotes.set(instrumentKey,price);
 }
 if(keys.some(key=>!quotes.has(key)))return null;
 const value=holdings.reduce((sum,h)=>sum+h.quantity*quotes.get("NSE_EQ|"+h.isin),0);
 return {value,asOf:new Date().toISOString(),source:"upstox_ltp_v3",priceType:"intraday_ltp",coverage:holdings.length,positions:holdings.length};
}
const unknown=(name,href,description,records=0)=>({key:name.toLowerCase().replace(/[^a-z0-9]+/g,"-"),name,href,description,recordCount:records,invested:null,currentValue:null,pnl:null,pnlPercent:null,valuationStatus:"not_configured",valuationDate:null,currency:"INR"});
function moduleRow(key,name,href,description,records,invested,currentValue,date,status="available") {
 const pnl=invested!=null&&currentValue!=null?currentValue-invested:null;
 return {key,name,href,description,recordCount:records,invested,currentValue,pnl,
   pnlPercent:invested!=null&&invested!==0&&pnl!=null?pnl/invested*100:null,
   valuationStatus:currentValue==null?"pending":status,valuationDate:date||null,currency:"INR"};
}
export async function onRequestGet({env,data}) {
 if(!data?.identity?.email)return json({error:"authentication_required"},401);
 if(!env.TRADING_DB)return json({error:"database_unavailable"},503);
 try {
  const db=env.TRADING_DB;
  const [portfolio,jewellery,properties,components,other,otherInvestments]=await Promise.all([
   db.prepare(`SELECT
      (SELECT COUNT(*) FROM portfolio_positions p
       WHERE p.snapshot_id=(SELECT snapshot_id FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1)
         AND p.quantity>0) AS records,
      (SELECT SUM(c.estimated_invested_value) FROM portfolio_positions p
       LEFT JOIN portfolio_cost_basis_observations c ON c.observation_id=(
        SELECT c2.observation_id FROM portfolio_cost_basis_observations c2
        JOIN portfolio_source_artifacts a ON a.artifact_id=c2.artifact_id
        WHERE c2.position_id=p.position_id AND c2.snapshot_id=p.snapshot_id
        ORDER BY a.ingested_at DESC,c2.created_at DESC LIMIT 1)
       WHERE p.snapshot_id=(SELECT snapshot_id FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1)
         AND p.quantity>0) AS invested,
      (SELECT v.total_market_value FROM portfolio_valuations v
       WHERE v.completeness_status='complete'
       ORDER BY v.valuation_date DESC,v.calculated_at DESC LIMIT 1) AS current_value,
      (SELECT v.valuation_date FROM portfolio_valuations v
       WHERE v.completeness_status='complete'
       ORDER BY v.valuation_date DESC,v.calculated_at DESC LIMIT 1) AS valuation_date`).first(),
   db.prepare(`WITH active AS (
      SELECT j.*,a.lifecycle_status FROM jewellery_items j
      JOIN household_assets a ON a.asset_id=j.asset_id
      WHERE a.lifecycle_status='active'
    ), valued AS (
      SELECT active.*,
       CASE WHEN subtype='diamond' THEN historical_inr_equivalent
        WHEN subtype='gold' AND metal_karat=24 THEN
          COALESCE(NULLIF(net_metal_weight_g,0),CASE WHEN weight_basis='gross' OR physicality='digital' THEN recorded_weight_g END) *
          (SELECT rate_per_gram FROM jewellery_metal_rates WHERE metal_code='gold_24k'
           ORDER BY rate_date DESC,CASE WHEN source_code='goodreturns_chennai' THEN 1 ELSE 0 END DESC LIMIT 1)
        WHEN subtype='gold' AND metal_karat=22 THEN
          COALESCE(NULLIF(net_metal_weight_g,0),CASE WHEN weight_basis='gross' OR physicality='digital' THEN recorded_weight_g END) *
          (SELECT rate_per_gram FROM jewellery_metal_rates WHERE metal_code='gold_22k'
           ORDER BY rate_date DESC,CASE WHEN source_code='goodreturns_chennai' THEN 1 ELSE 0 END DESC LIMIT 1)
        WHEN subtype='silver' THEN
          COALESCE(NULLIF(net_metal_weight_g,0),CASE WHEN weight_basis='gross' OR physicality='digital' THEN recorded_weight_g END) *
          (SELECT rate_per_gram FROM jewellery_metal_rates WHERE metal_code='silver_999'
           ORDER BY rate_date DESC,CASE WHEN source_code='goodreturns_chennai' THEN 1 ELSE 0 END DESC LIMIT 1) *
          CASE
           WHEN silver_fineness IS NOT NULL THEN CASE WHEN silver_fineness>100 THEN silver_fineness/1000.0 ELSE silver_fineness/100.0 END
           WHEN CAST(REPLACE(recorded_purity,'%','') AS REAL)>=999 THEN 0.999
           WHEN CAST(REPLACE(recorded_purity,'%','') AS REAL)>100 THEN CAST(REPLACE(recorded_purity,'%','') AS REAL)/1000.0
           WHEN CAST(REPLACE(recorded_purity,'%','') AS REAL)>1 THEN CAST(REPLACE(recorded_purity,'%','') AS REAL)/100.0
           ELSE NULL END
        ELSE NULL END AS calculated_value,
       CASE WHEN subtype='diamond' THEN historical_inr_equivalent
        ELSE (SELECT MAX(rate_date) FROM jewellery_metal_rates
          WHERE metal_code IN ('gold_22k','gold_24k','silver_999')) END AS item_valuation_date
      FROM active
    )
    SELECT COUNT(*) AS records,SUM(historical_inr_equivalent) AS invested,
      SUM(calculated_value) AS current_value,
      SUM(CASE WHEN calculated_value IS NOT NULL THEN 1 ELSE 0 END) AS valued_records,
      MAX(item_valuation_date) AS valuation_date
    FROM valued`).first(),
   db.prepare(`WITH active_properties AS (
      SELECT p.*,a.lifecycle_status,
       COALESCE((SELECT SUM(share_percent) FROM asset_ownership_allocations oa
         WHERE oa.asset_id=p.property_asset_id AND (oa.effective_from IS NULL OR oa.effective_from<=date('now'))
           AND (oa.effective_to IS NULL OR oa.effective_to>=date('now'))),100) AS owner_share
      FROM real_estate_properties p JOIN household_assets a ON a.asset_id=p.property_asset_id
      WHERE a.lifecycle_status='active'
    ), valued AS (
      SELECT p.*,
       (SELECT o.value_amount FROM asset_valuation_observations o JOIN asset_valuation_series s ON s.series_id=o.series_id
        WHERE s.asset_id=p.property_asset_id AND s.value_type='market' AND s.currency='INR' AND o.quality_status='accepted'
        ORDER BY o.as_of_date DESC,o.observed_at DESC LIMIT 1) AS accepted_market_value,
       (SELECT o.as_of_date FROM asset_valuation_observations o JOIN asset_valuation_series s ON s.series_id=o.series_id
        WHERE s.asset_id=p.property_asset_id AND s.value_type='market' AND s.currency='INR' AND o.quality_status='accepted'
        ORDER BY o.as_of_date DESC,o.observed_at DESC LIMIT 1) AS accepted_valuation_date
      FROM active_properties p
    )
    SELECT COUNT(*) AS records,
      SUM(CASE WHEN acquisition_currency='INR' AND acquisition_cost IS NOT NULL
        THEN acquisition_cost*owner_share/100.0 ELSE NULL END) AS invested,
      SUM(COALESCE(accepted_market_value,10000000.0)*owner_share/100.0) AS current_value,
      COUNT(*) AS valued_records,
      MAX(accepted_valuation_date) AS valuation_date,
      SUM(CASE WHEN accepted_market_value IS NULL THEN 1 ELSE 0 END) AS temporary_estimate_records
    FROM valued`).first(),
   db.prepare(`SELECT COUNT(*) AS records,SUM(CASE WHEN acquisition_currency='INR' THEN acquisition_cost ELSE NULL END) AS invested
      FROM real_estate_components c JOIN household_assets a ON a.asset_id=c.component_asset_id
      WHERE a.lifecycle_status='active'`).first(),
   db.prepare(`SELECT COUNT(*) AS records FROM household_assets WHERE lifecycle_status='active' AND module='other'`).first(),
   db.prepare(`SELECT COUNT(*) AS records,
      SUM(CASE WHEN investment_type='fixed_deposit' THEN current_balance ELSE current_fund_value END) AS current_value,
      SUM(CASE WHEN investment_type='fixed_deposit' THEN current_balance WHEN investment_type='ulip' THEN invested_amount ELSE NULL END) AS invested,
      MAX(valuation_as_of) AS valuation_date
      FROM other_investment_assets WHERE lifecycle_status='active'`).first()
  ]);
  const [livePortfolio,stockInvested]=await Promise.all([livePortfolioEstimate(db,env),stockInvestedTotal(db)]);
  const eodPortfolioValue=portfolio?.current_value==null?null:Number(portfolio.current_value);
  const stockCurrentValue=livePortfolio?.value??eodPortfolioValue;
  const stockValuationDate=livePortfolio?.asOf??portfolio?.valuation_date??null;
  const stockValuationSource=livePortfolio?.source??"nse_udiff_final_bhavcopy";
  const jewelleryComplete=Number(jewellery?.records||0)===Number(jewellery?.valued_records||0);
  const modules=[
   moduleRow("stocks","Stocks & Trading","/trading.html",livePortfolio
    ?"Listed portfolio · Upstox live LTP estimate · EOD close retained separately."
    :"Listed portfolio · Last completed EOD valuation; Upstox live estimate currently unavailable.",Number(portfolio?.records||0),
    stockInvested??(portfolio?.invested==null?null:Number(portfolio.invested)),stockCurrentValue,stockValuationDate,
    stockCurrentValue==null?"pending":livePortfolio?"upstox_live":"eod_fallback"),
   moduleRow("jewellery","Jewellery & Precious Metals","/jewellery.html","Gold, silver and diamond inventory. Gold and silver use the latest registered Chennai reference rates; diamond holdings retain original INR purchase cost.",Number(jewellery?.records||0),
    jewellery?.invested==null?null:Number(jewellery.invested),!jewelleryComplete||jewellery?.current_value==null?null:Number(jewellery.current_value),jewellery?.valuation_date,
    !jewelleryComplete?"pending":"indicative_live_inventory"),
   moduleRow("property","Real Estate","/real-estate.html","Property acquisition cost and operating expenses.",Number(properties?.records||0),
    properties?.invested==null?null:Number(properties.invested),properties?.current_value==null||Number(properties.valued_records||0)!==Number(properties.records||0)?null:Number(properties.current_value),properties?.valuation_date,Number(properties?.temporary_estimate_records||0)>0?"temporary_owner_estimate":properties?.current_value==null?"pending":"available"),
   moduleRow("other-investments","Deposits & Other Investments","/other-investments.html","ICICI Flexi fixed deposits and HDFC SL CREST ULIP.",Number(otherInvestments?.records||0),
    otherInvestments?.invested==null?null:Number(otherInvestments.invested),
    otherInvestments?.current_value==null?null:Number(otherInvestments.current_value),
    otherInvestments?.valuation_date,"owner_recorded"),
   moduleRow("other-assets","Other Assets",null,"Vehicles, appliances, furniture and other assets.",Number((other?.records||0)+ (components?.records||0)),
    components?.invested==null?null:Number(components.invested),null,null,"pending")
  ];
  const available=modules.filter(x=>x.currentValue!=null);
  const investedRows=modules.filter(x=>x.invested!=null);
  const currentTotal=available.reduce((s,x)=>s+x.currentValue,0);
  const investedTotal=investedRows.reduce((s,x)=>s+x.invested,0);
  const matched=modules.filter(x=>x.currentValue!=null&&x.invested!=null);
  const matchedInvested=matched.reduce((s,x)=>s+x.invested,0);
  const pnlComplete=modules.every(x=>x.invested==null||x.currentValue!=null);
  const pnl=pnlComplete&&matched.length?matched.reduce((s,x)=>s+x.currentValue-x.invested,0):null;
  const stockModule=modules.find(x=>x.key==="stocks");
  if(stockModule)Object.assign(stockModule,{eodValue:eodPortfolioValue,eodDate:portfolio?.valuation_date||null,
    liveValue:livePortfolio?.value??null,liveAsOf:livePortfolio?.asOf??null,
    valuationSource:stockValuationSource,valuationBasis:livePortfolio?"upstox_intraday_ltp":"last_completed_eod"});
  return json({status:"available",currency:"INR",generatedAt:new Date().toISOString(),modules,
    totals:{currentValue:available.length?currentTotal:null,invested:investedRows.length?investedTotal:null,
      pnl,pnlPercent:matchedInvested>0&&pnl!=null?pnl/matchedInvested*100:null,
      pnlCoverageComplete:pnlComplete,
      valuedModuleCount:available.length,pendingModuleCount:modules.length-available.length,
      moduleCount:modules.length,recordCount:modules.reduce((s,x)=>s+x.recordCount,0)},
    policy:{unknownExcluded:true,onlyCurrentValuationsIncluded:true,stocks:"Uses a complete Upstox LTP quote set for current holdings when enabled; otherwise explicitly falls back to the last completed EOD valuation. The EOD source/date remain separately exposed.",investedIsHistoricalCost:"where recorded and INR-convertible",pnl:"shown only when both invested and current values are available",
      jewellery:"computed dynamically from active inventory; diamond value carries forward historical INR purchase cost; gold and silver use latest registered Goodreturns Chennai rates where available; gross and digital recorded weights are indicative; edits to active inventory are reflected automatically",
      realEstate:"uses accepted market valuation observations when available; otherwise uses a temporary ₹1 crore whole-property estimate apportioned by active ownership share; acquisition cost is also apportioned by ownership share"}});
 } catch(error) {
  console.error("Asset overview summary unavailable",{type:error?.name||"Error"});
  return json({error:"asset_overview_unavailable"},503);
 }
}
