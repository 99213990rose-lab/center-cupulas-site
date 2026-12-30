(() => {
 'use strict';
 // Curadoria de referências cujas dimensões foram conferidas com a base.
 // Nenhum preço é hard-coded: a API comercial calcula o preço em tempo real.
 const API='https://nygjkojgvbdhemvfsqug.supabase.co/functions/v1/public-pricing-quote';
 const products=[
  {id:'conica-20-35-25',ref:'12',name:'Cúpula cônica bege',format:'conica',label:'Cônica / Empire',top:20,bottom:35,height:25,material:'Algodão',color:'Bege',image:'conica-tricoline-bege.webp'},
  {id:'drum-25-25-15',ref:'36',name:'Cúpula cilíndrica off-white',format:'drum',label:'Drum / Cilíndrica',top:25,bottom:25,height:15,material:'Algodão',color:'Off White',image:'drum-tricoline-offwhite.webp'},
  {id:'piramidal-15-30-20',ref:'28',name:'Cúpula piramidal quadrada branca',format:'piramidal-quadrada',label:'Piramidal quadrada',top:15,bottom:30,height:20,material:'Algodão',color:'Branco',image:'piramidal-quadrada-tricoline-branco.webp'},
  {id:'drum-40-40-25',ref:'38',name:'Cúpula cilíndrica bege',format:'drum',label:'Drum / Cilíndrica',top:40,bottom:40,height:25,material:'Algodão',color:'Bege',image:'drum-tricoline-bege.webp'},
  {id:'conica-10-35-23',ref:'14',name:'Cúpula cônica off-white',format:'conica',label:'Cônica / Empire',top:10,bottom:35,height:23,material:'Algodão',color:'Off White',image:'conica-tricoline-offwhite.webp'},
  {id:'drum-45-45-30',ref:'39',name:'Cúpula cilíndrica preta',format:'drum',label:'Drum / Cilíndrica',top:45,bottom:45,height:30,material:'Algodão',color:'Preto',image:'drum-tricoline-preto.webp'},
  {id:'conica-27-35-26',ref:'33',name:'Cúpula cônica branca',format:'conica',label:'Cônica / Empire',top:27,bottom:35,height:26,material:'Algodão',color:'Branco',image:'conica-tricoline-branco.webp'}
 ];
 const detailUrls={"conica-20-35-25":"cupula-conica-bege-20x35x25.html","drum-25-25-15":"cupula-cilindrica-off-white-25x25x15.html","piramidal-15-30-20":"cupula-piramidal-quadrada-branca-15x30x20.html","drum-40-40-25":"cupula-cilindrica-bege-40x40x25.html","conica-10-35-23":"cupula-conica-off-white-10x35x23.html","drum-45-45-30":"cupula-cilindrica-preta-45x45x30.html","conica-27-35-26":"cupula-conica-branca-27x35x26.html"};
 const cash=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const params=new URLSearchParams(window.location.search);
 const shopInput=document.querySelector('[data-shop-search]');
 const referencePanel=document.querySelector('[data-store-refs]');
 const referenceList=referencePanel?.querySelector('[data-ref-list]');
 const moreReferences=referencePanel?.querySelector('[data-more-refs]');
 const references=window.CenterCupulasReferences||[];
 const filters=document.querySelector('[data-store-filters]');
 const formatField=document.querySelector('[data-store-format]');
 const colorField=document.querySelector('[data-store-color]');
 const reset=document.querySelector('[data-store-reset]');
 const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const measurements=['topo','base','altura'].map(key=>params.get(key)||'');
 const guideQuery=measurements.every(value=>/^\d{1,8}(?:[.,]\d{1,8})?$/.test(value))
   ?measurements.join(' × '):'';
 const initialQuery=(params.get('q')||guideQuery).trim().slice(0,90);
 if(shopInput)shopInput.value=initialQuery;
 if(filters&&formatField&&colorField){
   formatField.value=products.concat(references).find(p=>p.format===params.get('formato'))?.format||'';
   colorField.value=products.find(p=>p.color===params.get('cor'))?.color||'';
   filters.hidden=false;
 }

 // Compare complete dimensions in order. A reference number is not a diameter.
 function parseQuery(value){
   const input=normalize(value).replace(/off[\s-]*white/g,'offwhite')
     .replace(/(\d)\s*(?:cm|centimetros?)\b/g,'$1')
     .replace(/(\d)\s*(?:[x×*]|por)\s*(?=\d)/g,'$1x')
     .replace(/\bref(?:erencia)?\.?\s*0*(\d+)/g,'ref$1')
     .replace(/(\d)[,.](\d)/g,'$1.$2');
   const tokens=input.match(/\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?){1,2}|ref\d+|\d+(?:\.\d+)?|[a-z]+/g)||[];
   const ignore=new Set(['de','do','da','para','em','com','cor','modelo','formato','cm']);
   const aliases={cupulas:'cupula',abajures:'abajur',luminarias:'luminaria',conicas:'conica',
     conico:'conica',cilindricas:'cilindrica',cilindro:'cilindrica',cilindrico:'cilindrica',
     quadradas:'quadrada',quadrado:'quadrada',piramidais:'piramidal',brancas:'branca',
     pretas:'preta',beges:'bege',redondas:'redonda',retangulares:'retangular',octogonais:'octogonal'};
   const terms=tokens.filter(t=>!ignore.has(t)).map(t=>Object.hasOwn(aliases,t)?aliases[t]:t);
   const numbers=terms.filter(t=>/^\d/.test(t));
   if(numbers.length===3&&numbers.every(t=>!t.includes('x'))){
     return [...terms.filter(t=>!numbers.includes(t)),numbers.join('x')];
   }
   return terms;
 }
 function matches(p,terms){
   const words=normalize([p.name,p.label,p.material,p.color,['drum','conica'].includes(p.format)?'redonda':'',
     'cupula abajur luminaria'].join(' ')).replace(/off[\s-]*white/g,'offwhite').split(/[^a-z]+/);
   const dims=[p.top,p.bottom,p.height];
   return terms.every(term=>{
     if(/^ref\d+$/.test(term))return p.ref===term.slice(3).padStart(2,'0');
     if(/^\d/.test(term)){
       const size=term.split('x').map(Number);
       if(size.length===1)return dims.includes(size[0])||p.ref===term;
       return dims.slice(0,size.length).every((v,i)=>v===size[i]);
     }
     return words.some(word=>word.startsWith(term));
   });
 }
 const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const matchFormat=(p,format)=>!format||format===p.format||
   (format==='piramidal-quadrada'&&p.format==='cubo');
 function showReferences(terms,format,color,selected){
   if(!referencePanel||!referenceList)return 0;
   referencePanel.hidden=true;
   referenceList.replaceChildren();
   if(color||(!terms.length&&!format))return 0;
   const extras=references.filter(ref=>!selected.some(p=>p.ref===ref.ref)
     &&matchFormat(ref,format)&&matches(ref,terms));
   if(!extras.length)return 0;
   const append=items=>{
     for(const ref of items){
       const link=document.createElement('a');
       link.href='modelos.html?ref='+encodeURIComponent(ref.ref);
       const title=document.createElement('span');
       title.textContent=ref.label+' · Ref. '+ref.ref;
       const size=document.createElement('strong');
       size.textContent=[ref.top,ref.bottom,ref.height].join(' × ')+' cm';
       link.append(title,size);
       referenceList.append(link);
     }
   };
   append(extras.slice(0,6));
   moreReferences.hidden=extras.length<=6;
   moreReferences.onclick=()=>{
     const first=referenceList.childElementCount;
     append(extras.slice(first));
     moreReferences.hidden=true;
     referenceList.children[first]?.focus();
   };
   referencePanel.hidden=false;
   return extras.length;
 }
 const custom=p=>'modelos.html?'+new URLSearchParams({formato:p.format,cor:p.color,
   superior:p.top,base:p.bottom,altura:p.height})+'#monte';
 function customSearch(terms,format,color){
   const size=terms.find(term=>/^\d+x\d+x\d+$/.test(term))?.split('x').map(Number);
   const shape=format||(['conica','drum','piramidal-quadrada','piramidal-retangular','oval'].find(key=>
     terms.includes(({drum:'cilindrica','piramidal-quadrada':'quadrada','piramidal-retangular':'retangular'})[key]||key)));
   if(!shape||!['conica','drum','piramidal-quadrada','piramidal-retangular','oval'].includes(shape))return 'modelos.html#monte';
   const args=new URLSearchParams({formato:shape});
   if(color)args.set('cor',color);
   if(size&&size.every(n=>n>=1&&n<=150)){
     args.set('superior',size[0]);args.set('base',size[1]);args.set('altura',size[2]);
   }
   return 'modelos.html?'+args+'#monte';
 }
 function createCard(p) {
  const el=document.createElement('article');
  el.className='store-card'; el.id=p.id;
  const size=p.top+' × '+p.bottom+' × '+p.height+' cm';
  el.innerHTML=
   '<a class="store-card__image" href="'+detailUrls[p.id]+'" aria-label="Ver detalhes de '+escape(p.name)+'">'+
     '<img src="assets/catalogo/variants/'+p.image+'" width="600" height="600" loading="lazy" decoding="async" alt="Referência visual de '+escape(p.name)+'"><span>Referência visual</span></a>'+
   '<div class="store-card__body"><p class="store-card__type">'+escape(p.label)+' · REF. '+p.ref+'</p>'+
     '<h3><a href="'+detailUrls[p.id]+'">'+escape(p.name)+'</a></h3><p class="store-card__size">'+size+'</p>'+
     '<p class="store-card__fabric">'+escape(p.material+' · '+p.color)+'</p>'+
     '<p class="store-card__price" data-price role="status" aria-live="polite">Consultando preço…</p>'+
     '<p class="store-card__explain">Frete no carrinho</p>'+
     '<button class="button button--dark store-card__buy" type="button" disabled data-buy>Verificando preço…</button>'+
     '<a class="store-card__custom" href="'+escape(custom(p))+'">Personalizar ↗</a></div>';
  return el;
 }
 async function quoteOne(p,el) {
  const price=el.querySelector('[data-price]'),button=el.querySelector('[data-buy]');
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),8500);
  try{
    const res=await fetch(API,{method:'POST',credentials:'omit',signal:controller.signal,
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({format:p.format,material:p.material,top:p.top,bottom:p.bottom,height:p.height,quantity:1})});
    const q=res.ok?await res.json():null;
    // Do not sell with uncertain estimates. Cart/checkout recalculates server-side.
    if(q?.status!=='estimate'||q?.confidence!=='high'||q?.exact_reference!==true||
       Number(q.quantity)!==1||!Number.isFinite(Number(q.total))||Number(q.total)<=0||
       !Number.isFinite(Number(q.unit_price))||Number(q.unit_price)<=0)throw Error('consult');
    price.textContent=cash.format(Number(q.total));
    button.disabled=false;button.textContent='Adicionar ao carrinho';
    button.setAttribute('aria-label','Adicionar ao carrinho — '+p.name+' '+p.top+' × '+p.bottom+' × '+p.height+' cm');
    button.addEventListener('click',()=>{
      const cart=window.CenterCupulasCart;
      if(!cart){price.textContent='Atualize a página para comprar';button.disabled=true;return;}
      if(button.disabled)return;
      button.disabled=true;
      try{
        cart.add({format:p.format,format_label:p.label,material:p.material,color:p.color,
          top:p.top,bottom:p.bottom,height:p.height,quantity:1,reference:p.ref,
          observations:'',preview_image:'assets/catalogo/variants/'+p.image,
          quote_snapshot:{unit_price:q.unit_price,total:q.total,confidence:q.confidence,
            exact_reference:q.exact_reference,engine_version:q.engine_version}});
      }catch(error){
        button.disabled=false;
        price.textContent=cart.errorMessage?.(error)||'Confira seu carrinho e tente novamente.';
        el.classList.add('store-card--consult');
        return;
      }
      try{window.CenterCupulas?.sendWebEvent?.('cart_add',{placement:'storefront',ctaText:p.id});}catch{/* Optional measurement. */}
      window.location.assign('carrinho.html');
    });
    window.addEventListener?.('pageshow',event=>{
      if(!event.persisted)return;
      price.textContent=cash.format(Number(q.total));
      el.classList.remove('store-card--consult');
      button.disabled=false;
    });
  }catch{
    price.textContent='Preço indisponível';
    button.disabled=false;
    button.textContent='Tentar novamente';
    button.setAttribute('aria-label','Tentar novamente — consultar preço de '+p.name);
    button.addEventListener('click',()=>{
      button.disabled=true;
      button.removeAttribute('aria-label');
      button.textContent='Verificando preço…';
      price.textContent='Consultando preço…';
      el.classList.remove('store-card--consult');
      quoteOne(p,el);
    },{once:true});
    el.classList.add('store-card--consult');
  }finally{clearTimeout(timeout);}
 }
 for(const host of document.querySelectorAll('[data-store-products]')){
  const limit=Math.min(products.length,Math.max(1,Number(host.dataset.limit)||products.length));
  const resultText=document.querySelector('[data-store-results]');
  const cards=new Map();
  let pending=[],active=0;
  function pump(){
    while(active<3&&pending.length){
      const p=pending.shift();
      const card=cards.get(p.id);
      if(card.started)continue;
      card.started=true;
      active++;
      quoteOne(p,card.el).finally(()=>{active--;pump()});
    }
  }
  function render(){
    const q=(shopInput?.value??initialQuery).trim().slice(0,90);
    const format=formatField?.value||'',color=colorField?.value||'';
    const terms=parseQuery(q);
    const selected=host.dataset.limit?products.slice(0,limit):products.filter(p=>
      matchFormat(p,format)&&(!color||color===p.color)&&matches(p,terms));
    const others=showReferences(terms,format,color,selected);
    if(reset)reset.hidden=!(q||format||color);
    if(resultText){
      const summary=[];
      if(selected.length||!others)summary.push(selected.length+(selected.length===1?' modelo':' modelos'));
      if(others)summary.push(others+(others===1?' referência':' referências'));
      resultText.textContent=summary.join(' e ')+(q?' para “'+q+'”':'');
    }
    pending=[];
    if(others&&!selected.length){host.replaceChildren();return}
    if(!selected.length){
      host.innerHTML='<div class="store-empty"><p>Nenhum modelo encontrado com essa combinação.</p>'+
        '<a href="loja.html">Ver todos os modelos</a><a href="'+escape(customSearch(terms,format,color))+'">Montar sob medida</a></div>';
      return;
    }
    host.replaceChildren(...selected.map(p=>{
      if(!cards.has(p.id))cards.set(p.id,{el:createCard(p),started:false});
      return cards.get(p.id).el;
    }));
    pending=selected.slice();
    pump();
  }
  render();
  if(!shopInput||host.dataset.limit)continue;
  let timer;
  function apply(){
    clearTimeout(timer);
    render();
    const url=new URL(window.location.href);
    for(const key of ['topo','base','altura'])url.searchParams.delete(key);
    for(const field of [shopInput,formatField,colorField]){
      if(!field)continue;
      const value=field.value.trim();
      if(value)url.searchParams.set(field.name,value);
      else url.searchParams.delete(field.name);
    }
    try{window.history.replaceState(window.history.state,'',url)}catch{/* Search remains usable. */}
  }
  shopInput.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(apply,220)});
  formatField?.addEventListener('change',apply);
  colorField?.addEventListener('change',apply);
  shopInput.form?.addEventListener('submit',event=>{
    event.preventDefault();
    apply();
    const heading=document.getElementById('produtos-titulo');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'start'});
  });
 }
})();