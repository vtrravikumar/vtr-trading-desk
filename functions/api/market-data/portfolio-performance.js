const fail = (error,status) => Response.json({error},{status});
const PERIODS = [{key:"1m",days:30},{key:"3m",days:91},{key:"6m",days:182},{key:"1y",days:365},{key:"3y",days:1095},{key:"5y",days:1826}];
const pct = (a,b) => b > 0 ? (a / b - 1) * 100 : null;
function metrics(rows,asOf) {
  if (!rows.length) return null;
  const first=rows[0],last=rows[rows.length-1];
  let peak=Number(first.close_price),maxDrawdown=0,high=-Infinity,low=Infinity;
  for (const row of rows) {
    const close=Number(row.close_price),hi=Number(row.high_price),lo=Number(row.low_price);
    if (![close,hi,lo].every(Number.isFinite) || close<=0 || hi<=0 || lo<=0) return null;
    peak=Math.max(peak,close);
    maxDrawdown=Math.min(maxDrawdown,(close/peak-1)*100);
    high=Math.max(high,hi);low=Math.min(low,lo);
  }
  const returns={};
  for(const period of PERIODS) {
    const cutoff=new Date(new Date(asOf+"T00:00:00Z").getTime()-period.days*86400000).toISOString().slice(0,10);
    const base=rows.find(row=>row.candle_date>=cutoff);
    returns[period.key]=base?pct(Number(last.close_price),Number(base.close_price)):null;
  }
  return {firstDate:first.candle_date,lastDate:last.candle_date,candleCount:rows.length,
    latestClose:Number(last.close_price),periodHigh:high,periodLow:low,
    maxDrawdownPercent:maxDrawdown,returns};
}
export async function onRequestGet({request,env,data}) {
  if(!data?.identity?.email)return fail("authentication_required",401);
  const origin=request.headers.get("Origin");
  if((origin&&origin!==new URL(request.url).origin)||request.headers.get("Sec-Fetch-Site")!=="same-origin")return fail("same_origin_required",403);
  if(!env.TRADING_DB)return fail("database_unavailable",503);
  try {
    const holdings=await env.TRADING_DB.prepare(`
      SELECT p.isin,COALESCE(i.symbol,p.symbol) AS symbol,
        COALESCE(i.instrument_name,p.instrument_name) AS instrument_name,p.quantity
      FROM portfolio_positions p JOIN portfolio_instruments i ON i.isin=p.isin
      WHERE p.snapshot_id=(SELECT snapshot_id FROM portfolio_snapshots ORDER BY captured_at DESC,created_at DESC LIMIT 1)
        AND p.quantity>0 AND i.exchange='NSE' AND i.instrument_status='active'
      ORDER BY COALESCE(i.symbol,p.symbol),p.isin
    `).all();
    const positions=holdings?.results||[];
    const results=[];
    for(const position of positions) {
      const key="NSE_EQ|"+position.isin;
      const candles=await env.TRADING_DB.prepare(`
        SELECT candle_date,high_price,low_price,close_price
        FROM upstox_daily_candles WHERE instrument_key=?
        ORDER BY candle_date ASC
      `).bind(key).all();
      const rows=candles?.results||[];
      const asOf=rows.at(-1)?.candle_date;
      results.push({isin:position.isin,instrumentKey:key,symbol:position.symbol,
        instrumentName:position.instrument_name,quantity:Number(position.quantity),
        history:rows.length?metrics(rows,asOf):null,
        coverage:rows.length?{status:"available",firstDate:rows[0].candle_date,lastDate:asOf,count:rows.length}:{status:"unavailable",firstDate:null,lastDate:null,count:0}});
    }
    return Response.json({provider:"upstox",basis:"daily_close_price_only",snapshotScope:"latest_active_portfolio_positions",
      generatedAt:new Date().toISOString(),count:results.length,positions:results,
      disclaimer:"Historical price returns exclude dividends, corporate actions, transaction cash flows and changes in holding quantity. They are not portfolio P&L or official NSE EOD valuations. Maximum drawdown is close-to-close peak-to-trough."});
  } catch(error) {
    console.error("Portfolio historical performance unavailable",{type:error?.name||"Error"});
    return fail("historical_performance_unavailable",503);
  }
}
