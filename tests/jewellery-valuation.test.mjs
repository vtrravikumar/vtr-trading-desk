import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/assets/jewellery/valuation.js";

function fakeDb(items,rates){
  return {prepare(sql){
    return {bind(){return this;},async first(){return {rate_date:rates[0]?.rate_date||null};},async all(){
      if(sql.includes("FROM jewellery_metal_rates"))return {results:rates};
      if(sql.includes("FROM jewellery_items"))return {results:items};
      throw new Error("Unexpected SQL");
    }};
  }};
}
const rates=[
 {rate_date:"2026-12-29",metal_code:"gold_24k",rate_per_gram:12715,currency:"INR",source_code:"livechennai",source_reference:"https://www.livechennai.com/gold_silverrate.asp",observed_at:"2026-12-29T09:47:06+05:30"},
 {rate_date:"2026-12-29",metal_code:"gold_22k",rate_per_gram:11655,currency:"INR",source_code:"livechennai",source_reference:"https://www.livechennai.com/gold_silverrate.asp",observed_at:"2026-12-29T09:47:06+05:30"},
 {rate_date:"2026-12-29",metal_code:"silver_999",rate_per_gram:165,currency:"INR",source_code:"livechennai",source_reference:"https://www.livechennai.com/gold_silverrate.asp",observed_at:"2026-12-29T09:47:06+05:30"}
];
async function preview(items,ratesArg=rates){
 const request=new Request("https://example.test/api/assets/jewellery/valuation?date=2026-12-29");
 const response=await onRequest({request,env:{TRADING_DB:fakeDb(items,ratesArg)},data:{identity:{email:"owner@example.test"}}});
 assert.equal(response.status,200);
 return response.json();
}
test("uses the direct 22K rate without applying a second purity discount",async()=>{
 const data=await preview([{jewellery_item_id:"g22",asset_id:"a22",subtype:"gold",physicality:"physical",recorded_weight_g:10,weight_basis:"gross",metal_karat:22,source_sheet:"Gold",source_row_number:1}]);
 assert.equal(data.items[0].valuation,116550);
});
test("applies silver fineness as a percentage for 90 and 92.5 purity",async()=>{
 const data=await preview([
  {jewellery_item_id:"s90",asset_id:"s90",subtype:"silver",physicality:"physical",recorded_weight_g:100,weight_basis:"gross",silver_fineness:90,source_sheet:"Silver",source_row_number:1},
  {jewellery_item_id:"s925",asset_id:"s925",subtype:"silver",physicality:"physical",recorded_weight_g:100,weight_basis:"gross",silver_fineness:92.5,source_sheet:"Silver",source_row_number:2}
 ]);
 assert.equal(data.items[0].valuation,14850);
 assert.equal(data.items[1].valuation,15262.5);
});
test("marks digital recorded grams provisional and excludes diamond-set gross weight",async()=>{
 const data=await preview([
  {jewellery_item_id:"gd",asset_id:"gd",subtype:"gold",physicality:"digital",recorded_weight_g:5,weight_basis:"unspecified",metal_karat:24,source_sheet:"Gold",source_row_number:1},
  {jewellery_item_id:"d",asset_id:"d",subtype:"diamond",physicality:"physical",recorded_weight_g:20,weight_basis:"gross",metal_karat:22,source_sheet:"Diamond",source_row_number:1}
 ]);
 assert.equal(data.items[0].valuation,63575);
 assert.equal(data.items[0].valuationStatus,"needs_review_gross_weight_indicative");
 assert.equal(data.items[1].valuation,null);
 assert.equal(data.summary.unknownItems,1);
});
test("requires authentication and rejects invalid dates",async()=>{
 const unauth=await onRequest({request:new Request("https://example.test/api/assets/jewellery/valuation"),env:{TRADING_DB:fakeDb([],rates)},data:{}});
 assert.equal(unauth.status,401);
 const invalid=await onRequest({request:new Request("https://example.test/api/assets/jewellery/valuation?date=29-12-2026"),env:{TRADING_DB:fakeDb([],rates)},data:{identity:{email:"owner@example.test"}}});
 assert.equal(invalid.status,400);
});
