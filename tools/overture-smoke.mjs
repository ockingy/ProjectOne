// Optional live network validation; separate from deterministic unit tests.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const context={window:{},fetch,AbortController,setTimeout,clearTimeout,TextDecoder,TextEncoder,Blob,Response,URL,DecompressionStream,Uint8Array,DataView};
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
