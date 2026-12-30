import { encryptSensitiveField, decryptSensitiveField } from "../../lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../../lib/asset-key-provider.js";

const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(code,status)=>json({error:code},status);
const id=()=>crypto.randomUUID();
const categories=new Set(["maintenance","electricity","water","property_tax","insurance","repair","other"]);
const statuses=new Set(["unknown","unpaid","partially_paid","paid","disputed"]);
const currencies=new Set(["INR","AED"]);

function envelopeOptions(env,entityType,entityId,fieldName) {
  return buildAssetEncryptionOptions(env,{entityType,entityId,fieldName});
}
async function encryptText(env,entityType,entityId,fieldName,value) {
  if(value==null||value==="") return null;
  return JSON.stringify(await encryptSensitiveField(value,envelopeOptions(env,entityType,entityId,fieldName)));
}
async function decryptText(env,entityType,entityId,fieldName,value) {
  if(!value) return null;
  return decryptSensitiveField(JSON.parse(value),envelopeOptions(env,entityType,entityId,fieldName));
}
function validDate(value,nullable=true) {
  if(value==null||value==="") return nullable;
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed=new Date(value+"T00:00:00Z");
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
}
function validAmount(value) { return typeof value==="number"&&Number.isFinite(value)&&value>=0; }
async function audit(db,action,entityType,entityId,metadata={}) {
  await db.prepare(`INSERT INTO asset_audit_events
    (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
    VALUES (?,'owner',?,? ,?,'success',?,?)`)
    .bind(id(),action,entityType,entityId,new Date().toISOString(),JSON.stringify(metadata)).run();
}

export async function onRequestGet({env,data}) {
  if(!data?.identity?.email) return fail("authentication_required",401);
  if(!env.TRADING_DB) return fail("database_unavailable",503);
  try {
    const rows=await env.TRADING_DB.prepare(`SELECT p.property_asset_id,p.display_label,p.address_envelope,p.details_envelope,
      p.acquisition_date,p.acquisition_cost,p.acquisition_currency,p.acquisition_cost_basis,p.review_status,
      a.lifecycle_status,
      (SELECT COUNT(*) FROM real_estate_expenses e WHERE e.property_asset_id=p.property_asset_id AND NOT EXISTS
        (SELECT 1 FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id AND ev.event_type='superseded')) AS expense_count,
      (SELECT COUNT(*) FROM real_estate_expenses e WHERE e.property_asset_id=p.property_asset_id) AS expense_history_count,
      (SELECT o.share_percent FROM asset_ownership_allocations o WHERE o.asset_id=p.property_asset_id
        AND o.owner_code='owner_1' AND (o.effective_from IS NULL OR o.effective_from<=date('now'))
        AND (o.effective_to IS NULL OR o.effective_to>=date('now'))
        ORDER BY o.effective_from DESC LIMIT 1) AS ravi_share_percent,
      (SELECT o.share_percent FROM asset_ownership_allocations o WHERE o.asset_id=p.property_asset_id
        AND o.owner_code='owner_2' AND (o.effective_from IS NULL OR o.effective_from<=date('now'))
        AND (o.effective_to IS NULL OR o.effective_to>=date('now'))
        ORDER BY o.effective_from DESC LIMIT 1) AS pragati_share_percent
      FROM real_estate_properties p JOIN household_assets a ON a.asset_id=p.property_asset_id
      WHERE a.lifecycle_status='active' ORDER BY p.created_at DESC`).all();
    const properties=[];
    for(const row of rows.results||[]) {
      properties.push({
        assetId:row.property_asset_id,label:row.display_label,
        address:await decryptText(env,"real_estate_property",row.property_asset_id,"address",row.address_envelope),
        details:await decryptText(env,"real_estate_property",row.property_asset_id,"details",row.details_envelope),
        acquisitionDate:row.acquisition_date,acquisitionCost:row.acquisition_cost==null?null:Number(row.acquisition_cost),
        acquisitionCurrency:row.acquisition_currency,acquisitionCostBasis:row.acquisition_cost_basis,
        ownership:{raviSharePercent:row.ravi_share_percent==null?null:Number(row.ravi_share_percent),
          pragatiSharePercent:row.pragati_share_percent==null?null:Number(row.pragati_share_percent)},
        reviewStatus:row.review_status,expenseCount:Number(row.expense_count||0),expenseHistoryCount:Number(row.expense_history_count||0)
      });
    }
    const componentRows=await env.TRADING_DB.prepare(`SELECT l.property_asset_id,l.component_category,l.relationship_type,
      c.component_asset_id,c.display_label,c.details_envelope,c.acquisition_date,c.acquisition_cost,c.acquisition_currency,c.review_status
      FROM real_estate_asset_links l JOIN real_estate_components c ON c.component_asset_id=l.component_asset_id
      JOIN household_assets a ON a.asset_id=c.component_asset_id
      WHERE a.lifecycle_status='active' ORDER BY c.created_at DESC`).all();
    const componentsByProperty=new Map();
    for(const row of componentRows.results||[]) {
      const component={
        assetId:row.component_asset_id,label:row.display_label,category:row.component_category,
        relationshipType:row.relationship_type,
        details:await decryptText(env,"real_estate_component",row.component_asset_id,"details",row.details_envelope),
        acquisitionDate:row.acquisition_date,
        acquisitionCost:row.acquisition_cost==null?null:Number(row.acquisition_cost),
        acquisitionCurrency:row.acquisition_currency,reviewStatus:row.review_status
      };
      const list=componentsByProperty.get(row.property_asset_id)||[];
      list.push(component);componentsByProperty.set(row.property_asset_id,list);
    }
    for(const property of properties) property.components=componentsByProperty.get(property.assetId)||[];
    const expenseRows=await env.TRADING_DB.prepare(`SELECT e.expense_id,e.property_asset_id,e.expense_category,e.cost_nature,e.period_start,e.period_end,
      e.period_label_envelope,e.invoice_date,e.due_date,e.amount,e.currency,
      COALESCE((SELECT ev.payment_status FROM real_estate_expense_events ev
        WHERE ev.expense_id=e.expense_id AND ev.payment_status IS NOT NULL
        ORDER BY ev.created_at DESC,ev.expense_event_id DESC LIMIT 1),e.payment_status) AS payment_status,
      COALESCE((SELECT ev.effective_date FROM real_estate_expense_events ev
        WHERE ev.expense_id=e.expense_id AND ev.payment_status IS NOT NULL
        ORDER BY ev.created_at DESC,ev.expense_event_id DESC LIMIT 1),e.payment_date) AS payment_date,
      e.meter_start,e.meter_end,e.consumption,e.unit_rate,e.invoice_reference_envelope,e.notes_envelope,
      e.source_sheet,e.source_row_number,e.source_mapping_version,e.source_reference_envelope,e.supersedes_expense_id,
      (SELECT ev.superseding_expense_id FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id AND ev.event_type='superseded' ORDER BY ev.created_at DESC,ev.expense_event_id DESC LIMIT 1) AS superseded_by_expense_id,
      COALESCE((SELECT ev.review_status FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id
        AND ev.review_status IS NOT NULL ORDER BY ev.created_at DESC,ev.expense_event_id DESC LIMIT 1),e.review_status) AS review_status,e.created_at
      FROM real_estate_expenses e ORDER BY COALESCE(e.period_end,e.invoice_date,e.created_at) DESC,e.created_at DESC LIMIT 500`).all();
    const expenses=[];
    for(const row of expenseRows.results||[]) {
      expenses.push({
        id:row.expense_id,propertyAssetId:row.property_asset_id,category:row.expense_category,costNature:row.cost_nature||"operating",
        periodStart:row.period_start,periodEnd:row.period_end,
        periodLabel:await decryptText(env,"real_estate_expense",row.expense_id,"period_label",row.period_label_envelope),
        invoiceDate:row.invoice_date,dueDate:row.due_date,amount:Number(row.amount),currency:row.currency,
        paymentStatus:row.payment_status,paymentDate:row.payment_date,
        meterStart:row.meter_start==null?null:Number(row.meter_start),meterEnd:row.meter_end==null?null:Number(row.meter_end),
        consumption:row.consumption==null?null:Number(row.consumption),unitRate:row.unit_rate==null?null:Number(row.unit_rate),
        invoiceReference:await decryptText(env,"real_estate_expense",row.expense_id,"invoice_reference",row.invoice_reference_envelope),
        notes:await decryptText(env,"real_estate_expense",row.expense_id,"notes",row.notes_envelope),
        source:row.source_sheet?{sheet:row.source_sheet,rowNumber:Number(row.source_row_number),mappingVersion:row.source_mapping_version,
          reference:await decryptText(env,"real_estate_expense",row.expense_id,"source_reference",row.source_reference_envelope)}:null,
        reviewStatus:row.review_status,createdAt:row.created_at,
        supersedesExpenseId:row.supersedes_expense_id||null,supersededByExpenseId:row.superseded_by_expense_id||null,
        isSuperseded:Boolean(row.superseded_by_expense_id)
      });
    }
    const eventRows=await env.TRADING_DB.prepare(`SELECT expense_event_id,expense_id,event_type,effective_date,payment_status,review_status,superseding_expense_id,notes_envelope,created_at
      FROM real_estate_expense_events ORDER BY created_at DESC,expense_event_id DESC`).all();
    const eventsByExpense=new Map();
    for(const row of eventRows.results||[]) {
      const event={
        id:row.expense_event_id,type:row.event_type,effectiveDate:row.effective_date,
        paymentStatus:row.payment_status,reviewStatus:row.review_status,supersedingExpenseId:row.superseding_expense_id||null,
        notes:await decryptText(env,"real_estate_expense_event",row.expense_event_id,"notes",row.notes_envelope),
        createdAt:row.created_at
      };
      const list=eventsByExpense.get(row.expense_id)||[];
      list.push(event);eventsByExpense.set(row.expense_id,list);
    }
    for(const expense of expenses) expense.events=eventsByExpense.get(expense.id)||[];
    return json({status:"ready",properties,expenses});
  } catch { return fail("real_estate_data_unavailable",503); }
}

export async function onRequestPost({request,env,data}) {
  if(!data?.identity?.email) return fail("authentication_required",401);
  if(!env.TRADING_DB) return fail("database_unavailable",503);
  if(request.headers.get("Origin")!==new URL(request.url).origin) return fail("same_origin_required",403);
  let body;try{body=await request.json();}catch{return fail("invalid_json",400);}
  if(!body||typeof body!=="object"||Array.isArray(body)) return fail("invalid_request",400);
  const db=env.TRADING_DB;
  if(body.action==="create_property") {
    const {label,address,details,acquisitionDate,acquisitionCost,acquisitionCurrency="INR",raviSharePercent,pragatiSharePercent}=body;
    if(typeof label!=="string"||!label.trim()||label.trim().length>120) return fail("invalid_property_label",400);
    if(address!=null&&(typeof address!=="string"||address.length>1200)) return fail("invalid_address",400);
    if(details!=null&&(typeof details!=="string"||details.length>4000)) return fail("invalid_details",400);
    if(!validDate(acquisitionDate)) return fail("invalid_acquisition_date",400);
    if(acquisitionCost!=null&&!validAmount(acquisitionCost)) return fail("invalid_acquisition_cost",400);
    if(!currencies.has(acquisitionCurrency)) return fail("invalid_currency",400);
    if(!validAmount(raviSharePercent)||raviSharePercent>100||!validAmount(pragatiSharePercent)||pragatiSharePercent>100||
      Math.abs(raviSharePercent+pragatiSharePercent-100)>0.000001) return fail("invalid_ownership_allocation",400);
    const assetId=id(),now=new Date().toISOString();
    try {
      const [addressEnvelope,detailsEnvelope]=await Promise.all([
        encryptText(env,"real_estate_property",assetId,"address",address),
        encryptText(env,"real_estate_property",assetId,"details",details)
      ]);
      await db.batch([
        db.prepare("INSERT INTO household_assets(asset_id,module,asset_class,source_type,source_reference) VALUES (?,'real_estate','residential_property','manual',NULL)").bind(assetId),
        db.prepare(`INSERT INTO real_estate_properties
          (property_asset_id,display_label,address_envelope,details_envelope,acquisition_date,acquisition_cost,acquisition_currency,acquisition_cost_basis,review_status,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,'owner_recorded','needs_review',?,?)`)
          .bind(assetId,label.trim(),addressEnvelope,detailsEnvelope,acquisitionDate||null,acquisitionCost??null,acquisitionCurrency,now,now),
        db.prepare(`INSERT INTO asset_ownership_allocations
          (allocation_id,asset_id,owner_code,share_percent,effective_from,effective_to,source_reference)
          VALUES (?,?,'owner_1',?,?,?,?)`).bind(id(),assetId,raviSharePercent,acquisitionDate||null,null,"owner_confirmed:"+now.slice(0,10)),
        db.prepare(`INSERT INTO asset_ownership_allocations
          (allocation_id,asset_id,owner_code,share_percent,effective_from,effective_to,source_reference)
          VALUES (?,?,'owner_2',?,?,?,?)`).bind(id(),assetId,pragatiSharePercent,acquisitionDate||null,null,"owner_confirmed:"+now.slice(0,10)),
        db.prepare(`INSERT INTO asset_audit_events
          (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
          VALUES (?,'owner','real_estate_property_created','household_asset',?,'success',?,'{}')`).bind(id(),assetId,now)
      ]);
      return json({status:"created",assetId,reviewStatus:"needs_review"},201);
    } catch { return fail("real_estate_property_create_failed",503); }
  }
  if(body.action==="create_component") {
    const {propertyAssetId,label,category,details,acquisitionDate,acquisitionCost,acquisitionCurrency="INR"}=body;
    const componentCategories=new Set(["electrical_fittings","furniture","appliance","other"]);
    if(typeof propertyAssetId!=="string"||!propertyAssetId||propertyAssetId.length>80) return fail("invalid_property_id",400);
    if(typeof label!=="string"||!label.trim()||label.trim().length>120) return fail("invalid_component_label",400);
    if(!componentCategories.has(category)) return fail("invalid_component_category",400);
    if(details!=null&&(typeof details!=="string"||details.length>2000)) return fail("invalid_component_details",400);
    if(!validDate(acquisitionDate)) return fail("invalid_component_acquisition_date",400);
    if(acquisitionCost!=null&&!validAmount(acquisitionCost)) return fail("invalid_component_acquisition_cost",400);
    if(!currencies.has(acquisitionCurrency)) return fail("invalid_currency",400);
    const componentAssetId=id(),now=new Date().toISOString();
    try {
      const property=await db.prepare(`SELECT p.property_asset_id FROM real_estate_properties p
        JOIN household_assets a ON a.asset_id=p.property_asset_id
        WHERE p.property_asset_id=? AND a.lifecycle_status='active'`).bind(propertyAssetId).first();
      if(!property) return fail("property_not_found",404);
      const detailsEnvelope=await encryptText(env,"real_estate_component",componentAssetId,"details",details);
      await db.batch([
        db.prepare("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES (?,'other',?,'manual')").bind(componentAssetId,category),
        db.prepare(`INSERT INTO real_estate_components
          (component_asset_id,display_label,component_category,details_envelope,acquisition_date,acquisition_cost,acquisition_currency,review_status)
          VALUES (?,?,?,?,?,?,?,'needs_review')`)
          .bind(componentAssetId,label.trim(),category,detailsEnvelope,acquisitionDate||null,acquisitionCost??null,acquisitionCurrency),
        db.prepare(`INSERT INTO real_estate_asset_links
          (property_asset_id,component_asset_id,component_category,relationship_type)
          VALUES (?,?,?,'part_of_property')`).bind(propertyAssetId,componentAssetId,category),
        db.prepare(`INSERT INTO asset_audit_events
          (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
          VALUES (?,'owner','real_estate_component_created','household_asset',?,'success',?,?)`)
          .bind(id(),componentAssetId,now,JSON.stringify({propertyAssetId,category}))
      ]);
      return json({status:"created",componentAssetId,reviewStatus:"needs_review"},201);
    } catch { return fail("real_estate_component_create_failed",503); }
  }
  if(body.action==="accept_corrected_electricity_dates") {
    try {
      const rows=await db.prepare(`SELECT e.expense_id
        FROM real_estate_expenses e
        WHERE e.source_sheet='Electricity' AND e.source_mapping_version='ozone-workbook-v1'
          AND e.supersedes_expense_id IS NOT NULL
          AND EXISTS (SELECT 1 FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id AND ev.event_type='corrected')
          AND NOT EXISTS (SELECT 1 FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id AND ev.event_type='superseded')
        ORDER BY e.source_row_number`).all();
      const targets=rows.results||[];
      if(targets.length!==28) return fail("corrected_electricity_review_count_mismatch",409);
      const now=new Date().toISOString();
      const statements=[];
      for(const row of targets) {
        const eventId=id();
        statements.push(
          db.prepare("INSERT INTO real_estate_expense_events(expense_event_id,expense_id,event_type,review_status,created_at) VALUES (?,?,'reviewed','accepted',?)").bind(eventId,row.expense_id,now),
          db.prepare("INSERT INTO asset_audit_events(audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json) VALUES (?,'owner','real_estate_expense_reviewed','real_estate_expense',?,'success',?,?)").bind(id(),row.expense_id,now,JSON.stringify({reviewStatus:"accepted",batch:"ozone-electricity-date-corrections-v1",eventId}))
        );
      }
      await db.batch(statements);
      return json({status:"review_recorded",reviewStatus:"accepted",corrected:targets.length});
    } catch { return fail("corrected_electricity_review_failed",503); }
  }
  if(body.action==="set_review_status") {
    const {entityType,entityId,reviewStatus}=body;
    const reviewStatuses=new Set(["needs_review","accepted","rejected"]);
    if(!["property","component","expense"].includes(entityType)) return fail("invalid_review_entity_type",400);
    if(typeof entityId!=="string"||!entityId||entityId.length>80) return fail("invalid_review_entity_id",400);
    if(!reviewStatuses.has(reviewStatus)) return fail("invalid_review_status",400);
    const now=new Date().toISOString();
    try {
      if(entityType==="property") {
        const property=await db.prepare("SELECT p.property_asset_id FROM real_estate_properties p JOIN household_assets a ON a.asset_id=p.property_asset_id WHERE p.property_asset_id=? AND a.lifecycle_status='active'").bind(entityId).first();
        if(!property) return fail("property_not_found",404);
        await db.batch([
          db.prepare("UPDATE real_estate_properties SET review_status=?,updated_at=? WHERE property_asset_id=?").bind(reviewStatus,now,entityId),
          db.prepare(`INSERT INTO asset_audit_events
            (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
            VALUES (?,'owner','real_estate_property_reviewed','real_estate_property',?,'success',?,?)`)
            .bind(id(),entityId,now,JSON.stringify({reviewStatus}))
        ]);
      } else if(entityType==="component") {
        const component=await db.prepare("SELECT c.component_asset_id FROM real_estate_components c JOIN household_assets a ON a.asset_id=c.component_asset_id WHERE c.component_asset_id=? AND a.lifecycle_status='active'").bind(entityId).first();
        if(!component) return fail("component_not_found",404);
        await db.batch([
          db.prepare("UPDATE real_estate_components SET review_status=? WHERE component_asset_id=?").bind(reviewStatus,entityId),
          db.prepare(`INSERT INTO asset_audit_events
            (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
            VALUES (?,'owner','real_estate_component_reviewed','real_estate_component',?,'success',?,?)`)
            .bind(id(),entityId,now,JSON.stringify({reviewStatus}))
        ]);
      } else {
        const expense=await db.prepare("SELECT e.expense_id FROM real_estate_expenses e JOIN real_estate_properties p ON p.property_asset_id=e.property_asset_id JOIN household_assets a ON a.asset_id=p.property_asset_id WHERE e.expense_id=? AND a.lifecycle_status='active'").bind(entityId).first();
        if(!expense) return fail("expense_not_found",404);
        const eventId=id();
        await db.batch([
          db.prepare("INSERT INTO real_estate_expense_events(expense_event_id,expense_id,event_type,review_status,created_at) VALUES (?,?,'reviewed',?,?)")
            .bind(eventId,entityId,reviewStatus,now),
          db.prepare(`INSERT INTO asset_audit_events
            (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
            VALUES (?,'owner','real_estate_expense_reviewed','real_estate_expense',?,'success',?,?)`)
            .bind(id(),entityId,now,JSON.stringify({reviewStatus,eventId}))
        ]);
      }
      return json({status:"review_recorded",entityType,entityId,reviewStatus});
    } catch { return fail("real_estate_review_update_failed",503); }
  }
  if(body.action==="change_payment_status") {
    const {expenseId,paymentStatus,effectiveDate,notes}=body;
    if(typeof expenseId!=="string"||!expenseId||expenseId.length>80) return fail("invalid_expense_id",400);
    if(!statuses.has(paymentStatus)||paymentStatus==="unknown") return fail("invalid_payment_status",400);
    if(!validDate(effectiveDate,false)) return fail("invalid_effective_date",400);
    if(notes!=null&&(typeof notes!=="string"||notes.length>1000)) return fail("invalid_payment_notes",400);
    try {
      const expense=await db.prepare("SELECT e.expense_id FROM real_estate_expenses e WHERE e.expense_id=? AND NOT EXISTS (SELECT 1 FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id AND ev.event_type='superseded')").bind(expenseId).first();
      if(!expense) return fail("expense_not_found",404);
      const eventId=id(),now=new Date().toISOString();
      const notesEnvelope=await encryptText(env,"real_estate_expense_event",eventId,"notes",notes);
      await db.batch([
        db.prepare("INSERT INTO real_estate_expense_events(expense_event_id,expense_id,event_type,effective_date,payment_status,notes_envelope,created_at) VALUES (?,?,'payment_status_changed',?,?,?,?)")
          .bind(eventId,expenseId,effectiveDate,paymentStatus,notesEnvelope,now),
        db.prepare(`INSERT INTO asset_audit_events
          (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
          VALUES (?,'owner','real_estate_payment_status_changed','real_estate_expense',?,'success',?,'{}')`).bind(id(),expenseId,now)
      ]);
      return json({status:"updated",expenseId,paymentStatus,effectiveDate});
    } catch { return fail("real_estate_payment_status_update_failed",503); }
  }
  if(body.action==="correct_ozone_electricity_dates") {
    // Explicitly approved correction of DD/MM/YYYY values imported as MM/DD/YYYY.
    // Preflight every row before any write; corrections use the normal supersession/audit path.
    const corrections=[
      [4,"2020-03-11","2020-11-03"],[5,"2021-06-01","2021-01-06"],[6,"2021-04-03","2021-03-04"],
      [8,"2021-06-07","2021-07-06"],[9,"2021-02-09","2021-09-02"],[11,"2022-10-01","2022-01-10"],
      [12,"2022-09-03","2022-03-09"],[13,"2022-07-05","2022-05-07"],[14,"2022-06-07","2022-07-06"],
      [15,"2022-06-07","2022-07-06"],[16,"2022-06-09","2022-09-06"],[17,"2023-02-01","2023-01-02"],
      [19,"2023-06-05","2023-05-06"],[20,"2023-04-07","2023-07-04"],[21,"2023-05-09","2023-09-05"],
      [24,"2024-12-03","2024-03-12"],[26,"2024-10-07","2024-07-10"],[27,"2024-11-09","2024-09-11"],
      [28,"2024-06-11","2024-11-06"],[31,"2025-06-05","2025-05-06"],[32,"2025-04-07","2025-07-04"],
      [33,"2025-03-09","2025-09-03"],[34,"2025-03-11","2025-11-03"],[35,"2026-02-01","2026-01-02"],
      [36,null,"2026-03-03"],[38,"2026-12-05","2026-05-12"],[39,"2026-07-09","2026-09-07"],
      [40,"2026-03-11","2026-11-03"]
    ];
    try {
      const prepared=[];
      let propertyAssetId=null;
      for(const [sourceRowNumber,expectedDate,correctedDate] of corrections) {
        const row=await db.prepare(`SELECT e.expense_id,e.property_asset_id,e.invoice_date,e.expense_category,e.currency,e.source_mapping_version
          FROM real_estate_expenses e
          WHERE e.source_sheet='Electricity' AND e.source_row_number=? AND e.source_mapping_version='ozone-workbook-v1'
            AND NOT EXISTS (SELECT 1 FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id AND ev.event_type='superseded')
          ORDER BY e.created_at DESC LIMIT 1`).bind(sourceRowNumber).first();
        if(!row) return fail("electricity_date_source_row_missing",409);
        if(row.expense_category!=="electricity"||row.currency!=="INR"||row.source_mapping_version!=="ozone-workbook-v1")
          return fail("electricity_date_source_row_mismatch",409);
        if(propertyAssetId&&propertyAssetId!==row.property_asset_id) return fail("electricity_date_property_mismatch",409);
        propertyAssetId=row.property_asset_id;
        if(row.invoice_date!==expectedDate&&row.invoice_date!==correctedDate)
          return fail("electricity_date_unexpected_existing_value",409);
        prepared.push({sourceRowNumber,expenseId:row.expense_id,currentDate:row.invoice_date,correctedDate,
          alreadyCorrect:row.invoice_date===correctedDate});
      }
      const results=[];
      for(const item of prepared) {
        if(item.alreadyCorrect) {results.push({...item,status:"already_correct"});continue;}
        const payload={action:"correct_expense",expenseId:item.expenseId,invoiceDate:item.correctedDate};
        const response=await onRequestPost({request:new Request(request.url,{method:"POST",headers:request.headers,body:JSON.stringify(payload)}),env,data});
        const result=await response.json();
        if(!response.ok) return json({status:"partial_or_failed",processed:results.length,failedSourceRow:item.sourceRowNumber,error:result.error||"date_correction_failed",results},response.status);
        results.push({...item,status:"corrected",replacementExpenseId:result.expenseId});
      }
      return json({status:"complete",version:"ozone-electricity-date-correction-v1",targetCount:corrections.length,
        corrected:results.filter(x=>x.status==="corrected").length,alreadyCorrect:results.filter(x=>x.status==="already_correct").length,
        results});
    } catch { return fail("electricity_date_batch_correction_failed",503); }
  }
  if(body.action==="correct_expense") {
    const {expenseId}=body;
    if(typeof expenseId!=="string"||!expenseId||expenseId.length>80) return fail("invalid_expense_id",400);
    try {
      const original=await db.prepare("SELECT e.*,(SELECT ev.payment_status FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id AND ev.payment_status IS NOT NULL ORDER BY ev.created_at DESC,ev.expense_event_id DESC LIMIT 1) AS effective_payment_status,(SELECT ev.effective_date FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id AND ev.payment_status IS NOT NULL ORDER BY ev.created_at DESC,ev.expense_event_id DESC LIMIT 1) AS effective_payment_date FROM real_estate_expenses e WHERE e.expense_id=?").bind(expenseId).first();
      if(!original) return fail("expense_not_found",404);
      const alreadySuperseded=await db.prepare("SELECT expense_event_id FROM real_estate_expense_events WHERE expense_id=? AND event_type='superseded' LIMIT 1").bind(expenseId).first();
      if(alreadySuperseded) return fail("expense_already_superseded",409);
      const fields=["category","costNature","periodStart","periodEnd","periodLabel","invoiceDate","dueDate","amount","currency","paymentStatus","paymentDate","meterStart","meterEnd","consumption","unitRate","invoiceReference","notes"];
      const originalValues={category:original.expense_category,costNature:original.cost_nature||"operating",periodStart:original.period_start,periodEnd:original.period_end,
        periodLabel:await decryptText(env,"real_estate_expense",expenseId,"period_label",original.period_label_envelope),
        invoiceDate:original.invoice_date,dueDate:original.due_date,amount:Number(original.amount),currency:original.currency,
        paymentStatus:original.effective_payment_status||original.payment_status,paymentDate:original.effective_payment_date||original.payment_date,
        meterStart:original.meter_start==null?null:Number(original.meter_start),meterEnd:original.meter_end==null?null:Number(original.meter_end),
        consumption:original.consumption==null?null:Number(original.consumption),unitRate:original.unit_rate==null?null:Number(original.unit_rate),
        invoiceReference:await decryptText(env,"real_estate_expense",expenseId,"invoice_reference",original.invoice_reference_envelope),
        notes:await decryptText(env,"real_estate_expense",expenseId,"notes",original.notes_envelope)};
      const values=Object.fromEntries(fields.map(field=>[field,Object.prototype.hasOwnProperty.call(body,field)?body[field]:originalValues[field]]));
      const {category,costNature,periodStart,periodEnd,periodLabel,invoiceDate,dueDate,amount,currency,paymentStatus,paymentDate,meterStart,meterEnd,consumption,unitRate,invoiceReference,notes}=values;
      if(!categories.has(category)) return fail("invalid_expense_category",400);
      if(!["operating","one_time","capital_improvement"].includes(costNature)) return fail("invalid_cost_nature",400);
      if(!validDate(periodStart)||!validDate(periodEnd)||!validDate(invoiceDate)||!validDate(dueDate)||!validDate(paymentDate)) return fail("invalid_expense_date",400);
      if(periodStart&&periodEnd&&periodStart>periodEnd) return fail("invalid_expense_period",400);
      if(!validAmount(amount)||!currencies.has(currency)||!statuses.has(paymentStatus)) return fail("invalid_expense_amount_or_status",400);
      for(const value of [meterStart,meterEnd,consumption,unitRate]) if(value!=null&&(!Number.isFinite(value)||value<0)) return fail("invalid_meter_value",400);
      if(invoiceReference!=null&&(typeof invoiceReference!=="string"||invoiceReference.length>300)) return fail("invalid_invoice_reference",400);
      if(notes!=null&&(typeof notes!=="string"||notes.length>4000)) return fail("invalid_notes",400);
      if(periodLabel!=null&&(typeof periodLabel!=="string"||periodLabel.length>120)) return fail("invalid_period_label",400);
      if(category==="electricity"&&meterStart!=null&&meterEnd!=null&&meterEnd<meterStart) return fail("invalid_meter_range",400);
      const correctedId=id(),eventId=id(),now=new Date().toISOString();
      const sourceReference=original.source_sheet
        ?await decryptText(env,"real_estate_expense",expenseId,"source_reference",original.source_reference_envelope):null;
      const [periodEnvelope,referenceEnvelope,notesEnvelope,sourceReferenceEnvelope]=await Promise.all([
        encryptText(env,"real_estate_expense",correctedId,"period_label",periodLabel),
        encryptText(env,"real_estate_expense",correctedId,"invoice_reference",invoiceReference),
        encryptText(env,"real_estate_expense",correctedId,"notes",notes),
        encryptText(env,"real_estate_expense",correctedId,"source_reference",sourceReference)]);
      await db.batch([
        db.prepare("INSERT INTO real_estate_expenses (expense_id,property_asset_id,expense_category,cost_nature,period_start,period_end,period_label_envelope,invoice_date,due_date,amount,currency,payment_status,payment_date,meter_start,meter_end,consumption,unit_rate,invoice_reference_envelope,notes_envelope,source_sheet,source_row_number,source_mapping_version,source_reference_envelope,review_status,supersedes_expense_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'needs_review',?,?)").bind(correctedId,original.property_asset_id,category,costNature,periodStart||null,periodEnd||null,periodEnvelope,invoiceDate||null,dueDate||null,amount,currency,paymentStatus,paymentDate||null,meterStart??null,meterEnd??null,consumption??null,unitRate??null,referenceEnvelope,notesEnvelope,original.source_sheet||null,original.source_row_number??null,original.source_mapping_version||null,sourceReferenceEnvelope,expenseId,now),
        db.prepare("INSERT INTO real_estate_expense_events(expense_event_id,expense_id,event_type,superseding_expense_id,created_at) VALUES (?, ?, 'superseded', ?, ?)").bind(id(),expenseId,correctedId,now),
        db.prepare("INSERT INTO real_estate_expense_events(expense_event_id,expense_id,event_type,effective_date,payment_status,created_at) VALUES (?, ?, 'corrected', ?, ?, ?)").bind(eventId,correctedId,invoiceDate||periodEnd||null,paymentStatus,now),
        db.prepare("INSERT INTO asset_audit_events (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json) VALUES (?,'owner','real_estate_expense_corrected','real_estate_expense',?,'success',?,?)").bind(id(),correctedId,now,JSON.stringify({supersedesExpenseId:expenseId}))
      ]);
      return json({status:"corrected",expenseId:correctedId,supersedesExpenseId:expenseId,reviewStatus:"needs_review"},201);
    } catch {
      // The unique partial index is the final concurrency guard. If another
      // request won the race, report a conflict rather than a generic outage.
      const raced=await db.prepare("SELECT expense_event_id FROM real_estate_expense_events WHERE expense_id=? AND event_type='superseded' LIMIT 1")
        .bind(expenseId).first().catch(()=>null);
      if(raced) return fail("expense_already_superseded",409);
      return fail("real_estate_expense_correction_failed",503);
    }
  }
  if(body.action==="backfill_historical_expenses") {
    const {propertyAssetId,version,records}=body;
    if(version!=="ozone-workbook-v1") return fail("unsupported_backfill_version",400);
    if(typeof propertyAssetId!=="string"||!propertyAssetId||propertyAssetId.length>80) return fail("invalid_property_id",400);
    if(!Array.isArray(records)||records.length!==66) return fail("invalid_backfill_record_count",400);
    const seen=new Set();
    let maintenanceCount=0,electricityCount=0,maintenanceTotal=0,electricityTotal=0;
    for(const record of records) {
      if(!record||typeof record!=="object"||Array.isArray(record)) return fail("invalid_backfill_record",400);
      const {sourceSheet,sourceRowNumber,category,amount,sourceReference,costNature="operating",
        periodStart,periodEnd,periodLabel,invoiceDate,dueDate,meterStart,meterEnd,consumption,unitRate,
        invoiceReference,notes,paymentStatus="unknown",paymentDate}=record;
      if(!["Maintainance","Electricity"].includes(sourceSheet)||!Number.isInteger(sourceRowNumber)||
        sourceRowNumber<(sourceSheet==="Maintainance"?5:4)||sourceRowNumber>(sourceSheet==="Maintainance"?33:40)||
        category!==(sourceSheet==="Maintainance"?"maintenance":"electricity")||
        !validAmount(amount)||!Number.isFinite(amount)||!["operating","one_time"].includes(costNature)||
        typeof sourceReference!=="string"||!sourceReference.trim()||sourceReference.length>500||
        !validDate(periodStart)||!validDate(periodEnd)||!validDate(invoiceDate)||!validDate(dueDate)||!validDate(paymentDate)||
        !statuses.has(paymentStatus)||(periodStart&&periodEnd&&periodStart>periodEnd)||
        (periodLabel!=null&&(typeof periodLabel!=="string"||periodLabel.length>120))||
        (invoiceReference!=null&&(typeof invoiceReference!=="string"||invoiceReference.length>300))||
        (notes!=null&&(typeof notes!=="string"||notes.length>4000))||
        [meterStart,meterEnd,consumption,unitRate].some(v=>v!=null&&(!Number.isFinite(v)||v<0))||
        (category==="electricity"&&meterStart!=null&&meterEnd!=null&&meterEnd<meterStart))
        return fail("invalid_backfill_record",400);
      const key=sourceSheet+":"+sourceRowNumber;
      if(seen.has(key)) return fail("duplicate_backfill_source_row",400);
      seen.add(key);
      if(sourceSheet==="Maintainance") {maintenanceCount++;maintenanceTotal+=amount;}
      else {electricityCount++;electricityTotal+=amount;}
      if(sourceSheet==="Maintainance"&&sourceRowNumber===31&&costNature!=="one_time") return fail("invalid_swt_cost_nature",400);
      if(sourceSheet==="Maintainance"&&sourceRowNumber!==31&&costNature!=="operating") return fail("invalid_maintenance_cost_nature",400);
      if(sourceSheet==="Electricity"&&costNature!=="operating") return fail("invalid_electricity_cost_nature",400);
    }
    if(maintenanceCount!==29||electricityCount!==37||Math.round(maintenanceTotal)!==388760||Math.round(electricityTotal)!==229841)
      return fail("backfill_reconciliation_failed",400);
    const property=await db.prepare("SELECT p.property_asset_id FROM real_estate_properties p JOIN household_assets a ON a.asset_id=p.property_asset_id WHERE p.property_asset_id=? AND a.lifecycle_status='active'").bind(propertyAssetId).first();
    if(!property) return fail("property_not_found",404);
    const results=[];
    for(const record of records) {
      const payload={...record,action:"create_expense",propertyAssetId,currency:"INR",
        paymentStatus:record.paymentStatus||"unknown",paymentDate:record.paymentDate||null,sourceMappingVersion:version};
      const response=await onRequestPost({request:new Request(request.url,{method:"POST",headers:request.headers,body:JSON.stringify(payload)}),env,data});
      const result=await response.json();
      if(!response.ok) return json({status:"partial_or_failed",processed:results.length,failedSource:{sheet:record.sourceSheet,rowNumber:record.sourceRowNumber},error:result.error||"backfill_failed"},response.status);
      results.push({sourceSheet:record.sourceSheet,sourceRowNumber:record.sourceRowNumber,status:result.status});
    }
    return json({status:"backfill_complete",version,processed:results.length,created:results.filter(x=>x.status==="created").length,
      alreadyImported:results.filter(x=>x.status==="already_imported").length,maintenanceCount,electricityCount,
      maintenanceTotal:Math.round(maintenanceTotal),electricityTotal:Math.round(electricityTotal)});
  }
  if(body.action==="create_expense") {
    const {propertyAssetId,category,costNature="operating",periodStart,periodEnd,periodLabel,invoiceDate,dueDate,amount,currency="INR",
      paymentStatus="unknown",paymentDate,meterStart,meterEnd,consumption,unitRate,invoiceReference,notes,
      sourceSheet,sourceRowNumber,sourceMappingVersion,sourceReference}=body;
    if(typeof propertyAssetId!=="string"||propertyAssetId.length>80) return fail("invalid_property_id",400);
    if(!categories.has(category)) return fail("invalid_expense_category",400);
    if(!["operating","one_time","capital_improvement"].includes(costNature)) return fail("invalid_cost_nature",400);
    if(!validDate(periodStart)||!validDate(periodEnd)||!validDate(invoiceDate)||!validDate(dueDate)||!validDate(paymentDate)) return fail("invalid_expense_date",400);
    if(periodStart&&periodEnd&&periodStart>periodEnd) return fail("invalid_expense_period",400);
    if(!validAmount(amount)||!currencies.has(currency)||!statuses.has(paymentStatus)) return fail("invalid_expense_amount_or_status",400);
    for(const value of [meterStart,meterEnd,consumption,unitRate]) if(value!=null&&(!Number.isFinite(value)||value<0)) return fail("invalid_meter_value",400);
    if(invoiceReference!=null&&(typeof invoiceReference!=="string"||invoiceReference.length>300)) return fail("invalid_invoice_reference",400);
    if(notes!=null&&(typeof notes!=="string"||notes.length>4000)) return fail("invalid_notes",400);
    if(periodLabel!=null&&(typeof periodLabel!=="string"||periodLabel.length>120)) return fail("invalid_period_label",400);
    if(category==="electricity"&&meterStart!=null&&meterEnd!=null&&meterEnd<meterStart) return fail("invalid_meter_range",400);
    const hasSource=sourceSheet!=null||sourceRowNumber!=null||sourceMappingVersion!=null||sourceReference!=null;
    if(hasSource&&(!(typeof sourceSheet==="string")||!["Maintainance","Electricity"].includes(sourceSheet)||!Number.isInteger(sourceRowNumber)||sourceRowNumber<1||typeof sourceMappingVersion!=="string"||!sourceMappingVersion.trim()||sourceMappingVersion.length>80||typeof sourceReference!=="string"||!sourceReference.trim()||sourceReference.length>500)) return fail("invalid_source_provenance",400);
    if(hasSource&&((sourceSheet==="Electricity"&&category!=="electricity")||(sourceSheet==="Maintainance"&&category!=="maintenance"))) return fail("source_category_mismatch",400);
    const expenseId=id(),now=new Date().toISOString();
    try {
      const property=await db.prepare("SELECT p.property_asset_id FROM real_estate_properties p JOIN household_assets a ON a.asset_id=p.property_asset_id WHERE p.property_asset_id=? AND a.lifecycle_status='active'").bind(propertyAssetId).first();
      if(!property) return fail("property_not_found",404);
      if(hasSource) {
        const existing=await db.prepare("SELECT e.expense_id,e.review_status FROM real_estate_expenses e WHERE e.property_asset_id=? AND e.source_sheet=? AND e.source_row_number=? AND e.source_mapping_version=? AND NOT EXISTS (SELECT 1 FROM real_estate_expense_events ev WHERE ev.expense_id=e.expense_id AND ev.event_type='superseded') ORDER BY e.created_at DESC LIMIT 1")
          .bind(propertyAssetId,sourceSheet,sourceRowNumber,sourceMappingVersion).first();
        if(existing) return json({status:"already_imported",expenseId:existing.expense_id,reviewStatus:existing.review_status||"needs_review"},200);
      }
      const [periodEnvelope,referenceEnvelope,notesEnvelope,sourceReferenceEnvelope]=await Promise.all([
        encryptText(env,"real_estate_expense",expenseId,"period_label",periodLabel),
        encryptText(env,"real_estate_expense",expenseId,"invoice_reference",invoiceReference),
        encryptText(env,"real_estate_expense",expenseId,"notes",notes),
        encryptText(env,"real_estate_expense",expenseId,"source_reference",sourceReference)
      ]);
      await db.batch([
        db.prepare(`INSERT INTO real_estate_expenses
          (expense_id,property_asset_id,expense_category,cost_nature,period_start,period_end,period_label_envelope,invoice_date,due_date,
           amount,currency,payment_status,payment_date,meter_start,meter_end,consumption,unit_rate,
           invoice_reference_envelope,notes_envelope,source_sheet,source_row_number,source_mapping_version,source_reference_envelope,review_status,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'needs_review',?)`)
          .bind(expenseId,propertyAssetId,category,costNature,periodStart||null,periodEnd||null,periodEnvelope,invoiceDate||null,dueDate||null,
            amount,currency,paymentStatus,paymentDate||null,meterStart??null,meterEnd??null,consumption??null,unitRate??null,
            referenceEnvelope,notesEnvelope,sourceSheet||null,sourceRowNumber??null,sourceMappingVersion||null,sourceReferenceEnvelope,now),
        db.prepare("INSERT INTO real_estate_expense_events(expense_event_id,expense_id,event_type,effective_date,payment_status,created_at) VALUES (?,?,'recorded',?,?,?)")
          .bind(id(),expenseId,invoiceDate||periodEnd||null,paymentStatus,now),
        db.prepare(`INSERT INTO asset_audit_events
          (audit_event_id,actor_code,action_code,entity_type,entity_id,result_code,occurred_at,metadata_json)
          VALUES (?,'owner','real_estate_expense_recorded','real_estate_expense',?,'success',?,'{}')`).bind(id(),expenseId,now)
      ]);
      return json({status:"created",expenseId,reviewStatus:"needs_review",sourceLinked:hasSource},201);
    } catch {
      if(hasSource) {
        const existing=await db.prepare("SELECT expense_id,review_status FROM real_estate_expenses WHERE property_asset_id=? AND source_sheet=? AND source_row_number=? AND source_mapping_version=?")
          .bind(propertyAssetId,sourceSheet,sourceRowNumber,sourceMappingVersion).first().catch(()=>null);
        if(existing) return json({status:"already_imported",expenseId:existing.expense_id,reviewStatus:existing.review_status||"needs_review"},200);
      }
      return fail("real_estate_expense_create_failed",503);
    }
  }
  return fail("unsupported_action",400);
}

export async function onRequest({request,...context}) {
  if(request.method==="GET") return onRequestGet(context);
  if(request.method==="POST") return onRequestPost({request,...context});
  return new Response(null,{status:405,headers:{Allow:"GET, POST"}});
}
