import { parseJewelleryWorkbook } from "../../../lib/jewellery-workbook-parser.js";
import { encryptSensitiveField } from "../../../lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../../../lib/asset-key-provider.js";

const MAX_WORKBOOK_BYTES = 5 * 1024 * 1024;
const SOURCE_NAME = "jewellery_workbook";
const MAPPING_VERSION = "jewellery-workbook-v1";

function fail(code, status) { return Response.json({ error: code }, { status }); }
function jsonEnvelope(value) { return JSON.stringify(value); }
async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function stableId(seed) {
  const hex = await sha256(new TextEncoder().encode(seed));
  const raw = hex.slice(0, 32).split("");
  raw[12] = "4";
  raw[16] = ((parseInt(raw[16], 16) & 3) | 8).toString(16);
  const value = raw.join("");
  return `${value.slice(0,8)}-${value.slice(8,12)}-${value.slice(12,16)}-${value.slice(16,20)}-${value.slice(20)}`;
}
async function encryptField(env, entityType, entityId, fieldName, value) {
  if (value == null || value === "") return null;
  const options = buildAssetEncryptionOptions(env, { entityType, entityId, fieldName });
  return jsonEnvelope(await encryptSensitiveField(String(value), options));
}
function validItem(item) {
  const numericFields = ["recordedWeightG", "metalKarat", "stoneCarat", "purchaseAmount", "historicalFxRate", "historicalInrEquivalent"];
  return ["gold", "silver", "diamond"].includes(item.subtype) &&
    ["physical", "digital"].includes(item.physicality) &&
    numericFields.every((field) => item[field] == null || (Number.isFinite(item[field]) && item[field] >= 0)) &&
    (item.purchaseCurrency == null || ["INR", "AED"].includes(item.purchaseCurrency)) &&
    Number.isInteger(item.sourceRowNumber) && item.sourceRowNumber > 0;
}
async function buildReview(bytes) {
  const parsed = parseJewelleryWorkbook(bytes);
  if (!Array.isArray(parsed.items) || parsed.items.length !== 48 || parsed.items.some((item) => !validItem(item))) {
    throw new Error("workbook_validation_failed");
  }
  return parsed;
}
export async function onRequestPost({ request, env, data }) {
  if (env.APP_ENV !== "production") return fail("production_only", 403);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  if (!data?.identity?.email) return fail("authentication_required", 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return fail("same_origin_required", 403);
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("multipart/form-data;")) return fail("multipart_workbook_required", 415);
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > MAX_WORKBOOK_BYTES + 64 * 1024) return fail("payload_too_large", 413);

  let form;
  try { form = await request.formData(); } catch { return fail("invalid_multipart_body", 400); }
  const file = form.get("workbook");
  const action = form.get("action");
  if (!file || typeof file.arrayBuffer !== "function" || typeof file.name !== "string") return fail("workbook_required", 400);
  if (!["review", "commit"].includes(action)) return fail("invalid_import_action", 400);
  if (file.size < 100 || file.size > MAX_WORKBOOK_BYTES) return fail("invalid_workbook_size", 413);
  if (form.getAll("workbook").length !== 1 || [...form.keys()].some((key) => !["workbook", "action", "expectedSha256", "confirmImport"].includes(key))) {
    return fail("unexpected_upload_fields", 400);
  }

  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { return fail("workbook_read_failed", 400); }
  if (bytes.length !== file.size || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return fail("invalid_xlsx_file", 422);
  let fingerprint;
  let parsed;
  try {
    fingerprint = await sha256(bytes);
    parsed = await buildReview(bytes);
  } catch (error) {
    const code = error?.message === "workbook_sheet_missing" ? "workbook_sheet_missing" :
      error?.message === "workbook_header_mismatch" ? "workbook_header_mismatch" : "workbook_validation_failed";
    return fail(code, 422);
  }

  const review = {
    status: "review_ready",
    environment: "production",
    sourceFingerprint: fingerprint,
    mappingVersion: MAPPING_VERSION,
    counts: { ...parsed.counts, total: parsed.items.length, exchangedExcluded: parsed.exchangedCount },
    physicalPurchaseInrEquivalent: parsed.totals.physicalPurchaseInrEquivalent,
    digitalPurchaseInrEquivalent: parsed.totals.digitalPurchaseInrEquivalent,
    physicalRecordedWeightG: parsed.totals.physicalRecordedWeightG,
    digitalRecordedWeightG: parsed.totals.digitalRecordedWeightG,
    diamondCarat: Number(parsed.totals.diamondCarat.toFixed(4)),
    aedPurchase: Number(parsed.totals.aedPurchase.toFixed(2)),
    aedRows: parsed.totals.aedRows,
    summaryPurchaseInr: parsed.summary,
    summaryDifferenceInr: parsed.summaryDifference,
    exceptions: parsed.exceptions,
    itemsNeedingReview: parsed.items.length
  };
  if (action === "review") return Response.json(review);

  if (form.get("expectedSha256") !== fingerprint) return fail("reviewed_workbook_changed", 409);
  if (form.get("confirmImport") !== "IMPORT_JEWELLERY_TO_PRODUCTION") return fail("production_import_confirmation_required", 400);

  const db = env.TRADING_DB;
  const existing = await db.prepare(
    "SELECT batch_id, batch_status FROM asset_import_batches WHERE source_fingerprint = ? AND mapping_version = ? AND environment = ?"
  ).bind(fingerprint, MAPPING_VERSION, "production").first();
  if (existing?.batch_status === "committed") {
    return Response.json({ error: "workbook_already_imported", batchId: existing.batch_id, batchStatus: existing.batch_status }, { status: 409 });
  }
  if (existing && existing.batch_status !== "previewed") {
    return Response.json({ error: "workbook_batch_not_resumable", batchId: existing.batch_id, batchStatus: existing.batch_status }, { status: 409 });
  }

  const batchId = existing?.batch_id || await stableId(`batch:${fingerprint}:${MAPPING_VERSION}`);
  const now = new Date().toISOString();
  if (!existing) {
    try {
      await db.prepare(`INSERT INTO asset_import_batches
        (batch_id, source_name, source_fingerprint, mapping_version, environment, batch_status,
         source_row_count, accepted_count, rejected_count, review_count, imported_by, created_at)
        VALUES (?, ?, ?, ?, 'production', 'previewed', ?, 0, 0, ?, 'owner', ?)`)
        .bind(batchId, SOURCE_NAME, fingerprint, MAPPING_VERSION, parsed.items.length, parsed.items.length, now).run();
    } catch {
      return fail("jewellery_import_batch_create_failed", 503);
    }
  }

  let failureStage = "prepare_first_chunk";
  try {
    // Keep each transactional D1 batch comfortably below the statement-count limit.
    for (let offset = 0; offset < parsed.items.length; offset += 12) {
      failureStage = `prepare_chunk_${Math.floor(offset / 12) + 1}`;
      const chunk = parsed.items.slice(offset, offset + 12);
      const statements = [];
      for (const item of chunk) {
      const seed = `${fingerprint}:${item.sourceSheet}:${item.sourceRowNumber}`;
      failureStage = "prepare_ids";
      const assetId = await stableId(`${seed}:asset`);
      const jewelleryItemId = await stableId(`${seed}:jewellery`);
      const importRowId = await stableId(`${seed}:import-row`);
      const eventId = await stableId(`${seed}:event`);
      failureStage = "encrypt_fields";
      const [labelEnvelope, descriptionEnvelope, brandEnvelope, sourceEnvelope] = await Promise.all([
        encryptField(env, "jewellery_item", jewelleryItemId, "display_label", item.label),
        encryptField(env, "jewellery_item", jewelleryItemId, "description", item.description),
        encryptField(env, "jewellery_item", jewelleryItemId, "brand", item.brand),
        encryptField(env, "asset_import_row", importRowId, "source_payload", JSON.stringify(item.sourcePayload))
      ]);
      failureStage = "fingerprint_source_row";
      const rowFingerprint = await sha256(new TextEncoder().encode(JSON.stringify(item.sourcePayload)));
      const flags = [...item.qualityFlags];
      failureStage = "prepare_d1_statements";
      statements.push(
        db.prepare(`INSERT OR IGNORE INTO household_assets
          (asset_id, module, asset_class, lifecycle_status, source_type, source_reference)
          VALUES (?, 'jewellery', ?, 'active', ?, ?)`)
          .bind(assetId, item.subtype, SOURCE_NAME, batchId),
        db.prepare(`INSERT OR IGNORE INTO jewellery_items
          (jewellery_item_id, asset_id, subtype, physicality, display_label_envelope,
           description_envelope, brand_envelope, recorded_weight_g, weight_basis,
           metal_type, metal_karat, silver_fineness, stone_carat, diamond_colour,
           diamond_clarity, recorded_purity, purchase_amount, purchase_currency,
           purchase_date, historical_fx_rate, historical_inr_equivalent,
           source_sheet, source_row_number, source_mapping_version, review_status, quality_flags_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'needs_review', ?)`)
          .bind(
            jewelleryItemId, assetId, item.subtype, item.physicality, labelEnvelope,
            descriptionEnvelope, brandEnvelope, item.recordedWeightG, item.weightBasis,
            item.metalType, item.metalKarat, item.silverFineness, item.stoneCarat,
            item.diamondColour, item.diamondClarity, item.recordedPurity,
            item.purchaseAmount, item.purchaseCurrency, item.purchaseDate,
            item.historicalFxRate, item.historicalInrEquivalent,
            item.sourceSheet, item.sourceRowNumber, MAPPING_VERSION, JSON.stringify(flags)
          ),
        db.prepare(`INSERT OR IGNORE INTO asset_import_rows
          (import_row_id, batch_id, source_sheet, source_row_number, row_fingerprint,
           source_payload_envelope, proposed_asset_id, row_status, exception_codes_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'needs_review', ?)`)
          .bind(importRowId, batchId, item.sourceSheet, item.sourceRowNumber, rowFingerprint,
            sourceEnvelope, assetId, JSON.stringify(flags)),
        db.prepare(`INSERT OR IGNORE INTO asset_events
          (event_id, asset_id, event_type, effective_date, quantity, amount, currency, source_sheet, source_row_number)
          VALUES (?, ?, 'acquired', ?, ?, ?, ?, ?, ?)`)
          .bind(eventId, assetId, item.purchaseDate, item.recordedWeightG, item.purchaseAmount,
            item.purchaseCurrency, item.sourceSheet, item.sourceRowNumber)
      );
      }
      failureStage = `write_chunk_${Math.floor(offset / 12) + 1}`;
      await db.batch(statements);
    }
    failureStage = "finalize_batch";
    await db.batch([
      db.prepare("UPDATE asset_import_batches SET batch_status = 'committed', committed_at = ? WHERE batch_id = ? AND batch_status = 'previewed'").bind(now, batchId),
      db.prepare(`INSERT OR IGNORE INTO asset_audit_events
        (audit_event_id, actor_code, action_code, entity_type, entity_id, result_code, occurred_at, metadata_json)
        VALUES (?, 'owner', 'jewellery_workbook_import', 'asset_import_batch', ?, 'committed', ?, ?)`)
        .bind(await stableId(`audit:${fingerprint}`), batchId, now, JSON.stringify({
          sourceRows: parsed.items.length, exchangedExcluded: parsed.exchangedCount,
          gold: parsed.counts.gold, silver: parsed.counts.silver, diamond: parsed.counts.diamond,
          reviewRequired: parsed.items.length, mappingVersion: MAPPING_VERSION
        }))
    ]);
  } catch (error) {
    // Never log workbook contents, encryption envelopes, or key material.
    const message = String(error?.message || "");
    const safeDatabaseCode =
      message === "asset_encryption_key_unavailable" ? "encryption_key_unavailable" :
      message === "asset_encryption_environment_invalid" ? "encryption_environment_invalid" :
      /asset_encryption_context_invalid_|Invalid encryption context/i.test(message) ? "encryption_context_invalid" :
      /Encryption key must be valid base64/i.test(message) ? "encryption_key_invalid_base64" :
      /Encryption key must be exactly 256 bits/i.test(message) ? "encryption_key_invalid_length" :
      error?.name === "OperationError" ? "encryption_operation_failed" :
      /FOREIGN KEY constraint failed/i.test(message) ? "foreign_key_constraint" :
      /UNIQUE constraint failed/i.test(message) ? "unique_constraint" :
      /NOT NULL constraint failed/i.test(message) ? "not_null_constraint" :
      /CHECK constraint failed/i.test(message) ? "check_constraint" :
      /no such column/i.test(message) ? "schema_column_missing" :
      /no such table/i.test(message) ? "schema_table_missing" :
      /too many SQL variables/i.test(message) ? "sql_parameter_limit" :
      /D1_ERROR|SQLITE_BUSY|database is locked/i.test(message) ? "database_busy_or_d1_error" :
      error?.name === "TypeError" ? "preparation_type_error" :
      error?.name === "RangeError" ? "preparation_range_error" :
      "unclassified";
    console.error("jewellery_import_failed", {
      batchId,
      stage: failureStage,
      errorName: String(error?.name || "Error").slice(0, 40),
      databaseCode: safeDatabaseCode
    });
    // The batch remains previewed; deterministic IDs and INSERT OR IGNORE make retry safe.
    return Response.json({
      error: "jewellery_import_incomplete_retry_same_workbook",
      batchId,
      diagnostic: { stage: failureStage, code: safeDatabaseCode }
    }, { status: 503 });
  }

  return Response.json({
    status: "committed",
    environment: "production",
    batchId,
    importedItems: parsed.items.length,
    needsReview: parsed.items.length,
    counts: parsed.counts,
    exchangedExcluded: parsed.exchangedCount,
    sourceFingerprint: fingerprint,
    reconciliation: {
      physicalPurchaseInrEquivalent: parsed.totals.physicalPurchaseInrEquivalent,
      digitalPurchaseInrEquivalent: parsed.totals.digitalPurchaseInrEquivalent,
      summaryDifferenceInr: parsed.summaryDifference,
      exceptions: parsed.exceptions
    }
  }, { status: 201 });
}
export async function onRequest({ request, env, data }) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  return onRequestPost({ request, env, data });
}
