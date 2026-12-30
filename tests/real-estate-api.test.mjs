import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { onRequestGet, onRequestPost, onRequest } from "../functions/api/assets/real-estate.js";
import { buildAssetEncryptionOptions, getAssetEncryptionKey } from "../functions/lib/asset-key-provider.js";
import { encryptSensitiveField, decryptSensitiveField } from "../functions/lib/field-encryption.js";

const identity={identity:{email:"owner@example.test"}};
const key=randomBytes(32).toString("base64");
function env(db,secret=key){return {APP_ENV:"preview",ASSET_KEK_V1:secret,TRADING_DB:db};}
function request(body,origin="https://example.test"){
 return new Request("https://example.test/api/assets/real-estate",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},body:JSON.stringify(body)});
}
function fakeDb({property=null,properties=[],expenses=[],components=[],events=[],expenseRecord=null,supersededEvent=null,sourceExpense=null,batchError=null}={}) {
 const calls=[],queries=[];
 return {
  calls,queries,
  prepare(sql){return {
   sql,
   bind(...args){this.args=args;return this;},
   async all(){return {results:sql.includes("FROM real_estate_properties p")?properties:sql.includes("FROM real_estate_expenses")?expenses:sql.includes("FROM real_estate_asset_links l")?components:sql.includes("FROM real_estate_expense_events")?events:[]};},
   async first(){queries.push({sql,args:this.args});return sql.startsWith("SELECT expense_id,review_status FROM real_estate_expenses WHERE property_asset_id=? AND source_sheet=?")?sourceExpense:sql.startsWith("SELECT expense_event_id FROM real_estate_expense_events")?supersededEvent:(sql.includes("SELECT * FROM real_estate_expenses")||sql.startsWith("SELECT e.*"))?expenseRecord:sql.includes("FROM real_estate_properties")?property:sql.includes("FROM real_estate_components")?{component_asset_id:this.args?.[0]||"component-1"}:sql.includes("FROM real_estate_expenses")?(this.args?.[0]==="missing"?null:{expense_id:this.args?.[0]||"expense-1"}):null;},
   async run(){calls.push({sql,args:this.args});return {success:true};}
  };},
  async batch(statements){calls.push({batch:statements.map(s=>({sql:s.sql,args:s.args}))});if(batchError)throw batchError;return [];}
 };
}

test("real estate endpoints require authenticated owner identity",async()=>{
 const r=await onRequestGet({env:env(fakeDb())});
 assert.equal(r.status,401);
 const p=await onRequestPost({request:request({action:"create_property"}),env:env(fakeDb())});
 assert.equal(p.status,401);
});

test("real estate GET returns empty collections without invented valuations",async()=>{
 const r=await onRequestGet({env:env(fakeDb()),data:identity});
 const d=await r.json();
 assert.equal(r.status,200);
 assert.deepEqual(d.properties,[]);
 assert.deepEqual(d.expenses,[]);
});

test("real estate GET exposes the effective Ravi and Pragati ownership shares",async()=>{
 const db=fakeDb({properties:[{property_asset_id:"ozone-1",display_label:"Ozone Greens",acquisition_date:"2020-05-01",
  acquisition_cost:8000000,acquisition_currency:"INR",acquisition_cost_basis:"owner_recorded",review_status:"needs_review",
  expense_count:0,ravi_share_percent:50,pragati_share_percent:50}]});
 const r=await onRequestGet({env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,200);
 assert.deepEqual(d.properties[0].ownership,{raviSharePercent:50,pragatiSharePercent:50});
});

test("property creation validates input and writes an asset and property atomically",async()=>{
 const db=fakeDb();
 const r=await onRequestPost({request:request({action:"create_property",label:"Ozone Greens",address:"Perumbakkam, Chennai",acquisitionDate:"2020-05-01",acquisitionCost:8000000,raviSharePercent:50,pragatiSharePercent:50}),env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,201);
 assert.equal(d.status,"created");
 assert.equal(db.calls.length,1);
 assert.equal(db.calls[0].batch.length,5);
 assert.match(db.calls[0].batch[0].sql,/INSERT INTO household_assets/);
 assert.match(db.calls[0].batch[1].sql,/INSERT INTO real_estate_properties/);
 assert.match(db.calls[0].batch[2].sql,/INSERT INTO asset_ownership_allocations/);
 assert.match(db.calls[0].batch[2].sql,/'owner_1'/);
 assert.match(db.calls[0].batch[3].sql,/'owner_2'/);
 assert.equal(db.calls[0].batch[2].args[2],50);
 assert.equal(db.calls[0].batch[2].args[3],"2020-05-01");
 assert.equal(db.calls[0].batch[3].args[2],50);
 assert.equal(db.calls[0].batch[3].args[3],"2020-05-01");
 assert.equal(db.calls[0].batch[2].args[5].startsWith("owner_confirmed:"),true);
 assert.equal(db.calls[0].batch[3].args[5].startsWith("owner_confirmed:"),true);
 assert.ok(db.calls[0].batch[1].args[2].includes("ciphertext"));
});

test("property creation rejects missing or invalid ownership shares",async()=>{
 const db=fakeDb();
 for(const shares of [{},{raviSharePercent:60,pragatiSharePercent:50},{raviSharePercent:101,pragatiSharePercent:-1}]) {
  const r=await onRequestPost({request:request({action:"create_property",label:"Home",...shares}),env:env(db),data:identity});
  assert.equal(r.status,400);
 }
 assert.equal(db.calls.length,0);
});

test("real estate GET decrypts source provenance for historical expenses",async()=>{
 const expenseId="historical-1";
 const sourceEnvelope=JSON.stringify(await encryptSensitiveField("Electricity!G14",buildAssetEncryptionOptions(env(fakeDb()),{entityType:"real_estate_expense",entityId:expenseId,fieldName:"source_reference"})));
 const db=fakeDb({properties:[{property_asset_id:"property-1",display_label:"Ozone Greens",acquisition_currency:"INR",review_status:"needs_review"}],
  expenses:[{expense_id:expenseId,property_asset_id:"property-1",expense_category:"electricity",cost_nature:"operating",amount:950,currency:"INR",
   source_sheet:"Electricity",source_row_number:14,source_mapping_version:"ozone-workbook-v1",source_reference_envelope:sourceEnvelope,review_status:"needs_review"}]});
 const r=await onRequestGet({env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,200);
 assert.deepEqual(d.expenses[0].source,{sheet:"Electricity",rowNumber:14,mappingVersion:"ozone-workbook-v1",reference:"Electricity!G14"});
});

test("real estate GET returns decrypted append-only payment event history",async()=>{
 const eventId="event-1",expenseId="expense-1";
 const notesEnvelope=JSON.stringify(await encryptSensitiveField("Paid by bank transfer",
  buildAssetEncryptionOptions(env(fakeDb()),{entityType:"real_estate_expense_event",entityId:eventId,fieldName:"notes"})));
 const db=fakeDb({
  properties:[{property_asset_id:"property-1",display_label:"Ozone Greens",acquisition_currency:"INR",review_status:"needs_review",expense_count:1}],
  expenses:[{expense_id:expenseId,property_asset_id:"property-1",expense_category:"maintenance",amount:1200,currency:"INR",payment_status:"paid",payment_date:"2026-12-01",review_status:"needs_review"}],
  events:[{expense_event_id:eventId,expense_id:expenseId,event_type:"payment_status_changed",effective_date:"2026-12-01",
   payment_status:"paid",review_status:"accepted",notes_envelope:notesEnvelope,created_at:"2026-12-01T10:00:00.000Z"}]
 });
 const r=await onRequestGet({env:env(db),data:identity}),d=await r.json();
 assert.equal(r.status,200);
 assert.equal(d.expenses[0].events.length,1);
 assert.equal(d.expenses[0].events[0].paymentStatus,"paid");
 assert.equal(d.expenses[0].events[0].reviewStatus,"accepted");
 assert.equal(d.expenses[0].events[0].notes,"Paid by bank transfer");
});

test("real estate GET returns linked property components",async()=>{
 const db=fakeDb({properties:[{property_asset_id:"property-1",display_label:"Ozone Greens",acquisition_currency:"INR",
  review_status:"needs_review",ravi_share_percent:50,pragati_share_percent:50,expense_count:0}],
  components:[{property_asset_id:"property-1",component_asset_id:"component-1",display_label:"Refrigerator",
   component_category:"appliance",relationship_type:"part_of_property",acquisition_cost:42000,
   acquisition_currency:"INR",review_status:"needs_review"}]});
 const r=await onRequestGet({env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,200);
 assert.equal(d.properties[0].components[0].label,"Refrigerator");
 assert.equal(d.properties[0].components[0].category,"appliance");
 assert.equal(d.properties[0].components[0].relationshipType,"part_of_property");
});

test("property and component review status updates are audited",async()=>{
 const db=fakeDb({property:{property_asset_id:"property-1"}});
 const property=await onRequestPost({request:request({action:"set_review_status",entityType:"property",entityId:"property-1",reviewStatus:"accepted"}),env:env(db),data:identity});
 assert.equal(property.status,200);
 assert.match(db.calls[0].batch[0].sql,/UPDATE real_estate_properties/);
 assert.match(db.queries[0].sql,/lifecycle_status=\'active\'/);
 assert.match(db.calls[0].batch[1].sql,/real_estate_property_reviewed/);
 const component=await onRequestPost({request:request({action:"set_review_status",entityType:"component",entityId:"component-1",reviewStatus:"rejected"}),env:env(db),data:identity});
 assert.equal(component.status,200);
 assert.match(db.calls[1].batch[0].sql,/UPDATE real_estate_components/);
 assert.match(db.queries[1].sql,/lifecycle_status=\'active\'/);
 assert.match(db.calls[1].batch[1].sql,/real_estate_component_reviewed/);
});

test("expense review status is an append-only reviewed event",async()=>{
 const db=fakeDb();
 const r=await onRequestPost({request:request({action:"set_review_status",entityType:"expense",entityId:"expense-1",reviewStatus:"accepted"}),env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,200);
 assert.equal(d.status,"review_recorded");
 assert.match(db.queries[0].sql,/lifecycle_status=\'active\'/);
 assert.match(db.calls[0].batch[0].sql,/event_type,review_status/);
 assert.match(db.calls[0].batch[0].sql,/'reviewed'/);
 assert.equal(db.calls[0].batch[0].args[2],"accepted");
 assert.match(db.calls[0].batch[1].sql,/real_estate_expense_reviewed/);
});

test("review workflow rejects unsupported entity types, statuses and missing records",async()=>{
 const db=fakeDb();
 for(const body of [
  {action:"set_review_status",entityType:"unknown",entityId:"x",reviewStatus:"accepted"},
  {action:"set_review_status",entityType:"property",entityId:"property-1",reviewStatus:"approved"},
  {action:"set_review_status",entityType:"expense",entityId:"missing",reviewStatus:"accepted"}
 ]) {
  const r=await onRequestPost({request:request(body),env:env(db),data:identity});
  assert.ok([400,404].includes(r.status));
 }
});

test("component creation writes a separate linked asset and encrypted details",async()=>{
 const db=fakeDb({property:{property_asset_id:"property-1"}});
 const r=await onRequestPost({request:request({action:"create_component",propertyAssetId:"property-1",label:"Refrigerator",category:"appliance",details:"Kitchen appliance",acquisitionDate:"2022-04-10",acquisitionCost:42000}),env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,201);
 assert.equal(d.status,"created");
 const batch=db.calls[0].batch;
 assert.equal(batch.length,4);
 assert.match(batch[0].sql,/INSERT INTO household_assets/);
 assert.match(batch[1].sql,/INSERT INTO real_estate_components/);
 assert.ok(batch[1].args[3].includes("ciphertext"));
 assert.match(batch[2].sql,/INSERT INTO real_estate_asset_links/);
 assert.match(batch[2].sql,/'part_of_property'/);
 assert.match(batch[3].sql,/real_estate_component_created/);
});

test("component creation rejects invalid category and missing property",async()=>{
 const db=fakeDb();
 for(const body of [
  {action:"create_component",propertyAssetId:"property-1",label:"Fridge",category:"crypto"},
  {action:"create_component",propertyAssetId:"missing",label:"Fridge",category:"appliance"}
 ]) {
  const r=await onRequestPost({request:request(body),env:env(db),data:identity});
  assert.ok([400,404].includes(r.status));
 }
 assert.equal(db.calls.length,0);
});

test("property address and details are encrypted with field-bound context",async()=>{
 const id="property-test";
 const opts=buildAssetEncryptionOptions(env(fakeDb()),{entityType:"real_estate_property",entityId:id,fieldName:"address"});
 const e=await encryptSensitiveField("Private address",opts);
 assert.equal(await decryptSensitiveField(e,opts),"Private address");
 await assert.rejects(()=>decryptSensitiveField(e,{...opts,fieldName:"details"}));
});

test("expense creation validates property and persists encrypted notes and provenance fields",async()=>{
 const db=fakeDb({property:{property_asset_id:"property-1"}});
 const r=await onRequestPost({request:request({action:"create_expense",propertyAssetId:"property-1",category:"electricity",costNature:"one_time",periodStart:"2026-11-01",periodEnd:"2026-11-30",periodLabel:"Nov 2026",invoiceDate:"2026-12-02",amount:1750,paymentStatus:"paid",meterStart:1500,meterEnd:1630,consumption:130,unitRate:13.46,invoiceReference:"EB-123",notes:"Paid online"}),env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,201);
 assert.equal(d.status,"created");
 const batch=db.calls[0].batch;
 assert.match(batch[0].sql,/INSERT INTO real_estate_expenses/);
 assert.equal(batch[0].args[3],"one_time");
 assert.ok(batch[0].args[6].includes("ciphertext"));
 assert.ok(batch[0].args[17].includes("ciphertext"));
 assert.ok(batch[0].args[18].includes("ciphertext"));
 assert.match(batch[1].sql,/INSERT INTO real_estate_expense_events/);
});


test("expense creation requires an active property",async()=>{
 const inactiveDb=fakeDb();
 const r=await onRequestPost({request:request({action:"create_expense",propertyAssetId:"property-1",category:"maintenance",amount:100}),env:env(inactiveDb),data:identity});
 assert.equal(r.status,404);
 assert.match(inactiveDb.queries[0].sql,/lifecycle_status='active'/);
 assert.equal(inactiveDb.calls.length,0);
});

test("historical expense backfill stores encrypted provenance and is idempotent by source row",async()=>{
 const db=fakeDb({property:{property_asset_id:"property-1"}});
 const body={action:"create_expense",propertyAssetId:"property-1",category:"maintenance",costNature:"operating",
  periodLabel:"Feb 2021",amount:2500,paymentStatus:"paid",notes:"Paid by bank",
  sourceSheet:"Maintainance",sourceRowNumber:8,sourceMappingVersion:"ozone-workbook-v1",sourceReference:"Maintainance!D8"};
 const r=await onRequestPost({request:request(body),env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,201);
 assert.equal(d.sourceLinked,true);
 const insert=db.calls[0].batch[0];
 assert.match(insert.sql,/source_sheet/);
 assert.equal(insert.args[19],"Maintainance");
 assert.equal(insert.args[20],8);
 assert.equal(insert.args[21],"ozone-workbook-v1");
 assert.ok(insert.args[22].includes("ciphertext"));
 const duplicateDb=fakeDb({property:{property_asset_id:"property-1"},sourceExpense:{expense_id:"existing-expense"}});
 const duplicate=await onRequestPost({request:request(body),env:env(duplicateDb),data:identity});
 const duplicateData=await duplicate.json();
 assert.equal(duplicate.status,200);
 assert.equal(duplicateData.status,"already_imported");
 assert.equal(duplicateData.expenseId,"existing-expense");
 assert.equal(duplicateDb.calls.length,0);
});

test("historical expense backfill rejects incomplete or mismatched source provenance",async()=>{
 const db=fakeDb({property:{property_asset_id:"property-1"}});
 for(const body of [
  {action:"create_expense",propertyAssetId:"property-1",category:"maintenance",amount:10,sourceSheet:"Maintainance"},
  {action:"create_expense",propertyAssetId:"property-1",category:"electricity",amount:10,sourceSheet:"Maintainance",sourceRowNumber:5,sourceMappingVersion:"v1",sourceReference:"Maintainance!D5"}
 ]) {
  const r=await onRequestPost({request:request(body),env:env(db),data:identity});
  assert.equal(r.status,400);
 }
 assert.equal(db.calls.length,0);
});

test("expense correction creates a superseding encrypted record and append-only events",async()=>{
 const originalId="expense-original";
 const encryptionEnv=env(fakeDb());
 const periodEnvelope=JSON.stringify(await encryptSensitiveField("Nov 2026",buildAssetEncryptionOptions(encryptionEnv,{entityType:"real_estate_expense",entityId:originalId,fieldName:"period_label"})));
 const referenceEnvelope=JSON.stringify(await encryptSensitiveField("EB-OLD",buildAssetEncryptionOptions(encryptionEnv,{entityType:"real_estate_expense",entityId:originalId,fieldName:"invoice_reference"})));
 const notesEnvelope=JSON.stringify(await encryptSensitiveField("Original note",buildAssetEncryptionOptions(encryptionEnv,{entityType:"real_estate_expense",entityId:originalId,fieldName:"notes"})));
 const sourceReferenceEnvelope=JSON.stringify(await encryptSensitiveField("Electricity!G14",buildAssetEncryptionOptions(encryptionEnv,{entityType:"real_estate_expense",entityId:originalId,fieldName:"source_reference"})));
 const db=fakeDb({expenseRecord:{expense_id:originalId,property_asset_id:"property-1",source_sheet:"Electricity",source_row_number:14,source_mapping_version:"ozone-workbook-v1",source_reference_envelope:sourceReferenceEnvelope,expense_category:"electricity",cost_nature:"capital_improvement",
  period_start:"2026-11-01",period_end:"2026-11-30",period_label_envelope:periodEnvelope,invoice_date:"2026-12-02",
  due_date:null,amount:1750,currency:"INR",payment_status:"paid",payment_date:"2026-12-05",meter_start:1500,meter_end:1630,
  consumption:130,unit_rate:13.46,invoice_reference_envelope:referenceEnvelope,notes_envelope:notesEnvelope}});
 const r=await onRequestPost({request:request({action:"correct_expense",expenseId:originalId,amount:1850,invoiceReference:"EB-CORRECTED"}),env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,201);
 assert.equal(d.status,"corrected");
 assert.equal(d.supersedesExpenseId,originalId);
 const batch=db.calls[0].batch;
 assert.equal(batch.length,4);
 assert.match(batch[0].sql,/INSERT INTO real_estate_expenses/);
 assert.match(batch[0].sql,/supersedes_expense_id/);
 assert.equal(batch[0].args[3],"capital_improvement");
 assert.equal(batch[0].args[9],1850);
 assert.equal(batch[0].args[19],"Electricity");
 assert.equal(batch[0].args[20],14);
 assert.equal(batch[0].args[21],"ozone-workbook-v1");
 assert.ok(batch[0].args[22].includes("ciphertext"));
 assert.equal(batch[0].args[23],originalId);
 assert.ok(batch[0].args[6].includes("ciphertext"));
 assert.ok(batch[0].args[17].includes("ciphertext"));
 assert.ok(batch[0].args[18].includes("ciphertext"));
 const copiedSource=await decryptSensitiveField(JSON.parse(batch[0].args[22]),buildAssetEncryptionOptions(env(db),{entityType:"real_estate_expense",entityId:batch[0].args[0],fieldName:"source_reference"}));
 assert.equal(copiedSource,"Electricity!G14");
 assert.match(batch[1].sql,/'superseded'/);
 assert.equal(batch[1].args[1],originalId);
 assert.match(batch[2].sql,/'corrected'/);
 assert.match(batch[3].sql,/real_estate_expense_corrected/);
});

test("real estate GET exposes supersession links without deleting historical expenses",async()=>{
 const db=fakeDb({properties:[{property_asset_id:"property-1",display_label:"Ozone Greens",acquisition_currency:"INR",review_status:"needs_review",expense_count:2}],
  expenses:[
   {expense_id:"old-expense",property_asset_id:"property-1",expense_category:"maintenance",amount:1000,currency:"INR",review_status:"needs_review",superseded_by_expense_id:"new-expense"},
   {expense_id:"new-expense",property_asset_id:"property-1",expense_category:"maintenance",amount:1200,currency:"INR",review_status:"needs_review",supersedes_expense_id:"old-expense"}
  ],
  events:[{expense_event_id:"superseded-event",expense_id:"old-expense",event_type:"superseded",superseding_expense_id:"new-expense",created_at:"2026-12-28T10:00:00.000Z"}]});
 const r=await onRequestGet({env:env(db),data:identity}),d=await r.json();
 assert.equal(r.status,200);
 assert.equal(d.expenses.length,2);
 assert.equal(d.expenses.find(e=>e.id==="old-expense").isSuperseded,true);
 assert.equal(d.expenses.find(e=>e.id==="old-expense").supersededByExpenseId,"new-expense");
 assert.equal(d.expenses.find(e=>e.id==="new-expense").supersedesExpenseId,"old-expense");
 assert.equal(d.expenses.find(e=>e.id==="old-expense").events[0].supersedingExpenseId,"new-expense");
});

test("expense correction rejects invalid values, missing records and already superseded records",async()=>{
 const base={expense_id:"expense-1",property_asset_id:"property-1",expense_category:"maintenance",amount:1000,currency:"INR",payment_status:"paid"};
 const invalidDb=fakeDb({expenseRecord:base});
 const invalid=await onRequestPost({request:request({action:"correct_expense",expenseId:"expense-1",amount:-1}),env:env(invalidDb),data:identity});
 assert.equal(invalid.status,400);
 const missingDb=fakeDb();
 const missing=await onRequestPost({request:request({action:"correct_expense",expenseId:"missing"}),env:env(missingDb),data:identity});
 assert.equal(missing.status,404);
 const supersededDb=fakeDb({expenseRecord:base});
 supersededDb.prepare=(sql=>{const original=fakeDb({expenseRecord:base}).prepare(sql);return {...original,async first(){return sql.startsWith("SELECT expense_event_id FROM real_estate_expense_events")?{expense_event_id:"already"}:original.first();}};});
 const superseded=await onRequestPost({request:request({action:"correct_expense",expenseId:"expense-1"}),env:env(supersededDb),data:identity});
 assert.equal(superseded.status,409);
});

test("concurrent expense correction race returns conflict after the unique supersession guard wins",async()=>{
 const db=fakeDb({expenseRecord:{expense_id:"expense-1",property_asset_id:"property-1",expense_category:"maintenance",amount:1000,currency:"INR",payment_status:"paid"},
  batchError:new Error("UNIQUE constraint failed: real_estate_expense_events.expense_id")});
 const originalPrepare=db.prepare.bind(db);
 let supersessionChecks=0;
 db.prepare=(sql)=>{
  const statement=originalPrepare(sql);
  if(sql.startsWith("SELECT expense_event_id FROM real_estate_expense_events")) {
   const originalFirst=statement.first.bind(statement);
   statement.first=async()=>{
    supersessionChecks++;
    return supersessionChecks===1?null:{expense_event_id:"race-winner"};
   };
  }
  return statement;
 };
 const r=await onRequestPost({request:request({action:"correct_expense",expenseId:"expense-1",amount:1100}),env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,409);
 assert.equal(d.error,"expense_already_superseded");
 assert.equal(db.calls.length,1);
});

test("expense creation rejects invalid date range, decreasing meter and unapproved categories",async()=>{
 const db=fakeDb({property:{property_asset_id:"property-1"}});
 for(const body of [
  {action:"create_expense",propertyAssetId:"property-1",category:"electricity",periodStart:"2026-12-01",periodEnd:"2026-11-01",amount:10},
  {action:"create_expense",propertyAssetId:"property-1",category:"electricity",invoiceDate:"2026-02-31",amount:10},
  {action:"create_expense",propertyAssetId:"property-1",category:"electricity",amount:10,meterStart:200,meterEnd:100},
  {action:"create_expense",propertyAssetId:"property-1",category:"crypto",amount:10}
 ]) {
  const r=await onRequestPost({request:request(body),env:env(db),data:identity});
  assert.equal(r.status,400);
 }
});

test("payment status changes append an event and audit record without updating the expense",async()=>{
 const db=fakeDb();
 const r=await onRequestPost({request:request({action:"change_payment_status",expenseId:"expense-1",paymentStatus:"paid",effectiveDate:"2026-12-28",notes:"Paid through bank"}),env:env(db),data:identity});
 const d=await r.json();
 assert.equal(r.status,200);
 assert.equal(d.status,"updated");
 assert.equal(db.calls.length,1);
 assert.equal(db.calls[0].batch.length,2);
 assert.match(db.calls[0].batch[0].sql,/INSERT INTO real_estate_expense_events/);
 assert.match(db.calls[0].batch[0].args[4],/ciphertext/);
 assert.match(db.calls[0].batch[1].sql,/INSERT INTO asset_audit_events/);
 assert.doesNotMatch(db.calls[0].batch[0].sql,/UPDATE real_estate_expenses/);
});

test("payment status change rejects invalid status, date and missing expense",async()=>{
 const db=fakeDb();
 for(const body of [
  {action:"change_payment_status",expenseId:"expense-1",paymentStatus:"unknown",effectiveDate:"2026-12-28"},
  {action:"change_payment_status",expenseId:"expense-1",paymentStatus:"paid",effectiveDate:"2026-02-31"},
  {action:"change_payment_status",expenseId:"missing",paymentStatus:"paid",effectiveDate:"2026-12-28"}
 ]) {
  const r=await onRequestPost({request:request(body),env:env(db),data:identity});
  assert.ok([400,404].includes(r.status));
 }
});

test("Ozone Greens backfill validates the complete reconciled source set before writing",async()=>{
 const db=fakeDb({property:{property_asset_id:"property-1"}});
 const maintenance=Array.from({length:29},(_,i)=>({action:"create_expense",sourceSheet:"Maintainance",sourceRowNumber:i+5,
  category:"maintenance",costNature:i===26?"one_time":"operating",amount:388760/29,sourceReference:`Maintainance!D${i+5}`}));
 const electricity=Array.from({length:37},(_,i)=>({action:"create_expense",sourceSheet:"Electricity",sourceRowNumber:i+4,
  category:"electricity",costNature:"operating",amount:229841/37,sourceReference:`Electricity!G${i+4}`}));
 const records=[...maintenance,...electricity];
 const response=await onRequestPost({request:request({action:"backfill_historical_expenses",propertyAssetId:"property-1",version:"ozone-workbook-v1",records}),env:env(db),data:identity});
 const result=await response.json();
 assert.equal(response.status,200);
 assert.equal(result.processed,66);
 assert.equal(result.created,66);
 assert.equal(result.maintenanceTotal,388760);
 assert.equal(result.electricityTotal,229841);
 assert.equal(db.calls.length,66);
 assert.ok(db.calls.every(call=>call.batch?.length===3));
});

test("Ozone Greens backfill rejects incomplete or altered reconciliations without writing",async()=>{
 const db=fakeDb({property:{property_asset_id:"property-1"}});
 const records=Array.from({length:66},(_,i)=>({sourceSheet:i<29?"Maintainance":"Electricity",
  sourceRowNumber:i<29?i+5:i-29+4,category:i<29?"maintenance":"electricity",
  costNature:i===26?"one_time":"operating",amount:i<29?388760/29:229841/37,
  sourceReference:`source-${i}`}));
 const cases=[
  {version:"wrong",records},
  {version:"ozone-workbook-v1",records:records.slice(1)},
  {version:"ozone-workbook-v1",records:records.map((r,i)=>i===0?{...r,amount:r.amount+1}:r)},
  {version:"ozone-workbook-v1",records:records.map((r,i)=>i===0?{...r,sourceRowNumber:6}:r)},
  {version:"ozone-workbook-v1",records:records.map((r,i)=>i===0?{...r,sourceReference:" "}:r)},
  {version:"ozone-workbook-v1",records:records.map((r,i)=>i===0?{...r,invoiceDate:"2026-02-31"}:r)}
 ];
 for(const item of cases) {
  const r=await onRequestPost({request:request({action:"backfill_historical_expenses",propertyAssetId:"property-1",...item}),env:env(db),data:identity});
  assert.equal(r.status,400);
 }
 assert.equal(db.calls.length,0);
});

test("Ozone Greens backfill preserves each workbook payment status and date",async()=>{
 const db=fakeDb({property:{property_asset_id:"property-1"}});
 const maintenance=Array.from({length:29},(_,i)=>({sourceSheet:"Maintainance",sourceRowNumber:i+5,
  category:"maintenance",costNature:i===26?"one_time":"operating",amount:388760/29,sourceReference:`Maintainance!D${i+5}`,
  paymentStatus:i===0?"unknown":"paid",paymentDate:null}));
 const electricity=Array.from({length:37},(_,i)=>({sourceSheet:"Electricity",sourceRowNumber:i+4,
  category:"electricity",costNature:"operating",amount:229841/37,sourceReference:`Electricity!G${i+4}`,
  paymentStatus:i===0?"unpaid":"paid",paymentDate:i===0?"2026-02-05":null}));
 const response=await onRequestPost({request:request({action:"backfill_historical_expenses",propertyAssetId:"property-1",version:"ozone-workbook-v1",records:[...maintenance,...electricity]}),env:env(db),data:identity});
 assert.equal(response.status,200);
 assert.equal(db.calls[0].batch[0].args[11],"unknown");
 assert.equal(db.calls[29].batch[0].args[11],"unpaid");
 assert.equal(db.calls[29].batch[0].args[12],"2026-02-05");
});

test("real estate POST rejects cross-origin requests",async()=>{
 const r=await onRequestPost({request:request({action:"create_property",label:"Home"},"https://evil.example"),env:env(fakeDb()),data:identity});
 assert.equal(r.status,403);
});

test("real estate endpoint allows only GET and POST",async()=>{
 const r=await onRequest({request:new Request("https://example.test/api/assets/real-estate",{method:"DELETE"}),env:env(fakeDb()),data:identity});
 assert.equal(r.status,405);
 assert.equal(r.headers.get("allow"),"GET, POST");
});

test("real estate encryption fails closed for invalid environment or key",()=>{
 assert.throws(()=>getAssetEncryptionKey({APP_ENV:"preview",ASSET_KEK_V1:""}));
 assert.throws(()=>getAssetEncryptionKey({APP_ENV:"local",ASSET_KEK_V1:key}));
});


test("real estate UI exposes property, expense and encrypted evidence workflows",async()=>{
 const source=await (await import("node:fs/promises")).readFile(new URL("../dashboard/real-estate.html",import.meta.url),"utf8");
 assert.match(source,/id="property-form"/);
 assert.match(source,/id="expense-form"/);
  assert.ok(source.includes('<option value="property_tax">Property tax</option>'));
  assert.ok(source.includes('<option value="water">Water tax / water charges</option>'));
 assert.match(source,/id="evidence-upload"/);
 assert.match(source,/name="raviSharePercent"/);
 assert.match(source,/name="pragatiSharePercent"/);
 assert.match(source,/name="sourceSheet"/);
 assert.match(source,/name="sourceRowNumber"/);
 assert.match(source,/name="sourceReference"/);
 assert.match(source,/sourceMappingVersion:"ozone-workbook-v1"/);
 const detail=await (await import("node:fs/promises")).readFile(new URL("../dashboard/real-estate-property.html",import.meta.url),"utf8");
 assert.match(source,/real-estate-property\.html\?assetId=/);
 assert.match(detail,/id="historical-backfill"/);
 assert.match(detail,/backfill-preflight/);
 assert.match(detail,/backfill-submit/);
 assert.match(detail,/ozone-workbook-v1/);
 assert.match(detail,/backfill_historical_expenses/);
 assert.match(detail,/id="component-form"/);
 assert.match(detail,/create_component/);
 assert.match(detail,/part-of-property/);
 assert.match(detail,/id="document-upload"/);
 assert.match(detail,/data-unlink/);
 assert.match(detail,/api\/assets\/evidence\/links/);
 assert.match(detail,/Payment event history/);
 assert.match(detail,/v\.notes/);
 assert.match(detail,/set_review_status/);
 assert.match(detail,/data-review-type="property"/);
 assert.match(detail,/data-review-type="component"/);
 assert.match(detail,/data-review-type="expense"/);
 assert.match(source,/e\.paymentStatus==="paid"\?"selected":""/);
 assert.match(source,/e\.paymentStatus==="unknown"\?"selected":""/);
 assert.match(source,/e\.paymentDate\|\|""/);
 assert.match(source,/api\/assets\/evidence/);
 assert.match(source,/The original document will be retained/);
 assert.match(source,/correct_expense/);
 assert.match(source,/data-correct-expense/);
 assert.match(source,/original remains in history/);
 assert.match(source,/needs review/);
});
