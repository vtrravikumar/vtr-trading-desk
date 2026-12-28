import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "@stackline/xlsx";
import { parseJewelleryWorkbook } from "../functions/lib/jewellery-workbook-parser.js";
import { onRequest } from "../functions/api/assets/jewellery/import.js";

function makeWorkbook() {
  const summary = Array.from({ length: 49 }, () => []);
  summary[27][4] = 300;
  summary[28][4] = 2300;
  summary[29][4] = 400;
  summary[36][2] = 25.27856;

  const diamond = Array.from({ length: 9 }, () => []);
  diamond[0] = ["AED", 25.27856];
  diamond[1] = [null, "Total purchase value", 300];
  diamond[4] = ["Code", "Name", "Description", "Status", "Brand", "Place", "Diamond Carat", "Diamond Color", "Diamond Clarity", "Gold Carat", "Purchase Date", "/gm", "GM", "AED", "Total Amount", "Current price", "Difference", "Bill", "Certificate"];
  for (let i = 6; i < 9; i++) diamond[i] = [null, "Diamond " + i, "stud", "Y", "GRT", "Chennai", 1, "E-F", "VVS", 22, "01/01/2024", null, 2, null, 100, null, null, "Yes", null];

  const gold = Array.from({ length: 30 }, () => []);
  gold[0] = [null, 25.27856, "Current Gold price"];
  gold[1] = [null, "Total Grams", 31];
  gold[2] = [null, "Total purchase value", null, 2300];
  gold[5] = ["Code", "Name", "Description", "Brand", "Place", "Gold Carat", "Purchase Date", "/gm", "GM", "AED", "Total Amount", "Current price", "Difference", "Bill", "Certificate"];
  gold[6] = [null, "Digital Gold", "SafeGold", "SafeGold", "Online", 24, null, null, 8, null, 100, null, null, "Yes", null];
  for (let i = 7; i < 30; i++) gold[i] = [null, "Gold " + i, "coin", "GRT", "Chennai", 22, "01/01/2024", 100, 1, null, 100, null, null, null, null];

  const silver = Array.from({ length: 26 }, () => []);
  silver[0] = [25.27856, "Current Silver price", 165.1];
  silver[1] = ["Total purchase value", null, 400];
  silver[4] = ["Code", "Name", "Description", "Status", "Brand", "Place", "Silver Purity", "Purchase Date", "/gm", "GM", "AED", "Total Amount", "Current price", "Difference", "Bill", "Certificate"];
  silver[5] = [null, "Digital Silver", "SafeGold", "SafeGold", "Online", "SafeGold", 99.9, null, null, 51, null, 100, null, null, "Yes", null];
  for (let i = 6; i < 26; i++) silver[i] = [null, "Silver " + i, "coin", "Y", "GRT", "Chennai", null, "01/01/2024", 10, 2, null, 20, null, null, null, null];

  const exchanged = Array.from({ length: 25 }, () => []);
  for (let i = 5; i < 22; i++) exchanged[i] = [null, "Exchanged " + i];
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of [["Summary", summary], ["Diamond", diamond], ["Gold", gold], ["Silver", silver], ["Exchanged", exchanged]]) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(wb, { type: "array", bookType: "xlsx" });
}

test("jewellery workbook parser separates physical and digital records and excludes exchanged history", () => {
  const parsed = parseJewelleryWorkbook(makeWorkbook());
  assert.equal(parsed.items.length, 48);
  assert.deepEqual(parsed.counts, { diamond: 3, gold: 24, silver: 21, physical: 46, digital: 2 });
  assert.equal(parsed.exchangedCount, 17);
  assert.equal(parsed.totals.physicalPurchaseInrEquivalent.gold, 2300);
  assert.equal(parsed.totals.digitalPurchaseInrEquivalent.gold, 100);
  assert.equal(parsed.totals.physicalRecordedWeightG.gold, 23);
  assert.equal(parsed.totals.digitalRecordedWeightG.gold, 8);
  assert.equal(parsed.totals.physicalRecordedWeightG.silver, 40);
  assert.equal(parsed.totals.digitalRecordedWeightG.silver, 51);
  assert.equal(parsed.summaryDifference.gold, 0);
  assert.equal(parsed.summaryDifference.silver, 0);
  assert.equal(parsed.items.find((item) => item.label === "Digital Gold").physicality, "digital");
  for (const item of parsed.items) {
    for (const [field, value] of Object.entries(item)) {
      assert.notEqual(value, undefined, `undefined parser field: ${field} (${item.sourceSheet}:${item.sourceRowNumber})`);
    }
  }
  assert.equal(parsed.items.find((item) => item.label === "Silver 6").recordedPurity, null);
  assert.equal(parsed.items.find((item) => item.label === "Silver 6").weightBasis, "unspecified");
});

test("production import endpoint rejects non-production deployment", async () => {
  const request = new Request("https://assets.example/api/assets/jewellery/import", {
    method: "POST",
    headers: { Origin: "https://assets.example", "Content-Type": "multipart/form-data; boundary=x" },
    body: "--x--"
  });
  const response = await onRequest({ request, env: { APP_ENV: "preview", TRADING_DB: {} }, data: { identity: { email: "owner@example.test" } } });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "production_only" });
});

test("production import endpoint requires authenticated identity", async () => {
  const request = new Request("https://assets.example/api/assets/jewellery/import", {
    method: "POST",
    headers: { Origin: "https://assets.example", "Content-Type": "multipart/form-data; boundary=x" },
    body: "--x--"
  });
  const response = await onRequest({ request, env: { APP_ENV: "production", TRADING_DB: {} }, data: {} });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "authentication_required" });
});

test("production import reports a safe stage and constraint diagnostic when a D1 chunk fails", async () => {
  const bytes = new Uint8Array(makeWorkbook());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const fingerprint = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const workbook = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const form = new FormData();
  form.append("workbook", workbook, "Jewellery Details.xlsx");
  form.append("action", "commit");
  form.append("expectedSha256", fingerprint);
  form.append("confirmImport", "IMPORT_JEWELLERY_TO_PRODUCTION");
  const request = new Request("https://assets.example/api/assets/jewellery/import", {
    method: "POST",
    headers: { Origin: "https://assets.example" },
    body: form
  });
  const db = {
    prepare() {
      return {
        bind() {
          return {
            async first() { return { batch_id: "existing-batch", batch_status: "previewed" }; }
          };
        }
      };
    },
    async batch() { throw new Error("CHECK constraint failed: jewellery_items.weight_basis"); }
  };
  const key = Buffer.alloc(32, 7).toString("base64");
  const response = await onRequest({
    request,
    env: { APP_ENV: "production", TRADING_DB: db, ASSET_KEK_V1: key },
    data: { identity: { email: "owner@example.test" } }
  });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error, "jewellery_import_incomplete_retry_same_workbook");
  assert.deepEqual(body.diagnostic, { stage: "write_chunk_1", code: "check_constraint" });
});


test("production import classifies an invalid encryption key without exposing key material", async () => {
  const bytes = new Uint8Array(makeWorkbook());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const fingerprint = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const workbook = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const form = new FormData();
  form.append("workbook", workbook, "Jewellery Details.xlsx");
  form.append("action", "commit");
  form.append("expectedSha256", fingerprint);
  form.append("confirmImport", "IMPORT_JEWELLERY_TO_PRODUCTION");
  const request = new Request("https://assets.example/api/assets/jewellery/import", {
    method: "POST",
    headers: { Origin: "https://assets.example" },
    body: form
  });
  const db = {
    prepare() {
      return { bind() { return { async first() { return { batch_id: "existing-batch", batch_status: "previewed" }; } }; } };
    },
    async batch() { throw new Error("batch must not be reached when encryption preparation fails"); }
  };
  const response = await onRequest({
    request,
    env: { APP_ENV: "production", TRADING_DB: db, ASSET_KEK_V1: Buffer.alloc(16, 7).toString("base64") },
    data: { identity: { email: "owner@example.test" } }
  });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.deepEqual(body.diagnostic, { stage: "encrypt_fields", code: "encryption_key_invalid_length" });
  assert.equal(JSON.stringify(body).includes(Buffer.alloc(16, 7).toString("base64")), false);
});
