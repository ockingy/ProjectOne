import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');
const script=html.match(/<script>([\s\S]+?)<\/script>/)[1];
const payload=html.match(/id="payload">([\s\S]+?)<\/script>/)[1];
const noop=()=>{};
const ctx=new Proxy({measureText:t=>({width:t.length*6})},{get:(o,k)=>o[k]??noop});
const elements={};
function elem(id){
  return elements[id]??={id,value:id==='area'?'0':'',options:[],classList:{toggle:noop,remove:noop},
    clientWidth:750,clientHeight:450,style:{},dataset:{},getContext:()=>ctx,
    getAttribute:()=> 'true',setAttribute:noop,insertAdjacentHTML:noop,querySelector:elem,addEventListener:noop,
    append:noop,replaceChildren:noop,textContent:id==='payload'?payload:''};
}
const doc={body:elem('body'),getElementById:elem,createElement:elem};
const path=new Proxy({},{get:()=>noop});
if(process.argv[2].endsWith('SailHack-Local.html')){
  assert(!/demoField|forecastAt|drawGuides/.test(script));
  const load=new Function('document','window','location','Image','Path2D',script+
    ';return {records,choose,update,value,get:()=>shown,replay,areas,refresh,select:(a,b)=>{pins=[a,b];refresh()}}');
  const app=load(doc,{addEventListener:noop},{hash:''},class {},function(){return path});
  for(const record of app.records){
    app.choose(record.doc.id);
    for(const run of [record.large,record.small].filter(Boolean)){
      app.replay(run);
      let total=0;
      for(const [i,encoded] of run.data.entries()){
        app.update(i);
        const frame=Buffer.from(encoded,'base64');
        for(const p of app.get()){
          const u=frame.readInt16LE(8*p.i),v=frame.readInt16LE(8*p.i+2);
          assert(u!==-32768 && v!==-32768);
          assert(Math.abs(p.speed-Math.hypot(u,v)*3.6/1852)<1e-8);
          total++;
        }
      }
      assert(total>0);
      app.update(Math.min(56,run.data.length-1));
      const points=app.get();
      assert(points.length>2);
      elem('track').value='270';elem('sog').value='12';elem('tack').value='5';
      app.select(points[0].i,points[1].i);
      assert.match(elem('read').innerHTML,/Speed difference/);
      const velocity=app.value(points[0].i);
      const x=-12-velocity.speed*Math.sin(velocity.angle),y=-velocity.speed*Math.cos(velocity.angle);
      assert.equal(elem('result').textContent.split(' · ')[0],'Water ≈ '+((Math.round(Math.atan2(x,y)*180/Math.PI)+360)%360)+'°T');
      assert.equal(elem('read').innerHTML.includes('Δ ')||elem('read').innerHTML.includes('No pair'),!!run.check);
      elem('sog').value='0';elem('sog').oninput();
      assert.match(elem('result').textContent,/too low/);
      elem('chart').onclick({offsetX:32});
      assert.equal(elem('time').value,0);
      elem('chart').onclick({offsetX:740});
      assert.equal(elem('time').value,run.data.length-1);
      console.log(run.venue,run.start,run.data.length,'frames,',total,'displayed speeds verified');
    }
    for(const id of ['fine','coarse','back','next','labels','marks','bed'])elem(id).onclick();
    for(const i of app.areas[record.doc.id].keys()){
      elem('area').value=String(i);elem('area').onchange();
      console.log(app.areas[record.doc.id][i][0],app.get().length);
    }
  }
  process.exit(0);
}
if(process.argv[2].endsWith('SailHack-UK.html')){
  const load=new Function('document','window','location','Path2D','Option',script+
    ';return {list,show,uk,filter,get:()=>active}');
  const atlas=load(doc,{addEventListener:noop},{hash:''},function(){return path},class {});
  atlas.show(atlas.uk);
  for(const v of atlas.list)atlas.show(v);
  elem('find').value='brightlingsea';atlas.filter();
  assert.equal(atlas.get().doc.id,'brightlingsea');
  console.log('Mocked canvas passed for UK overview, search and '+atlas.list.length+' maps.');
  process.exit(0);
}
const load=new Function('document','window','location','Image','Path2D','setInterval',script+
  ';return {records,choose,sites,frame,jump,landAt,get:()=>current}');
const app=load(doc,{addEventListener:noop},{hash:'',pathname:process.argv[2]},class {},function(){return path},noop);
if(process.argv[2].endsWith('SailHack-Target.html')){
  assert.equal(elem('area').value,'6');
  elem('channel').onclick();
  assert.equal(elem('area').value,'7');
  elem('fifty').onclick();assert.equal(elem('spacing').value,'50');
  elem('hundred').onclick();assert.equal(elem('spacing').value,'100');
  elem('reverse').onclick();assert.equal(elem('guide').value,'demoDown');
  elem('native').onclick();assert.equal(elem('guide').value,'');
}
if(process.argv[2].endsWith('SailHack-Thames.html'))assert.equal(app.get().doc.id,'river');
for(const [i,r] of app.records.entries()){
  app.choose(i);
  for(const area of [...app.sites[i].keys(),'whole']){
    elem('area').value=String(area);app.frame();
  }
  if(r.doc.id==='river'){
    assert.match(elem('sourceLine').textContent,/shoreline only/);
    for(const [lon,lat] of [[-.3392032,51.4019364],[-.3088959,51.4106165],[-.3259504,51.4319571],
      [-.1218516,51.5005765],[-.0754678,51.5055343],[.3700026,51.4483951],[.5001197,51.4995378]])
      assert(!app.landAt(r.doc,lon,lat),'Missing Thames water at '+[lon,lat]);
    continue;
  }
  if(!r.runs.length)continue;
  app.jump(r.runs[0].start+12*3600000);
  assert.match(elem('sourceLine').textContent,/Copernicus/);
  elem('neap').onclick();assert(app.get().sample.pts.length>0);
  elem('spring').onclick();assert(app.get().sample.pts.length>0);
  app.jump(Date.parse('2026-01-04T12:00Z'));
  assert.equal(app.get().sample.pts.length,0);
}
app.choose(0);
console.log('Passed full script with mocked canvas, switching all presets and forecast times.');
