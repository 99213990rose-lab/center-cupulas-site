import test from 'node:test';
import assert from 'node:assert/strict';
import handler,{summarize} from '../api/commercial-report.js';
const now=new Date('2026-12-13T15:00:00Z');
test('reconciled sales exclude internal test and unpaid quotes, unique sessions are independent',()=>{
 const orders=[{quote_id:'q1',payment_status:'paid',amount_paid:100.25,paid_at:'2026-12-13T01:00:00Z'},{quote_id:'q2',payment_status:'paid',amount_paid:99,paid_at:now.toISOString()},{quote_id:'q3',payment_status:'paid',amount_paid:70,paid_at:now.toISOString()}];
 const quotes=[{id:'q1',code:'WEB-A',subtotal:80,freight:20.25},{id:'q2',code:'WEB-261021-5A849C',subtotal:80,freight:19},{id:'q3',code:'WEB-B',subtotal:50,freight:20}];
 const payments=[{quote_id:'q1',reconciliation_status:'applied'},{quote_id:'q1',reconciliation_status:'applied'},{quote_id:'q2',reconciliation_status:'applied'},{quote_id:'q3',reconciliation_status:'pending'}];
 const events=[{session_id:'private-session',event_type:'page_view',source:'google',occurred_at:now.toISOString()},{session_id:'private-session',event_type:'page_view',source:'google',occurred_at:now.toISOString()},{session_id:'private-session',event_type:'cart_add',source:'google',occurred_at:now.toISOString()},{session_id:'another-session',event_type:'page_view',source:'unknown raw source',occurred_at:now.toISOString()}];
 const r=summarize({orders,quotes,payments,events,now});
 assert.equal(r.paid_orders,1);assert.equal(r.gross_cents,10025);assert.equal(r.products_cents,8000);assert.equal(r.freight_cents,2025);
 assert.equal(r.sessions,2);assert.equal(r.steps.find(x=>x.key==='cart_add').sessions,1);
 assert.equal(r.days[0].date,'2026-12-12');assert.ok(!JSON.stringify(r).includes('private-session'));assert.ok(!JSON.stringify(r).includes('unknown raw source'));
});
function res(){return {headers:{},setHeader(k,v){this.headers[k]=v;return this},status(n){this.code=n;return this},json(d){this.body=d;return this}}}
test('anonymous and non-GET requests fail closed without querying database',async()=>{
 const old=globalThis.fetch;globalThis.fetch=()=>{throw Error('unexpected fetch')};
 try{for(const [method,code] of [['GET',401],['POST',405]]){const r=res();await handler({method,headers:{}},r);assert.equal(r.code,code);assert.equal(r.headers['Cache-Control'],'private, no-store')}}finally{globalThis.fetch=old}
});
test('authenticated non-owner is denied before privileged reads',async()=>{
 const old=globalThis.fetch;let calls=0;globalThis.fetch=async(url)=>{calls++;if(url.endsWith('/auth/v1/user'))return {ok:true,json:async()=>({id:'12345678-1234-1234-1234-123456789012'})};if(url.endsWith('/rest/v1/rpc/my_organizations'))return {ok:true,json:async()=>[{slug:'center-cupulas',role:'member',id:'12345678-1234-1234-1234-123456789012'}]};throw Error('unexpected privileged read')};
 try{const r=res();await handler({method:'GET',headers:{authorization:'Bearer abcdefghijklmnopqrstuvwxyz'}},r);assert.equal(r.code,403);assert.equal(calls,2)}finally{globalThis.fetch=old}
});
test('invalid access token never reaches membership or privileged data',async()=>{
 const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return {ok:false}};
 try{const r=res();await handler({method:'GET',headers:{authorization:'Bearer abcdefghijklmnopqrstuvwxyz'}},r);assert.equal(r.code,401);assert.equal(calls,1)}finally{globalThis.fetch=old}
});
