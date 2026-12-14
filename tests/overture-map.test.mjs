import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {gzipSync} from 'node:zlib';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function harness(extra={}){
  const context={window:{},TextDecoder,TextEncoder,Uint8Array,DataView,URL,Response,Blob,ReadableStream,DecompressionStream,...extra};
  vm.runInNewContext(read('app/overture-map-v14.js'),context);
  return context.window.SailHackOverture;
}
const m=harness().test;
const plain=v=>JSON.parse(JSON.stringify(v));
const vi=n=>{const out=[];while(n>127){out.push((n%128)|128);n=Math.floor(n/128);}out.push(n);return out;};
const msg=(f,bytes)=>[...vi(f*8+2),...vi(bytes.length),...bytes];
const v=(f,n)=>[...vi(f*8),...vi(n)];
const layer=(name,type,geom)=>msg(3,[...msg(1,[...new TextEncoder().encode(name)]),...msg(2,[...v(3,type),...msg(4,geom)]),...v(5,4096),...v(15,2)]);
test('PMTiles Hilbert IDs and range limits',()=>{
  assert.equal(m.tileID(0,0,0),0);
  assert.deepEqual([[0,0],[0,1],[1,1],[1,0]].map(([x,y])=>m.tileID(1,x,y)),[1,2,3,4]);
  const ids=[];for(let x=0;x<4;x++)for(let y=0;y<4;y++)ids.push(m.tileID(2,x,y));assert.deepEqual(ids.sort((a,b)=>a-b),Array.from({length:16},(_,i)=>5+i));
  assert.throws(()=>m.tileID(2,4,0));
});
test('PMTiles header validates compression, extent, and root directory',()=>{
  const b=new Uint8Array(127),d=new DataView(b.buffer);b.set(new TextEncoder().encode('PMTiles'));b[7]=3;
  d.setBigUint64(8,127n,true);d.setBigUint64(16,9n,true);b[97]=2;b[98]=2;b[99]=1;b[100]=0;b[101]=13;
  const h=m.header(b);assert.equal(h.max,13);assert.equal(h.root,127);
  b[99]=2;assert.throws(()=>m.header(b));
});
test('directory decoding handles runs, contiguous offsets, leaves and holes',()=>{
  const d=m.directory(Uint8Array.from([2,5,4,2,0,3,4,1,0]));
  assert.deepEqual(plain(d),[{id:5,run:2,length:3,offset:0},{id:9,run:0,length:4,offset:3}]);
  assert.equal(m.entry(d,6).id,5);assert.equal(m.entry(d,7),null);assert.equal(m.entry(d,10).id,9);
  assert.throws(()=>m.directory(Uint8Array.from([2,5])));
});
test('MVT reads polygon holes and lines; unrelated layers never become land',()=>{
  const square=[9,0,0,26,20,0,0,20,19,0,15];
  const hole=[9,4,15,26,0,12,12,0,0,11,15];
  const stream=[9,2,2,10,6,0];
  const bytes=Uint8Array.from([...layer('land',3,[...square,...hole]),...layer('water',3,square),...layer('water',2,stream),...layer('infrastructure',3,square)]);
  const decoded=m.decode(bytes);
  assert.equal(decoded.land.length,1);assert.equal(decoded.land[0].paths.length,2);
  assert.deepEqual(plain(decoded.land[0].paths[0]),[[0,0],[10,0],[10,10],[0,10],[0,0]]);
  assert.equal(decoded.water.length,1);assert.deepEqual(plain(decoded.lines[0].paths[0]),[[1,1],[4,1]]);
  assert.throws(()=>m.geometry(Uint8Array.from([9,0,0]),3));
});
test('tile enumeration works in UK and southern hemisphere; wrap the dateline and clip at Mercator limits',()=>{
  for(const box of [[.95,51.78,1.07,51.83],[151.15,-33.9,151.27,-33.8]]){
    const t=m.tileList(box,12);assert.ok(t.length>0);assert.ok(t.every(q=>q.x>=0&&q.y>=0&&q.x<4096&&q.y<4096));
  }
  const wrap=m.tileList([179,0,181,1],7);assert.ok(wrap.some(t=>t.x===127&&t.shift===0));assert.ok(wrap.some(t=>t.x===0&&t.shift===360));
  assert.ok(m.tileList([-1,85,1,86],7).length);assert.equal(m.tileList([-1,86,1,89],7),null);
  assert.equal(m.tileList([-180,-80,180,80],13),null);
});
test('fallback is opt-in before production, legacy hydro and survey inputs remain separate',()=>{
  const html=read('app/index.html'),sw=read('sw.js');
  assert.equal(harness().config.production,false);
  assert.match(html,/S\.layers\?\.overture \?\? \(window\.SailHackOverture\?\.config\.production === true\)/);
  const lands=html.split('function landSources(){')[1].split('function landPaths')[0];
  assert.doesNotMatch(lands,/Overture|overture/);
  assert.match(html,/detailSurvey\(ctx,box/);assert.match(html,/drawStream\(\{ctx/);
  assert.match(sw,/\.\/app\/overture-map-v14\.js/);assert.match(sw,/k !== WORLD/);
});

test('a successful empty tile does not force the entire UK view back to legacy',()=>{
  const list=m.viewport([-22,43,20,67],380,{min:0,max:13});
  assert.ok(list.length>1);
  const available=new Map(list.map(t=>[t.k,{land:[],water:[]}]));
  available.set(list[0].k,{land:[{}],water:[]});
  assert.equal(m.coverage(list,available).ready,true);
  available.delete(list[1].k);
  assert.equal(m.coverage(list,available).ready,false);
  available.set(list[1].k,{land:[],water:[]});
  available.set(list[0].k,{land:[],water:[]});
  assert.equal(m.coverage(list,available).ready,false);
});

test('directory accepts large unrequested tile entries and zero-byte tile runs',()=>{
  const big=5*1024*1024;
  const dir=m.directory(Uint8Array.from([2,5,4,1,1,...vi(big),0,1,0]));
  assert.equal(m.entry(dir,5).length,big);
  assert.equal(m.entry(dir,9).length,0);
  assert.equal(m.entry(dir,9).offset,big);
  assert.throws(()=>m.directory(Uint8Array.from([1,5,0,0,1])));
});
test('large selected objects use bounded byte ranges and preserve byte order',async()=>{
  const requests=[],chunk=4*1024*1024;
  const w=harness({AbortController,setTimeout,clearTimeout,fetch:async (url,options)=>{
    const [a,b]=options.headers.Range.slice(6).split('-').map(Number);
    requests.push([a,b]);
    return new Response(new Uint8Array(b-a+1).fill(requests.length),{
      status:206,headers:{'content-range':'bytes '+a+'-'+b+'/99999999',etag:'"test"'}
    });
  }});
  const data=new Uint8Array(await w.test.range(100,chunk+3));
  assert.deepEqual(requests,[[100,100+chunk-1],[100+chunk,100+chunk+2]]);
  assert.equal(data.length,chunk+3);
  assert.equal(data[chunk-1],1);assert.equal(data[chunk],2);
  await assert.rejects(w.test.range(0,17*1024*1024),/archive object range/);
});

test('dense vector layers stream without an arbitrary 50,000-feature cutoff',()=>{
  const square=[9,0,0,26,20,0,0,20,19,0,15];
  const feature=msg(2,[...v(3,3),...msg(4,square)]);
  const n=50001, name=msg(1,[...new TextEncoder().encode('land')]), ext=v(5,4096);
  const size=name.length+feature.length*n+ext.length, prefix=[...vi(26),...vi(size)];
  const bytes=new Uint8Array(prefix.length+size);
  bytes.set(prefix);let p=prefix.length;bytes.set(name,p);p+=name.length;
  for(let i=0;i<n;i++){bytes.set(feature,p);p+=feature.length;}
  bytes.set(ext,p);
  let count=0;
  const d=m.decode(bytes,(kind,value)=>{assert.equal(kind,'land');assert.equal(value.paths.length,1);count++;});
  assert.equal(count,n);assert.equal(d.land.length,0);
  class Path {moveTo(){}lineTo(){}closePath(){}}
  const w=harness({Path2D:Path});
  const paths=w.test.pathsFor({z:4,x:7,y:5},bytes);
  assert.equal(paths.land.length,1);assert.equal(paths.water.length,0);
});
test('geometry rejects impossible coordinate counts without allocating them',()=>{
  assert.throws(()=>m.geometry(Uint8Array.from(vi(8*1000000+1)),3),/truncated geometry/);
});

test('oversized gzip tiles retain only needed land/water geometry, without retaining irrelevant payloads',async()=>{
  const square=[9,0,0,26,20,0,0,20,19,0,15];
  const name=msg(1,[...new TextEncoder().encode('land_cover')]);
  const large=new Uint8Array(33*1024*1024);
  const payloadHeader=[...vi(34),...vi(large.length)];
  const layerLength=name.length+payloadHeader.length+large.length;
  const head=Uint8Array.from([...vi(26),...vi(layerLength),...name,...payloadHeader]);
  const useful=Uint8Array.from(layer('land',3,square));
  const compressed=gzipSync(Buffer.concat([head,large,useful]));
  const filtered=await m.filterTile(compressed,2);
  assert.ok(filtered.length<100);
  assert.deepEqual(plain(m.decode(filtered)),plain(m.decode(useful)));
});
test('filter keeps geometry when MVT name arrives after feature and strips attributes',async()=>{
  const square=[9,0,0,26,20,0,0,20,19,0,15];
  const feature=msg(2,[...v(1,123),...msg(2,[0,0]),...v(3,3),...msg(4,square)]);
  const bytes=Uint8Array.from(msg(3,[...feature,...v(5,4096),...msg(1,[...new TextEncoder().encode('water')]),...v(15,2)]));
  const out=await m.filterTile(bytes,1);
  assert.ok(out.length<bytes.length);
  assert.deepEqual(plain(m.decode(out)),plain(m.decode(bytes)));
  await assert.rejects(m.filterTile(bytes.subarray(0,bytes.length-1),1),/truncated/);
});

test('global view clips to one world and uses valid wrapped tile IDs',()=>{
  const list=m.viewport([-200,-150,200,150],380,{min:0,max:13});
  assert.ok(list.length>0&&list.length<=48);
  assert.ok(list.every(t=>t.x>=0&&t.x<2**t.z&&t.y>=0&&t.y<2**t.z));
  const west=m.tileList([-181,-1,-179,1],7);
  assert.ok(west.some(t=>t.x===127&&t.shift===-360));
  assert.ok(west.some(t=>t.x===0&&t.shift===0));
});

test('continental tile inputs exceeding the directory object limit stream in bounded requests',async()=>{
  const requests=[],chunk=4*1024*1024,len=17327764;
  const w=harness({AbortController,setTimeout,clearTimeout,fetch:async (url,options)=>{
    const [a,b]=options.headers.Range.slice(6).split('-').map(Number);
    requests.push([a,b]);
    return new Response(new Uint8Array(b-a+1).fill(requests.length),{
      status:206,headers:{'content-range':'bytes '+a+'-'+b+'/99999999',etag:'"test"'}
    });
  }});
  const reader=w.test.rangeStream(100,len).getReader();
  let total=0;
  for(;;){
    const {done,value}=await reader.read();if(done)break;
    assert.ok(value.length<=65536);
    assert.equal(value[0],Math.floor(total/chunk)+1);
    total+=value.length;
  }
  assert.equal(total,len);assert.equal(requests.length,5);
  assert.equal(requests[4][1],100+len-1);
  assert.throws(()=>w.test.rangeStream(0,65*1024*1024),/compressed input budget/);
});
test('the stream filter accepts gzip data split across network chunks',async()=>{
  const useful=Uint8Array.from(layer('water',3,[9,0,0,26,20,0,0,20,19,0,15]));
  const compressed=gzipSync(useful);
  const stream=new ReadableStream({start(c){for(let p=0;p<compressed.length;p+=3)c.enqueue(compressed.subarray(p,p+3));c.close();}});
  const filtered=await m.filterTile(stream,2);
  assert.deepEqual(plain(m.decode(filtered)),plain(m.decode(useful)));
});

test('interrupted byte ranges retry the same bytes without duplicating stream output',async()=>{
  const requests=[],chunk=4*1024*1024;
  const w=harness({AbortController,setTimeout,clearTimeout,console,fetch:async (url,options)=>{
    const wanted=options.headers.Range;
    requests.push(wanted);
    const [a,b]=wanted.slice(6).split('-').map(Number);
    if(requests.length===2)throw new TypeError('fetch failed: socket closed');
    if(requests.length===3)return new Response(null,{status:503});
    return new Response(new Uint8Array(b-a+1).fill(a===100?1:2),{
      status:206,headers:{'content-range':'bytes '+a+'-'+b+'/99999999',etag:'"same"'}
    });
  }});
  const reader=w.test.rangeStream(100,chunk+7).getReader();let total=0;
  for(;;){const {done,value}=await reader.read();if(done)break;
    assert.ok(value.every(v=>v===(total<chunk?1:2)));total+=value.length;
  }
  assert.equal(total,chunk+7);
  assert.equal(requests.length,4);
  assert.equal(requests[1],requests[2]);assert.equal(requests[2],requests[3]);
});
test('range retries are finite and never hide archive integrity or permanent HTTP errors',async()=>{
  let calls=0;
  const context={AbortController,setTimeout:(fn,ms)=>setTimeout(fn,ms===12000?12000:0),clearTimeout,console};
  const dead=harness({...context,fetch:async()=>{calls++;throw new TypeError('socket closed');}});
  await assert.rejects(dead.test.range(0,3),/socket closed/);assert.equal(calls,4);
  calls=0;
  const bad=harness({...context,fetch:async()=>{calls++;return new Response(null,{status:403});}});
  await assert.rejects(bad.test.range(0,3),/HTTP 403/);assert.equal(calls,1);
  calls=0;
  const changed=harness({...context,fetch:async()=>{
    calls++;return new Response(new Uint8Array(3),{status:206,headers:{etag:calls===1?'"old"':'"new"'}});
  }});
  await changed.test.range(0,3);
  await assert.rejects(changed.test.range(3,3),/archive changed/);assert.equal(calls,2);
  calls=0;
  const wrong=harness({...context,fetch:async()=>{calls++;return new Response(new Uint8Array(3),{status:206,headers:{'content-range':'bytes 3-5/10'}});}});
  await assert.rejects(wrong.test.range(0,3),/range mismatch/);assert.equal(calls,1);
});

test('bundled world overview is small, spans both hemispheres and is cached offline',()=>{
  const raw=read('app/world-outline.json'),doc=JSON.parse(raw),rings=m.parseOverview(doc);
  assert.ok(raw.length<100000);
  assert.ok(rings.length>100);
  assert.ok(rings.some(r=>r.minX< -120&&r.maxY>50));
  assert.ok(rings.some(r=>r.maxX>140&&r.minY< -30));
  assert.ok(rings.some(r=>r.minX< -50&&r.minY< -45));
  assert.ok(rings.some(r=>r.minX<20&&r.maxX>30&&r.minY< -25&&r.maxY>20));
  assert.match(read('sw.js'),/\.\/app\/world-outline\.json/);
  assert.equal(m.broadView([-180,-85,180,85]),true);
  assert.equal(m.broadView([.95,51.78,1.07,51.83]),false);
  assert.throws(()=>m.parseOverview({q:1000,rings:[[181000,0,1,1,1,1,1,1]]}),/bounds/);
});
test('world outline draws while Overture is unavailable, but not at racing zoom',async()=>{
  const data=JSON.parse(read('app/world-outline.json'));
  const redraws=[],requests=[];
  class Path {constructor(){this.points=[];}moveTo(x,y){this.points.push([x,y]);}lineTo(x,y){this.points.push([x,y]);}closePath(){}}
  const w=harness({Path2D:Path,AbortController,setTimeout,clearTimeout,console,
    location:{href:'https://sailhack.com/app/'},
    requestAnimationFrame:fn=>queueMicrotask(fn),
    fetch:async url=>{requests.push(String(url));return String(url).endsWith('/world-outline.json')?new Response(JSON.stringify(data)):new Response(null,{status:403});}
  });
  await new Promise(resolve=>w.setRedraw(()=>{redraws.push(true);resolve();}));
  const fills=[];
  const ctx={save(){},restore(){},fillRect(){},fill(p){fills.push(p);}};
  const project=p=>({x:p.lon+180,y:85-p.lat});
  assert.equal(w.draw(ctx,[-180,-85,180,85],project,360,170,false),true);
  assert.equal(w.display(),'overview');
  assert.ok(fills[0].points.length>1000);
  assert.ok(fills[0].points.some(([x,y])=>x<60&&y<50));
  assert.ok(fills[0].points.some(([x,y])=>x>300&&y>100));
  const europe=[-13,30,37,66],projectEurope=p=>({x:(p.lon+13)*8,y:(66-p.lat)*8});
  for(let i=0;i<5;i++){
    assert.equal(w.draw(ctx,europe,projectEurope,400,288,false),true);
    assert.equal(w.display(),'overview');
    assert.match(w.status(),/Zoom in for detailed Overture/);
  }
  assert.deepEqual(requests,['https://sailhack.com/app/world-outline.json']);
  assert.equal(w.draw(ctx,[.95,51.78,1.07,51.83],project,380,400,false),false);
  assert.equal(w.display(),'legacy');
});

test('fresh HTML and precached shell use the same versioned map renderer',()=>{
  const html=read('app/index.html'),sw=read('sw.js'),smoke=read('tools/overture-smoke.mjs');
  assert.match(html,/<script src="\.\/overture-map-v14\.js"><\/script>/);
  assert.match(sw,/\.\/app\/overture-map-v14\.js/);
  assert.match(smoke,/app\/overture-map-v14\.js/);
  assert.doesNotMatch(html,/<script src="\.\/overture-map\.js"><\/script>/);
});
