import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('retired bell has no active shopping route',()=>{
 const store=read('loja.js'), catalog=read('catalogo.js'), product=read('produto.js'), retired=read('cupula-sino-off-white-18x45x31.html');
 assert.doesNotMatch(store,/id:'bell-18-45-31'/);
 assert.doesNotMatch(catalog, /\['06', '18 × 45 × 31'/);
 assert.doesNotMatch(catalog, /key: 'bell', label:/);
 assert.match(catalog,/requestedFormat === 'bell'/);
 assert.doesNotMatch(product, /\['conica','drum','piramidal-quadrada','bell'\]/);
 assert.match(retired,/noindex,follow/);
 assert.match(retired,/Não fabricamos mais cúpulas no formato sino/);
 assert.doesNotMatch(retired,/data-pdp-buy|product-config|formato=bell/);
 assert.doesNotMatch(read('sitemap.xml'),/cupula-sino-off-white/);
 assert.match(read('carrinho.js'),/items\.some\(item => item\.format === 'bell'\)/);
});
test('all purchase entry points fail closed before external calls',()=>{
 const quote=read('supabase/functions/public-pricing-quote/index.ts');
 const cart=read('supabase/functions/public-cart-checkout/index.ts');
 const payment=read('api/mercadopago/create-checkout.js');
 const line=(src,pattern)=>{const l=src.split('\n').find(x=>x.includes(pattern));assert.ok(l);return l};
 const qGuard=line(quote,'if (publicFormat === "bell")');
 const cGuard=line(cart,'if(items.some((item:Item)=>item?.format==="bell"))').replace('(item:Item)','(item)');
 const pGuard=line(payment,"if (items.some(item => item.format === 'bell'))");
 for(const [src,guard,follow] of [[quote,qGuard,'const { refs, rules, validations, packaging } = await loadData()'],[cart,line(cart,'if(items.some((item:Item)=>item?.format==="bell"))'),'const data=await loadData()'],[payment,pGuard,'const quoteResponse = await fetch']]){
  assert.ok(src.indexOf(guard)<src.indexOf(follow));
 }
 const reply=(...args)=>args;
 const q=new Function('publicFormat','json','origin',qGuard+'\nreturn null;');
 const c=new Function('items','json','origin',cGuard+'\nreturn null;');
 const p=new Function('items','json','res',pGuard+'\nreturn null;');
 assert.equal(q('bell',reply,null)[0].reason,'format_discontinued');
 assert.equal(q('conica',reply,null),null);
 assert.equal(c([{format:'conica'},{format:'bell'}],reply,null)[0].error,'format_discontinued');
 assert.equal(c([{format:'conica'}],reply,null),null);
 assert.equal(p([{format:'bell'}],reply,null)[2].error,'format_discontinued');
 assert.equal(p([{format:'drum'}],reply,null),null);
});
