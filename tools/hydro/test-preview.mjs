import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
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
const demo=new Function(guideCode+';return demoField')();
for(const spacing of [50,100]){
  assert.equal(demo(spacing,1,()=>false).length,0);
  const up=demo(spacing,1,()=>true),down=demo(spacing,-1,()=>true);
  assert.deepEqual(new Set(up.map(p=>p.speed)),new Set([.5,1,1.5]));
  assert(up.some(p=>p.offset>=300)&&up.some(p=>p.lon<.95));
  assert.equal(up.length,down.length);
  up.forEach((p,i)=>{
    assert.equal(p.offset%spacing,0);
    assert.equal(p.lon,down[i].lon);assert.equal(p.lat,down[i].lat);
    assert.equal(p.dx,-down[i].dx);assert.equal(p.dy,-down[i].dy);
  });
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
assert.deepEqual(records.map(r=>r.doc.id),['brightlingsea','solent']);
for(const r of records){
  assert.equal(r.doc.id,r.sample.id);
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
