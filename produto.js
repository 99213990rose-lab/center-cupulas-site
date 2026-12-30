(() => {
 'use strict';
 const raw=document.getElementById('product-config')?.textContent;
 let p;try{p=JSON.parse(raw||'null')}catch{return}
 if(!p||!['conica','drum','piramidal-quadrada'].includes(p.format))return;
 const price=document.querySelector('[data-pdp-price]'),status=document.querySelector('[data-pdp-status]');
 const buy=document.querySelector('[data-pdp-buy]'),quantity=document.querySelector('[data-pdp-qty]');
 if(!price||!status||!buy||!quantity)return;
 const API='https://nygjkojgvbdhemvfsqug.supabase.co/functions/v1/public-pricing-quote';
 const freightForm=document.querySelector('[data-pdp-freight]');
 const freightResult=document.querySelector('[data-pdp-freight-result]');
 const freightCep=freightForm?.querySelector('[name="cep"]');
 const minus=document.querySelector('[data-pdp-minus]');
 const plus=document.querySelector('[data-pdp-plus]');
 const retry=document.querySelector('[data-pdp-retry]');
 const freightButton=freightForm?.querySelector('button[type="submit"]');
 const freightIdle=freightButton?.textContent;
 function shippingBusy(busy){
   if(!freightButton)return;
   freightButton.disabled=busy;
   freightButton.textContent=busy?'Calculando…':freightIdle;
 }
 let freightSeq=0,freightRequest=null;
 const resetFreight=()=>{++freightSeq;freightRequest?.abort();shippingBusy(false);if(freightResult)freightResult.textContent='';};
 const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 // Enrich the existing Product graph only after the same live price used by the
 // purchase button is confirmed for one unit. Never publish guessed prices.
 const productSchemaNode=[...document.querySelectorAll('script[type="application/ld+json"]')].find(node=>{
   try{return JSON.parse(node.textContent)['@graph']?.some(item=>item['@type']==='Product')}catch{return false}
 });
 let originalProductSchema=null;
 try{if(productSchemaNode)originalProductSchema=JSON.parse(productSchemaNode.textContent)}catch{}
 function updateProductOffer(quote, count) {
   if(!productSchemaNode||!originalProductSchema)return;
   try{
     const graph=JSON.parse(JSON.stringify(originalProductSchema));
     const product=graph['@graph'].find(item=>item['@type']==='Product');
     if(!product)return;
     // Initial HTML carries no offer; restore it on failure or quantity change.
     if(quote&&count===1&&Number.isFinite(Number(quote.total))&&Number(quote.total)>0){
       product.offers={'@type':'Offer',priceCurrency:'BRL',price:Number(Number(quote.total).toFixed(2)),url:product.url,
         seller:{'@type':'Organization',name:'Center Cúpulas'}};
     }
     productSchemaNode.textContent=JSON.stringify(graph);
   }catch{/* SEO metadata must never interrupt purchasing. */}
 }
 let seq=0,request=null,timer=null,current=null;
 const qty=()=>{const n=Number(quantity.value);return Number.isSafeInteger(n)&&n>=1&&n<=500?n:null};
 function updateControls(){
   const count=qty();
   if(minus)minus.disabled=count===null||count<=1;
   if(plus)plus.disabled=count===500;
   if(retry)retry.hidden=true;
   quantity.setAttribute?.('aria-invalid',String(count===null));
 }
 const quote=async()=>{
   updateControls();
   const id=++seq;if(request)request.abort();request=new AbortController();
   current=null;updateProductOffer(null,0);buy.disabled=true;buy.textContent='Consultando preço…';
   const count=qty();
   if(!count){price.textContent='Quantidade inválida';status.textContent='Escolha de 1 a 500 unidades.';return}
   price.textContent='Calculando…';status.textContent='Calculando valor atualizado…';
   const controller=request,timeout=setTimeout(()=>controller.abort(),9000);
   try{
     const r=await fetch(API,{method:'POST',credentials:'omit',signal:controller.signal,
       headers:{'Content-Type':'application/json'},
       body:JSON.stringify({format:p.format,material:p.material,top:p.top,bottom:p.bottom,height:p.height,quantity:count})});
     if(!r.ok)throw Error('network');
     const q=await r.json();
     if(id!==seq)return;
     if(q?.status!=='estimate'||q?.confidence!=='high'||q?.exact_reference!==true||
        Number(q.quantity)!==count||!Number.isFinite(Number(q.total))||Number(q.total)<=0||
        !Number.isFinite(Number(q.unit_price))||Number(q.unit_price)<=0)throw Error('quote_unavailable');
     current={data:q,count};
     updateProductOffer(q,count);

     price.textContent=money.format(Number(q.total));
     status.textContent=count===1?'Valor de 1 unidade, sem frete.':
       'Total de '+count+' unidades · '+money.format(Number(q.unit_price))+' por unidade, sem frete.';
     buy.disabled=false;buy.textContent='Adicionar ao carrinho →';
     if(count===1){try{window.CenterCupulas?.sendWebEvent?.('pricing_estimate_view',{placement:'product_detail',ctaText:p.id})}catch{/* Optional analytics must never block buying. */}}
   }catch(error){
     if(id!==seq)return;
     current=null;updateProductOffer(null,0);buy.disabled=true;buy.textContent='Preço sob consulta';
     price.textContent='Preço sob consulta';
     if(error.message==='quote_unavailable'){
       status.textContent='Confira a quantidade ou solicite uma cotação em “Personalizar medidas ou tecido”.';
     }else{
       price.textContent='Preço indisponível';
       buy.textContent='Adicionar ao carrinho';
       status.textContent='Não foi possível carregar o preço. Tente outra vez.';
       if(retry)retry.hidden=false;
     }
   }finally{clearTimeout(timeout)}
 };
 retry?.addEventListener('click',()=>{clearTimeout(timer);void quote()});
 function step(delta){
   const count=qty();
   quantity.value=String(count===null?1:Math.min(500,Math.max(1,count+delta)));
   quantity.dispatchEvent(new Event('input',{bubbles:true}));
 }
 minus?.addEventListener('click',()=>step(-1));
 plus?.addEventListener('click',()=>step(1));
 quantity.addEventListener('input',()=>{
   updateControls();
   status.textContent='';
   resetFreight();
   ++seq;if(request)request.abort();clearTimeout(timer);
   current=null;updateProductOffer(null,0);buy.disabled=true;price.textContent='Calculando…';buy.textContent='Atualizando preço…';
   timer=setTimeout(quote,300);
 });
 buy.addEventListener('click',()=>{
   const cart=window.CenterCupulasCart;
   if(buy.disabled||!current||qty()!==current.count)return;
   if(!cart){status.textContent='Recarregue a página para abrir o carrinho.';return}
   buy.disabled=true;
   try{
     const q=current.data;
     cart.add({format:p.format,format_label:p.label,material:p.material,color:p.color,
       top:p.top,bottom:p.bottom,height:p.height,quantity:current.count,reference:p.ref,
       observations:'',preview_image:'assets/catalogo/variants/'+p.image,
       quote_snapshot:{unit_price:q.unit_price,total:q.total,confidence:q.confidence,
         exact_reference:q.exact_reference,engine_version:q.engine_version}});
   }catch(error){
     buy.disabled=false;
     status.textContent=cart.errorMessage?.(error)||'Não foi possível salvar o item. Confira o carrinho e tente novamente.';
     return;
   }
   try{window.CenterCupulas?.sendWebEvent?.('cart_add',{placement:'product_detail',ctaText:p.id});}catch{/* Optional measurement. */}
   window.location.assign('carrinho.html');
 });

 window.addEventListener?.('pageshow',event=>{
   if(event.persisted){clearTimeout(timer);resetFreight();void quote()}
 });
 freightCep?.addEventListener('input',()=>{
   resetFreight();
   const digits=freightCep.value.replace(/\D/g,'').slice(0,8);
   const next=digits.replace(/^(\d{5})(\d)/,'$1-$2');
   if(next!==freightCep.value){
     const cursor=freightCep.selectionStart??freightCep.value.length;
     const before=freightCep.value.slice(0,cursor).replace(/\D/g,'').length;
     freightCep.value=next;
     const position=before+(before>5?1:0);
     freightCep.setSelectionRange?.(position,position);
   }
 });
 freightForm?.addEventListener('submit',async event=>{
   event.preventDefault();
   if(!freightResult)return;
   resetFreight();
   const cep=String(freightCep.value).replace(/\D/g,'');
   const count=qty();
   if(!/^\d{8}$/.test(cep)){freightResult.textContent='Informe um CEP com 8 números.';return;}
   if(!count){freightResult.textContent='Informe a quantidade de cúpulas.';return;}
   shippingBusy(true);
   const id=freightSeq;
   const controller=new AbortController();freightRequest=controller;
   const timeout=setTimeout(()=>controller.abort(),25000);
   freightResult.textContent='Consultando opções de entrega…';
   const post=async(url,body)=>{
     const res=await fetch(url,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});
     if(!res.ok)throw Error('quote_unavailable');
     return res.json();
   };
   try{
     const preview=await post('https://nygjkojgvbdhemvfsqug.supabase.co/functions/v1/public-cart-checkout',{
       action:'preview',items:[{format:p.format,format_label:p.label,material:p.material,color:p.color,
         top:p.top,bottom:p.bottom,height:p.height,quantity:count,reference:p.ref,observations:''}]
     });
     if(id!==freightSeq)return;
     if(preview.status!=='ok'||preview.packaging?.status!=='estimated'||!preview.packaging?.packages?.length||
       !Number.isFinite(Number(preview.product_total))||Number(preview.product_total)<=0)throw Error('preview_unavailable');
     const data=await post('/api/frete',{recipientCep:cep,shipmentValue:preview.product_total,packages:preview.packaging.packages});
     if(id!==freightSeq)return;
     if(data.status!=='ok'||!Array.isArray(data.options)||!data.options.length)throw Error('freight_unavailable');
     freightResult.textContent='';
     const add=(tag,content,cls)=>{const el=document.createElement(tag);el.textContent=content;if(cls)el.className=cls;freightResult.append(el);};
     if(data.calibration!==false){
       const estimate=data.indicative_estimate;
       if(!estimate||typeof estimate.mean_price!=='number'||!Number.isFinite(estimate.mean_price)||estimate.mean_price<0)throw Error('estimate_unavailable');
       add('strong','Frete estimado: '+money.format(estimate.mean_price),'pdp-freight__estimate');
       add('small','Valor indicativo, a confirmar no carrinho.');
     }else{
       const options=data.options.filter(o=>typeof o.price==='number'&&Number.isFinite(o.price)&&o.price>=0);
       if(!options.length)throw Error('freight_unavailable');
       for(const o of options){
         const days=Number.isInteger(o.delivery_days)&&o.delivery_days>=0?' · '+o.delivery_days+(o.delivery_days===1?' dia':' dias')+' após a postagem':'';
         add('p',[o.carrier,o.service].filter(Boolean).join(' · ')+' — '+money.format(o.price)+days,'pdp-freight__option');
       }
       add('small','O prazo de entrega começa após a postagem. Confirme o frete no carrinho.');
     }
   }catch{
     if(id!==freightSeq)return;
     freightResult.textContent='Consulte a entrega com nossa equipe ou no carrinho.';
   }finally{clearTimeout(timeout);if(id===freightSeq)shippingBusy(false);}
 });

 void quote();
})();
