import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { onRequestPost } from "../functions/api/market-data/nse-eod-import.js";
const headers=["TradDt","BizDt","Sgmt","Src","FinInstrmId","ISIN","TckrSymb","SctySrs","ClsPric","PrvsClsgPric","TtlTradgVol"];
const csv=[headers.join(","),"2026-12-22,2026-12-22,CM,NSE,123,INE263A01024,BEL,EQ,600,590,1000","2026-12-22,2026-12-22,CM,NSE,124,INE009A01021,INFY,EQ,1500,1490,2000","2026-12-22,2026-12-22,CM,NSE,125,INF000000001,ETFCASE,BE,100,99,50"].join("\n");
const sha=createHash("sha256").update(csv).digest("hex");
function req({confirm="yes",hash=sha,snapshot="s1",date="2026-12-22"}={}){const f=new FormData();f.append("csv",new File([csv],"bhav.csv"));f.append("sourceFilename","BhavCopy_NSE_CM_0_0_0_20261222_F_0000.csv.zip");f.append("confirm",confirm);f.append("expectedSha256",hash);f.append("snapshotId",snapshot);f.append("priceDate",date);return new Request("https://preview.example/api/market-data/nse-eod-import",{method:"POST",headers:{Origin:"https://preview.example"},body:f});}
function db({batchError=false,portfolioAlready=false,marketExisting=[]}={}){const calls=[];return {calls,async batch(stmts){calls.push(...stmts);if(batchError)throw Error("db failure");return [];},prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async first(){if(sql.includes("portfolio_snapshots"))return {snapshot_id:"s1",valuation_date:"2026-12-18"};if(sql.includes("portfolio_imports"))return {import_id:"h1",source:"hdfc_sky",reconciliation_status:"matched",parsed_holding_count:1};if(sql.includes("portfolio_price_observations"))return portfolioAlready?{observation_id:"existing"}:null;return null;},async all(){if(sql.includes("portfolio_positions"))return {results:[{position_id:"p1",isin:"INE263A01024",symbol:"BEL",quantity:2}]};if(sql.includes("nse_market_eod_prices"))return {results:marketExisting.map(isin=>({isin}))};return {results:[]};}};}};}
const ctx=(database,request=req())=>({request,env:{APP_ENV:"preview",OWNER_EMAIL:"owner@example.test",TRADING_DB:database},data:{identity:{email:"owner@example.test"}}});
test("EOD import requires owner auth and explicit confirmation",async()=>{assert.equal((await onRequestPost({request:req(),env:{APP_ENV:"preview",OWNER_EMAIL:"owner@example.test",TRADING_DB:db()}})).status,403);assert.equal((await onRequestPost(ctx(db(),req({confirm:"no"})))).status,400);});
test("EOD import rejects changed file fingerprint and changed portfolio snapshot",async()=>{assert.equal((await onRequestPost(ctx(db(),req({hash:"0".repeat(64)})))).status,409);assert.equal((await onRequestPost(ctx(db(),req({snapshot:"old"})))).status,409);});
test("EOD import stores portfolio valuation and every unique NSE EQ price",async()=>{const database=db(),response=await onRequestPost(ctx(database)),body=await response.json();assert.equal(response.status,200);assert.equal(body.status,"imported");assert.equal(body.pricedPositions,1);assert.equal(body.marketEquityRows,2);assert.equal(body.totalMarketValue,1200);assert.equal(database.calls.length,4);const marketInsert=database.calls.find(statement=>statement.sql.includes("INSERT INTO nse_market_eod_prices"));assert.ok(marketInsert);assert.equal(marketInsert.args.length,1);assert.equal(JSON.parse(marketInsert.args[0]).length,2);assert.ok(!marketInsert.args[0].includes("ETFCASE"));});
test("EOD import fails closed if D1 batch fails",async()=>{const response=await onRequestPost(ctx(db({batchError:true})));const body=await response.json();assert.equal(response.status,409);assert.equal(body.error,"eod_import_not_committed");});

test("EOD import backfills market-wide EQ rows when portfolio prices were already imported",async()=>{
 const database=db({portfolioAlready:true}),response=await onRequestPost(ctx(database)),body=await response.json();
 assert.equal(response.status,200);assert.equal(body.status,"market_backfilled");assert.equal(body.portfolioAlreadyImported,true);
 assert.equal(body.marketRowsAdded,2);assert.equal(body.marketEquityRows,2);
 assert.equal(database.calls.length,1);
 assert.ok(database.calls[0].sql.includes("INSERT INTO nse_market_eod_prices"));
});
test("EOD import is idempotent when portfolio and market rows already exist",async()=>{
 const database=db({portfolioAlready:true,marketExisting:["INE263A01024","INE009A01021"]}),response=await onRequestPost(ctx(database)),body=await response.json();
 assert.equal(response.status,200);assert.equal(body.status,"already_imported");assert.equal(body.marketRowsAdded,0);
 assert.equal(database.calls.length,0);
});

test("market-wide import uses one JSON binding per chunk",async()=>{
 const database=db(),response=await onRequestPost(ctx(database));
 assert.equal(response.status,200);
 const marketInsert=database.calls.find(statement=>statement.sql.includes("json_each(?)"));
 assert.ok(marketInsert);
 assert.equal(marketInsert.args.length,1);
 assert.equal(JSON.parse(marketInsert.args[0]).length,2);
});

test("EOD import keeps Production disabled until the explicit feature flag is enabled",async()=>{
 const original=req(),productionRequest=new Request(original.url.replace("preview.example","trading.vtrrk.in"),{method:"POST",headers:{Origin:"https://trading.vtrrk.in"},body:await original.formData()});
 const response=await onRequestPost({request:productionRequest,env:{APP_ENV:"production",OWNER_EMAIL:"owner@example.test",TRADING_DB:db()},data:{identity:{email:"owner@example.test"}}});
 assert.equal(response.status,403);assert.equal((await response.json()).error,"production_import_not_enabled");
});
test("EOD import permits owner-confirmed Production only with explicit feature flag",async()=>{
 const original=req(),productionRequest=new Request(original.url.replace("preview.example","trading.vtrrk.in"),{method:"POST",headers:{Origin:"https://trading.vtrrk.in"},body:await original.formData()});
 const response=await onRequestPost({request:productionRequest,env:{APP_ENV:"production",ENABLE_PRODUCTION_NSE_EOD_IMPORT:"true",OWNER_EMAIL:"owner@example.test",TRADING_DB:db()},data:{identity:{email:"owner@example.test"}}});
 assert.equal(response.status,200);assert.equal((await response.json()).environment,"production");
});
test("EOD import rejects non-owner identity",async()=>{
 const response=await onRequestPost({request:req(),env:{APP_ENV:"preview",OWNER_EMAIL:"owner@example.test",TRADING_DB:db()},data:{identity:{email:"other@example.test"}}});
 assert.equal(response.status,403);assert.equal((await response.json()).error,"owner_authentication_required");
});
test("EOD import rejects missing and unknown APP_ENV before database access",async()=>{
 for(const env of [{},{APP_ENV:"staging"}]){
  const response=await onRequestPost({request:req(),env,data:{identity:{email:"owner@example.test"}}});
  assert.equal(response.status,403);assert.equal((await response.json()).error,"unsupported_environment");
 }
});
