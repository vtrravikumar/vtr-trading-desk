const POWERGRID_INVIT_ISIN = "INE0GGX23010";

export function assetClassForIsin(isin) {
  if (isin === POWERGRID_INVIT_ISIN) return "invit";
  if (typeof isin === "string" && isin.startsWith("INF")) return "etf";
  return "equity";
}

export function resolveNseSymbol(position) {
  if (position?.isin === POWERGRID_INVIT_ISIN) return "PGINVIT";
  return typeof position?.nse_symbol === "string" && position.nse_symbol.trim()
    ? position.nse_symbol.trim().toUpperCase() : null;
}

export function buildInstrumentRegistryPlan(positions) {
  if (!Array.isArray(positions)) throw new TypeError("positions_required");
  const seen = new Set();
  return positions.map((position) => {
    const isin = String(position?.isin || "").toUpperCase();
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) throw new Error("invalid_position_isin");
    if (seen.has(isin)) throw new Error("duplicate_position_isin");
    seen.add(isin);
    if (!Number.isFinite(Number(position.quantity)) || Number(position.quantity) <= 0) throw new Error("invalid_position_quantity");
    const symbol = resolveNseSymbol({ ...position, isin });
    if (!symbol) throw new Error("unresolved_nse_symbol");
    return {
      isin,
      symbol,
      instrumentName: String(position.instrument_name || "").trim() || null,
      assetClass: assetClassForIsin(isin),
      exchange: "NSE"
    };
  });
}
