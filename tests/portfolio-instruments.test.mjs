import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/portfolio/instruments.js";

function db() {
  const rows = new Map(); const writes = [];
  return { writes, rows, prepare(sql) { return { values: [], bind(...v) { this.values=v; return this; },
    async first() { return rows.get(this.values[0]) || null; },
    async run() { writes.push({sql,values:this.values}); return {success:true}; } }; } };
}
const payload={isin:"INE002A01018",symbol:"RELIANCE",instrumentName:"Reliance Industries"};
function req(body=payload, origin="https://preview.example") {
 return new Request("https://preview.example/api/portfolio/instruments",{method:"POST",
  headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)});
}
function ctx(database, overrides={}) { return {request:req(),env:{ENABLE_INVESTMENT_LEDGER:"true",TRADING_DB:database,
 UPSTOX_ANALYTICS_TOKEN:"test-token"},data:{identity:{email:"owner@example.test"}},...overrides}; }

test("instrument creation is Preview-only, authenticated and same-origin",async()=>{
 const database=db();
 assert.equal((await onRequestPost(ctx(database,{env:{APP_ENV:"production",TRADING_DB:database}}))).status,403);
 assert.equal((await onRequestPost(ctx(database,{data:{}}))).status,401);
 assert.equal((await onRequestPost(ctx(database,{request:req(payload,"https://bad.example")}))).status,403);
 assert.equal(database.writes.length,0);
});
test("instrument creation validates ISIN and supported payload",async()=>{
 const database=db();
 assert.equal((await onRequestPost(ctx(database,{request:req({...payload,isin:"bad"})}))).status,400);
 assert.equal(database.writes.length,0);
});
test("instrument creation persists instrument and provider observation without returning token",async()=>{
 const database=db(); const original=globalThis.fetch;
 globalThis.fetch=async (url,options)=>{
  assert.match(String(url),/fundamentals\/INE002A01018\/profile/);
  assert.equal(options.headers.Authorization,"Bearer test-token");
  return new Response(JSON.stringify({status:"success",data:{sector:"Refineries",company_profile:"Energy company"}}),{status:200});
 };
 try {
  const response=await onRequestPost(ctx(database)); const body=await response.json();
  assert.equal(response.status,201); assert.equal(body.instrument.sector,"Refineries");
  assert.equal(body.instrument.classificationStatus,"classified");
  assert.equal(JSON.stringify(body).includes("test-token"),false); assert.equal(database.writes.length,3);
 } finally { globalThis.fetch=original; }
});
test("provider failure is soft and does not prevent instrument creation",async()=>{
 const database=db(); const original=globalThis.fetch;
 globalThis.fetch=async()=>new Response("unauthorized",{status:401});
 try {
  const response=await onRequestPost(ctx(database)); const body=await response.json();
  assert.equal(response.status,201); assert.equal(body.instrument.classificationStatus,"unavailable");
  assert.equal(body.classificationOutcome,"unauthorized");
 } finally { globalThis.fetch=original; }
});
test("existing ISIN is idempotent and does not call provider again",async()=>{
 const database=db(); database.rows.set(payload.isin,{instrument_id:"i1",isin:payload.isin,
 symbol:"RELIANCE",asset_class:"equity",classification_status:"classified"});
 const original=globalThis.fetch; globalThis.fetch=async()=>{throw new Error("should not fetch");};
 try {
  const response=await onRequestPost(ctx(database)); const body=await response.json();
  assert.equal(body.status,"exists"); assert.equal(body.classificationFetched,false);
  assert.equal(database.writes.length,0);
 } finally { globalThis.fetch=original; }
});
