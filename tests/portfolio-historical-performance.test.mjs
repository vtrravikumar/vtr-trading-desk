import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/market-data/portfolio-performance.js";
const req=(origin="https://trading.vtrrk.in",site="same-origin")=>new Request("https://trading.vtrrk.in/api/market-data/portfolio-performance",{headers:{Origin:origin,"Sec-Fetch-Site":site}});
const data={identity:{email:"owner@example.test"}};
test("portfolio performance API enforces authentication and same-origin",async()=>{
 const env={TRADING_DB:{}};
 assert.equal((await onRequestGet({request:req(),env,data:{}})).status,401);
 assert.equal((await onRequestGet({request:req("https://evil.example"),env,data})).status,403);
 assert.equal((await onRequestGet({request:req("https://trading.vtrrk.in","cross-site"),env,data})).status,403);
});
test("portfolio performance API computes price returns and close-to-close drawdown",async()=>{
 const calls=[];
 const env={TRADING_DB:{prepare(sql){return{all:async()=>{calls.push(sql);return{results:calls.length===1?[{isin:"INE00Q601028",symbol:"STUDDS",instrument_name:"Studds",quantity:10}]:[
 {candle_date:"2026-01-01",high_price:100,low_price:95,close_price:100},
 {candle_date:"2026-02-01",high_price:120,low_price:98,close_price:110},
 {candle_date:"2026-03-01",high_price:112,low_price:80,close_price:88}
 ]};},bind(){return{all:async()=>({results:[
 {candle_date:"2026-01-01",high_price:100,low_price:95,close_price:100},
 {candle_date:"2026-02-01",high_price:120,low_price:98,close_price:110},
 {candle_date:"2026-03-01",high_price:112,low_price:80,close_price:88}
 ]})};}};}}};
 const response=await onRequestGet({request:req(),env,data});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.count,1);
 assert.equal(body.positions[0].history.latestClose,88);
 assert.ok(Math.abs(body.positions[0].history.maxDrawdownPercent+20)<1e-9);
 assert.equal(body.positions[0].coverage.count,3);
 assert.match(body.disclaimer,/not portfolio P&L/);
});
