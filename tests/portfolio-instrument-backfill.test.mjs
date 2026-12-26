import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/portfolio/instruments/backfill.js";

const db = { prepare() { return { bind() { return this; }, async first() { return null; }, async all() { return {results:[]}; }, async run() { return {success:true}; } }; } };
function request(body={confirm:true},origin="https://preview.example") {
 return new Request("https://preview.example/api/portfolio/instruments/backfill",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)});
}
function ctx(overrides={}) { return {request:request(),env:{ENABLE_INVESTMENT_LEDGER:"true",TRADING_DB:db,UPSTOX_ANALYTICS_TOKEN:"secret"},data:{identity:{email:"owner@example.test"}},...overrides}; }

test("backfill is feature-flagged and authenticated",async()=>{
 assert.equal((await onRequestPost(ctx({env:{ENABLE_INVESTMENT_LEDGER:"false",TRADING_DB:db}}))).status,403);
 assert.equal((await onRequestPost(ctx({data:{}}))).status,401);
});
test("backfill requires explicit owner confirmation and same origin",async()=>{
 assert.equal((await onRequestPost(ctx({request:request({confirm:false})}))).status,400);
 assert.equal((await onRequestPost(ctx({request:request({confirm:true},"https://evil.example")}))).status,403);
});
test("backfill returns empty safely when no opening snapshot exists",async()=>{
 const response=await onRequestPost(ctx()); const body=await response.json();
 assert.equal(response.status,404); assert.equal(body.error,"opening_snapshot_not_found");
});

test("unclassified opening asset is sent to provider instead of skipped",async()=>{
 const writes=[];
 const database={prepare(sql){return {values:[],bind(...v){this.values=v;return this;},
  async first(){if(sql.includes("portfolio_snapshots"))return {snapshot_id:"snap-1"};
   if(sql.includes("portfolio_instruments"))return {instrument_id:"instrument-1"};
   if(sql.includes("portfolio_classification_observations"))return null;return null;},
  async all(){return {results:[{isin:"INE002A01018",instrument_name:"TEST COMPANY",asset_class:"unclassified"}]};},
  async run(){writes.push({sql,values:this.values});return {success:true};}
 };}};
 const original=globalThis.fetch;
 globalThis.fetch=async()=>new Response(JSON.stringify({status:"success",data:{sector:"Financial Services",company_profile:"Test profile"}}),{status:200});
 try{
  const response=await onRequestPost({...ctx(),request:request(),env:{ENABLE_INVESTMENT_LEDGER:"true",TRADING_DB:database,UPSTOX_ANALYTICS_TOKEN:"test-token"}});
  const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.processed,1);assert.equal(body.classified,1);
  assert.equal(body.results[0].outcome,"success");assert.equal(body.results[0].sector,"Financial Services");
  assert.equal(writes.length,2);
 }finally{globalThis.fetch=original;}
});
