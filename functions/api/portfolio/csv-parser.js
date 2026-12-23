const REQUIRED = ["symbol","isin","quantity","average_buy_price","ltp","current_value","pnl","pnl_percent"];
function splitCsvLine(line) {
  const cells=[]; let value="", quoted=false;
  for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quoted&&line[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if(c===","&&!quoted){cells.push(value.trim());value="";}else value+=c;}
  if(quoted)throw new Error("unterminated_csv_quote");cells.push(value.trim());return cells;
}
export function parsePortfolioCsv(text) {
  if(typeof text!=="string"||text.length>2_000_000)throw new Error("invalid_csv_size");
  const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(line=>line.trim());
  if(lines.length<2||lines.length>2001)throw new Error("invalid_csv_rows");
  const headers=splitCsvLine(lines[0]).map(x=>x.toLowerCase().replace(/\s+/g,"_"));
  if(new Set(headers).size!==headers.length||REQUIRED.some(x=>!headers.includes(x)))throw new Error("csv_columns_invalid");
  const rows=lines.slice(1).map((line,index)=>{const cells=splitCsvLine(line);if(cells.length!==headers.length)return {line:index+2,status:"invalid",reason:"column_count_mismatch"};const raw=Object.fromEntries(headers.map((h,i)=>[h,cells[i]]));const symbol=(raw.symbol||"").toUpperCase().replace(/[^A-Z0-9&-]/g,"");const isin=(raw.isin||"").toUpperCase().replace(/\s/g,"");const numbers={};for(const key of REQUIRED.filter(x=>x!=="symbol"&&x!=="isin")){const v=raw[key].replace(/[₹,%\s]/g,"");numbers[key]=v===""?null:Number(v);}if(!symbol||! /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)||Object.values(numbers).some(v=>v===null||!Number.isFinite(v))||numbers.quantity<=0||numbers.average_buy_price<=0||numbers.ltp<0||numbers.current_value<0)return {line:index+2,symbol,status:"invalid",reason:"invalid_symbol_or_numeric_value"};return {line:index+2,symbol,isin,...numbers};});
  const counts=new Map();for(const row of rows)if(row.isin)counts.set(row.isin,(counts.get(row.isin)||0)+1);
  return rows.map(row=>counts.get(row.isin)>1?{...row,status:"duplicate",reason:"duplicate_isin"}:row);
}
