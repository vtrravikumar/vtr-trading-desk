import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/portfolio/instruments/backfill.js";

const db = { prepare() { return { bind() { return this; }, async first() { return null; }, async all() { return {results:[]}; }, async run() { return {success:true}; } }; } };
function request(body={confirm:true},origin="https://preview.example") {
 return new Request("https://preview.example/api/portfolio/instruments/backfill",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)});
}
function ctx(overrides={}) { return {request:request(),env:{APP_ENV:"preview",TRADING_DB:db,UPSTOX_ANALYTICS_TOKEN:"secret"},data:{identity:{email:"owner@example.test"}},...overrides}; }

test("backfill is Preview-only and authenticated",async()=>{
 assert.equal((await onRequestPost(ctx({env:{APP_ENV:"production",TRADING_DB:db}}))).status,403);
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
