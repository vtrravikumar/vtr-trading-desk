import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/assets/jewellery/manage.js";

const identity={identity:{email:"owner@example.test"}};
const request=(body,origin="https://example.test")=>new Request("https://example.test/api/assets/jewellery/manage",{method:"POST",headers:{"Content-Type":"application/json","Origin":origin},body:JSON.stringify(body)});
const valid={label:"Gold chain",subtype:"gold",physicality:"physical",recordedWeightG:12.4,metalKarat:22,purchaseAmount:65000,purchaseCurrency:"INR",purchaseDate:"2026-12-30"};
const key=Buffer.alloc(32,7).toString("base64");
function dbMock({existing=null,next=1}={}){
 const calls=[];
 const db={calls,prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async first(){if(sql.includes("SELECT j.jewellery_item_id"))return existing;if(sql.includes("MAX(source_row_number)"))return {next_row:next};return null;},async run(){calls.push({sql,args:this.args});return {success:true};}};},async batch(statements){calls.push(...statements.map(x=>({sql:x.sql,args:x.args})));return [];}};return db;
}
const env=db=>({APP_ENV:"production",ASSET_KEK_V1:key,TRADING_DB:db});

test("manual jewellery create requires authentication",async()=>{const r=await onRequestPost({request:request(valid),env:env(dbMock()),data:{}});assert.equal(r.status,401);});
test("manual jewellery create rejects cross-origin writes",async()=>{const r=await onRequestPost({request:request(valid,"https://evil.example"),env:env(dbMock()),data:identity});assert.equal(r.status,403);});
test("manual jewellery create validates category, purchase fields and date",async()=>{const r=await onRequestPost({request:request({...valid,purchaseDate:"2026-02-31"}),env:env(dbMock()),data:identity});assert.equal(r.status,400);});
test("manual jewellery create persists a source-distinct item with audit and acquisition event",async()=>{const db=dbMock({next:17});const r=await onRequestPost({request:request(valid),env:env(db),data:identity});const body=await r.json();assert.equal(r.status,201);assert.equal(body.status,"created");assert.equal(body.reviewStatus,"needs_review");assert.equal(db.calls.length,4);assert.match(db.calls[0].sql,/manual_owner/);assert.match(db.calls[1].sql,/'Manual'/);assert.equal(db.calls[1].args.at(-1),17);assert.match(db.calls[2].sql,/acquired/);assert.match(db.calls[3].sql,/jewellery_item_created/);});
test("manual jewellery update only changes an active existing item and resets review",async()=>{const db=dbMock({existing:{jewellery_item_id:"item-1"}});const r=await onRequestPost({request:request({...valid,assetId:"asset-1"}),env:env(db),data:identity});const body=await r.json();assert.equal(r.status,200);assert.equal(body.status,"updated");assert.match(db.calls[0].sql,/UPDATE jewellery_items/);assert.match(db.calls[0].sql,/review_status='needs_review'/);assert.match(db.calls[1].sql,/jewellery_item_updated/);});
test("manual jewellery update returns not found for unknown or inactive asset",async()=>{const db=dbMock();const r=await onRequestPost({request:request({...valid,assetId:"missing"}),env:env(db),data:identity});assert.equal(r.status,404);});
