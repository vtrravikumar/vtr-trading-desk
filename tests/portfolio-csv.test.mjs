import test from "node:test";
import assert from "node:assert/strict";
import { parsePortfolioCsv } from "../functions/api/portfolio/csv-parser.js";
const header="symbol,isin,quantity,average_buy_price,ltp,current_value,pnl,pnl_percent";
test("parses valid HDFC SKY AI analysis rows and normalises symbols",()=>{
 const rows=parsePortfolioCsv(header+"\nSTUDDS,INE00Q601028,100,487.02,447.60,44760,-3942,-8.09");
 assert.equal(rows.length,1);assert.equal(rows[0].symbol,"STUDDS");assert.equal(rows[0].isin,"INE00Q601028");assert.equal(rows[0].quantity,100);assert.equal(rows[0].average_buy_price,487.02);
});
test("flags duplicate symbols instead of silently choosing one",()=>{
 const rows=parsePortfolioCsv(header+"\nBEL,INE263A01024,10,100,110,1100,100,10\nBEL,INE263A01024,10,100,110,1100,100,10");
 assert.deepEqual(rows.map(x=>x.status),["duplicate","duplicate"]);
});
test("rejects missing columns, malformed numeric values and invalid row shape",()=>{
 assert.throws(()=>parsePortfolioCsv("symbol,quantity\nBEL,1"),/csv_columns_invalid/);
 assert.equal(parsePortfolioCsv(header+"\nBEL,INE263A01024,ten,100,110,1100,100,10")[0].status,"invalid");
 assert.equal(parsePortfolioCsv(header+"\nBEL,INE263A01024,1,100,110")[0].reason,"column_count_mismatch");
});
test("parses valid rows without silently changing numeric values",()=>{
 const rows=parsePortfolioCsv(header+"\nABC,INE000A01011,2,10.5,11,22,1,5");
 assert.equal(rows[0].symbol,"ABC");assert.equal(rows[0].current_value,22);
});
