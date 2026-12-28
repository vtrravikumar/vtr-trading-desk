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
  assert.match(source,/try\\s*\\{\\s*await env\\.ASSET_EVIDENCE_BUCKET\\.delete\\(objectKey\\);\\s*\\} catch\\(cleanupError\\)/);
  assert.match(source,/throw error;\\s*\\}\\s*return json/);
  assert.match(source,/databaseErrorCode:stage==="d1_batch"\\?safeDatabaseErrorCode\\(error\\):undefined/);
  assert.doesNotMatch(source,/console\\.error\\([^;]*error\\.message/);
});
