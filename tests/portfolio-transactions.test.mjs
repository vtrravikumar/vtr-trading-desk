import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost, onRequestGet, replayLedger } from "../functions/api/portfolio/transactions.js";

function makeDb({instrument=true,transactions=[],opening=null,observation=null,rejectAtomicSell=false}={}) {
 const writes=[]; const txs=[...transactions];
 return {writes,prepare(sql){return {values:[],bind(...v){this.values=v;return this;},
  async first(){
   if(sql.includes("idempotency_key")) { const row=txs.find(x=>x.idempotency_key===this.values[0]); return row?{transaction_id:row.transaction_id}:null; }
   if(sql.includes("FROM portfolio_opening_balances")) {
    if (!opening) return null;
    if (sql.includes("LEFT JOIN portfolio_cost_basis_observations") && opening.average_cost == null && observation) {
     return {...opening, average_cost: observation.average_cost,
      cost_basis_provenance: observation.provenance, cost_basis_confidence: observation.confidence};
    }
    return opening;
   }
   if(sql.includes("FROM portfolio_instruments")) return instrument?{instrument_id:this.values[0]}:null;
   return null;
  },
  async all(){
   if(sql.includes("FROM portfolio_transactions")) return {results:txs.filter(x=>x.instrument_id===this.values[0])};
   if(sql.includes("FROM portfolio_instruments")) return {results:[]};
   return {results:[]};
  },
  async run(){writes.push({sql,values:this.values}); if(sql.includes("INSERT INTO portfolio_transactions")){
   const v=this.values;
   if(rejectAtomicSell && v[3]==="sell") return {success:true,meta:{changes:0}};
   txs.push({transaction_id:v[0],instrument_id:v[1],trade_timestamp:v[2],side:v[3],quantity:v[4],unit_price:v[5],charges:v[6],idempotency_key:v[10]});
   return {success:true,meta:{changes:1}};
  } return {success:true,meta:{changes:1}};}
 };}};
}
const body={instrumentId:"i1",tradeTimestamp:"2026-12-25T10:00:00+05:30",side:"buy",quantity:10,unitPrice:100,charges:20,idempotencyKey:"buy-order-001"};
const req=(payload=body,origin="https://preview.example")=>new Request("https://preview.example/api/portfolio/transactions",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(payload)});
const ctx=(database,overrides={})=>({request:req(),env:{APP_ENV:"preview",OWNER_EMAIL:"owner@example.test",ENABLE_INVESTMENT_LEDGER:"true",ENABLE_PRODUCTION_LEDGER_WRITES:"false",TRADING_DB:database},data:{identity:{email:"owner@example.test"}},...overrides});

test("transaction append requires Preview, identity and same-origin",async()=>{
 const database=makeDb();
 assert.equal((await onRequestPost(ctx(database,{env:{APP_ENV:"production",TRADING_DB:database}}))).status,403);
 assert.equal((await onRequestPost(ctx(database,{data:{}}))).status,401);
 assert.equal((await onRequestPost(ctx(database,{request:req(body,"https://evil.example")}))).status,403);
 assert.equal(database.writes.length,0);
});
test("transaction append validates fields and instrument",async()=>{
 const database=makeDb();
 assert.equal((await onRequestPost(ctx(database,{request:req({...body,quantity:0})}))).status,400);
 assert.equal((await onRequestPost(ctx(makeDb({instrument:false})))).status,404);
});
test("buy appends and returns moving weighted average cost",async()=>{
 const database=makeDb();
 const response=await onRequestPost(ctx(database)); const result=await response.json();
 assert.equal(response.status,201); assert.equal(result.position.quantity,10);
 assert.equal(result.position.investedValue,1020); assert.equal(result.position.averageCost,102);
 assert.equal(result.costMethod,"moving_weighted_average"); assert.equal(database.writes.length,1);
});
test("sell cannot exceed available quantity",async()=>{
 const database=makeDb({transactions:[{transaction_id:"t1",instrument_id:"i1",trade_timestamp:"2026-12-24T10:00:00.000Z",side:"buy",quantity:5,unit_price:100,charges:0}]});
 const response=await onRequestPost(ctx(database,{request:req({...body,side:"sell",quantity:6,idempotencyKey:"sell-order-001"})}));
 const result=await response.json(); assert.equal(response.status,409); assert.equal(result.availableQuantity,5);
 assert.equal(database.writes.length,0);
});
test("duplicate idempotency key does not append a second transaction",async()=>{
 const database=makeDb({transactions:[{transaction_id:"existing",instrument_id:"i1",idempotency_key:body.idempotencyKey}]});
 const response=await onRequestPost(ctx(database)); const result=await response.json();
 assert.equal(response.status,200); assert.equal(result.status,"duplicate"); assert.equal(database.writes.length,0);
});
test("GET returns only derived instrument positions",async()=>{
 const database=makeDb();
 const response=await onRequestGet(ctx(database)); const result=await response.json();
 assert.equal(response.status,200); assert.equal(result.status,"ok"); assert.deepEqual(result.positions,[]);
});

test("opening balance transaction date boundary is enforced",async()=>{
 const opening={as_of_date:"2026-12-23",quantity:20,average_cost:100,cost_basis_provenance:"provider_ai_analysis",cost_basis_confidence:"unverified"};
 const database=makeDb({opening});
 const response=await onRequestPost(ctx(database,{request:req({...body,tradeTimestamp:"2026-12-23T12:00:00+05:30"})}));
 const result=await response.json();assert.equal(response.status,409);assert.equal(result.error,"transaction_must_follow_opening_balance_date");assert.equal(database.writes.length,0);
});
test("opening balance seeds sell quantity and preserves unverified cost basis",async()=>{
 const opening={as_of_date:"2026-12-23",quantity:20,average_cost:100,cost_basis_provenance:"provider_ai_analysis",cost_basis_confidence:"unverified"};
 const database=makeDb({opening});
 const response=await onRequestPost(ctx(database,{request:req({...body,side:"sell",quantity:5,unitPrice:120,tradeTimestamp:"2026-12-24T12:00:00+05:30",idempotencyKey:"sell-from-open-001"})}));
 const result=await response.json();assert.equal(response.status,201);assert.equal(result.position.quantity,15);assert.equal(result.position.averageCost,100);assert.equal(result.position.realisedPnl,80);assert.equal(result.position.openingBalance.costBasisConfidence,"unverified");
});


test("moving weighted average includes buy and sell charges in realised P&L",async()=>{
 const opening={as_of_date:"2026-12-23",quantity:20,average_cost:100,cost_basis_provenance:"provider_ai_analysis",cost_basis_confidence:"unverified"};
 const database=makeDb({opening});
 const buy=await onRequestPost(ctx(database,{request:req({...body,side:"buy",quantity:10,unitPrice:130,charges:30,tradeTimestamp:"2026-12-24T12:00:00+05:30",idempotencyKey:"weighted-buy-01"})}));
 const bought=await buy.json();
 assert.equal(buy.status,201);
 assert.equal(bought.position.quantity,30);
 assert.equal(bought.position.investedValue,3330);
 assert.equal(bought.position.averageCost,111);
 const sell=await onRequestPost(ctx(database,{request:req({...body,side:"sell",quantity:5,unitPrice:120,charges:10,tradeTimestamp:"2026-12-25T12:00:00+05:30",idempotencyKey:"weighted-sell-01"})}));
 const sold=await sell.json();
 assert.equal(sell.status,201);
 assert.equal(sold.position.quantity,25);
 assert.equal(sold.position.averageCost,111);
 assert.equal(sold.position.investedValue,2775);
 assert.equal(sold.position.realisedPnl,35);
 assert.equal(sold.position.transactionCount,2);
});

test("unknown opening cost basis never produces fabricated average cost or realised P&L",async()=>{
 const opening={as_of_date:"2026-12-23",quantity:10,average_cost:null,cost_basis_provenance:"provider_statement_missing",cost_basis_confidence:"unverified"};
 const database=makeDb({opening});
 const response=await onRequestPost(ctx(database,{request:req({...body,side:"sell",quantity:2,unitPrice:150,charges:5,tradeTimestamp:"2026-12-24T12:00:00+05:30",idempotencyKey:"unknown-basis-sell"})}));
 const result=await response.json();
 assert.equal(response.status,201);
 assert.equal(result.position.quantity,8);
 assert.equal(result.position.averageCost,null);
 assert.equal(result.position.investedValue,null);
 assert.equal(result.position.realisedPnl,null);
 assert.equal(result.position.openingBalance.costBasisConfidence,"unverified");
});


test("opening balance date boundary uses the IST trading date for UTC timestamps",async()=>{
 const opening={as_of_date:"2026-12-23",quantity:20,average_cost:100,cost_basis_provenance:"provider_ai_analysis",cost_basis_confidence:"unverified"};
 const sameISTDay=await onRequestPost(ctx(makeDb({opening}),{request:req({...body,tradeTimestamp:"2026-12-23T17:00:00Z",idempotencyKey:"utc-same-ist-day"})}));
 assert.equal(sameISTDay.status,409);
 const nextISTDay=await onRequestPost(ctx(makeDb({opening}),{request:req({...body,tradeTimestamp:"2026-12-23T19:00:00Z",idempotencyKey:"utc-next-ist-day"})}));
 assert.equal(nextISTDay.status,201);
});

test("transaction timestamp must include an explicit timezone",async()=>{
 const response=await onRequestPost(ctx(makeDb(),{request:req({...body,tradeTimestamp:"2026-12-24T12:00:00"})}));
 assert.equal(response.status,400);
});


test("sell is rejected when the atomic insert guard sees a concurrent quantity change",async()=>{
 const database=makeDb({transactions:[{transaction_id:"t1",instrument_id:"i1",trade_timestamp:"2026-12-24T10:00:00.000Z",side:"buy",quantity:10,unit_price:100,charges:0}],rejectAtomicSell:true});
 const response=await onRequestPost(ctx(database,{request:req({...body,side:"sell",quantity:6,idempotencyKey:"race-safe-sell-01"})}));
 const result=await response.json();
 assert.equal(response.status,409);
 assert.equal(result.error,"insufficient_quantity");
 assert.equal(database.writes.length,1);
});

test("Production transaction writes remain disabled unless the deployment flag is explicitly enabled",async()=>{
 const database=makeDb();
 const productionEnv={APP_ENV:"production",OWNER_EMAIL:"owner@example.test",ENABLE_INVESTMENT_LEDGER:"true",ENABLE_PRODUCTION_LEDGER_WRITES:"false",TRADING_DB:database};
 const disabled=await onRequestPost(ctx(database,{env:productionEnv}));
 assert.equal(disabled.status,403);
 assert.equal((await disabled.json()).error,"portfolio_ledger_writes_disabled");
 assert.equal(database.writes.length,0);
 const enabled=await onRequestPost(ctx(database,{env:{...productionEnv,ENABLE_PRODUCTION_LEDGER_WRITES:"true"}}));
 assert.equal(enabled.status,201);
 assert.equal(database.writes.length,1);
});

test("Production transaction writes require the configured owner identity and ledger capability",async()=>{
 const database=makeDb();
 const base={APP_ENV:"production",OWNER_EMAIL:"owner@example.test",ENABLE_INVESTMENT_LEDGER:"true",ENABLE_PRODUCTION_LEDGER_WRITES:"true",TRADING_DB:database};
 assert.equal((await onRequestPost(ctx(database,{env:{...base,OWNER_EMAIL:"other@example.test"}}))).status,403);
 assert.equal((await onRequestPost(ctx(database,{env:{...base,ENABLE_INVESTMENT_LEDGER:"false"}}))).status,403);
 assert.equal((await onRequestPost(ctx(database,{env:{...base,APP_ENV:"unknown"}}))).status,403);
 assert.equal(database.writes.length,0);
});

test("unknown opening cost remains unknown while shares remain, then resets for a new position after full close",async()=>{
 const database=makeDb({opening:{as_of_date:"2026-12-23",quantity:100,average_cost:null,cost_basis_provenance:"hdfc_statement_quantity_only",cost_basis_confidence:"high"},
  transactions:[
   {transaction_id:"t1",instrument_id:"i1",trade_timestamp:"2026-12-24T04:00:00.000Z",side:"sell",quantity:100,unit_price:90,charges:0},
   {transaction_id:"t2",instrument_id:"i1",trade_timestamp:"2026-12-24T05:00:00.000Z",side:"buy",quantity:5,unit_price:100,charges:5}
  ]});
 const result=await replayLedger(database,"i1");
 assert.equal(result.quantity,5);
 assert.equal(result.averageCost,101);
 assert.equal(result.investedValue,505);
 assert.equal(result.realisedPnl,null);
});

test("unknown opening cost does not become known after only a partial disposal and a later buy",async()=>{
 const database=makeDb({opening:{as_of_date:"2026-12-23",quantity:100,average_cost:null,cost_basis_provenance:"hdfc_statement_quantity_only",cost_basis_confidence:"high"},
  transactions:[
   {transaction_id:"t1",instrument_id:"i1",trade_timestamp:"2026-12-24T04:00:00.000Z",side:"sell",quantity:40,unit_price:90,charges:0},
   {transaction_id:"t2",instrument_id:"i1",trade_timestamp:"2026-12-24T05:00:00.000Z",side:"buy",quantity:5,unit_price:100,charges:5}
  ]});
 const result=await replayLedger(database,"i1");
 assert.equal(result.quantity,65);
 assert.equal(result.averageCost,null);
 assert.equal(result.investedValue,null);
 assert.equal(result.realisedPnl,null);
});


test("legacy opening balance recovers matching imported cost observation without rewriting D1",async()=>{
 const opening={as_of_date:"2026-12-23",quantity:10,average_cost:null,cost_basis_provenance:"unknown",cost_basis_confidence:"unknown",snapshot_id:"s1",position_id:"p1"};
 const observation={average_cost:125,provenance:"provider_ai_analysis",confidence:"unverified"};
 const database=makeDb({opening,observation});
 const ledger=await replayLedger(database,"i1");
 assert.equal(ledger.quantity,10); assert.equal(ledger.averageCost,125); assert.equal(ledger.investedValue,1250);
 assert.equal(ledger.openingBalance.costBasisProvenance,"provider_ai_analysis");
 assert.equal(ledger.openingBalance.costBasisConfidence,"unverified"); assert.equal(database.writes.length,0);
});

test("legacy opening cost fallback flows through later weighted-average transactions",async()=>{
 const opening={as_of_date:"2026-12-23",quantity:10,average_cost:null,cost_basis_provenance:"unknown",cost_basis_confidence:"unknown",snapshot_id:"s1",position_id:"p1"};
 const observation={average_cost:125,provenance:"provider_ai_analysis",confidence:"unverified"};
 const database=makeDb({opening,observation});
 const response=await onRequestPost(ctx(database,{request:req({...body,side:"buy",quantity:2,unitPrice:150,charges:10,tradeTimestamp:"2026-12-24T12:00:00+05:30",idempotencyKey:"legacy-cost-fallback-buy"})}));
 const result=await response.json(); assert.equal(response.status,201); assert.equal(result.position.investedValue,1560);
 assert.equal(result.position.averageCost,130); assert.equal(result.position.openingBalance.costBasisConfidence,"unverified");
});
