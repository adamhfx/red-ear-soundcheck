import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import { simulator } from './sheets-simulator.mjs';

const source = name => ts.transpileModule(readFileSync('src/soundcheck/' + name + '.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;
const runtime = source('runtime');
const client = source('client');
const key = 'ree:astro:v1:kayak-button-v1';
function page(t, opts = {}) {
  const html = readFileSync('dist/' + (opts.path || '') + 'index.html','utf8');
  const dom = new JSDOM(html, { url: 'https://example.test/' + (opts.search || ''), runScripts:'outside-only', pretendToBeVisual:true });
  const w = dom.window, doc = w.document, trial = doc.querySelector('ree-test');
  t.after(() => w.close());
  const hits = [];
  w.gtag = (...args) => hits.push(args);
  w.matchMedia = () => ({ matches: opts.eligible !== false });
  const meta = doc.querySelector('meta[name="red-ear-soundcheck"]');
  w.crypto.getRandomValues = bytes => { bytes.fill(opts.byte ?? 190); return bytes; };
  if (opts.item) w.localStorage.setItem(key, JSON.stringify(opts.item));
  if (opts.required) meta.dataset.consent = 'required';
  if (opts.mode) meta.content = opts.mode;
  if (opts.sheets) meta.dataset.sheets = 'yes';
  if (opts.fetch) w.fetch = opts.fetch;
  if (opts.stream) meta.dataset.stream = opts.stream;
  if (opts.goal) trial.dataset.goal = opts.goal;
  if (opts.load) meta.dataset.load = 'yes';
  if (opts.bare) meta.remove();
  if (opts.eligible === false) trial.dataset.media = '(max-width:767px)';
  if (opts.block) Object.defineProperty(w,'localStorage',{ get(){ throw Error('blocked'); } });
  const observers = [];
  if (opts.observe) w.IntersectionObserver = class {
    constructor(fn) { this.fn = fn; observers.push(this); }
    observe(el) { this.el = el; }
    disconnect() { this.stopped = true; }
    view() { this.fn([{target:this.el,isIntersecting:true,intersectionRect:{width:50,height:50}}]); }
  };
  const start = () => {
    w.eval('var exports = {};'+client+';'+runtime+';exports.boot();exports.boot()');
    doc.dispatchEvent(new w.Event('DOMContentLoaded'));
  };
  if (!opts.defer) start();
  return { w, doc, trial, hits, start, observers, meta, click: () => trial.querySelector('button span').click() };
}

test('both compiled slots are inert and A has a no-JS fallback', t => {
  const { trial } = page(t,{defer:true});
  assert.equal(trial.querySelectorAll('template').length,2);
  assert.match(trial.querySelector('noscript').innerHTML,/Book a tour/);
});
test('exact 128/128 mapping of the full byte range', t => {
  const {doc, w, trial} = page(t,{bare:true,defer:true});
  const template = trial.cloneNode(true);
  for(let i=1;i<256;i++) {
    const node=template.cloneNode(true);
    node.dataset.test='exp-'+i;
    doc.body.append(node);
  }
  let i=0;
  w.crypto.getRandomValues = bytes => { bytes.fill(i++); return bytes; };
  w.eval('var exports = {};'+runtime+';exports.boot()');
  doc.dispatchEvent(new w.Event('DOMContentLoaded'));
  for (const arm of ['A','B']) assert.equal(doc.querySelectorAll('ree-test[data-variant="'+arm+'"]').length,128);
  assert.equal(w.localStorage.length,0);
});
test('only selected button is live, click on child node counts once and targets GA4', t => {
  const {trial,click,hits}=page(t,{stream:'G-ABC1234'});
  assert.equal(trial.querySelectorAll('button').length,1);
  assert.match(trial.textContent,/Check availability/);
  click(); click();
  const params={experiment_id:'kayak-button-v1',experiment_variant:'B',experiment_goal:'click',send_to:'G-ABC1234'};
  assert.deepEqual(JSON.parse(JSON.stringify(hits)),[['event','ree_exposure',params],['event','ree_conversion',params]]);
});
test('a reload and Astro client navigation preserve assignment and deduplicate both events',t=>{
  const p=page(t,{byte:0});
  p.click();
  const item=JSON.parse(p.w.localStorage.getItem(key));
  const q=page(t,{byte:255,item});
  q.doc.dispatchEvent(new q.w.Event('astro:page-load'));
  q.click();
  assert.equal(q.trial.dataset.variant,'A');
  assert.equal(q.hits.length,0);
  const newTrial=q.doc.createElement('ree-test');
  newTrial.dataset.test='second';
  newTrial.dataset.goal='click';
  newTrial.innerHTML='<template data-a>A</template><template data-b>B</template>';
  q.trial.replaceWith(newTrial);
  q.doc.dispatchEvent(new q.w.Event('astro:page-load'));
  assert.equal(newTrial.textContent,'B');
  assert.equal(q.hits.length,1);
});
test('no persistence or events before permission, both stop when revoked',t=>{
  const p=page(t,{required:true});
  assert.equal(p.trial.dataset.variant,'A');
  assert.equal(p.w.localStorage.length,0);
  assert.equal(p.hits.length,0);
  p.w.exports.setConsent(true);
  assert.equal(p.trial.dataset.variant,'B');
  assert.equal(p.hits.length,1);
  p.w.localStorage.setItem('unrelated','yes');
  p.w.exports.setConsent(false);p.click();
  assert.equal(p.w.localStorage.length,1);
  assert.equal(p.w.localStorage.getItem('unrelated'),'yes');
  assert.equal(p.hits.length,1);
});
test('late consent never replaces a form in use',t=>{
  const p=page(t,{path:'form/',required:true});
  const select=p.doc.querySelector('select');
  select.dispatchEvent(new p.w.Event('input',{bubbles:true}));
  p.w.exports.setConsent(true);
  assert.equal(p.doc.querySelector('select'),select);
  assert.equal(p.hits.length,0);
});
test('previews are unmeasured and leave the real assignment intact',t=>{
  const item={variant:'A',seen:true,goal:'click',until:Date.now()+50000};
  const p=page(t,{item,search:'?sc_preview=kayak-button-v1:B'});
  p.click();
  assert.equal(p.trial.dataset.variant,'B');
  assert.deepEqual(JSON.parse(p.w.localStorage.getItem(key)),item);
  assert.equal(p.hits.length,0);
});
test('blocked storage and ineligible screens stay on unmeasured A',t=>{
  for(const opts of [{block:true},{eligible:false}]) {
    const p=page(t,opts);p.click();
    assert.equal(p.trial.dataset.variant,'A');
    assert.equal(p.hits.length,0);
  }
});
test('GTM receives the exposed headline and an external goal, never the direct event',t=>{
  const p=page(t,{path:'headline/',mode:'gtm'});
  p.doc.querySelector('.cta').click();
  assert.equal(p.hits.length,0);
  assert.deepEqual(Array.from(p.w.dataLayer,x=>x.event),['ree_exposure','ree_conversion']);
  assert.equal(p.w.dataLayer[1].experiment_id,'kayak-headline-v1');
});
test('submit does not include form values, repeated submissions count once',t=>{
  const p=page(t,{path:'form/'});
  assert.equal(p.doc.querySelectorAll('select').length,1);
  for(let i=0;i<2;i++)p.doc.querySelector('form').dispatchEvent(new p.w.Event('submit',{bubbles:true}));
  assert.equal(p.hits.length,2);
  assert.equal(p.hits[1][2].experiment_goal,'submit');
  assert.equal(Object.keys(p.hits[1][2]).length,3);
});
test('expose on intersection, count only an explicit custom success',t=>{
  const p=page(t,{goal:'custom',observe:true});
  p.w.exports.convert('kayak-button-v1');
  assert.equal(p.hits.length,0);
  p.observers[0].view();
  p.click();
  assert.equal(p.hits.length,1);
  p.w.exports.convert('kayak-button-v1');p.w.exports.convert('kayak-button-v1');
  assert.equal(p.hits.length,2);
});
test('expired records reassign and initialize a Google tag only after consent',t=>{
  const p=page(t,{stream:'G-ABC1234',load:true,required:true,item:{variant:'A',goal:'click',until:1,converted:true}});
  assert.equal(p.doc.querySelectorAll('script[src*="gtag/js"]').length,0);
  p.w.exports.setConsent(true);
  p.doc.dispatchEvent(new p.w.Event('astro:page-load'));
  assert.equal(p.doc.querySelectorAll('script[src*="gtag/js"]').length,1);
  assert.deepEqual(p.hits.map(h=>h[0]),['js','config','event']);
  assert.equal(p.hits[1][2].send_page_view,false);
  assert.equal(p.trial.dataset.variant,'B');
});

test('opt-in delivery works alongside GA4 and retries reuse the same assignment',async t=>{
  const s=simulator('https://example.test');
  const sent=[];
  const opts={sheets:true,fetch:async (path,init)=>{
    assert.equal(path,'/api/soundcheck');
    assert.equal(init.keepalive,true);
    assert.equal(init.referrerPolicy,'no-referrer');
    sent.push(JSON.parse(init.body));
    // The incoming server request does not carry the DOM's AbortSignal.
    const {signal,...http}=init;
    assert.equal(signal.aborted,false);
    return s.handle(new Request('https://example.test'+path,{...http,headers:{...init.headers,origin:'https://example.test'}}));
  }};
  const status=p=>new Promise(resolve=>p.w.addEventListener('ree:sheets',e=>resolve(e.detail.status),{once:true}));
  const p=page(t,{...opts,defer:true});
  const first=status(p);
  p.start();
  assert.equal(await first,'saved');
  s.statuses.offline=true;
  const pending=status(p);p.click();p.click();
  assert.equal(await pending,'retrying');
  assert.equal(p.hits.length,2);
  s.statuses.offline=false;
  const q=page(t,{...opts,item:JSON.parse(p.w.localStorage.getItem(key)),defer:true});
  const restored=status(q);q.start();
  assert.equal(await restored,'saved');
  assert.equal(q.hits.length,0);
  assert.equal(s.log.length,2);
  assert.equal(s.results[1][7],1);
  assert.equal(sent.length,3);
  assert.equal(new Set(sent.map(r=>r.receipt)).size,1);
  assert.equal(JSON.parse(q.w.localStorage.getItem(key)).sheet.pending,false);
  assert.ok(!JSON.stringify(p.hits).includes(sent[0].receipt));
});

test('no Sheets request by default, while denied, or in preview',t=>{
  let calls=0;
  for(const opts of [{},{sheets:true,required:true},{sheets:true,search:'?sc_preview=kayak-button-v1:B'}]) {
    const p=page(t,{...opts,fetch:()=>{calls++;return Promise.resolve(new Response(null,{status:204}));}});
    p.click();
  }
  assert.equal(calls,0);
});

test('revocation aborts the outstanding delivery and removes its queued data',t=>{
  let signal;
  const p=page(t,{sheets:true,fetch:(_,init)=>{
    signal=init.signal;
    return new Promise(()=>{});
  }});
  p.w.exports.setConsent(false);
  assert.equal(signal.aborted,true);
  assert.equal(p.w.localStorage.getItem(key),null);
});

test('late exposure response cannot acknowledge a pending conversion, broken Google tag cannot block Sheets',async t=>{
  const replies=[];
  const p=page(t,{defer:true,sheets:true,fetch:()=>new Promise(resolve=>replies.push(resolve))});
  p.w.gtag=()=>{throw Error('blocked')};
  p.start();p.click();
  assert.equal(replies.length,2);
  replies[0](new Response(null,{status:204}));
  await new Promise(r=>setImmediate(r));
  assert.equal(JSON.parse(p.w.localStorage.getItem(key)).sheet.pending,true);
  replies[1](new Response('fallback',{status:200}));
  await new Promise(r=>setImmediate(r));
  assert.equal(JSON.parse(p.w.localStorage.getItem(key)).sheet.pending,true);
});
