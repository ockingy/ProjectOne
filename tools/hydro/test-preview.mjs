import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
const html=readFileSync(process.argv[2],'utf8');
assert(!/SOURCE ONLY|<\/?template>|APP_CANVAS|APP_SCRIPT|APP_DATA|APP_STYLE/.test(html));
assert(html.includes('<canvas id="pvCanvas"'));
const script=html.match(/<script>([\s\S]+?)<\/script>/)[1];
new Function(script);
assert(html.includes("connect-src 'none'"));
assert(html.includes('sha256-'+createHash('sha256').update(script).digest('base64')));
const flow=new Function(script.slice(script.indexOf('function flow('),script.indexOf('function drawHydroCurrents('))+';return flow')();
for(const [u,v,d] of [[0,100,'000'],[100,0,'090'],[0,-100,'180'],[-100,0,'270']])
  assert.equal(flow(u,v),'1.94 kn → '+d+'°T');
assert(!flow(0,0).includes('°'));
assert(script.includes('ZMAX = 128'));
assert(html.includes('id="guideBadge"'));
const guideCode=script.slice(script.indexOf('const guides='),script.indexOf('function drawHydroCurrents('));
const {demoField,compareDemo}=new Function(guideCode+';return {demoField,compareDemo}')();
const pin=(speed,bearing)=>({point:{speed},bearing});
assert.equal(compareDemo(pin(.5,350),pin(1.5,10)),'Demo · B faster by 1.0kn · 20° apart');
for(const spacing of [50,100]){
  for(const [id,box] of [['brightlingsea',[.98,51.765,1.05,51.814]],['solent',[-1.34,50.73,-1.27,50.81]]]){
    const cl=Math.cos(box[1]*Math.PI/180);
    const demo=(sign,wet)=>demoField(id,spacing,sign,wet,box,cl);
    assert.equal(demo(1,()=>false).length,0);
    const up=demo(1,()=>true),down=demo(-1,()=>true);
    assert.deepEqual(new Set(up.map(p=>p.speed)),new Set([.5,1,1.5]));
    assert.equal(up.length,down.length);
    const [l,b,r,t]=box;
    for(const x of [l,r])for(const y of [b,t])
      assert(up.some(p=>Math.abs(p.lon-x)*111195*cl<=spacing&&Math.abs(p.lat-y)*111195<=spacing));
    assert(demo(1,x=>x<(l+r)/2).every(p=>p.lon<(l+r)/2));
    up.forEach((p,i)=>{
      assert.equal(p.lon,down[i].lon);assert.equal(p.lat,down[i].lat);
      assert.equal(p.dx,-down[i].dx);assert.equal(p.dy,-down[i].dy);
    });
  }
}
assert(html.includes('DEMO · fictional speeds · no tide prediction'));
const checkGuide=new Function('$','bedAt','landAt',`
  const pv={k0:111195,z:1},pvInv=(lon,lat)=>({lon,lat}),level=0,current={grid:{values:true}};
  ${guideCode}
  return {guidePoints,guides,drawGuides};
`);
for(const spacing of [50,100]){
  const ui={spacing:{value:spacing},guide:{value:'up'},status:{}};
  let land=false,depth=-1;
  const {guidePoints,guides,drawGuides}=checkGuide(id=>ui[id],()=>depth,()=>land);
  const straight=guidePoints([[0,0],[0,90/111195],[0,300/111195]],spacing);
  assert.equal(straight.length,300/spacing);
  straight.forEach(({lat},i)=>assert(Math.abs(lat*111195-(i+.5)*spacing)<.01));
  assert(guidePoints(guides[0],spacing).at(-1).lat>51.85);
  assert(guidePoints(guides[1],spacing).at(-1).lon>1.064);
  const tips=[],inks=[];
  const ctx={save(){},restore(){},beginPath(){},moveTo(){},lineTo(x,y){tips.push([x,y])},stroke(){inks.push(this.strokeStyle)}};
  const draw=()=>{tips.length=inks.length=0;drawGuides(ctx,()=>200,()=>200,400,400)};
  draw();const first=tips[0],total=inks.length;
  assert(total>250&&inks.includes('#ffe071'));
  ui.guide.value='down';draw();
  assert(Math.abs(first[0]+tips[0][0]-400)<1e-6&&Math.abs(first[1]+tips[0][1]-400)<1e-6);
  depth=null;draw();assert(inks.includes('#d7e1ed')&&!inks.includes('#ffe071'));
  depth=0;draw();assert.equal(inks.length,0);
  land=true;depth=-1;draw();assert.equal(inks.length,0);
}
// Exercise the renderer at the screenshot scale of 71 px per 500 m.
// Synthetic vectors stay in this process and never enter the HTML payload.
const renderer=script.slice(script.indexOf('function flow('),script.indexOf('function redraw(){',script.indexOf('function flow(')));
for(const step of [50,100]){
  const pts=Array.from({length:20},(_,i)=>[0,i*step/111195]);
  const series=n=>pts.map(()=>n);
  const sample={pts,u:series(50),v:series(0),q:series(1)};
  sample.q[2]=0;
  const render=new Function('current','arrowHead','landAt','bedAt',`
    const $=()=>({value:''}),pv={},arrows=true,level=0,D2R=Math.PI/180;
    ${renderer}
    return {drawHydroCurrents,sampleDistance};
  `);
  const heads=[];
  const {drawHydroCurrents,sampleDistance}=render({sample},(_,x,y,dx,dy)=>heads.push([dx,dy]),
    (_,lon)=>lon===pts[5][1],lon=>lon===pts[9][1]?1:-1);
  const ctx=new Proxy({},{get:()=>()=>{}});
  drawHydroCurrents(ctx,lon=>100+lon*111195*71/500,()=>100,730,395);
  assert.equal(heads.length,17);
  assert(heads.every(([dx,dy])=>dx===1&&dy===0));
  assert(sampleDistance(...pts[5]).includes(step+' m away'));
}
const records=JSON.parse(html.match(/id="payload">([\s\S]+?)<\/script>/)[1]);
if(records[2]){
  const river=records.pop();
  assert.equal(river.doc.id,'river');
  assert(river.doc.bbox[0]<-.4&&river.doc.bbox[2]>.8);
  assert.equal(river.runs.length,0);
}
assert.deepEqual(records.map(r=>r.doc.id),['brightlingsea','solent']);
const clockSource=script.slice(script.indexOf('const ukDay='),script.indexOf('function updateClock('));
const {dayBounds,tableAt,ukTime}=new Function(clockSource+';return {dayBounds,tableAt,ukTime}')();
const {forecastAt,modelEvents,tideCycles,compareRange}=new Function(clockSource+
  ';return {forecastAt,modelEvents,tideCycles,compareRange}')();
for(const {runs,tides,doc} of records){
  if(!runs.length)continue;
  const last=runs[0],from=runs.at(-1).start,end=last.start+(last.hours-1)*3600000;
  assert.equal(forecastAt(runs,from-1),null);assert.equal(forecastAt(runs,end+1),null);
  for(let t=from;t<=end;t+=3600000){
    const f=forecastAt(runs,t);assert(f&&f.pts.length===f.u.length);
  }
  const half=forecastAt(runs,last.start+1800000);
  assert.equal(half.u[0],(last.u[0]+last.u[last.pts.length])/2);
  const cycles=tideCycles(tides.length?tides:modelEvents(runs));
  const ms=last.start+12*3600000;
  const lo=compareRange(cycles,ms,runs,false),hi=compareRange(cycles,ms,runs,true);
  assert(lo.range<hi.range);
  console.log(doc.id,(end-from)/3600000+1,'hours',lo.range,hi.range);
}
for(const [day,hours] of [['2026-03-29',23],['2026-07-10',24],['2026-10-25',25]]){
  const [start,end]=dayBounds(day);
  assert.equal((end-start)/3600000,hours);
  assert(ukTime.format(start).startsWith('00:00'));
  assert(ukTime.format(end-60000).startsWith('23:59'));
}
assert.notEqual(ukTime.format(Date.parse('2026-10-25T00:30Z')),ukTime.format(Date.parse('2026-10-25T01:30Z')));
assert.equal(records[1].tides.length,0);
const events=records[0].tides;
if(events.length){
  assert.equal(events.length,1411);
  for(const [ms,h] of events){
    assert.equal(tableAt(events,ms).height,h);
    assert(h-2.44>=-2.6&&h-2.44<=3.2);
  }
  assert.equal(tableAt(events,Date.parse('2026-12-13T14:24Z')).height,4.6);
  assert.equal(tableAt(events,Date.parse('2026-12-13T08:20Z')).height,.6);
  assert.equal(tableAt(events,events[0][0]-1),null);
  assert.equal(tableAt(events,events.at(-1)[0]+1),null);
  console.log('Verified 1,411 printed event round trips and UK clock changes.');
}
for(const r of records){
  assert.equal(r.doc.id,r.sample.id);
  if(r.sea){
    const g=r.grid,sea=r.sea;
    const png=Buffer.from(g.png,'base64');
    assert.equal(png.toString('ascii',37,41),'IDAT');
    const raw=inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
    const width=g.w/g.step;
    g.values=raw.filter((_,i)=>i%(width+1)!==0);
    assert.equal(g.values.length,width*g.h/g.step);
    sea.values=new DataView(Uint8Array.from(Buffer.from(sea.data,'base64')).buffer);
    const toggle={checked:true};
    const query=new Function('current','$',script.slice(script.indexOf('function mapGrid('),
      script.indexOf('const surface=document.createElement'))+
      ';let level=0;return {bedAt,seaAt,displayBand,set:v=>level=v}')(r,()=>toggle);
    const [x,y]=r.doc.id==='brightlingsea'?[1.027,51.756]:[-1.46,50.742];
    assert(query.seaAt(x,y)>0);
    assert.equal(query.seaAt(0,0),null);
    let extra=0;
    for(let i=-20;i<=20;i++)for(let j=-10;j<=10;j++){
      const lon=x+i*.00145,lat=y+j*.0009;
      if(query.bedAt(lon,lat)!==null){
        assert(query.displayBand(lon,lat)<6);
      }else if(query.seaAt(lon,lat)!==null){
        const band=query.displayBand(lon,lat);
        assert(band>=6);
        query.set(3.2);assert.equal(query.displayBand(lon,lat),band);query.set(0);
        toggle.checked=false;assert.equal(query.displayBand(lon,lat),0);toggle.checked=true;
        extra++;
      }
    }
    assert(extra>400);
    console.log(r.doc.id,extra,'additional static LAT samples in 861-point offshore test');
  }
  assert.equal(r.knots.length,33);
  assert(r.knots.every(row=>row.length===65));
  for(const width of [50,100]){
    const g=r.checks[width];
    assert.equal(g.n*width,r.doc.id==='brightlingsea'?3000:2000);
    assert.equal(g.coords.length,(g.n+1)**2);
    assert.equal(g.frames.length,21);
    assert(g.frames.every(a=>a.length===g.n**2&&/^[WDX?]+$/.test(a)));
    for(let i=1;i<21;i++){
      for(let j=0;j<g.n*g.n;j++){
        const prev=g.frames[i-1][j], next=g.frames[i][j];
        assert.equal(prev==='?',next==='?');
        if('WX'.includes(prev))assert.notEqual(next,'D');
      }
    }
  }
}
console.log('Preview checks passed for both venues, grid sizes and 21 levels.');
