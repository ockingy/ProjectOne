import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../app/index.html',import.meta.url),'utf8');
const block=html.split('/* water-track:begin */')[1].split('/* water-track:end */')[0];
const lay='function layDirs()'+html.split('function layDirs()')[1].split('function layInfo()')[0];
const D2R=Math.PI/180, brgOf=(x,y)=>(Math.atan2(x,y)/D2R+360)%360;
function fixture(opts={}){
  const args={
    D2R,brgOf,$:()=>({checked:true}),gpsErr:null,S:{head:'AUTO'},headingInfo:()=>({src:'gps'}),
    TD:{on:true,mode:'auto'},fix:{lat:51.8,lon:1,acc:5,t:1000},velT:1000,Date:{now:()=>1100},
    vel:{x:1,y:2},tideNow:()=>({rate:1/.514444,set:90}),RC:{leg:'PRE',vb:2},windRef:()=>0,
    tackAng:()=>90,W:{mark:{}},tideVecLeg:()=>({x:0,y:0}),...opts
  };
  return Function(...Object.keys(args),block+lay+';return [waterPreview(),layDirs()]')(...Object.values(args));
}
test('subtract east current for water course and add once on both tacks',()=>{
  const [m,l]=fixture();
  assert.equal(m.course,0);
  assert.ok(Math.abs(m.gps-26.565)<.001);
  assert.ok(Math.abs(l.gs.x/l.gs.y-(-1+1/Math.SQRT2))<1e-8);
  assert.ok(Math.abs(l.gp.x/l.gp.y-(1+1/Math.SQRT2))<1e-8);
  assert.equal(l.es.x,-l.gs.x);
  assert.equal(l.ep.y,-l.gp.y);
});
test('opposite current and wrap through north',()=>{
  const [m]=fixture({vel:{x:0,y:1},tideNow:()=>({rate:1/.514444,set:90})});
  assert.equal(m.course,315);
  assert.equal(fixture({vel:{x:0,y:1},tideNow:()=>({rate:1/.514444,set:270})})[0].course,45);
});
test('off, compass, held, unreliable GPS, slow motion and missing data preserve standard laylines',()=>{
  const [off,standard]=fixture({$:()=>({checked:false}),tideNow:()=>assert.fail()});
  assert.equal(off,null);
  for(const opts of [{S:{head:'COMPASS'}},{headingInfo:()=>({src:'held'})},{gpsErr:'denied'},
    {fix:null},{fix:{lat:51,lon:1,t:1000,acc:26}},{Date:{now:()=>6000}},{Date:{now:()=>999}},
    {velT:999},{vel:{x:NaN,y:2}},{vel:{x:1,y:0}},{vel:{x:0,y:0}},
    {TD:{mode:'manual',on:true}},{TD:{mode:'auto',on:false}},
    ...[null,{fallback:true,set:90,rate:1},{rate:NaN,set:10},{rate:0,set:90}].map(t=>({tideNow:()=>t}))]){
    const [m,l]=fixture({tideVec:()=>({x:0,y:0}),...opts});
    assert.ok(m.reason);
    assert.deepEqual(l,standard);
  }
});
test('no parallel laylines when current cancels upwind progress',()=>{
  assert.equal(fixture({tideNow:()=>({rate:Math.SQRT2/.514444,set:180})})[1],null);
});
test('suppress local laylines swept downwind',()=>{
  assert.equal(fixture({tideNow:()=>({rate:4,set:180})})[1],null);
});
