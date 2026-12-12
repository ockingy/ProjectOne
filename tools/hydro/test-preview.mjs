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
