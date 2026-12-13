import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const html=readFileSync(process.argv[2],'utf8');
const script=html.match(/<script>([\s\S]+?)<\/script>/)[1];
new Function(script);
assert(html.includes("connect-src 'none'"));
assert(html.includes('sha256-'+createHash('sha256').update(script).digest('base64')));
const flow=new Function(script.slice(script.indexOf('function flow('),script.indexOf('function drawHydroCurrents('))+';return flow')();
for(const [u,v,d] of [[0,100,'000'],[100,0,'090'],[0,-100,'180'],[-100,0,'270']])
  assert.equal(flow(u,v),'1.94 kn → '+d+'°T');
assert(!flow(0,0).includes('°'));
assert(script.includes('ZMAX = 128'));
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
