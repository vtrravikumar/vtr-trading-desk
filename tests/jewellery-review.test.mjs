import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/assets/jewellery/review.js";
const identity={identity:{email:"owner@example.test"}};
const request=(body,origin="https://example.test")=>new Request("https://example.test/api/assets/jewellery/review",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},body:JSON.stringify(body)});
function dbMock(status="needs_review"){const calls=[];return {calls,prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async first(){return {jewellery_item_id:"item-1",review_status:status};},async run(){calls.push({sql,args:this.args});return {success:true};}};},async batch(stmts){calls.push(...stmts.map(x=>({sql:x.sql,args:x.args})));return [];}};}
const env=db=>({TRADING_DB:db});
test("jewellery review requires authentication",async()=>{const r=await onRequestPost({request:request({assetId:"asset-1",decision:"accepted",note:"Checked bill"}),env:env(dbMock()),data:{}});assert.equal(r.status,401);});
test("jewellery review rejects cross-origin writes",async()=>{const r=await onRequestPost({request:request({assetId:"asset-1",decision:"accepted",note:"Checked bill"},"https://evil.example"),env:env(dbMock()),data:identity});assert.equal(r.status,403);});
test("jewellery review requires a decision and meaningful note",async()=>{const r=await onRequestPost({request:request({assetId:"asset-1",decision:"accepted",note:" "}),env:env(dbMock()),data:identity});assert.equal(r.status,400);});
test("jewellery review accepts active item and writes append-only audit",async()=>{const db=dbMock();const r=await onRequestPost({request:request({assetId:"asset-1",decision:"accepted",note:"Verified purchase bill and recorded details."}),env:env(db),data:identity});const d=await r.json();assert.equal(r.status,201);assert.equal(d.status,"accepted");assert.equal(d.marketValuationApproved,false);assert.match(db.calls[0].sql,/UPDATE jewellery_items SET review_status='accepted'/);assert.match(db.calls[1].sql,/jewellery_item_reviewed/);assert.match(db.calls[1].args[3],/Verified purchase bill/);});
test("jewellery review prevents duplicate acceptance",async()=>{const r=await onRequestPost({request:request({assetId:"asset-1",decision:"accepted",note:"Already checked."}),env:env(dbMock("accepted")),data:identity});assert.equal(r.status,409);});
