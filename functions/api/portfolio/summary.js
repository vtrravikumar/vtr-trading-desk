export async function onRequestGet({ env }) {
  if (!env.TRADING_DB) {
    return Response.json({
      status: "not_configured",
      complete: false,
      message: "Portfolio database is not connected."
    }, { status: 503 });
  }
  const row = await env.TRADING_DB.prepare(
    "SELECT snapshot_id, valuation_date, captured_at, total_equity_value, completeness_status FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1"
  ).first();
  if (!row) {
    return Response.json({
      status: "empty",
      complete: false,
      message: "No reconciled portfolio snapshot is available."
    });
  }
  return Response.json({
    status: row.completeness_status,
    complete: row.completeness_status === "complete",
    snapshot: {
      id: row.snapshot_id,
      valuationDate: row.valuation_date,
      capturedAt: row.captured_at,
      equityValue: row.total_equity_value
    }
  });
}
