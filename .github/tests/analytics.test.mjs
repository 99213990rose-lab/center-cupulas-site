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
    fetch: (_,opt) => { events.push(JSON.parse(opt.body)); return Promise.resolve({ok:true}); } };
  const run = () => vm.runInNewContext(tracking, context);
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
});
