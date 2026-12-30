const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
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
  const [portfolio,jewellery,properties,components,other]=await Promise.all([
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
   db.prepare(`SELECT COUNT(*) AS records,
      SUM(j.historical_inr_equivalent) AS invested,
      SUM((SELECT o.value_amount FROM asset_valuation_observations o JOIN asset_valuation_series s ON s.series_id=o.series_id
        WHERE s.asset_id=j.asset_id AND s.value_type='market' AND s.currency='INR'
          AND o.quality_status='accepted'
        ORDER BY o.as_of_date DESC,o.observed_at DESC LIMIT 1)) AS current_value,
      COUNT((SELECT o.value_amount FROM asset_valuation_observations o JOIN asset_valuation_series s ON s.series_id=o.series_id
        WHERE s.asset_id=j.asset_id AND s.value_type='market' AND s.currency='INR'
          AND o.quality_status='accepted'
        ORDER BY o.as_of_date DESC,o.observed_at DESC LIMIT 1)) AS valued_records,
      MAX((SELECT o.as_of_date FROM asset_valuation_observations o JOIN asset_valuation_series s ON s.series_id=o.series_id
        WHERE s.asset_id=j.asset_id AND s.value_type='market' AND s.currency='INR'
          AND o.quality_status='accepted'
        ORDER BY o.as_of_date DESC,o.observed_at DESC LIMIT 1)) AS valuation_date
    FROM jewellery_items j JOIN household_assets a ON a.asset_id=j.asset_id
    WHERE a.lifecycle_status='active'`).first(),
   db.prepare(`SELECT COUNT(*) AS records,
      SUM(CASE WHEN acquisition_currency='INR' THEN acquisition_cost ELSE NULL END) AS invested,
      SUM((SELECT o.value_amount FROM asset_valuation_observations o JOIN asset_valuation_series s ON s.series_id=o.series_id
        WHERE s.asset_id=p.property_asset_id AND s.value_type='market' AND s.currency='INR' AND o.quality_status='accepted'
        ORDER BY o.as_of_date DESC,o.observed_at DESC LIMIT 1)) AS current_value,
      COUNT((SELECT o.value_amount FROM asset_valuation_observations o JOIN asset_valuation_series s ON s.series_id=o.series_id
        WHERE s.asset_id=p.property_asset_id AND s.value_type='market' AND s.currency='INR' AND o.quality_status='accepted'
        ORDER BY o.as_of_date DESC,o.observed_at DESC LIMIT 1)) AS valued_records,
      MAX((SELECT o.as_of_date FROM asset_valuation_observations o JOIN asset_valuation_series s ON s.series_id=o.series_id
        WHERE s.asset_id=p.property_asset_id AND s.value_type='market' AND s.currency='INR' AND o.quality_status='accepted'
        ORDER BY o.as_of_date DESC,o.observed_at DESC LIMIT 1)) AS valuation_date
      FROM real_estate_properties p JOIN household_assets a ON a.asset_id=p.property_asset_id
      WHERE a.lifecycle_status='active'`).first(),
   db.prepare(`SELECT COUNT(*) AS records,SUM(CASE WHEN acquisition_currency='INR' THEN acquisition_cost ELSE NULL END) AS invested
      FROM real_estate_components c JOIN household_assets a ON a.asset_id=c.component_asset_id
      WHERE a.lifecycle_status='active'`).first(),
   db.prepare(`SELECT COUNT(*) AS records FROM household_assets WHERE lifecycle_status='active' AND module='other'`).first()
  ]);
  const modules=[
   moduleRow("stocks","Stocks & Trading","/trading.html","Listed portfolio and trading positions.",Number(portfolio?.records||0),
    portfolio?.invested==null?null:Number(portfolio.invested),portfolio?.current_value==null?null:Number(portfolio.current_value),portfolio?.valuation_date,
    portfolio?.current_value==null?"pending":"available"),
   moduleRow("jewellery","Jewellery & Precious Metals","/jewellery.html","Gold, silver and diamond inventory.",Number(jewellery?.records||0),
    jewellery?.invested==null?null:Number(jewellery.invested),jewellery?.current_value==null||Number(jewellery.valued_records||0)!==Number(jewellery.records||0)?null:Number(jewellery.current_value),jewellery?.valuation_date,
    jewellery?.current_value==null?"pending":"available"),
   moduleRow("property","Real Estate","/real-estate.html","Property acquisition cost and operating expenses.",Number(properties?.records||0),
    properties?.invested==null?null:Number(properties.invested),properties?.current_value==null||Number(properties.valued_records||0)!==Number(properties.records||0)?null:Number(properties.current_value),properties?.valuation_date,properties?.current_value==null||Number(properties.valued_records||0)!==Number(properties.records||0)?"pending":"available"),
   unknown("Deposits & Cash",null,"Bank balances and fixed deposits."),
   unknown("Other Investments",null,"Funds, bonds and other financial instruments."),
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
  return json({status:"available",currency:"INR",generatedAt:new Date().toISOString(),modules,
    totals:{currentValue:available.length?currentTotal:null,invested:investedRows.length?investedTotal:null,
      pnl,pnlPercent:matchedInvested>0&&pnl!=null?pnl/matchedInvested*100:null,
      pnlCoverageComplete:pnlComplete,
      valuedModuleCount:available.length,pendingModuleCount:modules.length-available.length,
      moduleCount:modules.length,recordCount:modules.reduce((s,x)=>s+x.recordCount,0)},
    policy:{unknownExcluded:true,onlyCurrentValuationsIncluded:true,investedIsHistoricalCost:"where recorded and INR-convertible",pnl:"shown only when both invested and current values are available"}});
 } catch(error) {
  console.error("Asset overview summary unavailable",{type:error?.name||"Error"});
  return json({error:"asset_overview_unavailable"},503);
 }
}
