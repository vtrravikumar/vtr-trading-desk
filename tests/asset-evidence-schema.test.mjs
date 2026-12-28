import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { safeDatabaseErrorCode } from "../functions/api/assets/evidence/index.js";

test("evidence migration models shared documents without replacing the document register", async()=>{
  const sql=await readFile(new URL("../migrations/0015_asset_evidence_many_to_many.sql",import.meta.url),"utf8");
  assert.match(sql,/CREATE TABLE IF NOT EXISTS asset_evidence_links/);
  assert.match(sql,/UNIQUE\(document_id, asset_id\)/);
  assert.match(sql,/REFERENCES asset_evidence_documents\(document_id\)/);
  assert.match(sql,/REFERENCES household_assets\(asset_id\)/);
  assert.doesNotMatch(sql,/DROP TABLE|DELETE FROM asset_evidence_documents/i);
});

test("evidence APIs encrypt before R2 and do not expose public object URLs", async()=>{
  const source=await readFile(new URL("../functions/api/assets/evidence/index.js",import.meta.url),"utf8");
  assert.match(source,/encryptSensitiveField\(b64\(bytes\)/);
  assert.match(source,/ASSET_EVIDENCE_BUCKET\.put/);
  assert.match(source,/ASSET_EVIDENCE_BUCKET\.delete/);
  assert.match(source,/same_origin_required/);
  assert.match(source,/MAX_FILE_BYTES/);
  assert.match(source,/detectType/);
  assert.doesNotMatch(source,/https?:\/\//);
});

test("unlink removes only the relationship and reports document retained", async()=>{
  const source=await readFile(new URL("../functions/api/assets/evidence/links.js",import.meta.url),"utf8");
  assert.match(source,/DELETE FROM asset_evidence_links WHERE document_id=\? AND asset_id=\?/);
  assert.match(source,/documentRetained:true/);
  assert.doesNotMatch(source,/DELETE FROM asset_evidence_documents|ASSET_EVIDENCE_BUCKET\.delete/);
});

test("D1 upload diagnostics expose only allowlisted SQLite error categories",()=>{
  assert.equal(safeDatabaseErrorCode({message:"D1_ERROR: constraint failed (SQLITE_CONSTRAINT_UNIQUE)"}),"SQLITE_CONSTRAINT_UNIQUE");
  assert.equal(safeDatabaseErrorCode({code:"SQLITE_CONSTRAINT_FOREIGNKEY"}),"SQLITE_CONSTRAINT_FOREIGNKEY");
  assert.equal(safeDatabaseErrorCode({message:"private row value must never be logged"}),"UNCLASSIFIED");
});

test("D1 batch failure remains primary when R2 cleanup fails",async()=>{
  const source=await readFile(new URL("../functions/api/assets/evidence/index.js",import.meta.url),"utf8");
  assert.ok(source.includes("catch(cleanupError)"));
  assert.ok(source.includes("throw error;"));
  assert.ok(source.includes("databaseErrorCode:diagnosticCode||undefined"));
  assert.ok(!source.includes("error.message}"));
});

test("owner upload response returns only the safe D1 diagnostic category",async()=>{
  const source=await readFile(new URL("../functions/api/assets/evidence/index.js",import.meta.url),"utf8");
  assert.match(source,/diagnosticCode=stage==="d1_batch"\?safeDatabaseErrorCode\(error\):null/);
  assert.match(source,/stage==="d1_batch"\?\{diagnosticCode\}:\{\}/);
  assert.doesNotMatch(source,/diagnosticCode:.*error\.message/);
});

test("jewellery upload UI preserves and displays the safe D1 diagnostic category",async()=>{
  const source=await readFile(new URL("../dashboard/jewellery.html",import.meta.url),"utf8");
  assert.match(source,/error\.diagnosticCode=d\.diagnosticCode/);
  assert.match(source,/Upload failed at D1 batch:/);
});

test("encrypted filename and metadata envelopes are serialized before D1 text binding",async()=>{
  const source=await readFile(new URL("../functions/api/assets/evidence/index.js",import.meta.url),"utf8");
  assert.match(source,/\.bind\(documentId,objectKey,JSON\.stringify\(filenameEnvelope\),JSON\.stringify\(metadataEnvelope\),documentType/);
  assert.match(source,/JSON\.parse\(value\)/);
});


test("shared evidence upload and link APIs accept active real estate properties as well as jewellery",async()=>{
 const upload=await readFile(new URL("../functions/api/assets/evidence/index.js",import.meta.url),"utf8");
 const links=await readFile(new URL("../functions/api/assets/evidence/links.js",import.meta.url),"utf8");
 assert.match(upload,/module IN \('jewellery','real_estate'\) AND lifecycle_status='active'/);
 assert.match(links,/module IN \('jewellery','real_estate'\) AND lifecycle_status='active'/);
 assert.doesNotMatch(upload,/module='jewellery' AND lifecycle_status='active'/);
});
