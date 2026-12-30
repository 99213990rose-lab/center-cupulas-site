import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../../script.js', import.meta.url), 'utf8');
const privacy = readFileSync(new URL('../../privacy-consent.js', import.meta.url), 'utf8');
function segment(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'Tracking code structure changed');
  return source.slice(a,b);
}
const tracking = segment(script,'  const TRACKING_ENDPOINT','  const placementFor') +
  segment(script,'  const sendWebEvent','  const createLeadRef') +
  segment(script,'  let pageViewSent','  window.CenterCupulas =') +
  '\n;({ attribution, currentLandingPage });';
const revoke = segment(privacy,'    if (!preferences.analytics) {','    close();');
function storage() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,String(v)), removeItem: k => data.delete(k) };
}
test('analytics attribution and consent regression', () => {
  const localStorage = storage(), sessionStorage = storage();
  const events = [], handlers = {};
  let consent = true;
  const window = { localStorage, sessionStorage, crypto: { getRandomValues(a) { a.fill(12); } },
    CenterPrivacyConsent: { enabled: () => consent },
    location: { pathname: '/', search: '?utm_source=google&utm_medium=cpc&utm_campaign=test' },
    addEventListener: (n,fn) => handlers[n]=fn };
  const document = { referrer: 'https://google.com/', title: 'Test' };
  const context = { window, document, navigator: {}, URL, URLSearchParams,
    fetch: (_,opt) => {
      assert.equal(opt.method,'POST');assert.equal(opt.credentials,'omit');
      assert.equal(opt.headers['Content-Type'],'text/plain;charset=UTF-8');
      assert.equal(opt.keepalive,true);assert.equal(opt.mode,'cors');
      events.push(JSON.parse(opt.body));return Promise.resolve({ok:true});
    } };
  const run = () => vm.runInNewContext(tracking, { ...context });
  let result = run();
  assert.equal(result.attribution.source,'google');
  assert.equal(result.attribution.medium,'cpc');
  assert.equal(result.currentLandingPage(),'/');
  assert.equal(events[0].landing_page,'/');
  handlers['center-privacy-consent']();
  assert.equal(events.length,1);
  window.location = { pathname:'/loja.html', search:'' };
  document.referrer = 'https://www.centercupulas.com.br/';
  result = run();
  assert.equal(result.attribution.source,'google');
  assert.equal(result.attribution.campaign,'test');
  window.location = { pathname:'/modelos.html', search:'' };
  document.referrer = 'https://www.bing.com/search';
  result = run();
  assert.equal(result.attribution.source,'bing');
  assert.equal(result.attribution.medium,'organic');
  consent = false;
  events.length=0;
  run();
  assert.equal(events.length,0);
  vm.runInNewContext(revoke,{ window, preferences:{ analytics:false } });
  assert.equal(localStorage.getItem('centerCupulasFirstTouch'),null);
  assert.equal(sessionStorage.getItem('centerCupulasAttribution'),null);
  assert.equal(sessionStorage.getItem('centerCupulasSessionId'),null);
  window.location = { pathname:'/loja.html', search:'' };
  document.referrer='';
  consent=true;
  handlers['center-privacy-consent']();
  assert.equal(events.length,1);
  assert.equal(events[0].source,'direct');
  handlers['center-privacy-consent']();
  assert.equal(events.length,1);
  window.location={pathname:'/',search:'?utm_campaign=only'};
  document.referrer='https://www.instagram.com/';
  result=run();
  assert.equal(result.attribution.source,'instagram');
  assert.equal(result.attribution.medium,'referral');
  window.location={pathname:'/',search:'?fbclid=test'};
  document.referrer='';
  result=run();
  assert.equal(result.attribution.source,'meta');
  assert.equal(result.attribution.medium,'unknown');
});

test('first-visit choice, refusal and revocation', () => {
  function harness(path, local=storage(), session=storage()) {
    const scripts=[], nodes=new Map(), events=[];
    let panel, reloads=0, focus=0;
    function element() {
      return { hidden:true, checked:false, dataset:{}, handlers:{}, setAttribute(){},
        addEventListener(n,f){this.handlers[n]=f}, focus(){focus++},
        querySelector(s){if(!nodes.has(s))nodes.set(s,element());return nodes.get(s)} };
    }
    const document={readyState:'complete', createElement:()=>element(), querySelector:()=>null,
      head:{appendChild(s){scripts.push(s.src)}}, body:{appendChild(s){panel=s}}, addEventListener(){}};
    const window={localStorage:local,sessionStorage:session,location:{pathname:path,reload(){reloads++}},
      dispatchEvent(e){events.push(e.type)}};
    vm.runInNewContext(privacy,{window,document,CustomEvent:class{constructor(type){this.type=type}}});
    return {window,local,session,scripts,nodes,events,panel,get reloads(){return reloads},get focus(){return focus}};
  }
  const h=harness('/loja.html');
  assert.equal(h.panel.hidden,true);
  assert.equal(h.focus,0);
  h.window.CenterPrivacyConsent.open();
  assert.equal(h.panel.hidden,false);
  assert.equal(h.nodes.get('[name="privacy-analytics"]').checked,false);
  assert.equal(h.nodes.get('[name="privacy-marketing"]').checked,false);
  assert.equal(h.scripts.length,0);
  h.nodes.get('[data-privacy-reject]').handlers.click();
  assert.equal(h.panel.hidden,true);
  assert.equal(h.scripts.length,0);
  const k=harness('/loja.html',h.local,h.session);
  assert.equal(k.panel.hidden,true);
  k.window.CenterPrivacyConsent.open();
  k.nodes.get('[name="privacy-analytics"]').checked=true;
  k.nodes.get('[data-privacy-save]').handlers.click();
  assert.deepEqual(k.scripts,['/_vercel/insights/script.js']);
  assert.equal(k.window.CenterPrivacyConsent.enabled('marketing'),false);
  k.local.setItem('centerCupulasFirstTouch','test');
  k.session.setItem('centerCupulasSessionId','test');
  k.session.setItem('centerCupulasAttribution','test');
  k.window.CenterPrivacyConsent.save({analytics:false,marketing:false});
  assert.equal(k.reloads,1);
  assert.equal(k.local.getItem('centerCupulasFirstTouch'),null);
  assert.equal(k.session.getItem('centerCupulasSessionId'),null);
  assert.equal(k.session.getItem('centerCupulasAttribution'),null);
  assert.equal(harness('/carrinho.html').panel.hidden,true);
  assert.equal(harness('/meus-pedidos.html').panel.hidden,true);
  const m=harness('/');
  assert.equal(m.panel.hidden,true);
  m.window.CenterPrivacyConsent.open();
  m.nodes.get('[data-privacy-accept]').handlers.click();
  assert.equal(m.scripts.length,2);
  assert.equal(m.window.CenterPrivacyConsent.enabled('analytics'),true);
  assert.equal(m.window.CenterPrivacyConsent.enabled('marketing'),true);
});
