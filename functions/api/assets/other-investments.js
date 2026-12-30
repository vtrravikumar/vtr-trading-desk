const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function onRequestGet({env,data}) {
 if(!data?.identity?.email)return json({error:"authentication_required"},401);
 if(!env.TRADING_DB)return json({error:"database_unavailable"},503);
 try {
  const rows=await env.TRADING_DB.prepare(`SELECT investment_id,investment_type,provider_name,product_name,display_label,lifecycle_status,
    start_date,maturity_date,currency,annual_interest_rate,current_balance,accrued_interest,maturity_amount,
    invested_amount,current_fund_value,sum_assured,premium_amount,premium_frequency,premiums_paid,
    premium_payment_term_years,policy_term_years,valuation_as_of,source_code,review_status
    FROM other_investment_assets WHERE lifecycle_status='active' ORDER BY investment_type,display_label`).all();
  const funds=await env.TRADING_DB.prepare(`SELECT fund_position_id,investment_id,fund_name,allocation_percent,units,nav,value_amount,nav_date
    FROM other_investment_fund_positions ORDER BY investment_id,fund_name`).all();
  const fundMap=new Map();
  for(const f of funds.results||[]){const a=fundMap.get(f.investment_id)||[];a.push({
   id:f.fund_position_id,name:f.fund_name,allocationPercent:Number(f.allocation_percent),
   units:f.units==null?null:Number(f.units),nav:f.nav==null?null:Number(f.nav),
   value:f.value_amount==null?null:Number(f.value_amount),navDate:f.nav_date});fundMap.set(f.investment_id,a);}
  const items=(rows.results||[]).map(r=>({
   id:r.investment_id,type:r.investment_type,provider:r.provider_name,product:r.product_name,label:r.display_label,
   startDate:r.start_date,maturityDate:r.maturity_date,currency:r.currency,
   annualInterestRate:r.annual_interest_rate==null?null:Number(r.annual_interest_rate),
   currentBalance:r.current_balance==null?null:Number(r.current_balance),
   accruedInterest:r.accrued_interest==null?null:Number(r.accrued_interest),
   maturityAmount:r.maturity_amount==null?null:Number(r.maturity_amount),
   investedAmount:r.investment_type==='fixed_deposit'?(r.current_balance==null?null:Number(r.current_balance)):(r.invested_amount==null?null:Number(r.invested_amount)),
   currentFundValue:r.current_fund_value==null?null:Number(r.current_fund_value),
   sumAssured:r.sum_assured==null?null:Number(r.sum_assured),
   premiumAmount:r.premium_amount==null?null:Number(r.premium_amount),
   premiumFrequency:r.premium_frequency,premiumsPaid:r.premiums_paid==null?null:Number(r.premiums_paid),
   premiumPaymentTermYears:r.premium_payment_term_years==null?null:Number(r.premium_payment_term_years),
   policyTermYears:r.policy_term_years==null?null:Number(r.policy_term_years),
   valuationAsOf:r.valuation_as_of,source:r.source_code,reviewStatus:r.review_status,
   funds:fundMap.get(r.investment_id)||[]
  }));
  const fixed=items.filter(x=>x.type==='fixed_deposit');
  const ulips=items.filter(x=>x.type==='ulip');
  const fdBalance=fixed.reduce((s,x)=>s+(x.currentBalance||0),0);
  const ulipValue=ulips.reduce((s,x)=>s+(x.currentFundValue||0),0);
  const invested=items.reduce((s,x)=>s+(x.investedAmount||0),0);
  return json({status:items.length?'ready':'empty',items,totals:{
   fixedDepositCount:fixed.length,fixedDepositCurrentBalance:fdBalance,
   accruedInterestDisplayed:fixed.reduce((s,x)=>s+(x.accruedInterest||0),0),
   fixedDepositMaturityAmount:fixed.reduce((s,x)=>s+(x.maturityAmount||0),0),
   ulipCount:ulips.length,ulipFundValue:ulipValue,ulipInvested:invested,
   ulipGain:ulipValue-invested,ulipReturnPercent:invested?((ulipValue-invested)/invested)*100:null,
   currentValue:fdBalance+ulipValue,investedKnown:invested
  },policy:{fdCurrentBalanceIncludesAccruedInterest:'unknown; accrued interest is displayed separately and not added to current balance',ulipSumAssuredExcluded:true,ulipReturn:'simple cumulative comparison; not XIRR'}});
 } catch {return json({error:"other_investments_unavailable"},503);}
}
export async function onRequest({request,env,data}) {
 if(request.method!=='GET')return json({error:'method_not_allowed'},405);
 return onRequestGet({env,data});
}
