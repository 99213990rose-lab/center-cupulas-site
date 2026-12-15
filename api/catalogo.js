// Read-only Merchant Center RSS feed. No guessed prices or partial feed on upstream failure.
const SITE="https://www.centercupulas.com.br";
const PRICING="https://nygjkojgvbdhemvfsqug.supabase.co/functions/v1/public-pricing-quote";
async function buildFeed(fetcher,site,pricing,timeout=()=>AbortSignal.timeout(8500)){
 const xml=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 const tag=(k,v)=>`<g:${k}>${xml(v)}</g:${k}>`;
 const get=async(url,opts={})=>{const r=await fetcher(url,{...opts,redirect:'error',signal:timeout()});if(!r.ok)throw Error('upstream_unavailable');return r;};
 const sitemap=await(await get(site+'/sitemap.xml')).text();
 const urls=[...new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1].trim()).filter(u=>u.startsWith(site+'/')&&/^\/cupula-[a-z0-9-]+\.html$/.test(u.slice(site.length))))];
 if(!urls.length||urls.length>100)throw Error('catalog_unavailable');
 const items=[],ids=new Set();
 for(let i=0;i<urls.length;i+=4){
  const batch=await Promise.all(urls.slice(i,i+4).map(async url=>{
   const html=await(await get(url)).text();
   const raw=html.match(/<script\b[^>]*\bid=["']product-config["'][^>]*>([\s\S]*?)<\/script>/i);
   if(!raw)throw Error('product_config_missing');
   const p=JSON.parse(raw[1]);
   if(!p||!['conica','drum','piramidal-quadrada'].includes(p.format)||!['top','bottom','height'].every(k=>typeof p[k]==='number'&&Number.isFinite(p[k])&&p[k]>0)||!['id','ref','name','material','color','image','slug'].every(k=>typeof p[k]==='string'&&p[k].length>0)||!/^[a-z0-9-]+\.webp$/i.test(p.image)||site+'/'+p.slug!==url)throw Error('invalid_product_config');
   const q=await(await get(pricing,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({format:p.format,material:p.material,top:p.top,bottom:p.bottom,height:p.height,quantity:1})})).json();
   if(q?.status!=='estimate'||q?.confidence!=='high'||q?.exact_reference!==true||Number(q.quantity)!==1||!Number.isFinite(Number(q.total))||Number(q.total)<=0||!Number.isFinite(Number(q.unit_price))||Number(q.unit_price)<=0)throw Error('price_not_confirmed');
   const id='CC-'+p.ref+'-'+p.id;
   if(id.length>50||ids.has(id))throw Error('invalid_product_id');ids.add(id);
   const size=`${p.top} x ${p.bottom} x ${p.height} cm`;
   return '<item>'+[['id',id],['title',`${p.name} - ${size}`],['description',`${p.name} em ${p.material.toLowerCase()}, cor ${p.color.toLowerCase()}. Medidas superior, inferior e altura: ${size}. Cúpula para abajur ou luminária, de fabricação artesanal.`],['link',url],['image_link',site+'/assets/catalogo/variants/'+p.image],['price',Number(q.total).toFixed(2)+' BRL'],['availability','in_stock'],['condition','new'],['brand','Center Cúpulas'],['identifier_exists','no'],['color',p.color],['material',p.material],['product_type','Iluminação > Cúpulas para luminárias']].map(([k,v])=>tag(k,v)).join('')+'</item>';
  }));
  items.push(...batch);
 }
 return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Center Cúpulas</title><link>'+xml(site)+'</link><description>Catálogo de produtos Center Cúpulas</description>\n'+items.join('\n')+'\n</channel></rss>\n';
}
async function merchantFeed(req,res){
 res.setHeader('X-Content-Type-Options','nosniff');
 if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');res.statusCode=405;return res.end();}
 try{const body=await buildFeed(fetch,SITE,PRICING);res.setHeader('Content-Type','application/xml; charset=utf-8');res.setHeader('Cache-Control','public, max-age=60, s-maxage=900');res.statusCode=200;return res.end(req.method==='HEAD'?undefined:body);}
 catch(error){console.error('Merchant feed unavailable',error.message);res.setHeader('Cache-Control','no-store');res.setHeader('Retry-After','900');res.statusCode=503;return res.end('Feed temporarily unavailable');}
}

// Redirect to the published catalogue without tracking visitors who have not
// opted into analytics. Optional measurement is handled by the consent-aware UI.
export default async function handler(req, res) {
  const url=new URL(req.url || '/', 'https://www.centercupulas.com.br');
  if(req.query?.feed==='google-shopping'||url.searchParams.get('feed')==='google-shopping'||url.pathname==='/google-shopping.xml')return merchantFeed(req,res);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    return res.end();
  }
  res.setHeader('Location', '/catalogo.pdf');
  res.statusCode = 302;
  return res.end();
};
