import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';

const src = readFileSync(new URL('../../cart.js', import.meta.url),'utf8');
const single = { format:'conica', top:20, bottom:35, height:25, material:'Algodão', color:'Bege', reference:'12', quantity:1 };
const kit = { ...single, kind:'promo_kit', top:12, bottom:20, height:20, reference:null, quantity:2 };

function setup(blocked=false) {
  const events = {};
  const saved = new Map();
  const localStorage = {
    getItem(key){if(blocked)throw Error('blocked'); return saved.get(key)},
    setItem(key,value){if(blocked)throw Error('blocked'); saved.set(key,value)}
  };
  const badge = {};
  const document = {readyState:'complete',querySelectorAll:s=>s==='[data-cart-count]'?[badge]:[]};
  const window = {
    addEventListener(type,fn){events[type]=fn},
    dispatchEvent(event){events[event.type]?.(event)}
  };
  class CustomEvent {
    constructor(type, options){this.type=type;this.detail=options.detail}
  }
  vm.runInNewContext(src,{document,window,localStorage,CustomEvent,crypto:{randomUUID}});
  return {cart:window.CenterCupulasCart,events,badge,saved};
}

test('kit count and restored tab show retail quantities',()=>{
  const {cart,events,badge,saved}=setup();
  const id=cart.add(kit)[0].id;
  cart.add(single);
  assert.equal(badge.textContent,'2');
  cart.setQuantity(id,3);
  assert.equal(cart.read()[0].quantity,6);
  assert.equal(cart.count(),4);
  const key=[...saved.keys()][0];
  let restored;
  events['center-cart-restored']=e=>{restored=e.detail};
  saved.set(key,'[]');
  events.storage({key});
  assert.equal(restored.length,0);
  assert.equal(badge.hidden,true);
  saved.set(key,JSON.stringify([single]));
  events.pageshow({persisted:true});
  assert.equal(badge.textContent,'1');
});
test('adding a line or quantity over the limit keeps the original cart intact',()=>{
  const {cart}=setup();
  for(let i=1;i<=20;i++)cart.add({...single,observations:'config '+i});
  const before=JSON.stringify(cart.read());
  assert.throws(()=>cart.add(kit),/cart_lines/);
  assert.equal(JSON.stringify(cart.read()),before);
  cart.add({...single,observations:'config 1',quantity:499});
  assert.equal(cart.read()[0].quantity,500);
  const full=JSON.stringify(cart.read());
  assert.throws(()=>cart.add({...single,observations:'config 1'}),/cart_quantity/);
  assert.equal(JSON.stringify(cart.read()),full);
});
test('storage errors cannot produce an apparent successful addition',()=>{
  const {cart}=setup(true);
  assert.equal(cart.count(),0);
  assert.throws(()=>cart.add(single),/blocked/);
});
test('same item merges and recalculation drops a stale price snapshot',()=>{
  const {cart}=setup();
  cart.add({...single,quote_snapshot:{unit_price:45,total:45}});
  cart.add(single);
  assert.equal(cart.read().length,1);
  assert.equal(cart.read()[0].quantity,2);
  assert.equal(cart.read()[0].quote_snapshot,null);
  cart.add({...single,color:'Preto'});
  assert.equal(cart.read().length,2);
});
