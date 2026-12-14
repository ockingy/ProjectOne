import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../worker/src/overture.js',import.meta.url),'utf8');
const {isOverturePath,overtureResponse}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const path='/data/overture/'+'a'.repeat(64)+'/base.pmtiles',url='https://api.sailhack.com'+path;
const meta={size:1000,etag:'abc',httpEtag:'"abc"'};
function env(){return {DATA:{head:async k=>{assert.equal(k,path.slice(6));return meta;},get:async(k,o)=>{assert.equal(k,path.slice(6));assert.equal(o.onlyIf.etagMatches,'abc');return {etag:'abc',body:new Uint8Array(o.range.length)};}}};}
test('map endpoint restricts paths and requires bounded byte ranges',async()=>{
  assert.ok(isOverturePath(path));assert.ok(!isOverturePath('/data/stream/index.json'));
  for(const range of [null,'bytes=0-','bytes=0-10,20-30','bytes=8-3','bytes=0-99999999']){
    const r=await overtureResponse(new Request(url,{headers:range?{range}:{}}),{},path);
    assert.equal(r.status,400);
  }
  const r=await overtureResponse(new Request(url,{headers:{range:'bytes=990-1000'}}),env(),path);
  assert.equal(r.status,416);assert.equal(r.headers.get('content-range'),'bytes */1000');
});
test('range response returns exact bytes and exposes required headers',async()=>{
  const r=await overtureResponse(new Request(url,{headers:{range:'bytes=0-126'}}),env(),path);
  assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes 0-126/1000');
  assert.equal((await r.arrayBuffer()).byteLength,127);assert.equal(r.headers.get('etag'),'"abc"');
  assert.match(r.headers.get('access-control-expose-headers'),/content-range/);
});
test('CORS preflight never touches R2, other methods are rejected',async()=>{
  const r=await overtureResponse(new Request(url,{method:'OPTIONS'}),{},path);
  assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-headers'),'range');
  assert.equal((await overtureResponse(new Request(url,{method:'POST'}),{},path)).status,405);
});
