import test from "node:test";
import assert from "node:assert/strict";
import {onRequestPost} from "../functions/api/portfolio/opening-balance.js";
function db(){
 const writes=[];
 return {
  writes,
  prepare(sql){return {sql,values:[],bind(...v){this.values=v;return this;},
   async first(){if(sql.includes("COUNT(*) AS count"))return {count:0};if(sql.includes("FROM portfolio_snapshots"))return {snapshot_id:"s1",valuation_date:"2026-12-23",source:"hdfc_sky"};return null;},
   async all(){return {results:[{position_id:"p1",isin:"INE002A01018",quantity:10,instrument_id:"i1",observation_id:"o1",artifact_id:"a1",average_cost:100,provenance:"provider_ai_analysis",confidence:"unverified"}]};}
  };},
  async batch(stmts){writes.push(...stmts);return stmts.map(()=>({success:true}));}
 };
}
const payload={snapshotId:"s1"};
const request=(body=payload,origin="https://preview.test")=>new Request("https://preview.test/api/portfolio/opening-balance",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)});
const ctx=(database,overrides={})=>({request:request(),env:{ENABLE_INVESTMENT_LEDGER:"true",TRADING_DB:database},data:{identity:{email:"owner@example.test"}},...overrides});
test("opening balance import is Preview-only, authenticated and same-origin",async()=>{const d=db();assert.equal((await onRequestPost(ctx(d,{env:{APP_ENV:"production",TRADING_DB:d}}))).status,403);assert.equal((await onRequestPost(ctx(d,{data:{}}))).status,401);assert.equal((await onRequestPost(ctx(d,{request:request(payload,"https://evil.test")}))).status,403);assert.equal(d.writes.length,0)});
test("opening balance imports all snapshot positions preserving cost-basis confidence",async()=>{const d=db(),r=await onRequestPost(ctx(d)),b=await r.json();assert.equal(r.status,201);assert.equal(b.positionsImported,1);assert.deepEqual(b.costBasisConfidenceCounts,{unverified:1});assert.equal(d.writes.length,1);assert.match(d.writes[0].sql,/INSERT INTO portfolio_opening_balances/)});
test("opening balance rejects duplicate snapshot import",async()=>{const d=db();d.prepare=sql=>({bind(){return this},async first(){return {count:1}}});const r=await onRequestPost(ctx(d));assert.equal(r.status,409)});
test("opening balance refuses unmatched instruments before writes",async()=>{const d=db();d.prepare=sql=>({bind(){return this},async first(){if(sql.includes("COUNT(*)"))return {count:0};return {snapshot_id:"s1",valuation_date:"2026-12-23",source:"hdfc"}},async all(){return {results:[{position_id:"p1",isin:"INE0",quantity:2,instrument_id:null,average_cost:100}]}}});const r=await onRequestPost(ctx(d));assert.equal(r.status,409);assert.equal(d.writes.length,0)});

test("opening balance preserves quantity when cost basis is unknown",async()=>{
 const d=db();
 const original=d.prepare.bind(d);
 d.prepare=(sql)=>{const q=original(sql);if(sql.includes("FROM portfolio_positions p"))q.all=async()=>({results:[
  {position_id:"p1",isin:"INE002A01018",quantity:10,instrument_id:"i1",observation_id:null,artifact_id:null,average_cost:null,provenance:null,confidence:null}
 ]});return q};
 const r=await onRequestPost(ctx(d)),b=await r.json();
 assert.equal(r.status,201);assert.equal(b.positionsImported,1);
 assert.equal(d.writes.length,1);
 assert.equal(d.writes[0].values[6],null);
 assert.equal(d.writes[0].values[7],"unknown");
 assert.equal(d.writes[0].values[8],"unknown");
 assert.equal(d.writes[0].values[9],null);
});
test("opening balance still rejects invalid quantity even when cost is unknown",async()=>{
 const d=db(),original=d.prepare.bind(d);
 d.prepare=(sql)=>{const q=original(sql);if(sql.includes("FROM portfolio_positions p"))q.all=async()=>({results:[
  {position_id:"p1",isin:"INE002A01018",quantity:0,instrument_id:"i1",observation_id:null,artifact_id:null,average_cost:null,provenance:null,confidence:null}
 ]});return q};
 const r=await onRequestPost(ctx(d));assert.equal(r.status,409);assert.equal(d.writes.length,0);
});
