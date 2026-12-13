import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
const html = read('app/index.html');
const map = JSON.parse(read('venues/brightlingsea.json'));
const section = (a,b) => html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+1));
const now = Date.parse('2026-12-13T12:00:00Z');
function race(events, id='brightlingsea', k=.055){
  const arrows=[], labels=[];
  const doc={id,pts:[[51.8046,1.023]],u:[50,50],v:[0,0],_p:{
    hours:2,n:1,t0:now,step:3600000,warp:[],hw:events.map(([k,h])=>({k,t:now+h*3600000}))}};
  const draw=Function('venue','doc','Date','arrowHead',read('app/current-data.js')+'\n'+
    section('function inRing','function stHoles')+section('function landAt','/* destructive')+
    section('function chRise','// the stream at a channel')+
    section('function inFlagCreek','/* ---------------- chart diamonds')+
    `
    const streamVenueId=()=>doc.id, streamDoc=()=>doc, stPrep=d=>d._p, stModelT=(p,t)=>t;
    const stX=()=>({dia:[],geo:{chPts:[[51.8015,1.032]]}}), stAdjust=v=>v;
    const landVer=0, landSources=()=>[], stHoles=()=>[[51.805,1.04]], streamAt=()=>({x:1,y:0});
    const toXY=p=>({x:(p.lon-1.015)*68800,y:(p.lat-51.805)*111195});
    const admNow=()=>null; return drawStream;`)(map,doc,{now:()=>now},
      (ctx,x,y,dx,dy)=>arrows.push({x,y,dx,dy,color:ctx.fillStyle}));
  const ctx=new Proxy({fillText:s=>labels.push(s),measureText:()=>({width:150})},
    {get:(o,p)=>o[p]??(()=>{})});
  draw({ctx,k,w:350,h:400,S2:p=>({x:20+p.x*k,y:200-p.y*k}),vec:p=>({x:p.x,y:-p.y}),
    onScreen:(p,m)=>p.x>m&&p.y>m&&p.x<350-m&&p.y<400-m});
  return {arrows,labels};
}
test('Race replaces regional, hole and side-channel arrows at 6 km and reverses along Flag Creek',()=>{
  const ebb=race([['HW',-3],['LW',3]]), flood=race([['LW',-3],['HW',3]]);
  assert.ok(ebb.arrows.length>=4);
  assert.equal(ebb.arrows.length,flood.arrows.length);
  ebb.arrows.forEach((p,i)=>{
    assert.equal(p.color,'#36e4d0');
    assert.ok(p.dx<0 && flood.arrows[i].dx>0);
    assert.ok(Math.abs(p.dy+flood.arrows[i].dy)<1e-8);
  });
  assert.ok(ebb.labels.some(s=>s.includes('est. ebb ~1.0 kn')));
  assert.ok(flood.labels.some(s=>s.includes('est. flood')));
});
test('Race omits slack and unsupported estimates and leaves other venues alone',()=>{
  for(const events of [[],[['HW',-2]],[['HW',0],['LW',6]],[['HW',-6],['LW',6]],[['LW',-3],['LW',3]]])
    assert.equal(race(events).arrows.length,0);
  assert.ok(race([],'solent').arrows.some(p=>p.color==='#b48cff' && p.dx>0));
});
