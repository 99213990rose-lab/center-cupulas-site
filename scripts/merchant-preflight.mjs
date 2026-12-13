// Internal Merchant Center readiness audit. No feed upload, credentials, orders or payments.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
const SITE = 'https://www.centercupulas.com.br';
const QUOTE = 'https://nygjkojgvbdhemvfsqug.supabase.co/functions/v1/public-pricing-quote';
const productPath = /^\/cupula-[a-z0-9-]+\.html$/;
const formats = new Set(['conica','drum','piramidal-quadrada']);
export function candidates(sitemap) {
  const result = new Set();
  for (const match of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = new URL(match[1]);
    if (url.origin === SITE && productPath.test(url.pathname) && !url.search && !url.hash)
      result.add(url.href);
  }
  return [...result].sort();
}
function readJSON(html,id) {
  const tag = html.match(new RegExp('<script\\b[^>]*id="'+id+'"[^>]*>([\\s\\S]*?)<\\/script>','i'));
  if (!tag) throw Error('product_config_missing');
  return JSON.parse(tag[1]);
}
export function inspectProduct(html,url) {
  const page = new URL(url);
  if(page.origin!==SITE || !productPath.test(page.pathname))throw Error('invalid_product_url');
  if (/<meta\b[^>]*name="robots"[^>]*content="[^"]*noindex/i.test(html)) throw Error('noindex_product');
  const p=readJSON(html,'product-config');
  const scripts=[...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  const graph=scripts.flatMap(x=>{const a=JSON.parse(x[1]);return a['@graph']??[a]});
  const product=graph.find(x=>x['@type']==='Product');
  const canonical=html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1];
  if (!product || product.url!==page.href || canonical!==page.href || p.slug!==basename(page.pathname))
    throw Error('product_url_mismatch');
  if (!formats.has(p.format) || !p.id || !p.ref || !p.name || !p.material || !p.color ||
      ![p.top,p.bottom,p.height].every(v=>Number.isFinite(v)&&v>0&&v<=150))
    throw Error('product_config_invalid');
  if(product.name!==p.name||product.material!==p.material||product.color!==p.color||
    product.additionalProperty?.map(x=>Number(x.value)).join(',')!==[p.top,p.bottom,p.height].join(',')||
    !product.sku || !/^[A-Za-z0-9_-]+$/.test(product.sku))
    throw Error('product_identity_mismatch');
  const image=Array.isArray(product.image)?product.image[0]:product.image;
  const imageURL=new URL(image);
  if(imageURL.origin!==SITE||imageURL.pathname!=='/assets/catalogo/variants/'+p.image)
    throw Error('image_url_mismatch');
  if (!html.includes('data-pdp-buy')||!html.includes('src="produto.js"'))throw Error('purchase_route_missing');
  return {config:p,id:product.sku,link:page.href,title:p.name+' para abajur '+[p.top,p.bottom,p.height].join(' x ')+' cm',
    description:product.description,image_link:image,brand:product.brand?.name,material:p.material,color:p.color};
}
export function validatedPrice(q) {
  if(q?.status!=='estimate'||q.confidence!=='high'||q.exact_reference!==true||
      Number(q.quantity)!==1||!Number.isFinite(Number(q.total))||Number(q.total)<=0||
      !Number.isFinite(Number(q.unit_price))||Math.abs(Number(q.total)-Number(q.unit_price))>0.005)
    throw Error('unverified_price');
  return Number(q.total).toFixed(2)+' BRL';
}
const manualGates=['actual_image_matches_sku','fitting_dimensions_confirmed','availability_and_handling_confirmed',
  'shipping_policy_confirmed','return_policy_confirmed','identifiers_confirmed','unit_economics_confirmed','merchant_account_verified'];
export async function audit({root=process.cwd(),live=false,fetcher=fetch}={}) {
  const urls=candidates(readFileSync(resolve(root,'sitemap.xml'),'utf8'));
  const seen=new Set(), rows=[];
  for(const url of urls){
    try{
      const file=resolve(root,basename(new URL(url).pathname));
      const p=inspectProduct(readFileSync(file,'utf8'),url);
      if(seen.has(p.id))throw Error('duplicate_sku');seen.add(p.id);
      if(!existsSync(resolve(root,new URL(p.image_link).pathname.slice(1))))throw Error('image_file_missing');
      let price=null,liveStatus='not_checked';
      if(live){
        try{
          const page=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(12000)});
          if(!page.ok)throw Error('page_http_'+page.status);
          const current=inspectProduct(await page.text(),url);
          if(JSON.stringify(current.config)!==JSON.stringify(p.config)||current.id!==p.id)
            throw Error('production_config_differs');
          const q=await fetcher(QUOTE,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
            headers:{'Content-Type':'application/json',Origin:SITE},
            body:JSON.stringify({format:p.config.format,material:p.material,top:p.config.top,
              bottom:p.config.bottom,height:p.config.height,quantity:1})});
          if(!q.ok)throw Error('quote_http_'+q.status);
          price=validatedPrice(await q.json());liveStatus='price_api_validated';
        }catch(e){liveStatus='blocked: '+String(e?.message??'live_check_failed').slice(0,120)}
      }
      const {config,...publicFields}=p;
      rows.push({...publicFields,price,liveStatus,status:'BLOCKED',missing:manualGates});
    }catch(e){rows.push({link:url,status:'INVALID',reason:String(e?.message??'invalid').slice(0,120)})}
  }
  return {mode:'internal_readiness_not_a_feed',candidate_count:urls.length,live_checked:live,
    price_validated:rows.filter(x=>x.liveStatus==='price_api_validated').length,
    invalid:rows.filter(x=>x.status==='INVALID').length,approved:0,products:rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const result=await audit({live:process.argv.includes('--live')});
  console.log(JSON.stringify(result,null,2));
  if(result.invalid||!result.candidate_count)process.exitCode=1;
}
