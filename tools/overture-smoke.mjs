// Optional live network validation; separate from deterministic unit tests.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
class CheckedPath {moveTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y));}lineTo(x,y){assert.ok(Number.isFinite(x)&&Number.isFinite(y));}closePath(){}}
const context={window:{},Path2D:CheckedPath,fetch,AbortController,setTimeout,clearTimeout,TextDecoder,TextEncoder,Blob,Response,URL,ReadableStream,DecompressionStream,Uint8Array,DataView};
vm.runInNewContext(readFileSync(new URL('../app/overture-map.js',import.meta.url),'utf8'),context);
const world=context.window.SailHackOverture;
if(process.argv[2]){
  const u=new URL(process.argv[2]);
  assert.equal(u.protocol,'https:');
  world.config.url=u.href;
}
const m=world.test,z=await m.metadata();
console.log('Archive native zoom',z);
const venues=[['Brightlingsea',1.015,51.803],['Dart',-3.59,50.37],['Medina',-1.30,50.745],['Thames',-0.31,51.43],['Garda',10.75,45.72],['Sydney',151.25,-33.85],['San Francisco',-122.39,37.81]];
for(const [name,lon,lat] of venues){
  const [t]=m.tileList([lon-.000001,lat-.000001,lon+.000001,lat+.000001],z.max);
  const {bytes}=await m.tileBytes(t.z,t.x,t.y);
  const g=m.decode(bytes);
  assert.ok(g.land.length+g.water.length>0,name+' missing polygon geometry');
  console.log(name,t.z,t.x,t.y,'bytes',bytes.length,'land',g.land.length,'water',g.water.length,'lines',g.lines.length);
}

for(const [name,box,width] of [
  ['World',[-180,-85,180,85],380],
  ['UK wide',[-22,43,20,67],380],
  ['UK and Ireland',[-12,48,5,61],380],
  ['Brightlingsea racing',[.97,51.77,1.07,51.83],380],
  ['Garda lake',[10.58,45.48,10.96,45.91],380],
  ['Sydney harbour',[151.17,-33.89,151.32,-33.79],380],
  ['Fiji dateline',[179.6,-17.1,180.5,-16.5],380],
  ['Cape Town',[18.36,-34.05,18.53,-33.85],380],
  ['North America',[-125,30,-65,55],380],
  ['South America',[-82,-55,-34,12],380],
  ['Asia',[95,15,145,45],380]
]){
  const list=m.viewport(box,width,z);
  assert.ok(list?.length,name+' no viewport tiles');
  const loaded=new Map();
  if(name==='World'){
    const coarse=m.tileList(box,0);
    for(const t of coarse){const {bytes}=await m.tileBytes(t.z,t.x,t.y);loaded.set(t.k,m.pathsFor(t,bytes));}
    assert.ok(m.coverage(coarse,loaded).ready,'coarse world viewport must load');
    assert.ok(m.displayPlan(list,[coarse],loaded,false)?.complete,'coarse coverage available before detailed world tiles');
    console.log('World coarse-first viewport passed');
  }
  for(const t of list){
    const {bytes}=await m.tileBytes(t.z,t.x,t.y);
    console.log(name,'tile',t.z,t.x,t.y,'decoded bytes',bytes.length);
    loaded.set(t.k,m.pathsFor(t,bytes));
    if(name==='World')assert.ok(m.displayPlan(list,[m.tileList(box,0)],loaded,true),'progressive world viewport remains drawable');
  }
  const coverage=m.coverage(list,loaded);
  console.log(name,'zoom',list[0].z,'coverage',coverage);
  assert.ok(coverage.ready,name+' renderer would fall back');
}
