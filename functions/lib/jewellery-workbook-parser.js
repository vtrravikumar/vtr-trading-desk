import * as XLSX from "@stackline/xlsx";

const SHEET_CONFIG = {
  Diamond: { headerRow: 5, startRow: 7, subtype: "diamond" },
  Gold: { headerRow: 6, startRow: 7, subtype: "gold" },
  Silver: { headerRow: 5, startRow: 6, subtype: "silver" }
};

function cleanText(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}
function numeric(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function parseDate(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = XLSX.SSF.parse_date_code(value);
    if (date) return new Date(Date.UTC(date.y, date.m - 1, date.d)).toISOString().slice(0, 10);
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  let match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (match) {
    const [, d, m, y] = match;
    const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    if (date.getUTCFullYear() === Number(y) && date.getUTCMonth() === Number(m) - 1 && date.getUTCDate() === Number(d)) return date.toISOString().slice(0, 10);
    return null;
  }
  const parsed = new Date(text);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : null;
}
function isDigital(name, brand, description) {
  return [name, brand, description].some((value) => /safegold/i.test(String(value || ""))) ||
    /digital/i.test(String(name || ""));
}
function sourceRowObject(row) {
  return row.map((value) => value instanceof Date ? value.toISOString().slice(0, 10) : value ?? null);
}

export function parseJewelleryWorkbook(bytes) {
  const workbook = XLSX.read(bytes, { type: "array", cellDates: true, raw: true });
  const required = ["Summary", "Diamond", "Gold", "Silver", "Exchanged"];
  for (const name of required) {
    if (!workbook.Sheets[name]) throw new Error("workbook_sheet_missing");
  }

  const summaryRows = XLSX.utils.sheet_to_json(workbook.Sheets.Summary, { header: 1, raw: true, defval: null });
  const fxRate = numeric(summaryRows?.[36]?.[2]);
  const items = [];
  const counts = { diamond: 0, gold: 0, silver: 0, physical: 0, digital: 0 };
  const totals = {
    physicalPurchaseInrEquivalent: { diamond: 0, gold: 0, silver: 0 },
    digitalPurchaseInrEquivalent: { diamond: 0, gold: 0, silver: 0 },
    physicalRecordedWeightG: { diamond: 0, gold: 0, silver: 0 },
    digitalRecordedWeightG: { diamond: 0, gold: 0, silver: 0 },
    diamondCarat: 0,
    aedPurchase: 0,
    aedRows: 0
  };
  const exceptions = [];

  for (const [sheetName, config] of Object.entries(SHEET_CONFIG)) {
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: true, defval: null });
    const header = rows[config.headerRow - 1] || [];
    if (cleanText(header[1]) !== "Name") throw new Error("workbook_header_mismatch");
    for (let index = config.startRow - 1; index < rows.length; index++) {
      const row = rows[index] || [];
      const name = cleanText(row[1]);
      if (!name) continue;
      let description = null, brand = null, place = null, purity = null, purchaseDate = null, recordedWeight = null, stoneCarat = null, diamondColour = null, diamondClarity = null, metalKarat = null, aedAmount = null, inrAmount = null, billClaim = null, certificateClaim = null;
      if (sheetName === "Diamond") {
        description = cleanText(row[2]); brand = cleanText(row[4]); place = cleanText(row[5]);
        stoneCarat = numeric(row[6]); diamondColour = cleanText(row[7]); diamondClarity = cleanText(row[8]);
        metalKarat = numeric(row[9]); purchaseDate = parseDate(row[10]); recordedWeight = numeric(row[12]);
        aedAmount = numeric(row[13]); inrAmount = numeric(row[14]); billClaim = cleanText(row[17]); certificateClaim = cleanText(row[18]);
      } else if (sheetName === "Gold") {
        description = cleanText(row[2]); brand = cleanText(row[3]); place = cleanText(row[4]);
        metalKarat = numeric(row[5]); purchaseDate = parseDate(row[6]); recordedWeight = numeric(row[8]);
        aedAmount = numeric(row[9]); inrAmount = numeric(row[10]); billClaim = cleanText(row[13]); certificateClaim = cleanText(row[14]);
      } else {
        description = cleanText(row[2]); brand = cleanText(row[4]); place = cleanText(row[5]);
        purity = cleanText(row[6]); purchaseDate = parseDate(row[7]); recordedWeight = numeric(row[9]);
        aedAmount = numeric(row[10]); inrAmount = numeric(row[11]); billClaim = cleanText(row[14]); certificateClaim = cleanText(row[15]);
      }
      const digital = isDigital(name, brand, description);
      const purchaseAmount = aedAmount != null && aedAmount > 0 ? aedAmount : inrAmount;
      const purchaseCurrency = aedAmount != null && aedAmount > 0 ? "AED" : (inrAmount != null ? "INR" : null);
      const historicalInrEquivalent = inrAmount ?? (purchaseCurrency === "INR" ? purchaseAmount : null);
      const historicalFxRate = purchaseCurrency === "AED" ? fxRate : null;
      const flags = [];
      if (!purchaseDate) flags.push("purchase_date_missing_or_unparsed");
      if (recordedWeight == null) flags.push("recorded_weight_missing");
      if (sheetName === "Silver" && !purity) flags.push("silver_purity_missing");
      if (sheetName === "Diamond" && (!stoneCarat || !diamondColour || !diamondClarity)) flags.push("diamond_quality_incomplete");
      if (billClaim) flags.push("bill_claim_unverified");
      if (certificateClaim) flags.push("certificate_claim_unverified");
      flags.push("weight_basis_unspecified", "ownership_unassigned", "evidence_not_linked");
      const sourcePayload = {
        sheet: sheetName, row: index + 1, raw: sourceRowObject(row),
        place, billClaim, certificateClaim, sourceFxRate: fxRate
      };
      const item = {
        subtype: config.subtype,
        physicality: digital ? "digital" : "physical",
        label: name, description, brand,
        recordedWeightG: recordedWeight,
        weightBasis: "unspecified",
        metalType: config.subtype === "diamond" ? "gold" : config.subtype,
        metalKarat: metalKarat,
        silverFineness: null,
        stoneCarat,
        diamondColour, diamondClarity,
        recordedPurity: purity || (metalKarat != null ? `${metalKarat}K` : null),
        purchaseAmount, purchaseCurrency, purchaseDate,
        historicalFxRate, historicalInrEquivalent,
        sourceSheet: sheetName, sourceRowNumber: index + 1,
        qualityFlags: flags, sourcePayload
      };
      items.push(item);
      counts[config.subtype]++;
      counts[digital ? "digital" : "physical"]++;
      if (historicalInrEquivalent != null) totals[digital ? "digitalPurchaseInrEquivalent" : "physicalPurchaseInrEquivalent"][config.subtype] += historicalInrEquivalent;
      if (recordedWeight != null) totals[digital ? "digitalRecordedWeightG" : "physicalRecordedWeightG"][config.subtype] += recordedWeight;
      if (stoneCarat != null) totals.diamondCarat += stoneCarat;
      if (purchaseCurrency === "AED") { totals.aedPurchase += purchaseAmount; totals.aedRows++; }
    }
  }

  const exchangedRows = XLSX.utils.sheet_to_json(workbook.Sheets.Exchanged, { header: 1, raw: true, defval: null });
  const exchangedCount = exchangedRows.slice(5).filter((row) => cleanText(row?.[1])).length;
  const summary = {
    diamond: numeric(summaryRows?.[27]?.[4]),
    gold: numeric(summaryRows?.[28]?.[4]),
    silver: numeric(summaryRows?.[29]?.[4])
  };
  const summaryDifference = {
    diamond: Number((totals.physicalPurchaseInrEquivalent.diamond - (summary.diamond || 0)).toFixed(2)),
    gold: Number((totals.physicalPurchaseInrEquivalent.gold - (summary.gold || 0)).toFixed(2)),
    silver: Number((totals.physicalPurchaseInrEquivalent.silver - (summary.silver || 0)).toFixed(2))
  };
  if (Math.abs(summaryDifference.silver) > 0.02) exceptions.push({ code: "silver_summary_mismatch", differenceInr: summaryDifference.silver });
  if (items.length !== 48 || exchangedCount !== 17) exceptions.push({ code: "source_row_count_unexpected", currentRows: items.length, exchangedRows: exchangedCount });
  return {
    mappingVersion: "jewellery-workbook-v1",
    items, counts, totals, exchangedCount, summary, summaryDifference, exceptions
  };
}
