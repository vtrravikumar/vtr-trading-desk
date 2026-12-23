import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { onRequestPost } from "../functions/api/market-data/nse-eod-preview.js";

const headers = ["TradDt","BizDt","Sgmt","Src","FinInstrmId","ISIN","TckrSymb","SctySrs","ClsPric","PrvsClsgPric","TtlTradgVol"];
const csv = [headers.join(","), "2026-12-22,2026-12-22,CM,NSE,12345,INE263A01024,BEL,EQ,600,590,1000",
 "2026-12-22,2026-12-22,CM,NSE,12346,INE020B01018,RECLTD,EQ,200,198,500"].join("\n");
function request(body=csv, sourceFilename="BhavCopy_NSE_CM_0_0_0_20261222_F_0000.csv.zip", origin="https://preview.example") {
 const form=new FormData();form.append("csv",new File([body],"bhavcopy.csv",{type:"text/csv"}));form.append("sourceFilename",sourceFilename);
 return new Request("https://preview.example/api/market-data/nse-eod-preview",{method:"POST",headers:{Origin:origin},body:form});
}
function db() { return { prepare(sql) { return { bind(...args){this.args=args;return this;}, async first(){return {snapshot_id:"s1",valuation_date:"2026-12-18"};}, async all(){return {results:[{position_id:"p1",isin:"INE263A01024",quantity:2}]};} }; } }; }
test("NSE EOD preview matches by exact ISIN and never persists prices",async()=>{
 const response=await onRequestPost({request:request(),env:{TRADING_DB:db()},data:{identity:{email:"owner@example.test"}}});
 const body=await response.json();assert.equal(response.status,200);assert.equal(body.status,"preview_only");
 assert.equal(body.matched,1);assert.equal(body.exceptions,1);assert.equal(body.portfolioPositionCount,1);assert.equal(body.rows[0].status,"matched");
 assert.equal(body.rows[1].status,"not_in_portfolio");assert.match(body.sourceSha256,/^[a-f0-9]{64}$/);
});
test("NSE EOD preview rejects unauthenticated and cross-origin requests",async()=>{
 assert.equal((await onRequestPost({request:request(),env:{TRADING_DB:db()}})).status,401);
 assert.equal((await onRequestPost({request:request(csv,undefined,"https://evil.example"),env:{TRADING_DB:db()},data:{identity:{email:"owner@example.test"}}})).status,403);
});
test("NSE EOD preview rejects invalid filename but reports duplicate ISINs as row exceptions",async()=>{
 const ctx={env:{TRADING_DB:db()},data:{identity:{email:"owner@example.test"}}};
 assert.equal((await onRequestPost({...ctx,request:request(csv,"bad.csv")})).status,422);
 const duplicate=[headers.join(","),csv.split("\n")[1],csv.split("\n")[1]].join("\n");
 const response=await onRequestPost({...ctx,request:request(duplicate)});const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.exceptions,2);assert.equal(body.rows[0].status,"duplicate_in_bhavcopy");assert.equal(body.rows[1].status,"duplicate_in_bhavcopy");
});
test("NSE EOD preview rejects mismatched trade dates",async()=>{
 const bad=csv.replaceAll("2026-12-22","2026-12-23");
 assert.equal((await onRequestPost({request:request(bad),env:{TRADING_DB:db()},data:{identity:{email:"owner@example.test"}}})).status,422);
});
