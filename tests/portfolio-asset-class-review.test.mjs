import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/portfolio/asset-class-review.js";

function database({instrument=true}={}) {
 const writes=[];
 return {writes,prepare(sql){return {values:[],bind(...v){this.values=v;return this;},
  async first(){return sql.includes("portfolio_instruments")&&instrument?{instrument_id:this.values[0]}:null;},
  async run(){writes.push({sql,values:this.values});return {success:true};}
 };}};
}
const body={instrumentId:"i-1",assetClass:"etf",evidenceType:"owner_confirmation",note:"Confirmed from broker statement description."};
const request=(payload=body,origin="https://preview.example")=>new Request("https://preview.example/api/portfolio/asset-class-review",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(payload)});
const ctx=(db,overrides={})=>({request:request(),env:{ENABLE_INVESTMENT_LEDGER:"true",TRADING_DB:db},data:{identity:{email:"owner@example.test"}},...overrides});

test("asset class review is feature-flagged, authenticated and same-origin",async()=>{
 const db=database();
 assert.equal((await onRequestPost(ctx(db,{env:{APP_ENV:"production",TRADING_DB:db}}))).status,403);
 assert.equal((await onRequestPost(ctx(db,{data:{}}))).status,401);
 assert.equal((await onRequestPost(ctx(db,{request:request(body,"https://evil.example")}))).status,403);
 assert.equal(db.writes.length,0);
});
test("owner confirmation requires a reason and invalid values are rejected",async()=>{
 const db=database();
 assert.equal((await onRequestPost(ctx(db,{request:request({...body,note:""})}))).status,400);
 assert.equal((await onRequestPost(ctx(db,{request:request({...body,assetClass:"guess"})}))).status,400);
 assert.equal(db.writes.length,0);
});
test("asset class review appends evidence and updates current instrument class",async()=>{
 const db=database();const response=await onRequestPost(ctx(db));const result=await response.json();
 assert.equal(response.status,201);assert.equal(result.status,"review_recorded");
 assert.equal(result.assetClass,"etf");assert.equal(result.reviewer,"owner@example.test");
 assert.equal(db.writes.length,2);
 assert.match(db.writes[0].sql,/INSERT INTO portfolio_asset_class_reviews/);
 assert.match(db.writes[1].sql,/UPDATE portfolio_instruments SET asset_class/);
});
test("missing instrument is rejected without writes",async()=>{
 const db=database({instrument:false});
 assert.equal((await onRequestPost(ctx(db))).status,404);assert.equal(db.writes.length,0);
});
