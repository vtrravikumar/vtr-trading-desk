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
              (SELECT s.currency FROM asset_valuation_observations o
                JOIN asset_valuation_series s ON s.series_id = o.series_id
                WHERE s.asset_id = a.asset_id AND s.value_type = 'market'
                  AND o.quality_status IN ('accepted','needs_review')
                ORDER BY o.as_of_date DESC, o.observed_at DESC LIMIT 1) AS market_currency,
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
              (SELECT s.currency FROM asset_valuation_observations o
                JOIN asset_valuation_series s ON s.series_id = o.series_id
                WHERE s.asset_id = a.asset_id AND s.value_type = 'realisable'
                  AND o.quality_status IN ('accepted','needs_review')
                ORDER BY o.as_of_date DESC, o.observed_at DESC LIMIT 1) AS realisable_currency,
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
        marketCurrency: row.market_currency || null,
        marketAsOf: row.market_as_of,
        realisableValue: safeNumber(row.realisable_value),
        realisableCurrency: row.realisable_currency || null,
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

export async function onRequest({ request, env, data }) {
  if (request.method !== "GET") {
    return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { Allow: "GET" } });
  }
  return onRequestGet({ env, data });
}
