import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../app/index.html',import.meta.url),'utf8');
const code=html.split('/* race browse:begin */')[1].split('/* race browse:end */')[0];
function harness(extra={}){
  const args={D2R:Math.PI/180,renderNow:()=>{},$:()=>({clientWidth:800,clientHeight:400}),
    intersectsMap:([w,s,e,n],[l,b,r,t])=>w<=r&&e>=l&&s<=t&&n>=b,...extra};
  return Function(...Object.keys(args),code+';return {browse,moveBrowse,mapVenues,mergeDetails,mapSamples,visibleVenues,browseBox,drawBrowseField,locateBrowse,worldBrowseSpan}')(...Object.values(args));
}
test('pan across venue boundaries without changing the saved map',()=>{
  const entries=[{id:'a',bbox:[0,50,1,52],dv:'1'},{id:'b',bbox:[1,50,2,52],dv:'1'},{id:'c',bbox:[3,50,4,52]}];
  const venue=Object.freeze(entries[0]);
  const details=id=>({places:[{n:id,r:1}],roads:[],built:[],pois:[]});
  const h=harness({venue,venueIdx:{venues:entries},lay:()=>true,detOf:details,pageFor:key=>({id:key.split(':')[1]})});
  const {docs,details:list}=h.mapVenues([.95,51,1.05,51.2]);
  assert.deepEqual(docs,[{id:'b'}]);
  assert.deepEqual(h.mergeDetails(list).places.map(p=>p.n).sort(),['a','b']);
  assert.equal(h.mapVenues([1.1,51,1.4,51.2]).details.length,1);
  assert.equal(venue.id,'a');
});
test('drag and zoom hold the chosen centre even at 350 metres',()=>{
  const h=harness();h.browse.centre={lat:51,lon:1};
  h.moveBrowse(100);assert.equal(h.browse.span,350);
  h.moveBrowse(1,null,null,-200,100);
  const p=h.browse.centre;
  assert.ok(p.lat>51&&p.lon>1);
  h.moveBrowse(.5);
  assert.deepEqual(h.browse.centre,p);
  const [w,s,e,n]=h.browseBox(p,700,800,400);
  assert.ok(w<p.lon&&e>p.lon&&s<p.lat&&n>p.lat);
});
test('public samples deduplicate overlapping cells, skip weak support and never mix hours',()=>{
  const docs=[0,1,2].map(i=>({pts:[[51,0],[51,i],[51,3]],u:[10,20,30],v:[0,10,0],q:[1,1,0],t:i===2?'other':'hour'}));
  const h=harness({pageFor:key=>docs[+key.split(':')[1]]});
  const r=h.mapSamples([{id:0},{id:1},{id:2}]);
  assert.equal(r.stamp,'hour');assert.equal(r.points.length,2);
  assert.equal(r.points[1].u,.2);assert.equal(r.points[1].v,.1);
});
test('native local cell wins screen collision, zoom reveals adjacent cells without creating points',()=>{
  const h=harness(),ctx=new Proxy({},{get:()=>()=>{}});
  const points=[{lon:0,step:50,u:1,v:0},{lon:1,step:50,u:0,v:1},{lon:0,step:0,u:0,v:-1}];
  const draw=k=>h.drawBrowseField(ctx,points,p=>({x:200+p.lon*k,y:200}),800,400,3000);
  draw(1);assert.equal(h.browse.drawn.length,1);assert.equal(h.browse.drawn[0].p,points[0]);
  draw(30);assert.equal(h.browse.drawn.length,2);assert.equal(h.browse.drawn[0].kn,3600/1852);
});
test('exploration is locked out when timing or racing and has no access to live current calculations',()=>{
  assert.match(html,/const locked=T.running\|\|RC.leg!=='PRE'/);
  assert.match(html,/if\(locked&&browse.open\)showBrowse\(false,false\)/);
  assert.doesNotMatch(code,/tideNow|layDirs|sdoc|streamLoad|saveVenue|localStorage|latest\.json/);
});

test('world exploration moves beyond UK limits and wraps longitude without moving the race course',()=>{
  const h=harness({lay:()=>true});
  h.browse.centre={lat:-33.85,lon:151.25};h.browse.span=8000;
  h.moveBrowse(1,null,null,-200,100);
  assert.ok(h.browse.centre.lat<0&&h.browse.centre.lon>151);
  h.browse.centre={lat:0,lon:179.9};h.browse.span=1000000;
  h.moveBrowse(1,null,null,-200,0);
  assert.ok(h.browse.centre.lon< -170&&h.browse.centre.lon>=-180);
  h.moveBrowse(.001);assert.equal(h.browse.span,40075000);
  assert.ok(h.worldBrowseSpan(380,500)>10000000);
});
test('world shortcuts do not require local venue metadata',()=>{
  const select={value:''};
  const h=harness({lay:()=>true,$:id=>id==='exPlace'?select:{clientWidth:380,clientHeight:500}});
  h.locateBrowse('world:sydney');assert.equal(h.browse.centre.lat,-33.85);assert.equal(h.browse.centre.lon,151.25);
  h.locateBrowse('world:world');assert.equal(h.browse.centre.lat,0);assert.ok(h.browse.span>10000000);
  assert.equal(select.value,'world:world');
});
