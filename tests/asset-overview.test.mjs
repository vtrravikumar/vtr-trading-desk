import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/assets/overview.js";
const request=()=>new Request("https://trading.vtrrk.in/api/assets/overview",{headers:{Origin:"https://trading.vtrrk.in","Sec-Fetch-Site":"same-origin"}});
const data={identity:{email:"owner@example.test"}};
function dbWith(rows){
 const values=[rows.portfolio,rows.jewellery,rows.properties,rows.components,rows.other,rows.otherInvestments];
 let index=0;
 return {prepare(){const value=values[index++];return{first:async()=>value};}};
}
test("asset overview requires authentication",async()=>{
 const response=await onRequestGet({request:request(),env:{TRADING_DB:dbWith({})},data:{}});
 assert.equal(response.status,401);
});
test("asset overview excludes unknown module valuations and preserves nulls",async()=>{
 const env={TRADING_DB:dbWith({
  portfolio:{records:3,invested:100,current_value:120,valuation_date:"2026-12-29"},
  jewellery:{records:48,invested:200,current_value:null,valuation_date:null},
  properties:{records:1,invested:9830415,current_value:10000000,valued_records:1,temporary_estimate_records:1,valuation_date:null},
  components:{records:0,invested:null},other:{records:0},otherInvestments:{records:0,current_value:null,invested:null}
 })};
 const response=await onRequestGet({request:request(),env,data});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.totals.currentValue,10000120);
 assert.equal(body.totals.invested,9830715);
 assert.equal(body.totals.valuedModuleCount,2);
 assert.equal(body.totals.pendingModuleCount,3);
 assert.equal(body.modules.find(x=>x.key==="jewellery").currentValue,null);
 assert.equal(body.modules.find(x=>x.key==="property").currentValue,10000000);
 assert.equal(body.modules.find(x=>x.key==="property").valuationStatus,"temporary_owner_estimate");
 assert.equal(body.totals.pnl,null);
 assert.equal(body.totals.pnlCoverageComplete,false);
});
test("asset overview withholds partial jewellery totals until every active item is valued",async()=>{
 const env={TRADING_DB:dbWith({
  portfolio:{records:0,invested:null,current_value:null},
  jewellery:{records:48,valued_records:47,invested:1000,current_value:47000,valuation_date:"2026-12-30"},
  properties:{records:0},components:{records:0},other:{records:0}
 })};
 const body=await (await onRequestGet({request:request(),env,data})).json();
 assert.equal(body.modules.find(x=>x.key==="jewellery").currentValue,null);
});
test("asset overview returns null totals when no current valuations exist",async()=>{
 const env={TRADING_DB:dbWith({portfolio:{records:0},jewellery:{records:0},properties:{records:0},components:{records:0},other:{records:0},otherInvestments:{records:0,current_value:null,invested:null}})};
 const body=await (await onRequestGet({request:request(),env,data})).json();
 assert.equal(body.totals.currentValue,null);
 assert.equal(body.totals.pnl,null);
});
test("jewellery overview computes live values from active inventory and latest metal rates",async()=>{
 const sql=[];
 const env={TRADING_DB:{prepare(query){sql.push(query);const idx=sql.length;const values=[
  {records:0,invested:null,current_value:null},
  {records:48,valued_records:48,invested:3663799.808586,current_value:5079404.2363,valuation_date:"2026-12-30"},
  {records:0},{records:0,invested:null},{records:0},{records:0,current_value:null,invested:null}
 ];return{first:async()=>values[idx-1]};}}};
 const body=await (await onRequestGet({request:request(),env,data})).json();
 const jewellery=body.modules.find(x=>x.key==="jewellery");
 assert.equal(jewellery.currentValue,5079404.2363);
 assert.equal(jewellery.valuationStatus,"indicative_live_inventory");
 assert.match(sql[1],/FROM jewellery_items/);
 assert.match(sql[1],/lifecycle_status='active'/);
 assert.match(sql[1],/goodreturns_chennai/);
 assert.match(sql[1],/historical_inr_equivalent/);
 assert.match(sql[1],/weight_basis='gross' OR physicality='digital'/);
 assert.match(body.policy.jewellery,/computed dynamically from active inventory/);
});

test("asset overview includes fixed-deposit principal in other-investments invested total",async()=>{
 const env={TRADING_DB:dbWith({
  portfolio:{records:0},jewellery:{records:0},properties:{records:0},components:{records:0},other:{records:0},
  otherInvestments:{records:4,current_value:16323102,invested:15623507,valuation_date:"2026-12-30"}
 })};
 const body=await (await onRequestGet({request:request(),env,data})).json();
 const module=body.modules.find(x=>x.key==="other-investments");
 assert.equal(module.invested,15623507);
 assert.equal(module.currentValue,16323102);
 assert.equal(module.pnl,699595);
 assert.equal(body.totals.invested,15623507);
});
