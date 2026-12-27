import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet, onRequestPost } from "../functions/api/portfolio/opening-balance.js";

const snapshot = {
  snapshot_id: "37cf37e2-a846-4465-9ab7-b3471ed4ddbe",
  valuation_date: "2026-12-23",
  source: "hdfc_sky",
  completeness_status: "complete",
  total_equity_value: 257780.99
};
const positions = Array.from({length:19},(_,n)=>({
  position_id:"p"+n,
  isin:["INE00Q601028","INE020B01018","INE053F01010","INE066P01011","INE092T01019","INE0GGX23010","INE0ONG01011","INE118H01025","INE154A01025","INE1TUG01013","INE263A01024","INE520A01027","INE528G01035","INE668F01031","INE844O01030","INE947N01017","INF200KA16D8","INF204KB14I2","INF204KC1402"][n],
  symbol:"SYM"+n,canonical_symbol:"SYM"+n,instrument_id:"i"+n,
  asset_class:n===5?"invit":n>=16?"etf":"equity",quantity:n+1,market_value:1000+n
}));
function dbFor(overrides={}) {
 const calls=[];
 return {
  calls,
  prepare(sql) {
   const q={sql,values:[],bind(...values){this.values=values;return this;},
    async first(){
      calls.push({kind:"first",sql,values:this.values});
      if(sql.includes("FROM portfolio_snapshots"))return overrides.snapshot===undefined?snapshot:overrides.snapshot;
      if(sql.includes("FROM portfolio_opening_balances"))return overrides.counts||{total:0,snapshot_count:0};
      return null;
    },
    async all(){calls.push({kind:"all",sql,values:this.values});return {results:overrides.positions===undefined?positions:overrides.positions};}
   };
   return q;
  },
  async batch(statements){calls.push({kind:"batch",count:statements.length});return statements.map(()=>({success:true}));}
 };
}
const url="https://trading.test/api/portfolio/opening-balance? snapshotId=37cf37e2-a846-4465-9ab7-b3471ed4ddbe";
const getRequest=()=>new Request("https://trading.test/api/portfolio/opening-balance?snapshotId=37cf37e2-a846-4465-9ab7-b3471ed4ddbe");
const postRequest=(body)=>new Request("https://trading.test/api/portfolio/opening-balance",{method:"POST",headers:{Origin:"https://trading.test","Content-Type":"application/json"},body:JSON.stringify(body)});
const env=(db,extra={})=>({APP_ENV:"production",OWNER_EMAIL:"owner@example.test",ENABLE_PRODUCTION_LEDGER_WRITES:"false",ENABLE_PRODUCTION_OPENING_BALANCE_IMPORT:"false",TRADING_DB:db,...extra});
const data={identity:{email:"owner@example.test"}};

test("Production dry-run validates the approved HDFC snapshot and all 19 registered instruments",async()=>{
 const db=dbFor();
 const response=await onRequestGet({request:getRequest(),env:env(db),data});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.status,"dry_run");
 assert.equal(body.snapshot.holdingCount,19);
 assert.equal(body.registeredInstrumentCount,19);
 assert.equal(body.toImportCount,19);
 assert.equal(body.unresolved.length,0);
 assert.equal(body.conflicts.length,0);
 assert.equal(body.costBasisPolicy,"unknown_not_imported_from_ai_analysis");
 assert.equal(body.positions.every(p=>p.openingAverageCost===null&&p.costBasisProvenance==="unknown"),true);
 assert.equal(db.calls.some(c=>c.kind==="batch"),false);
});

test("dry-run requires owner authentication and exact approved snapshot",async()=>{
 const db=dbFor();
 assert.equal((await onRequestGet({request:getRequest(),env:env(db),data:{}})).status,401);
 assert.equal((await onRequestGet({request:new Request("https://trading.test/api/portfolio/opening-balance?snapshotId=wrong"),env:env(db),data})).status,400);
 assert.equal((await onRequestGet({request:getRequest(),env:env(db,{APP_ENV:"preview"}),data})).status,403);
});

test("dry-run blocks if opening balances already exist",async()=>{
 const db=dbFor({counts:{total:1,snapshot_count:1}});
 const body=await (await onRequestGet({request:getRequest(),env:env(db),data})).json();
 assert.equal(body.status,"dry_run_blocked");
 assert.equal(body.toImportCount,0);
});

test("dry-run blocks incomplete or non-HDFC snapshot",async()=>{
 const db=dbFor({snapshot:{...snapshot,source:"other"}});
 const body=await (await onRequestGet({request:getRequest(),env:env(db),data})).json();
 assert.equal(body.status,"dry_run_blocked");
 assert.equal(body.unresolved.some(x=>x.reason==="snapshot_not_approved_complete_hdfc_snapshot"),true);
});

test("dry-run blocks missing instrument mappings and invalid quantities",async()=>{
 const altered=positions.map(p=>({...p}));
 altered[0].instrument_id=null;
 altered[1].quantity=0;
 const db=dbFor({positions:altered});
 const body=await (await onRequestGet({request:getRequest(),env:env(db),data})).json();
 assert.equal(body.status,"dry_run_blocked");
 assert.equal(body.unresolved.some(x=>x.reason==="instrument_not_registered"),true);
 assert.equal(body.unresolved.some(x=>x.reason==="invalid_position_quantity"),true);
});

test("Production opening-balance POST remains disabled even with deployment flag true",async()=>{
 const db=dbFor();
 const response=await onRequestPost({
  request:postRequest({snapshotId:snapshot.snapshot_id,expectedHoldingCount:19,confirmation:"IMPORT_HDFC_OPENING_BALANCES"}),
  env:env(db,{ENABLE_PRODUCTION_OPENING_BALANCE_IMPORT:"true"}),data
 });
 assert.equal(response.status,403);
 assert.equal((await response.json()).error,"production_opening_balance_import_disabled");
 assert.equal(db.calls.some(c=>c.kind==="batch"),false);
});

test("POST enforces same-origin and owner before any database writes",async()=>{
 const db=dbFor();
 const evil=new Request("https://trading.test/api/portfolio/opening-balance",{method:"POST",headers:{Origin:"https://evil.test","Content-Type":"application/json"},body:"{}"});
 assert.equal((await onRequestPost({request:evil,env:env(db),data})).status,403);
 assert.equal((await onRequestPost({request:postRequest({}),env:env(db),data:{identity:{email:"other@example.test"}}})).status,403);
 assert.equal(db.calls.some(c=>c.kind==="batch"),false);
});
