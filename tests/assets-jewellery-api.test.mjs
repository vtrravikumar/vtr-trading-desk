import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { onRequest, onRequestGet } from "../functions/api/assets/jewellery.js";
import { onRequestPost as onValuationPost, onRequestGet as onValuationHistoryGet } from "../functions/api/assets/valuations.js";
import { onRequestPost as onJewelleryLifecyclePost } from "../functions/api/assets/jewellery/lifecycle.js";
import { encryptSensitiveField } from "../functions/lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../functions/lib/asset-key-provider.js";

function makeDb(countRows = [], itemRows = []) {
  return {
    prepare(sql) {
      return {
        sql,
        async all() {
          return { results: sql.includes("GROUP BY j.subtype") ? countRows : itemRows };
        }
      };
    }
  };
}

function env(db, key = randomBytes(32).toString("base64")) {
  return { APP_ENV: "preview", ASSET_KEK_V1: key, TRADING_DB: db };
}

const identity = { identity: { email: "owner@example.test" } };

test("jewellery API requires authenticated owner identity", async () => {
  const response = await onRequestGet({ env: { TRADING_DB: makeDb() } });
  assert.equal(response.status, 401);
});

test("jewellery API reports an empty register without inventing values", async () => {
  const response = await onRequestGet({ env: env(makeDb()), data: identity });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "empty");
  assert.deepEqual(body.items, []);
  assert.deepEqual(body.totals, { gold: 0, silver: 0, diamond: 0, total: 0, needsReview: 0 });
});

test("jewellery API decrypts item labels server-side and returns separate valuation fields", async () => {
  const key = randomBytes(32).toString("base64");
  const id = "jwl_opaque_001";
  const options = buildAssetEncryptionOptions(
    { APP_ENV: "preview", ASSET_KEK_V1: key },
    { entityType: "jewellery_item", entityId: id, fieldName: "display_label" }
  );
  const envelope = await encryptSensitiveField("22K gold chain", options);
  const counts = [{ subtype: "gold", review_status: "needs_review", item_count: 1, purchase_amount_total: 45000 }];
  const rows = [{
    jewellery_item_id: id, asset_id: "ast_opaque_001", subtype: "gold", physicality: "physical",
    display_label_envelope: JSON.stringify(envelope), description_envelope: null, brand_envelope: null, recorded_weight_g: 12.5, weight_basis: "unspecified",
    gross_weight_g: null, net_metal_weight_g: null, metal_type: "gold", metal_karat: 22,
    silver_fineness: null, stone_carat: null, diamond_colour: null, diamond_clarity: null,
    diamond_cut: null, recorded_purity: "22K", purchase_amount: 45000, purchase_currency: "INR",
    purchase_date: "2024-01-01", historical_fx_rate: null, historical_inr_equivalent: 45000,
    source_sheet: "Gold", source_row_number: 2, review_status: "needs_review",
    quality_flags_json: '["net_weight_missing"]', market_value: 52000, market_currency: "AED", market_as_of: "2026-01-03",
    realisable_value: 19000, realisable_currency: "INR", realisable_as_of: "2026-01-04"
  }];
  const response = await onRequestGet({
    env: env(makeDb(counts, rows), key), data: identity
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.totals.gold, 1);
  assert.equal(body.totals.needsReview, 1);
  assert.equal(body.items[0].label, "22K gold chain");
  assert.equal(body.items[0].recordedWeightG, 12.5);
  assert.equal(body.items[0].weightBasis, "unspecified");
  assert.equal(body.items[0].grossWeightG, null);
  assert.equal(body.items[0].netMetalWeightG, null);
  assert.equal(body.items[0].marketValue, 52000);
  assert.equal(body.items[0].marketCurrency, "AED");
  assert.equal(body.items[0].realisableValue, 19000);
  assert.equal(body.items[0].realisableCurrency, "INR");
  assert.equal(JSON.stringify(body).includes(envelope.ciphertext), false);
});

test("jewellery API fails closed when an encrypted label cannot be decrypted", async () => {
  const rows = [{
    jewellery_item_id: "jwl_opaque_002", subtype: "silver", source_row_number: 3,
    display_label_envelope: JSON.stringify({ algorithm: "AES-256-GCM" }),
    description_envelope: null, quality_flags_json: "[]"
  }];
  const response = await onRequestGet({
    env: env(makeDb([{ subtype: "silver", review_status: "accepted", item_count: 1 }], rows)),
    data: identity
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "jewellery_data_unavailable" });
});

test("jewellery valuation API enforces same-origin and validates valuation fields", async () => {
  const request = new Request("https://example.test/api/assets/valuations", {
    method: "POST", headers: { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site", "Content-Type": "application/json" },
    body: JSON.stringify({ assetId: "asset-1", amount: 100, asOfDate: "2026-12-30", sourceCode: "manual" })
  });
  const response = await onValuationPost({ request, env: env(makeDb()), data: identity });
  assert.equal(response.status, 403);
});
test("jewellery valuation API appends an encrypted-source observation without updating history", async () => {
  const batches = [];
  const db = {
    prepare(sql) {
      return {
        bind(...args) { this.args = args; return this; },
        async first() { return sql.includes("SELECT asset_id FROM household_assets") ? { asset_id: "asset-1" } : null; }
      };
    },
    async batch(statements) { batches.push(statements); return []; }
  };
  const request = new Request("https://example.test/api/assets/valuations", {
    method: "POST", headers: { Origin: "https://example.test", "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" },
    body: JSON.stringify({ assetId: "asset-1", amount: 52000, asOfDate: "2026-12-30", sourceCode: "jeweller_quote", sourceReference: "quote ref 123", confidence: "medium" })
  });
  const response = await onValuationPost({ request, env: env(db), data: identity });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.qualityStatus, "needs_review");
  assert.equal(body.includedInOverview, false);
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 2);
  const observationArgs = batches[0][1].args;
  assert.equal(observationArgs[6] == null, false);
  assert.equal(JSON.parse(observationArgs[6]).algorithm, "AES-256-GCM");
  assert.notEqual(observationArgs[6], null);
});


test("valuation history requires an authenticated owner", async () => {
  const response = await onValuationHistoryGet({ request: new Request("https://example.test/api/assets/valuations?assetId=a1"), env: env(makeDb()), data: {} });
  assert.equal(response.status, 401);
});
test("jewellery valuation API rejects invalid calendar dates", async () => {
  const request = new Request("https://example.test/api/assets/jewellery", {
    method: "POST", headers: { Origin: "https://example.test", "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" },
    body: JSON.stringify({ assetId: "asset-1", amount: 100, asOfDate: "2026-02-31", sourceCode: "manual" })
  });
  const response = await onValuationPost({ request, env: env(makeDb()), data: identity });
  assert.equal(response.status, 400);
});

test("jewellery lifecycle API validates and records sale or exchange without deleting the asset",async()=>{
  const source=await (await import("node:fs/promises")).readFile(new URL("../functions/api/assets/jewellery/lifecycle.js",import.meta.url),"utf8");
  assert.match(source,/action==="sell"\?"disposed":"exchanged"/);
  assert.match(source,/action==="sell"\?"sold":"exchanged_out"/);
  assert.match(source,/UPDATE household_assets SET lifecycle_status=\?/);
  assert.match(source,/INSERT INTO asset_events/);
  assert.match(source,/INSERT INTO asset_audit_events/);
  assert.doesNotMatch(source,/DELETE FROM household_assets|DELETE FROM jewellery_items/);
});
test("jewellery history API returns disposed and exchanged items separately from active register",async()=>{
  const source=await (await import("node:fs/promises")).readFile(new URL("../functions/api/assets/jewellery/history.js",import.meta.url),"utf8");
  assert.match(source,/lifecycle_status IN \('disposed','exchanged','archived'\)/);
  assert.match(source,/event_type IN \('sold','exchanged_out'\)/);
});
test("jewellery item detail UI owns contextual evidence and lifecycle actions",async()=>{
 const source=await (await import("node:fs/promises")).readFile(new URL("../dashboard/jewellery-item.html",import.meta.url),"utf8");
 assert.match(source,/api\/assets\/evidence\?assetId=/);
 assert.match(source,/api\/assets\/jewellery\/lifecycle/);
 assert.match(source,/confirm\("Confirm "\+action\+" of this item\? This permanently changes its lifecycle status\."\)/);
});
test("jewellery register links to item detail and keeps workbook import collapsed",async()=>{
 const source=await (await import("node:fs/promises")).readFile(new URL("../dashboard/jewellery.html",import.meta.url),"utf8");
 assert.match(source,/<details class="section card">/);
 assert.match(source,/jewellery-item\.html\?assetId=/);
 assert.match(source,/jewellery-history\.html/);
});
test("jewellery lifecycle notes and references are encrypted before D1 persistence",async()=>{
 const source=await (await import("node:fs/promises")).readFile(new URL("../functions/api/assets/jewellery/lifecycle.js",import.meta.url),"utf8");
 assert.match(source,/encryptSensitiveField\(JSON\.stringify\(\{reference:reference\|\|null,notes:notes\|\|null\}\)/);
 assert.match(source,/JSON\.stringify\(notesEnvelope\)/);
});
test("jewellery history endpoint uses numeric HTTP status values",async()=>{
 const source=await (await import("node:fs/promises")).readFile(new URL("../functions/api/assets/jewellery/history.js",import.meta.url),"utf8");
 assert.doesNotMatch(source,/json\(\{error:[^\n]+\},\{status:/);
});


test("jewellery lifecycle returns a safe service error when field encryption fails", async () => {
  const request = new Request("https://example.test/api/assets/jewellery/lifecycle", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://example.test" },
    body: JSON.stringify({
      assetId: "ast_test_001", action: "sell", effectiveDate: "2026-12-28",
      amount: 1000, currency: "INR", reference: "test", notes: "test"
    })
  });
  const response = await onJewelleryLifecyclePost({
    request,
    env: { APP_ENV: "preview", TRADING_DB: {}, ASSET_KEK_V1: "not-valid-base64" },
    data: identity
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "jewellery_lifecycle_record_failed" });
});

test("jewellery item lifecycle form requires date and amount and separates sale from exchange fields", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../dashboard/jewellery-item.html", import.meta.url), "utf8"
  );
  assert.match(source, /id="date" type="date" required/);
  assert.match(source, /id="amount" type="number"[^>]*required/);
  assert.match(source, /related-wrap/);
  assert.match(source, /action==="exchange"\?\(\$\("related"\)\.value\|\|null\):null/);
});


test("jewellery register formats each valuation using its recorded currency", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../dashboard/jewellery.html", import.meta.url), "utf8");
  assert.match(source, /money\(x\.marketValue,x\.marketCurrency\)/);
  assert.match(source, /money\(x\.realisableValue,x\.realisableCurrency\)/);
});
