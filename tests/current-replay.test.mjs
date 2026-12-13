import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../app/'+name,import.meta.url),'utf8');
const script=read('currents.js');
const {replayPack,replayFrame}=Function(script.split('// View only.')[0]+';return {replayPack,replayFrame}')();
function fixture(){
  const encode=a=>{const b=Buffer.alloc(a.length*2);a.forEach((n,i)=>b.writeInt16LE(n,2*i));return b.toString('base64')};
  return {schema:'sailhack-replay-1',frames:[encode([100,-50]),encode([-100,50])],points:[[1,51]],
    maps:[{id:'abc',name:'Test',box:[0,51,1,52],rings:[]}],outline:{q:10,rings:[]},
    local:['brightlingsea','solent'].map((venue,i)=>({venue,step:i?100:50,seconds:900,start:'2026-12-11T16:00:00Z',
      points:[[0,51]],delta:Array(5).fill(Buffer.from([i?255:40]).toString('base64')),
      data:Array(5).fill(encode([500,-250,0,250]))}))};
}
test('align 15 minute and hourly components in m/s without spatial infill',()=>{
  const p=replayPack(fixture()),points=replayFrame(p,1);
  assert.deepEqual(points.map(({u,v,step,flag})=>[u,v,step,flag]),[[.5,-.25,50,false],[.5,-.25,100,true],[.5,-.25,0,undefined]]);
  assert.equal(replayFrame(p,2)[2].u,0);
  assert.equal(replayFrame(p,4)[2].u,-1);
  p.local[0].data[0]=Buffer.from([0,128,0,128,0,128,0,128]).toString('base64');
  assert.equal(replayFrame(p,0).length,2);
});
test('reject mismatched dates, bad position and truncated samples',()=>{
  for(const alter of [p=>p.local[1].start='2026-12-12T12:00Z',p=>p.points[0][1]=99,p=>p.frames.pop(),
    p=>p.local[0].delta.pop(),p=>p.local[0].data[2]='',p=>p.maps[0].id='../bad']){
    const pack=fixture();alter(pack);assert.throws(()=>replayPack(pack));
  }
});
test('Tide opens a separate offline viewer with no automatic network or GPS use',()=>{
  assert.match(read('index.html'),/href="currents.html"/);
  assert.match(read('currents.html'),/default-src 'none'/);
  assert.doesNotMatch(script,/innerHTML|fetch\(|localStorage|geolocation|postMessage/);
  assert.doesNotThrow(()=>new Function(script));
});
