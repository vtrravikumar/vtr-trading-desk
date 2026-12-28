const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function onRequestGet({env,data}) {
 if(!data?.identity?.email)return json({error:"authentication_required"},{status:401});
 if(!env.TRADING_DB)return json({error:"database_unavailable"},{status:503});
 try {
  const rows=await env.TRADING_DB.prepare(`SELECT a.asset_id,a.asset_class,a.lifecycle_status,a.created_at,j.jewellery_item_id,j.subtype,j.physicality,j.display_label_envelope,j.recorded_weight_g,j.weight_basis,j.recorded_purity,j.purchase_amount,j.purchase_currency,j.source_sheet,j.source_row_number,e.event_id,e.event_type,e.effective_date,e.amount,e.currency,e.related_asset_id
   FROM household_assets a JOIN jewellery_items j ON j.asset_id=a.asset_id
   LEFT JOIN asset_events e ON e.asset_id=a.asset_id AND e.event_type IN ('sold','exchanged_out')
   WHERE a.module='jewellery' AND a.lifecycle_status IN ('disposed','exchanged','archived')
   ORDER BY COALESCE(e.effective_date,a.created_at) DESC,a.created_at DESC`).all();
  return json({items:rows.results||[]});
 } catch {return json({error:"jewellery_history_unavailable"},{status:503});}
}
export async function onRequest({request,env,data}) {if(request.method!=="GET")return new Response(null,{status:405,headers:{Allow:"GET"}});return onRequestGet({env,data});}
