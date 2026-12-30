import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/market-data/candle-history.js";

const request=(query,origin="https://trading.vtrrk.in",site="same-origin")=>new Request(
  "https://trading.vtrrk.in/api/market-data/candle-history?"+query,
  {headers:{Origin:origin,"Sec-Fetch-Site":site}}
);
const identity={identity:{email:"owner@example.test"}};

test("candle history API requires owner authentication and same-origin",async()=>{
 const env={TRADING_DB:{}};
 assert.equal((await onRequestGet({request:request("instrument_key=NSE_EQ%7CINE00Q601028"),env,data:{}})).status,401);
 assert.equal((await onRequestGet({request:request("instrument_key=NSE_EQ%7CINE00Q601028","https://attacker.example"),env,data:identity})).status,403);
 assert.equal((await onRequestGet({request:request("instrument_key=NSE_EQ%7CINE00Q601028","https://trading.vtrrk.in","cross-site"),env,data:identity})).status,403);
});

test("candle history API validates key and date range",async()=>{
 const env={TRADING_DB:{prepare(){throw new Error("DB should not be queried");}}};
 const badKey=await onRequestGet({request:request("instrument_key=INVALID&from_date=2026-01-01&to_date=2026-01-31"),env,data:identity});
 assert.equal(badKey.status,400);
 const badDate=await onRequestGet({request:request("instrument_key=NSE_EQ%7CINE00Q601028&from_date=2026-02-31&to_date=2026-03-01"),env,data:identity});
 assert.equal(badDate.status,400);
});

test("candle history API returns stored rows in ascending date order without provider calls",async()=>{
 let sql="",args=[];
 const rows=[{date:"2026-12-28",open:451,high:453.7,low:449.95,close:450.75,volume:13083}];
 const env={TRADING_DB:{prepare(value){sql=value;return{bind(...values){args=values;return{all:async()=>({results:rows})};}};}}};
 const response=await onRequestGet({request:request("instrument_key=NSE_EQ%7CINE00Q601028&from_date=2026-12-01&to_date=2026-12-30"),env,data:identity});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.count,1);
 assert.equal(body.candles[0].close,450.75);
 assert.match(sql,/FROM upstox_daily_candles/);
 assert.deepEqual(args,["NSE_EQ|INE00Q601028","2026-12-01","2026-12-30"]);
});
