import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
const html = read('app/index.html');
const map = JSON.parse(read('venues/brightlingsea.json'));
const section = (a,b) => html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+1));
const now = Date.parse('2026-12-13T12:00:00Z');
function race(events, id='brightlingsea', k=.055, west=1.015){
  const arrows=[], labels=[];
  const doc={id,pts:[[51.8046,1.023]],u:[50,50],v:[0,0],_p:{
    hours:2,n:1,t0:now,step:3600000,warp:[],hw:events.map(([k,h])=>({k,t:now+h*3600000}))}};
  const draw=Function('west','venue','doc','Date','arrowHead',read('app/current-data.js')+'\n'+
    section('function landMask','function gridDijkstra')+section('function inRing','function stHoles')+section('function landAt','/* destructive')+
    section('function chRise','// the stream at a channel')+
    section('function inFlagCreek','/* ---------------- chart diamonds')+
    `
    const streamVenueId=()=>doc.id, streamDoc=()=>doc, stPrep=d=>d._p, stModelT=(p,t)=>t;
    const stX=()=>({dia:[],geo:{chPts:[[51.8015,1.032]]}}), stAdjust=v=>v;
    const landVer=0, landSources=()=>[], stHoles=()=>[[51.805,1.04]], streamAt=()=>({x:1,y:0});
    const toXY=p=>({x:(p.lon-west)*68800,y:(p.lat-51.805)*111195});
    const admNow=()=>null; return drawStream;`)(west,map,doc,{now:()=>now},
      (ctx,x,y,dx,dy)=>arrows.push({x,y,dx,dy,color:ctx.fillStyle}));
  const ctx=new Proxy({fillText:s=>labels.push(s),measureText:()=>({width:150})},
    {get:(o,p)=>o[p]??(()=>{})});
  draw({ctx,k,w:350,h:400,S2:p=>({x:20+p.x*k,y:200-p.y*k}),vec:p=>({x:p.x,y:-p.y}),
    onScreen:(p,m)=>p.x>m&&p.y>m&&p.x<350-m&&p.y<400-m});
  return {arrows,labels};
}
test('Race replaces regional, hole and side-channel arrows at 6 km and reverses along Flag Creek',()=>{
  const ebb=race([['HW',-3],['LW',3]]), flood=race([['LW',-3],['HW',3]]);
  assert.ok(ebb.arrows.length>=20);
  assert.ok(ebb.arrows.some(p=>p.x>45 && p.x<105 && p.y<211 && p.dx<-.7));
  assert.equal(ebb.arrows.length,flood.arrows.length);
  ebb.arrows.forEach((p,i)=>{
    assert.equal(p.color,'#36e4d0');
    assert.ok(Math.abs(p.dx+flood.arrows[i].dx)<1e-8);
    assert.ok(Math.abs(p.dy+flood.arrows[i].dy)<1e-8);
  });
  assert.ok(ebb.labels.some(s=>s.includes('50 m grid · est. ebb')));
  assert.ok(flood.labels.some(s=>s.includes('est. flood')));
});
test('Race omits slack and unsupported estimates and leaves other venues alone',()=>{
  for(const events of [[],[['HW',-2]],[['HW',0],['LW',6]],[['HW',-6],['LW',6]],[['LW',-3],['LW',3]]])
    assert.equal(race(events).arrows.length,0);
  assert.ok(race([],'solent').arrows.some(p=>p.color==='#b48cff' && p.dx>0));
});

test('50 m spacing in both axes, locally varying flow and connected channel directions',()=>{
  const {colneGrid}=Function(read('app/current-data.js')+';return SHReplay')();
  const mask=Function(section('function landMask','function gridDijkstra')+';return landMask')();
  const grid=colneGrid(map,mask);
  assert.ok(grid.length>3000);
  assert.equal(grid,colneGrid(map,mask));
  const nearest=(lon,lat)=>{
    const distance=p=>Math.hypot((p.lon-lon)*68800,(p.lat-lat)*111195);
    const p=grid.reduce((a,b)=>distance(a)<distance(b)?a:b);
    assert.ok(distance(p)<40);
    return p;
  };
  const p=nearest(1.01,51.8), along=grid.find(q=>q.cell===p.cell+1), across=grid.find(q=>q.cell===p.cell+130);
  assert.ok(Math.abs((along.lon-p.lon)*68800-50)<.2);
  assert.ok(Math.abs((across.lat-p.lat)*111195-50)<.01);
  assert.ok(p.north>0 && p.east<0);
  assert.ok(nearest(1.028,51.80445).east>0 && nearest(1.065,51.817).north>0);
  assert.ok(nearest(1.033,51.8015).east>0);
  assert.notEqual(p.north,along.north);
  assert.ok(grid.every(p=>Number.isFinite(p.east+p.north)&&Math.hypot(p.east,p.north)<=1.500001));
  // A disconnected water patch must never join through a dry strip.
  assert.deepEqual(colneGrid({land:[[]]},(_,w,s,dx,dy,nx,ny)=>{
    const dry=new Uint8Array(nx*ny);
    dry.fill(1,5*nx,6*nx);
    return dry;
  }),[]);
});

test('Race resolves neighbouring wet cells on close zoom with local knot labels',()=>{
  const {arrows,labels}=race([['HW',-3],['LW',3]],'brightlingsea',.4,1.024);
  assert.ok(labels.some(s=>s.endsWith('kn')));
  assert.ok(labels.some(s=>s.includes('unvalidated')));
  const origins=arrows.map(p=>({x:p.x-7*p.dx,y:p.y-7*p.dy}));
  assert.ok(origins.some(a=>origins.some(b=>Math.abs(Math.hypot(a.x-b.x,a.y-b.y)-20)<.1)));
});

test('survey pixels invert rotated axes, preserve gaps and use chart datum metres',()=>{
  const sampler=Function(section('function colneSampler','let colneBedKey')+';return colneSampler')();
  const grid=new Int16Array(10000).fill(-32768);
  grid[100*20+10]=-67;
  const sample=sampler([[{corners:[[1,52],[1.1,51.99],[.99,51.9]]},{grid}]],null);
  assert.equal(sample(1+.105*.1-.205*.01,52-.105*.01-.205*.1),-6.7);
  assert.equal(sample(1,52),undefined);
  assert.equal(sample(2,52),undefined);
});

test('a deep band takes more flow, changes direction and refreshes a cached map',()=>{
  const {colneGrid}=Function(read('app/current-data.js')+';return SHReplay')();
  const mask=Function(section('function landMask','function gridDijkstra')+';return landMask')();
  const base=colneGrid(map,mask);
  const bed=(lon,lat)=>Math.abs(lon-(1.014-(lat-51.79)*.45))<.002?-6:0;
  const grid=colneGrid(map,mask,bed);
  const strip=grid.filter(p=>Math.abs(p.lat-51.79)<.001&&Math.abs(p.lon-1.014)<.008);
  const mean=a=>a.reduce((s,p)=>s+Math.hypot(p.east,p.north),0)/a.length;
  assert.ok(mean(strip.filter(p=>bed(p.lon,p.lat)<0))>1.3*mean(strip.filter(p=>!bed(p.lon,p.lat))));
  assert.ok(strip.some(p=>{
    const q=base.find(b=>b.cell===p.cell);
    return Math.abs(p.east*q.north-p.north*q.east)>.01;
  }));
  assert.equal(colneGrid(map,mask,bed),grid);
});

test('Brightlingsea opens straight into the 50 m timeline and accepts late forecast data',async()=>{
  const nodes={}, $=id=>nodes[id]??={}, pv={};
  const init=Function('pv','$','map',read('app/current-data.js')+'\n'+
    section('function landMask','function gridDijkstra')+
    section('function colneSampler','function flagRacePhase')+
    section('function waterText','function drawVenuePreview(){')+`
      const venueIdx=null,venue=null,localStorage={setItem(){}},navigator={onLine:true},chDraw=null;
      const setText=(e,s)=>e.textContent=s, drawVenuePreview=()=>{},renderVenueUI=()=>{},vGet=async()=>map;
      const lay=()=>false,venueInland=()=>false,sbLoadVenue=()=>{},proTok=()=>'test',streamDoc=()=>null;
      const SAPI='',fetch=async url=>({ok:true,json:async()=>url.endsWith('latest.json')?
        {hw:[{k:'HW',t:new Date(Date.now()-10800000).toISOString()},{k:'LW',t:new Date(Date.now()+10800000).toISOString()}]}:{}});
      return openVenuePreview;`)(pv,$,map);
  await init('brightlingsea');
  assert.equal(nodes.pvTimeline.hidden,false);
  assert.equal(pv.creek.index,48);
  assert.ok(pv.frame.length>3000);
  assert.match(nodes.pvClock.textContent,/Forecast estimate/);
  nodes.pvNext.onclick();
  assert.equal(pv.creek.index,49);
  nodes.pvCreek.onclick();
  assert.equal(nodes.pvTimeline.hidden,true);
});

test('drying uses an explicit chart reference, rejects gaps and never reinterprets ODN',()=>{
  const {colneStage}=Function(read('app/current-data.js')+';return SHReplay')();
  const c={start:1,levels:[0,1.26,null,3],phase:[0,1,1,null],unit:'m above reference low'};
  assert.equal(colneStage(c,0,.5),.5);
  assert.equal(colneStage(c,1,.5),1.8);
  assert.equal(colneStage(c,2,.5),null);
  assert.equal(colneStage(c,3,.5),null);
  assert.equal(colneStage({...c,unit:'m ODN'},1,.5),null);
  assert.equal(colneStage({levels:[50],phase:[1]},0,.5),2.5);
});

test('an exposed sill isolates a pool, reflooding reconnects it and missing cells stay closed',()=>{
  const {colneGrid}=Function(read('app/current-data.js')+';return SHReplay')();
  const mask=Function(section('function landMask','function gridDijkstra')+';return landMask')();
  const bed=(lon,lat)=>lat>51.789&&lat<51.792?1:-2;
  const fixed=colneGrid(map,mask,bed);
  const low=colneGrid(map,mask,bed,1);
  const high=colneGrid(map,mask,bed,1.2);
  assert.ok(low.length && low.exposed.length && low.every(p=>p.lat<=51.789));
  assert.ok(high.some(p=>p.lat>51.8));
  assert.equal(high.exposed.length,0);
  assert.equal(colneGrid(map,mask,bed,1),low);
  assert.equal(colneGrid(map,mask,bed),fixed);
  const gap=colneGrid(map,mask,(x,y)=>bed(x,y)>0?undefined:-2,2);
  assert.ok(gap.unknown.length && gap.every(p=>p.lat<=51.789));
  assert.equal(gap.exposed.length,0);
});

test('Preview clears unsupported frames and restores the field when drying is off',()=>{
  const nodes={}, $=id=>nodes[id]??={}, pv={doc:map,creek:{index:0,phase:[1,-1],levels:[50,null],peak:1}};
  const ctx=new Proxy({},{get:()=>()=>{}});
  nodes.pvLevel={getContext:()=>ctx};
  nodes.pvLow={value:'0.5'};nodes.pvDry={checked:true};
  const draw=Function('pv','$','ctx',read('app/current-data.js')+'\n'+
    section('function drawLevelTrace','async function openVenuePreview')+`
      function drawBrowseField(){}
      function setText(e,t){e.textContent=t}
      function colneField(map,stage){
        const grid=[{east:1,north:0,weighted:true}];
        if(stage!=null)Object.assign(grid,{stage,exposed:[{lat:51.8,lon:1}],unknown:[]});
        return grid;
      }
      return ()=>drawPreviewRun(ctx,x=>x,y=>y,360,400,2500);`)(pv,$,ctx);
  draw();
  assert.match(nodes.pvRead.textContent,/Scenario · 2.5 m/);
  assert.ok(pv.frame[0].u>0);
  pv.creek.index=1;draw();
  assert.equal(pv.frame.length,0);
  assert.match(nodes.pvRead.textContent,/No usable height/);
  nodes.pvDry.checked=false;draw();
  assert.ok(pv.frame[0].u<0);
});
