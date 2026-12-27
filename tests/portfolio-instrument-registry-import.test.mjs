import test from "node:test";
import assert from "node:assert/strict";
import { assetClassForIsin, buildInstrumentRegistryPlan } from "../functions/_shared/portfolio-instrument-registry.js";
import { onRequestGet, onRequestPost } from "../functions/api/portfolio/instrument-registry-import.js";

const sample = [
 {isin:"INE947N01017",instrument_name:"AEQUS LIMITED",nse_symbol:"AEQUS",quantity:3},
 {isin:"INF204KB14I2",instrument_name:"NIP ETF NIFTY50 BEES",nse_symbol:"NIFTYBEES",quantity:60},
 {isin:"INE0GGX23010",instrument_name:"POWERGRID INFR-InvIT",nse_symbol:null,quantity:50}
];
function request(method="GET",body=null,origin="https://trading.example"){
 return new Request("https://trading.example/api/portfolio/instrument-registry-import",{method,headers:{Origin:origin,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
}
function dbFor(snapshot,positions){
 return {calls:[],prepare(sql){const self=this;return {values:[],bind(...values){this.values=values;return this;},
 async first(){self.calls.push({kind:"first",sql,values:this.values});return snapshot;},
 async all(){self.calls.push({kind:"all",sql,values:this.values});return {results:positions};},
 async run(){self.calls.push({kind:"run",sql,values:this.values});return {success:true,meta:{changes:1}};}};},
 async batch(statements){this.calls.push({kind:"batch",count:statements.length});return statements.map(()=>({success:true}));}};
}

test("asset class mapping distinguishes equity, ETF and InvIT",()=>{
 assert.equal(assetClassForIsin("INE947N01017"),"equity");
 assert.equal(assetClassForIsin("INF204KB14I2"),"etf");
 assert.equal(assetClassForIsin("INE0GGX23010"),"invit");
});

test("registry plan resolves the official PGINVIT symbol when Series IV is absent from EQ bhavcopy",()=>{
 const plan=buildInstrumentRegistryPlan(sample);
 assert.deepEqual(plan.map(x=>x.symbol),["AEQUS","NIFTYBEES","PGINVIT"]);
 assert.deepEqual(plan.map(x=>x.assetClass),["equity","etf","invit"]);
});

test("registry plan fails closed for missing symbol, invalid ISIN and duplicate ISIN",()=>{
 assert.throws(()=>buildInstrumentRegistryPlan([{isin:"INE947N01017",instrument_name:"A",quantity:1}]),/unresolved_nse_symbol/);
 assert.throws(()=>buildInstrumentRegistryPlan([{isin:"bad",nse_symbol:"A",quantity:1}]),/invalid_position_isin/);
 assert.throws(()=>buildInstrumentRegistryPlan([{isin:"INE947N01017",nse_symbol:"AEQUS",quantity:0}]),/invalid_position_quantity/);
 assert.throws(()=>buildInstrumentRegistryPlan([sample[0],sample[0]]),/duplicate_position_isin/);
});

test("Production registry import is disabled by default and does not touch D1",async()=>{
 const db={prepare(){throw new Error("D1 must not be queried when disabled");},batch(){throw new Error("D1 must not be written");}};
 const response=await onRequestPost({request:request("POST",{snapshotId:"s1",expectedHoldingCount:19,confirmation:"REGISTER_CANONICAL_INSTRUMENTS"}),env:{APP_ENV:"production",OWNER_EMAIL:"owner@example.test",ENABLE_INVESTMENT_LEDGER:"true",ENABLE_PRODUCTION_INSTRUMENT_REGISTRY_IMPORT:"false",TRADING_DB:db},data:{identity:{email:"owner@example.test"}}});
 assert.equal(response.status,403);
 assert.equal((await response.json()).error,"production_instrument_registry_import_disabled");
});

test("Production registry import requires owner, same-origin and exact confirmation",async()=>{
 const db={prepare(){throw new Error("D1 must not be queried");},batch(){throw new Error("D1 must not be written");}};
 const base={APP_ENV:"production",OWNER_EMAIL:"owner@example.test",ENABLE_INVESTMENT_LEDGER:"true",ENABLE_PRODUCTION_INSTRUMENT_REGISTRY_IMPORT:"true",TRADING_DB:db};
 const body={snapshotId:"s1",expectedHoldingCount:19,confirmation:"REGISTER_CANONICAL_INSTRUMENTS"};
 const denied=await onRequestPost({request:request("POST",body),env:base,data:{identity:{email:"other@example.test"}}});
 assert.equal(denied.status,403);
 const origin=await onRequestPost({request:request("POST",body,"https://evil.example"),env:base,data:{identity:{email:"owner@example.test"}}});
 assert.equal(origin.status,403);
 const confirm=await onRequestPost({request:request("POST",{...body,confirmation:"yes"}),env:base,data:{identity:{email:"owner@example.test"}}});
 assert.equal(confirm.status,400);
});

test("dry-run reports mappings and never writes to D1",async()=>{
 const snapshot={snapshot_id:"s1",valuation_date:"2026-12-23",captured_at:"2026-12-23T10:00:00.000Z",source:"hdfc_sky",total_equity_value:1000,completeness_status:"complete"};
 const db=dbFor(snapshot,sample.map((x,i)=>({...x,position_id:"p"+i,quantity:1,existing_instrument_id:null})));
 const response=await onRequestGet({request:request(),env:{TRADING_DB:db},data:{identity:{email:"owner@example.test"}}});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.status,"dry_run");
 assert.equal(body.expectedInstrumentCount,3);
 assert.equal(body.toRegisterCount,3);
 assert.equal(body.unresolved.length,0);
 assert.equal(body.costBasisPolicy,"not_imported_from_unverified_ai_analysis");
 assert.equal(db.calls.some(x=>x.kind==="batch"||x.kind==="run"),false);
});


test("one-time Production import window stays closed even if deployment flag remains true",async()=>{
 const db={prepare(){throw new Error("D1 must not be queried after import window closes");},batch(){throw new Error("D1 must not be written after import window closes");}};
 const env={APP_ENV:"production",OWNER_EMAIL:"owner@example.test",ENABLE_INVESTMENT_LEDGER:"true",ENABLE_PRODUCTION_INSTRUMENT_REGISTRY_IMPORT:"true",TRADING_DB:db};
 const response=await onRequestPost({request:request("POST",{snapshotId:"s1",expectedHoldingCount:19,confirmation:"REGISTER_CANONICAL_INSTRUMENTS"}),env,data:{identity:{email:"owner@example.test"}}});
 assert.equal(response.status,403);
 assert.equal((await response.json()).error,"production_instrument_registry_import_disabled");
});
