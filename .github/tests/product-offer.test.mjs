import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
const code=readFileSync(new URL('../../produto.js',import.meta.url),'utf8');
function harness(reply) {
 const product={id:'conica-test',format:'conica',label:'Cônica',material:'Algodão',color:'Bege',top:20,bottom:35,height:25,ref:'12',image:'test.webp'};
 const original={'@context':'https://schema.org','@graph':[{'@type':'BreadcrumbList'},{'@type':'Product',name:'Teste',url:'https://www.centercupulas.com.br/teste.html'}]};
 const schema={textContent:JSON.stringify(original)};
 const element=()=>({textContent:'',value:'1',disabled:false,handlers:{},addEventListener(k,f){this.handlers[k]=f}});
 const price=element(),status=element(),buy=element(),quantity=element();
 const nodes={'[data-pdp-price]':price,'[data-pdp-status]':status,'[data-pdp-buy]':buy,'[data-pdp-qty]':quantity};
 const events=[];
 const document={getElementById:()=>({textContent:JSON.stringify(product)}),querySelector:s=>nodes[s]??null,querySelectorAll:()=>[schema]};
 let next=reply;
 const window={CenterCupulas:{sendWebEvent:(...args)=>events.push(args)}};
 const context={document,window,Intl,AbortController,setTimeout,clearTimeout,fetch:async()=>({ok:true,json:async()=>next})};
 vm.runInNewContext(code,context);
 const offer=()=>JSON.parse(schema.textContent)['@graph'][1].offers;
 return {offer,price,buy,quantity,events,changeReply:r=>{next=r}};
}
const flush=()=>new Promise(resolve=>setTimeout(resolve,20));
const valid={status:'estimate',confidence:'high',exact_reference:true,quantity:1,total:79.90,unit_price:79.90};
test('validated live price is used by both product and structured data',async()=>{
 const h=harness(valid);await flush();
 assert.equal(h.buy.disabled,false);
 assert.equal(h.offer().price,79.90);
 assert.equal(h.offer().priceCurrency,'BRL');
 assert.equal(h.offer().availability,undefined);
 assert.equal(h.events.length,1);
 assert.equal(h.events[0][0],'pricing_estimate_view');
 h.changeReply({...valid,quantity:2,total:159.8});
 h.quantity.value='2';h.quantity.handlers.input();
 assert.equal(h.offer(),undefined);
 await new Promise(resolve=>setTimeout(resolve,350));
 assert.equal(h.offer(),undefined);
 assert.equal(h.buy.disabled,false);
});
test('unverified or unavailable prices never become structured offers',async()=>{
 for(const bad of [{...valid,confidence:'low'},{...valid,exact_reference:false},{...valid,total:0},{...valid,quantity:2},{status:'consult'}]){
  const h=harness(bad);await flush();
  assert.equal(h.offer(),undefined);
  assert.equal(h.buy.disabled,true);
  assert.equal(h.events.length,0);
 }
});
