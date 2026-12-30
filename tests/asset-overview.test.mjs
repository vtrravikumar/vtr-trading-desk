import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/assets/overview.js";
const request=()=>new Request("https://trading.vtrrk.in/api/assets/overview",{headers:{Origin:"https://trading.vtrrk.in","Sec-Fetch-Site":"same-origin"}});
const data={identity:{email:"owner@example.test"}};
function dbWith(rows){
 const values=[rows.portfolio,rows.jewellery,rows.properties,rows.components,rows.other];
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
  properties:{records:1,invested:9830415,latest_acquisition_date:null},
  components:{records:0,invested:null},other:{records:0}
 })};
 const response=await onRequestGet({request:request(),env,data});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.totals.currentValue,120);
 assert.equal(body.totals.invested,9830715);
 assert.equal(body.totals.valuedModuleCount,1);
 assert.equal(body.totals.pendingModuleCount,5);
 assert.equal(body.modules.find(x=>x.key==="jewellery").currentValue,null);
 assert.equal(body.modules.find(x=>x.key==="property").currentValue,null);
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
 const env={TRADING_DB:dbWith({portfolio:{records:0},jewellery:{records:0},properties:{records:0},components:{records:0},other:{records:0}})};
 const body=await (await onRequestGet({request:request(),env,data})).json();
 assert.equal(body.totals.currentValue,null);
 assert.equal(body.totals.pnl,null);
});
