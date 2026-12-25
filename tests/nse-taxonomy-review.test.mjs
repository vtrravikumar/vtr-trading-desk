import test from "node:test";
import assert from "node:assert/strict";
import {onRequestPost as importTaxonomy} from "../functions/api/portfolio/nse-taxonomy-import.js";
import {onRequestGet as getReviews,onRequestPost as postReview} from "../functions/api/portfolio/nse-classification-review.js";
const hash="a".repeat(64);
const taxonomy={taxonomyName:"NSE Indices Industry Classification",sourceVersion:"July 2023 reference",sourceUrl:"https://www.niftyindices.com/reference.pdf",sourceSha256:hash,nodes:[
 {level:1,code:"M1",name:"Macro 1"},
 {level:2,code:"S1",name:"Sector 1",parentCode:"M1"},
 {level:3,code:"I1",name:"Industry 1",parentCode:"S1"},
 {level:4,code:"B1",name:"Basic Industry 1",parentCode:"I1"}
]};
function db(){
 const writes=[];
 return {writes,prepare(sql){return {values:[],bind(...v){this.values=v;return this;},
 async first(){if(sql.includes("FROM nse_company_industry_assignments"))return {assignment_id:this.values[0],status:"pending_review"};if(sql.includes("SELECT review_id"))return null;return null;},
 async all(){if(sql.includes("FROM nse_company_industry_assignments"))return {results:[]};return {results:[]};},
 async run(){writes.push({sql,values:this.values});return {success:true};}}}};
}
const request=(url,body,origin="https://preview.test")=>new Request("https://preview.test"+url,{method:body?"POST":"GET",headers:{Origin:origin,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
const ctx=(db,req,overrides={})=>({request:req,env:{APP_ENV:"preview",TRADING_DB:db},data:{identity:{email:"owner@example.test"}},...overrides});
test("taxonomy reference import is Preview-only and validates hierarchy before writes",async()=>{
 const d=db();assert.equal((await importTaxonomy(ctx(d,request("/api",taxonomy),{env:{APP_ENV:"production",TRADING_DB:d}}))).status,403);
 const bad={...taxonomy,nodes:[...taxonomy.nodes,{level:3,code:"BAD",name:"Bad",parentCode:"M1"}]};
 assert.equal((await importTaxonomy(ctx(d,request("/api",bad)))).status,422);assert.equal(d.writes.length,0);
});
test("taxonomy reference import stores version and hierarchy as reference_only",async()=>{
 const d=db(),res=await importTaxonomy(ctx(d,request("/api",taxonomy))),body=await res.json();
 assert.equal(res.status,201);assert.equal(body.status,"reference_taxonomy_imported");assert.equal(body.nodeCount,4);assert.equal(body.statusForUse,"reference_only");
 assert.equal(d.writes.length,5);assert.match(d.writes[0].sql,/INSERT INTO nse_industry_taxonomy_versions/);
});
test("NSE assignment review requires identity, same origin, note and evidence for verification",async()=>{
 const d=db();assert.equal((await postReview(ctx(d,request("/api",{assignmentId:"a",decision:"verified",note:"ok",evidenceReference:"row 1"}),{data:{}}))).status,401);
  const crossOrigin = await postReview(ctx(d,request("/api",{assignmentId:"a",decision:"verified",note:"ok",evidenceReference:"row 1"},"https://evil.test")));
  assert.equal(crossOrigin.status,403);
 assert.equal((await postReview(ctx(d,request("/api",{assignmentId:"a",decision:"verified",note:"ok"})))).status,400);
 assert.equal(d.writes.length,0);
});
test("NSE assignment review appends reviewer decision without mutating imported assignment",async()=>{
 const d=db(),res=await postReview(ctx(d,request("/api",{assignmentId:"a",decision:"verified",note:"Matched to official source row.",evidenceReference:"source.csv row 12"}))),body=await res.json();
 assert.equal(res.status,201);assert.equal(body.decision,"verified");assert.equal(body.activation,"not_activated");assert.equal(d.writes.length,1);
 assert.match(d.writes[0].sql,/INSERT INTO nse_company_industry_assignment_reviews/);
});
test("review queue is authenticated and returns assignments",async()=>{
 const d=db();const res=await getReviews(ctx(d,request("/api")));assert.equal(res.status,200);assert.equal((await res.json()).count,0);
});
