import test from 'node:test';
import assert from 'node:assert/strict';
import { simulator } from './sheets-simulator.mjs';

const now=Date.now();
const origin='https://demo.test';
const sample={id:'kayak-button-v1',goal:'click',receipt:'1'.repeat(32),variant:'A',exposedAt:now-2000,convertedAt:null};
function request(changes={},headers={}) {
  return new Request(origin+'/api/soundcheck',{method:'POST',headers:{origin,'content-type':'application/json',...headers},
    body:JSON.stringify({...sample,...changes})});
}

test('real handler and signed writer update one record on retries and out-of-order delivery',async()=>{
  const sheet=simulator();
  const send=async changes=>assert.equal((await sheet.handle(request(changes))).status,204);
  await send({});
  assert.deepEqual(sheet.results[1].slice(3),[1,0,0,0,0,'','']);
  await send({convertedAt:now});
  await send({convertedAt:now});
  await send({});
  assert.equal(sheet.log.length,2);
  assert.equal(sheet.log[1][5],new Date(now).toISOString());
  const b={variant:'B',receipt:'2'.repeat(32)};
  await send({...b,convertedAt:now});
  await send(b);
  await send({...b,receipt:'3'.repeat(32)});
  assert.equal(sheet.log.length,4);
  assert.deepEqual(sheet.results[1].slice(3),[1,1,1,2,1,0.5,-0.5]);
  await send({id:'kayak-form-v1',goal:'submit'});
  assert.equal(sheet.results.length,3);
  assert.notEqual(sheet.log[1][6],sheet.log[4][6]);
  assert.equal(sheet.calls[0].init.body.includes(sample.receipt),false);
  assert.equal(sheet.calls[0].init.body.includes(sheet.config.secret),false);
  assert.equal(sheet.calls[1].init.body,undefined);
  sheet.setup();
  assert.equal(sheet.log.length,5);
});

test('same assignment cannot be moved to the other variant',async()=>{
  const s=simulator();
  await s.handle(request());
  assert.equal((await s.handle(request({variant:'B'}))).status,502);
  assert.equal(s.log[1][2],'A');
  assert.equal(s.log.length,2);
});
test('rejects bad origin, foreign URL, unknown tests, invalid payload, extra fields and formula text',async()=>{
  const s=simulator();
  for(const r of [
    request({},{origin:'https://unrelated.test'}),request({},{'content-type':'text/plain'}),
    request({id:'=HYPERLINK("x")'}),request({id:'other'}),request({email:'x'}),
    request({variant:'Z'}),request({goal:'submit'}),request({receipt:'123'}),
    request({exposedAt:0}),request({convertedAt:now-3000}),request({convertedAt:'yes'}),
    request({id:'a'.repeat(2000)}),new Request(origin)
  ]) assert.ok((await s.handle(r)).status>=400);
  assert.throws(()=>s.create({...s.config,webAppUrl:'https://script.google.com.example.test/exec'}));
  assert.throws(()=>s.create({...s.config,secret:''}));
  assert.equal(s.calls.length,0);
});
test('Google credential and signed request stay server-side, unauthenticated changes fail',async()=>{
  const s=simulator();
  const wrong=s.create({...s.config,secret:'0'.repeat(64)});
  assert.equal((await wrong(request())).status,502);
  assert.equal(s.log.length,1);
  assert.equal(s.post('{}').ok,false);
  await s.handle(request());
  const signed=JSON.parse(s.calls[2].init.body);
  signed.payload=signed.payload.replace('kayak-button','hostile');
  assert.equal(s.post(JSON.stringify(signed)).ok,false);
  assert.equal(s.log.length,2);
});
test('lock timeout, interrupted write, unsafe redirects, and offline errors remain retryable',async()=>{
  const s=simulator();
  s.statuses.busy=true;
  assert.equal((await s.handle(request())).status,502);
  assert.equal(s.log.length,1);
  s.statuses.busy=false;
  s.statuses.failFlush=true;
  assert.equal((await s.handle(request())).status,502);
  assert.equal(s.statuses.locked,false);
  s.statuses.failFlush=false;
  assert.equal((await s.handle(request())).status,204);
  assert.equal(s.log.length,2);
  s.statuses.redirect='https://wrong.test/';
  assert.equal((await s.handle(request())).status,502);
  assert.ok(!s.calls.some(c=>c.url.includes('wrong.test')));
  s.statuses.offline=true;
  assert.equal((await s.handle(request())).status,503);
});
