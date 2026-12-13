// Owner-only, read-only commercial dashboard. No customer names, phones or raw
// browsing identifiers are returned. Do not trust the organization in the browser.
const BASE='https://nygjkojgvbdhemvfsqug.supabase.co';
const PUBLIC_KEY='sb_publishable_JUerwqtWX-b7s8vF-O3KJw_e9Vo56HO';
const TEST_QUOTE='WEB-261021-5A849C';
const reply=(res,status,data)=>res.status(status).json(data);
const validId=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const day=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const cents=n=>Math.round(Number(n||0)*100);
const STEPS=['page_view','pricing_estimate_view','configurator_started','cart_add','cart_view','shipping_option_selected','checkout_attempt','cart_checkout_started'];
export function summarize({orders,quotes,payments,events,now}){
 const qmap=new Map(quotes.map(q=>[q.id,q]));
 const paidIds=new Set(payments.filter(p=>p.reconciliation_status==='applied').map(p=>p.quote_id));
 const paid=orders.filter(o=>o.payment_status==='paid'&&paidIds.has(o.quote_id)&&qmap.has(o.quote_id)&&qmap.get(o.quote_id).code!==TEST_QUOTE);
 const byDay=new Map(),channels=new Map(),steps=new Map(STEPS.map(k=>[k,new Set()]));
 for(const event of events){
  if(!event.session_id)continue;
  steps.get(event.event_type)?.add(event.session_id);
  if(event.event_type==='page_view'){
   const source=['google','bing','instagram','facebook','meta','direct'].includes(event.source)?event.source:'other';
   if(!channels.has(source))channels.set(source,new Set());
   channels.get(source).add(event.session_id);
  }
 }
 let gross=0,products=0,freight=0;
 for(const o of paid){
  const q=qmap.get(o.quote_id),d=day(o.paid_at);
  gross+=cents(o.amount_paid);products+=cents(q.subtotal);freight+=cents(q.freight);
  const a=byDay.get(d)||{date:d,orders:0,gross_cents:0};a.orders++;a.gross_cents+=cents(o.amount_paid);byDay.set(d,a);
 }
 return {as_of:now.toISOString(),period_days:30,paid_orders:paid.length,gross_cents:gross,products_cents:products,freight_cents:freight,
  sessions:steps.get('page_view').size,steps:STEPS.map(key=>({key,sessions:steps.get(key).size})),
  channels:[...channels].map(([source,ids])=>({source,sessions:ids.size})).sort((a,b)=>b.sessions-a.sessions),
  days:[...byDay.values()].sort((a,b)=>a.date.localeCompare(b.date)),
  events_count:events.length,last_event:events.reduce((last,e)=>!last||e.occurred_at>last?e.occurred_at:last,null)};
}
async function request(path,headers,options={}){
 const r=await fetch(BASE+path,{...options,headers,signal:AbortSignal.timeout(12000),redirect:'error'});
 return r;
}
async function rows(table,params,headers){
 const out=[];
 // Explicit cap; never display a truncated result as complete.
 for(let offset=0;offset<5000;offset+=500){
  const q=new URLSearchParams({...params,limit:'500',offset:String(offset)});
  const r=await request('/rest/v1/'+table+'?'+q,headers);
  if(!r.ok)throw Error('data_unavailable');
  const a=await r.json();
  if(!Array.isArray(a)||a.length>500)throw Error('invalid_data');
  out.push(...a);if(a.length<500)return out;
 }
 throw Error('report_capacity_exceeded');
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return reply(res,405,{error:'method_not_allowed'});
 const auth=String(req.headers?.authorization||'');
 if(!/^Bearer [A-Za-z0-9._~-]{20,4096}$/.test(auth))return reply(res,401,{error:'unauthorized'});
 const userHeaders={apikey:PUBLIC_KEY,Authorization:auth,'Content-Type':'application/json'};
 try{
  const user=await request('/auth/v1/user',userHeaders);
  if(!user.ok)return reply(res,401,{error:'unauthorized'});
  const identity=await user.json();
  if(!validId(identity?.id))return reply(res,401,{error:'unauthorized'});
  const memberships=await request('/rest/v1/rpc/my_organizations',userHeaders,{method:'POST',body:'{}'});
  if(!memberships.ok)return reply(res,403,{error:'forbidden'});
  const orgs=await memberships.json();
  const org=Array.isArray(orgs)?orgs.find(o=>o.slug==='center-cupulas'&&o.role==='owner'&&validId(o.id)):null;
  if(!org)return reply(res,403,{error:'forbidden'});
  const key=String(process.env.SUPABASE_SERVICE_ROLE_KEY||'');
  if(!key||String(process.env.SUPABASE_URL||'').replace(/\/$/,'')!==BASE)return reply(res,503,{error:'report_unavailable'});
  const headers={apikey:key};if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
  const now=new Date(),start=new Date(now.getTime()-30*86400000).toISOString();
  const scope='eq.'+org.id;
  const [orders,events]=await Promise.all([
   rows('orders',{select:'id,quote_id,payment_status,amount_paid,paid_at',organization_id:scope,'metadata->>source':'eq.center_checkout_pro',payment_status:'eq.paid',paid_at:'gte.'+start,order:'id.asc'},headers),
   rows('crm_web_events',{select:'id,event_type,session_id,source,occurred_at',organization_id:scope,occurred_at:'gte.'+start,order:'id.asc'},headers)
  ]);
  const ids=[...new Set(orders.map(o=>o.quote_id).filter(validId))];
  const quotes=[],payments=[];
  for(let i=0;i<ids.length;i+=50){
   const filter='in.('+ids.slice(i,i+50).join(',')+')';
   const q=await rows('quotes',{select:'id,code,subtotal,freight',organization_id:scope,id:filter,order:'id.asc'},headers);
   quotes.push(...q);
   if(q.length)payments.push(...await rows('center_checkout_payments',{select:'quote_id,reconciliation_status',quote_id:'in.('+q.map(x=>x.id).join(',')+')',reconciliation_status:'eq.applied',order:'payment_id.asc'},headers));
  }
  return reply(res,200,summarize({orders,quotes,payments,events,now}));
 }catch(e){console.warn('center-commercial-report',e?.name||'error');return reply(res,503,{error:'report_unavailable'});}
}
