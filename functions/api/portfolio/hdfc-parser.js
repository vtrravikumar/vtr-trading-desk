import * as pdfjs from "pdfjs-serverless";

const MAX_PAGES = 40;
const MAX_EXTRACTED_CHARS = 2 * 1024 * 1024;
const DATE_RE = /Holding Statement As on\s+(\d{1,2}-[A-Za-z]{3}-\d{4})/i;
const TOTAL_RE = /Total Value\s*\(Rs\.\)\s*of Holdings\s*:\s*([\d,]+(?:\.\d+)?)/i;
const ROW_RE = /^\s*(\d+)\s+(.+?)\s+([A-Z0-9]{12})\s+(.+?)\s*$/;
const NUMBER_RE = /^\d+(?:,\d{3})*(?:\.\d+)?$/;

export class StatementParseError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function amount(value) {
  if (!NUMBER_RE.test(value)) throw new StatementParseError("invalid_numeric_field");
  const parsed = Number(value.replaceAll(",", ""));
  if (!Number.isFinite(parsed) || parsed < 0) throw new StatementParseError("invalid_numeric_field");
  return parsed;
}

function extractLines(items) {
  const rows = [];
  for (const item of items) {
    if (typeof item.str !== "string" || !item.str.trim()) continue;
    const y = Number(item.transform?.[5] ?? 0);
    const x = Number(item.transform?.[4] ?? 0);
    let row = rows.find((candidate) => Math.abs(candidate.y - y) <= 2);
    if (!row) { row = { y, items: [] }; rows.push(row); }
    row.items.push({ x, str: item.str });
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) => row.items.sort((a, b) => a.x - b.x).map((item) => item.str).join(" ").replace(/\s+/g, " ").trim());
}

export async function extractHdfcStatement(pdfBytes) {
  if (!(pdfBytes instanceof Uint8Array) || pdfBytes.length < 8 ||
      new TextDecoder().decode(pdfBytes.slice(0, 5)) !== "%PDF-") {
    throw new StatementParseError("invalid_pdf");
  }
  let document;
  try {
    const loading = pdfjs.getDocument({
      data: pdfBytes,
      disableFontFace: true,
      useSystemFonts: false,
      isEvalSupported: false,
      useWorkerFetch: false,
      stopAtErrors: true,
      verbosity: 0
    });
    document = await loading.promise;
    if (document.numPages < 1 || document.numPages > MAX_PAGES) {
      throw new StatementParseError("invalid_page_count");
    }
    const lines = [];
    let charCount = 0;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageLines = extractLines(content.items);
      charCount += pageLines.reduce((sum, line) => sum + line.length, 0);
      if (charCount > MAX_EXTRACTED_CHARS) throw new StatementParseError("extracted_text_too_large");
      lines.push(...pageLines);
      page.cleanup();
    }
    return parseHdfcText(lines.join("\n"));
  } catch (error) {
    if (error instanceof StatementParseError) throw error;
    throw new StatementParseError("pdf_unreadable");
  } finally {
    try { await document?.destroy(); } catch { /* best-effort cleanup */ }
  }
}

export function parseHdfcText(text) {
  if (typeof text !== "string" || !text.trim()) throw new StatementParseError("empty_pdf_text");
  const dateMatch = DATE_RE.exec(text);
  if (!dateMatch) throw new StatementParseError("statement_date_not_found");
  const dateParts = dateMatch[1].split("-");
  const monthNames = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  const month = monthNames.indexOf(dateParts[1].toLowerCase()) + 1;
  const day = Number(dateParts[0]);
  const year = Number(dateParts[2]);
  const statementDate = new Date(Date.UTC(year, month - 1, day));
  if (!month || statementDate.getUTCDate() !== day || statementDate.getUTCMonth() !== month - 1) {
    throw new StatementParseError("invalid_statement_date");
  }
  const totalMatch = TOTAL_RE.exec(text);
  if (!totalMatch) throw new StatementParseError("statement_total_not_found");
  const reportedTotal = amount(totalMatch[1]);
  const positions = [];
  const exceptions = [];
  const seenSerials = new Set();
  const seenIsins = new Set();
  let expectedSerial = 1;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!/^\s*\d+\s+/.test(line)) continue;
    const match = ROW_RE.exec(line);
    if (!match) { exceptions.push({ code: "unparsed_holding_row", line: index + 1 }); continue; }
    const serial = Number(match[1]);
    const isin = match[3];
    if (seenSerials.has(serial)) { exceptions.push({ code: "duplicate_source_row", line: index + 1 }); continue; }
    seenSerials.add(serial);
    if (serial !== expectedSerial) exceptions.push({ code: "missing_source_rows", line: index + 1 });
    expectedSerial = serial + 1;
    if (seenIsins.has(isin)) { exceptions.push({ code: "duplicate_isin", line: index + 1 }); continue; }
    seenIsins.add(isin);
    const fields = match[4].trim().split(/\s+/);
    if (fields.length !== 11) { exceptions.push({ code: "unparsed_holding_row", line: index + 1 }); continue; }
    let values;
    try { values = fields.map(amount); }
    catch { exceptions.push({ code: "invalid_numeric_field", line: index + 1 }); continue; }
    const [current, free, frozen, pledgeSetup, pledged, lockin, earmark,
      pendingDemat, pendingRemat, closingPrice, marketValue] = values;
    positions.push({
      source_row: serial,
      instrument_name: match[2].trim().replace(/-EQ$/i, ""),
      isin,
      quantity_current: current,
      quantity_free: free,
      quantity_frozen: frozen,
      quantity_pledge_setup: pledgeSetup,
      quantity_pledged: pledged,
      quantity_lockin: lockin,
      quantity_earmarked: earmark,
      quantity_pending_demat: pendingDemat,
      quantity_pending_remat: pendingRemat,
      closing_price_inr: closingPrice,
      market_value_inr: marketValue
    });
  }
  if (!positions.length) exceptions.push({ code: "no_holdings_found" });
  const calculatedTotal = positions.reduce((sum, position) => sum + position.market_value_inr, 0);
  const difference = calculatedTotal - reportedTotal;
  if (Math.abs(difference) > 0.01) exceptions.push({ code: "reported_total_mismatch" });
  if (exceptions.length) throw new StatementParseError("statement_reconciliation_failed");
  return {
    valuation_date: statementDate.toISOString().slice(0, 10),
    reported_total_value_inr: Number(reportedTotal.toFixed(2)),
    calculated_total_value_inr: Number(calculatedTotal.toFixed(2)),
    positions
  };
}
