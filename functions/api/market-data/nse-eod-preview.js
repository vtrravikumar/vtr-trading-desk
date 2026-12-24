const MAX_BYTES = 12 * 1024 * 1024;
const REQUIRED = ["TradDt","BizDt","Sgmt","Src","FinInstrmId","ISIN","TckrSymb","SctySrs","ClsPric","PrvsClsgPric","TtlTradgVol"];
const FILENAME = /^BhavCopy_NSE_CM_0_0_0_(\d{8})_F_0000\.csv\.zip$/i;
const error = (code, status) => Response.json({ error: code }, { status });
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
  .map(value => value.toString(16).padStart(2, "0")).join("");

function parseCsv(text, sourceFilename) {
  const match = FILENAME.exec(sourceFilename);
  if (!match) throw new Error("invalid_final_bhavcopy_filename");
  const fileDate = match[1].replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error("empty_bhavcopy");
  const headers = lines[0].split(",").map(value => value.trim());
  if (REQUIRED.some(field => !headers.includes(field))) throw new Error("missing_required_columns");
  const indexes = Object.fromEntries(REQUIRED.map(field => [field, headers.indexOf(field)]));
  const rows = [], seen = new Set(), duplicates = new Set();
  for (let line = 1; line < lines.length; line += 1) {
    // NSE UDiFF fields used here are not expected to contain quoted commas.
    const cells = lines[line].split(",");
    const value = field => (cells[indexes[field]] || "").trim().replace(/^"|"$/g, "");
    if (value("Sgmt") !== "CM" || value("Src") !== "NSE") continue;
    const isin = value("ISIN").toUpperCase();
    if (!isin) continue;
    if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) throw new Error("invalid_isin");
    const duplicateKey = `${isin}:${value("SctySrs").toUpperCase()}`;
    if (seen.has(duplicateKey)) duplicates.add(duplicateKey);
    seen.add(duplicateKey);
    const date = value("TradDt");
    const close = Number(value("ClsPric"));
    const previousRaw = value("PrvsClsgPric");
    const previous = previousRaw ? Number(previousRaw) : null;
    const volume = Number(value("TtlTradgVol"));
    if (date !== fileDate) throw new Error("trade_date_mismatch");
    if (!value("TckrSymb") || !value("SctySrs") || !Number.isFinite(close) || close <= 0 ||
        (previous !== null && (!Number.isFinite(previous) || previous <= 0)) ||
        !Number.isSafeInteger(volume) || volume < 0) throw new Error("invalid_market_record");
    rows.push({ isin, symbol: value("TckrSymb").toUpperCase(), series: value("SctySrs").toUpperCase(),
      tradeDate: date, closePrice: close, previousClose: previous, volume,
      instrumentId: value("FinInstrmId") });
  }
  if (!rows.length) throw new Error("no_nse_cash_records");
  const isinCounts = new Map();
  for (const row of rows) isinCounts.set(row.isin, (isinCounts.get(row.isin) || 0) + 1);
  for (const row of rows) {
    const duplicateKey = `${row.isin}:${row.series}`;
    if (duplicates.has(duplicateKey)) row.duplicateIsin = true;
    if (isinCounts.get(row.isin) > 1) row.ambiguousSeries = true;
  }
  return rows;
}

export async function onRequestPost({ request, env, data }) {
  if (!["preview", "production"].includes(env.APP_ENV)) return error("unsupported_environment", 403);
  if (!data?.identity?.email || String(data.identity.email).toLowerCase() !== String(env.OWNER_EMAIL || "").toLowerCase()) return error("owner_authentication_required", 403);
  if (!data?.identity?.email) return error("authentication_required", 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return error("same_origin_required", 403);
  if (!env.TRADING_DB) return error("database_unavailable", 503);
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("multipart/form-data;")) return error("multipart_csv_required", 415);
  let form; try { form = await request.formData(); } catch { return error("invalid_multipart_body", 400); }
  const file = form.get("csv"), sourceFilename = form.get("sourceFilename");
  if (!file || typeof file.arrayBuffer !== "function" || typeof sourceFilename !== "string" ||
      form.getAll("csv").length !== 1 || [...form.keys()].some(key => !["csv","sourceFilename"].includes(key))) {
    return error("csv_and_source_filename_required", 400);
  }
  if (file.size < 10 || file.size > MAX_BYTES) return error("invalid_csv_size", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let rows;
  try { rows = parseCsv(new TextDecoder("utf-8", { fatal: true }).decode(bytes), sourceFilename); }
  catch (e) { return error(e.message || "invalid_bhavcopy", 422); }
  const sourceSha256 = await digest(bytes);
  const snapshot = await env.TRADING_DB.prepare(
    "SELECT snapshot_id, valuation_date FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1"
  ).first();
  if (!snapshot) return error("portfolio_snapshot_not_found", 404);
  const positions = (await env.TRADING_DB.prepare(
    "SELECT position_id, isin, quantity FROM portfolio_positions WHERE snapshot_id = ?"
  ).bind(snapshot.snapshot_id).all()).results || [];
  const results = rows.map(row => {
    const matches = positions.filter(position => (position.isin || "").toUpperCase() === row.isin);
    if (row.duplicateIsin) return { ...row, status: "duplicate_in_bhavcopy" };
    if (row.ambiguousSeries) return { ...row, status: "ambiguous_series_in_bhavcopy" };
    if (matches.length !== 1) return { ...row, status: matches.length ? "ambiguous" : "not_in_portfolio" };
    return { ...row, status: "matched", positionId: matches[0].position_id, quantity: matches[0].quantity };
  });
  return Response.json({
    status: "validated", environment: env.APP_ENV, snapshotId: snapshot.snapshot_id, portfolioStatementDate: snapshot.valuation_date, portfolioPositionCount: positions.length,
    priceDate: rows[0].tradeDate, sourceFilename, sourceSha256,
    matched: results.filter(row => row.status === "matched").length,
    exceptions: results.filter(row => row.status !== "matched").length,
    rows: results
  });
}
