import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../app/'+name,import.meta.url),'utf8');
const script=read('currents.js');
const {replayPack,replayFrame}=Function(read('current-data.js')+';return SHReplay')();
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
test('venue replay tracks a fixed cell through rising, missing and returning water',()=>{
  const SHReplay=Function(read('current-data.js')+';return SHReplay')();
  const pack=fixture(),run=pack.local[0];
  const encode=values=>{const b=Buffer.alloc(8);values.forEach((v,i)=>b.writeInt16LE(v,2*i));return b.toString('base64')};
  run.data[0]=encode([0,-1000,-145,341]);
  run.data[1]=encode([500,0,150,370]);
  run.data[2]=encode([-32768,-32768,-32768,-32768]);
  assert.equal(SHReplay.venueRun(pack,'brightlingsea'),run);
  assert.throws(()=>SHReplay.venueRun(run,'solent'));
  assert.throws(()=>SHReplay.venueRun({...run,seconds:60},run.venue));
  const raw={...run,delta:undefined};
  assert.ok(SHReplay.localFrame(SHReplay.venueRun(raw,run.venue),0)[0].flag);
  const html=read('index.html'),nodes={},$=id=>nodes[id]??={};
  const pv={id:run.venue},ctx=new Proxy({},{get:()=>()=>{}});
  nodes.pvLevel={getContext:()=>ctx};
  const field=html.slice(html.indexOf('function drawBrowseField'),html.indexOf('function renderBrowse'));
  const preview=html.slice(html.indexOf('function waterText'),html.indexOf('async function openVenuePreview'));
  const init=Function('SHReplay','$','pv','ctx',field+preview+`
    const chDraw=null;
    function landAt(){return false}
    function setText(el,s){el.textContent=s}
    function brgOf(u,v){return (Math.atan2(u,v)*180/Math.PI+360)%360}
    function drawVenuePreview(){if(pv.run||pv.creek)drawPreviewRun(ctx,()=>180,()=>200,360,400,2500)}
    return previewMode;`)(SHReplay,$,pv,ctx);
  const multiple={data:run.data.map(s=>Buffer.concat(Array(4).fill(Buffer.from(s,'base64'))).toString('base64'))};
  for(let j=0;j<4;j++)assert.deepEqual(SHReplay.levelSeries(multiple,j),[-.145,.15,null,0,0]);
  init(run);
  assert.match(nodes.pvRead.textContent,/-0.14 m ODN .*3.41 m .*1.94 kn → 180°T/);
  assert.ok(nodes.pvPrev.disabled);
  nodes.pvNext.onclick();
  assert.match(nodes.pvClock.textContent,/16:15 UTC/);
  assert.match(nodes.pvRead.textContent,/0.15 m ODN .*0.97 kn → 90°T/);
  nodes.pvNext.onclick();
  assert.match(nodes.pvRead.textContent,/dry or unavailable/);
  assert.equal(pv.drawn.length,0);
  nodes.pvPrev.onclick();
  assert.match(nodes.pvRead.textContent,/0.15 m ODN/);
  nodes.pvTime.oninput({target:{value:'4'}});
  assert.ok(nodes.pvNext.disabled);
  nodes.pvLoad.onclick();
  assert.ok(nodes.pvTimeline.hidden);
  assert.equal(pv.run,null);
  pv.doc={};
  nodes.pvCreek.onclick();
  assert.match(nodes.pvClock.textContent,/Example only/);
  assert.match(nodes.pvRead.textContent,/Ebb towards Colne/);
  nodes.pvTime.oninput({target:{value:'37'}});
  assert.match(nodes.pvRead.textContent,/Flood inland/);
  nodes.pvCreek.onclick();
  assert.ok(nodes.pvTimeline.hidden);
  assert.equal(pv.creek,null);
});

test('Flag Creek estimates reverse along the bends and never extrapolate across a missing tide',()=>{
  const {creekRoute,creekFrame,creekEstimate}=Function(read('current-data.js')+';return SHReplay')();
  const now=Date.parse('2026-12-11T12:00:00Z');
  const event=(hours,k,h)=>({t:new Date(now+hours*3600000).toISOString(),k,h});
  const events=[event(-3,'HW',2),event(3,'LW',-1),event(9,'HW',1.8)];
  const c=creekEstimate(null,events,now),route=creekRoute();
  assert.equal(c.phase[48],-1);
  assert.equal(c.phase[72],1);
  assert.equal(c.levels[60],0);
  assert.ok(Math.abs(c.levels[48]-1.5)<1e-10);
  assert.equal(c.phase[85],null);
  assert.deepEqual(creekFrame(route,c.phase[85],1),[]);
  const ebb=creekFrame(route,c.phase[48],1),flood=creekFrame(route,c.phase[72],1);
  assert.ok(ebb[0].u<0&&ebb.at(-1).v<0);
  ebb.forEach((p,i)=>{
    assert.ok(p.estimate&&p.u===-flood[i].u&&p.v===-flood[i].v);
    assert.ok(Math.abs(Math.hypot(p.u,p.v)*3600/1852-1)<1e-8);
  });
  assert.equal(creekEstimate(null,[],now).start,undefined);
  assert.equal(creekEstimate(null,[events[0],events[2]],now).start,undefined);
  const r=fixture().local[0];
  assert.equal(creekEstimate(r,events,now),null);
  r.levels=[[2],[1],[0],[1],[2]];
  assert.deepEqual(creekEstimate(r,events,now).phase,[-1,-1,0,1,1]);
});
