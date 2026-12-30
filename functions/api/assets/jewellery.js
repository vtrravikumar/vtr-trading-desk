import { decryptSensitiveField, encryptSensitiveField } from "../../lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../../lib/asset-key-provider.js";

function safeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function decryptEnvelope(value, env, entityId, fieldName) {
  if (!value) return null;
  const envelope = JSON.parse(value);
  const options = buildAssetEncryptionOptions(env, {
    entityType: "jewellery_item", entityId, fieldName
  });
  return decryptSensitiveField(envelope, options);
}

export async function onRequestGet({ env, data }) {
  if (!data?.identity?.email) {
    return Response.json({ error: "authentication_required" }, { status: 401 });
  }
  if (!env.TRADING_DB) {
    return Response.json({ status: "not_configured", complete: false, items: [] }, { status: 503 });
  }

  try {
    const counts = await env.TRADING_DB.prepare(
      `SELECT j.subtype, j.review_status, COUNT(*) AS item_count,
              SUM(j.purchase_amount) AS purchase_amount_total
         FROM jewellery_items j
         JOIN household_assets a ON a.asset_id = j.asset_id
        WHERE a.lifecycle_status = 'active'
        GROUP BY j.subtype, j.review_status
        ORDER BY j.subtype, j.review_status`
    ).all();

    const result = await env.TRADING_DB.prepare(
      `SELECT j.jewellery_item_id, j.asset_id, j.subtype, j.physicality,
              j.display_label_envelope, j.description_envelope, j.brand_envelope,
              j.gross_weight_g, j.net_metal_weight_g, j.recorded_weight_g, j.weight_basis, j.metal_type,
              j.metal_karat, j.silver_fineness, j.stone_carat,
              j.diamond_colour, j.diamond_clarity, j.diamond_cut,
              j.recorded_purity, j.purchase_amount, j.purchase_currency,
              j.purchase_date, j.historical_fx_rate, j.historical_inr_equivalent,
              j.source_sheet, j.source_row_number, j.review_status,
              j.quality_flags_json, a.lifecycle_status,
              (SELECT o.value_amount FROM asset_valuation_observations o
                JOIN asset_valuation_series s ON s.series_id = o.series_id
                WHERE s.asset_id = a.asset_id AND s.value_type = 'market'
                  AND o.quality_status IN ('accepted','needs_review')
                ORDER BY o.as_of_date DESC, o.observed_at DESC LIMIT 1) AS market_value,
              (SELECT o.as_of_date FROM asset_valuation_observations o
                JOIN asset_valuation_series s ON s.series_id = o.series_id
                WHERE s.asset_id = a.asset_id AND s.value_type = 'market'
                  AND o.quality_status IN ('accepted','needs_review')
                ORDER BY o.as_of_date DESC, o.observed_at DESC LIMIT 1) AS market_as_of,
              (SELECT o.value_amount FROM asset_valuation_observations o
                JOIN asset_valuation_series s ON s.series_id = o.series_id
                WHERE s.asset_id = a.asset_id AND s.value_type = 'realisable'
                  AND o.quality_status IN ('accepted','needs_review')
                ORDER BY o.as_of_date DESC, o.observed_at DESC LIMIT 1) AS realisable_value,
              (SELECT o.as_of_date FROM asset_valuation_observations o
                JOIN asset_valuation_series s ON s.series_id = o.series_id
                WHERE s.asset_id = a.asset_id AND s.value_type = 'realisable'
                  AND o.quality_status IN ('accepted','needs_review')
                ORDER BY o.as_of_date DESC, o.observed_at DESC LIMIT 1) AS realisable_as_of
         FROM jewellery_items j
         JOIN household_assets a ON a.asset_id = j.asset_id
        WHERE a.lifecycle_status = 'active'
        ORDER BY j.subtype, j.source_sheet, j.source_row_number`
    ).all();

    const items = [];
    for (const row of result.results || []) {
      const label = await decryptEnvelope(row.display_label_envelope, env, row.jewellery_item_id, "display_label");
      const description = await decryptEnvelope(row.description_envelope, env, row.jewellery_item_id, "description");
      const brand = await decryptEnvelope(row.brand_envelope, env, row.jewellery_item_id, "brand");
      items.push({
        id: row.jewellery_item_id,
        assetId: row.asset_id,
        subtype: row.subtype,
        physicality: row.physicality,
        label: label || `${row.subtype[0].toUpperCase()}${row.subtype.slice(1)} item · ${row.source_row_number}`,
        description,
        brand,
        recordedWeightG: safeNumber(row.recorded_weight_g),
        weightBasis: row.weight_basis || "unspecified",
        grossWeightG: safeNumber(row.gross_weight_g),
        netMetalWeightG: safeNumber(row.net_metal_weight_g),
        metalType: row.metal_type,
        metalKarat: safeNumber(row.metal_karat),
        silverFineness: safeNumber(row.silver_fineness),
        stoneCarat: safeNumber(row.stone_carat),
        diamondColour: row.diamond_colour,
        diamondClarity: row.diamond_clarity,
        diamondCut: row.diamond_cut,
        recordedPurity: row.recorded_purity,
        purchaseAmount: safeNumber(row.purchase_amount),
        purchaseCurrency: row.purchase_currency,
        purchaseDate: row.purchase_date,
        historicalFxRate: safeNumber(row.historical_fx_rate),
        historicalInrEquivalent: safeNumber(row.historical_inr_equivalent),
        marketValue: safeNumber(row.market_value),
        marketAsOf: row.market_as_of,
        realisableValue: safeNumber(row.realisable_value),
        realisableAsOf: row.realisable_as_of,
        reviewStatus: row.review_status,
        qualityFlags: JSON.parse(row.quality_flags_json || "[]"),
        source: { sheet: row.source_sheet, row: row.source_row_number }
      });
    }

    const totals = { gold: 0, silver: 0, diamond: 0, total: 0, needsReview: 0 };
    for (const row of counts.results || []) {
      totals[row.subtype] = (totals[row.subtype] || 0) + Number(row.item_count || 0);
      if (row.review_status !== "accepted") totals.needsReview += Number(row.item_count || 0);
    }
    totals.total = totals.gold + totals.silver + totals.diamond;

    return Response.json({
      status: items.length ? "ready" : "empty",
      complete: true,
      totals,
      counts: counts.results || [],
      items
    });
  } catch {
    return Response.json({ error: "jewellery_data_unavailable" }, { status: 503 });
  }
}

function validDate(value) {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export async function onRequestPost({ request, env, data }) {
  const origin = request.headers.get("Origin");
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get("Sec-Fetch-Site") !== "same-origin") {
    return Response.json({ error: "same_origin_required" }, { status: 403 });
  }
  if (!data?.identity?.email) return Response.json({ error: "authentication_required" }, { status: 401 });
  if (!env.TRADING_DB) return Response.json({ error: "database_unavailable" }, { status: 503 });
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "invalid_json" }, { status: 400 }); }
  const { assetId, valueType = "market", amount, currency = "INR", asOfDate, sourceCode, sourceReference, confidence = "unverified", qualityStatus = "needs_review", unitBasis = "per_item", methodCode = "manual_owner_estimate" } = body || {};
  if (typeof assetId !== "string" || !assetId.trim() || !["market", "realisable", "appraisal"].includes(valueType) ||
      typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 ||
      !["INR", "AED"].includes(currency) || !validDate(asOfDate) ||
      typeof sourceCode !== "string" || !sourceCode.trim() || sourceCode.length > 80 ||
      (sourceReference != null && (typeof sourceReference !== "string" || sourceReference.length > 500)) ||
      !["high", "medium", "low", "unverified", "unknown"].includes(confidence) ||
      !["needs_review", "accepted"].includes(qualityStatus) ||
      typeof unitBasis !== "string" || !unitBasis.trim() || unitBasis.length > 80 ||
      typeof methodCode !== "string" || !methodCode.trim() || methodCode.length > 80) {
    return Response.json({ error: "invalid_valuation" }, { status: 400 });
  }
  try {
    const item = await env.TRADING_DB.prepare(`SELECT j.asset_id FROM jewellery_items j
      JOIN household_assets a ON a.asset_id = j.asset_id
      WHERE j.asset_id = ? AND a.lifecycle_status = 'active'`).bind(assetId).first();
    if (!item) return Response.json({ error: "active_jewellery_item_not_found" }, { status: 404 });
    const existing = await env.TRADING_DB.prepare(`SELECT series_id FROM asset_valuation_series
      WHERE asset_id = ? AND value_type = ? AND currency = ? AND unit_basis = ? AND method_code = ?`)
      .bind(assetId, valueType, currency, unitBasis, methodCode).first();
    const seriesId = existing?.series_id || crypto.randomUUID();
    const observationId = crypto.randomUUID();
    const sourceReferenceEnvelope = sourceReference?.trim() ? JSON.stringify(await encryptSensitiveField(sourceReference.trim(), buildAssetEncryptionOptions(env, { entityType: "asset_valuation_observation", entityId: observationId, fieldName: "source_reference" }))) : null;
    const now = new Date().toISOString();
    const statements = [];
    if (!existing) statements.push(env.TRADING_DB.prepare(`INSERT OR IGNORE INTO asset_valuation_series
      (series_id, asset_id, value_type, currency, unit_basis, method_code, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(seriesId, assetId, valueType, currency, unitBasis, methodCode, now));
    statements.push(env.TRADING_DB.prepare(`INSERT INTO asset_valuation_observations
      (observation_id, series_id, value_amount, as_of_date, observed_at, source_code, source_reference, confidence, quality_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(observationId, seriesId, amount, asOfDate, now, sourceCode.trim(), sourceReferenceEnvelope, confidence, qualityStatus, now));
    await env.TRADING_DB.batch(statements);
    return Response.json({ status: "recorded", observationId, seriesId, qualityStatus, includedInOverview: qualityStatus === "accepted" && valueType === "market" && currency === "INR" }, { status: 201 });
  } catch (error) {
    console.error("Jewellery valuation record failed", { type: error?.name || "Error" });
    return Response.json({ error: "valuation_record_failed" }, { status: 503 });
  }
}
export async function onRequest({ request, env, data }) {
  if (request.method === "GET") return onRequestGet({ env, data });
  if (request.method === "POST") return onRequestPost({ request, env, data });
  return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { Allow: "GET, POST" } });
}
