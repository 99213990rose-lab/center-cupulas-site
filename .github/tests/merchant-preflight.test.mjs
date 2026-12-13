import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {audit,candidates,inspectProduct,validatedPrice} from '../../scripts/merchant-preflight.mjs';
const root=new URL('../../',import.meta.url);
const file='cupula-conica-bege-20x35x25.html';
const url='https://www.centercupulas.com.br/'+file;
const html=readFileSync(new URL(file,root),'utf8');
test('only own product URLs, no retired page outside sitemap',()=>{
 assert.deepEqual(candidates('<loc>'+url+'</loc><loc>'+url+'</loc><loc>https://example.com/cupula-fake.html</loc><loc>https://www.centercupulas.com.br/cupulas-conicas.html</loc>'),[url]);
});
test('product identity agrees with page and rejects discontinued model',()=>{
 const p=inspectProduct(html,url);assert.equal(p.config.ref,'12');assert.equal(p.config.bottom,35);
 assert.throws(()=>inspectProduct(html.replace('"format":"conica"','"format":"bell"'),url));
 assert.throws(()=>inspectProduct(html.replace('"value":35','"value":99'),url));
 assert.throws(()=>inspectProduct(html.replace('index,follow,max-image-preview:large','noindex,follow'),url));
});
test('one-unit price requires exact verified quote',()=>{
 const q={status:'estimate',confidence:'high',exact_reference:true,quantity:1,total:58.71,unit_price:58.71};
 assert.equal(validatedPrice(q),'58.71 BRL');
 for(const override of [{exact_reference:false},{confidence:'low'},{quantity:2},{total:0},{unit_price:2}])assert.throws(()=>validatedPrice({...q,...override}));
});
test('local catalog is structurally valid and never approved automatically',async()=>{
 const r=await audit();assert.ok(r.candidate_count>=7);assert.equal(r.invalid,0);assert.equal(r.approved,0);
 assert.ok(r.products.every(p=>p.status==='BLOCKED'&&p.price===null&&p.missing.includes('unit_economics_confirmed')));
});
test('live read-only quote is checked but manual gates cannot be bypassed',async()=>{
 const calls=[];
 const fetcher=async (u,opts)=>{
  calls.push({u,method:opts.method});
  if(opts.method==='POST')return {ok:true,json:async()=>({status:'estimate',confidence:'high',exact_reference:true,quantity:1,total:58.71,unit_price:58.71})};
  return {ok:true,text:async()=>readFileSync(new URL(new URL(u).pathname.slice(1),root),'utf8')};
 };
 const r=await audit({live:true,fetcher});assert.equal(r.price_validated,r.candidate_count);assert.equal(r.approved,0);
 assert.ok(calls.filter(x=>x.method==='POST').every(x=>x.u.endsWith('/public-pricing-quote')));
});
