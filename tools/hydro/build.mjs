// Private venue-preview harness. No account, paid data, service worker or production changes.
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const here = name=>readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r\n','\n');
const root=resolve(process.argv[2]||'..');
const client=resolve(process.argv[3]||'../HydroApp');
const {tagFor}=await import(pathToFileURL(resolve(client,'tools/csp.mjs')));
const clientFile=name=>readFileSync(resolve(client,name),'utf8').replaceAll('\r\n','\n');
const local=name=>JSON.parse(readFileSync(resolve(root,name+'.json'),'utf8'));
const grids=local('hydro-app-grids'), knots=local('hydro-bng-knots');
const checks=local('hydro-wide-channels');
const offshore=existsSync(resolve(root,'hydro-offshore.json'))?local('hydro-offshore'):{};
const forecastDir=resolve(process.argv[4]||resolve(root,'preview-check/forecast'));
function models(id){
  if(!existsSync(forecastDir))return [];
  const runs=readdirSync(forecastDir).filter(f=>new RegExp('^'+id+'-[0-9]+[.]json$').test(f)).map(f=>{
    const {id:venue,t0,hours,step,pts,u,v,q,hwModel,model}=JSON.parse(readFileSync(resolve(forecastDir,f)));
    const start=Date.parse(t0),n=pts.length;
    if(venue!==id||model!=='NWSHELF_ANALYSISFORECAST_PHY_004_013'||step!==3600||
      !Number.isFinite(start)||!Number.isInteger(hours)||hours<2||hours>168||!n||
      !pts.every(p=>p.length===2&&p.every(Number.isFinite))||
      q.length!==n||!q.every(x=>[0,1].includes(x))||
      ![u,v].every(a=>a.length===n*hours&&a.every(Number.isFinite)))throw Error('Bad model '+f);
    return {start,hours,pts,u,v,q,events:hwModel.map(e=>[Date.parse(e.t),e.h,e.k])};
  });
  return runs.sort((a,b)=>b.start-a.start);
}
const tides=existsSync(resolve(root,'hydro-tides-local.json'))?local('hydro-tides-local'):[];
if(!Array.isArray(tides)||tides.length&&(tides.length!==1411||tides.some(([ms,z],i)=>
  !Number.isSafeInteger(ms)||new Date(ms).getUTCFullYear()!==2026||!Number.isFinite(z)||z<0||z>6||
  (i>0&&(ms<=tides[i-1][0]||(z>3)===(tides[i-1][1]>3))))))throw Error('Invalid Brightlingsea table');
const venues=['brightlingsea','solent'].map((id,i)=>{
  const sample=local('hydro-'+id+'-sample');
  if(sample.id!==id||!Number.isFinite(Date.parse(sample.t))||!sample.pts.length||
     ![sample.u,sample.v,sample.q].every(a=>a.length===sample.pts.length&&a.every(Number.isFinite)))
    throw Error('Invalid public sample for '+id);
  const doc=JSON.parse(clientFile('venues/'+id+'.json')),sea=offshore[id];
  if(sea&&(sea.venue!==id||sea.datum!=='LAT'||String(sea.bbox_wgs84)!==String(doc.bbox)||
      Buffer.from(sea.data,'base64').length!==2*sea.nx*sea.ny))throw Error('Offshore grid mismatch');
  return {runs:models(id),sea,tides:i?[]:tides,checks:checks[id].grids,doc,
    detail:JSON.parse(clientFile('venues/detail/'+id+'.json')),sample,grid:grids[i],knots:knots[id]};
});
if(existsSync(resolve(root,'hydro-river.json')))venues.push({...local('hydro-river'),runs:[],tides:[],grid:{}});
const app=clientFile('app/index.html');
function part(start,end) {
  const i=app.indexOf(start),j=app.indexOf(end,i+start.length);
  if(i<0||j<0) throw Error('Missing app anchors '+start+' / '+end);
  return app.slice(i,j);
}
const line=s=>part(s,'\n');
const css=part(':root{','button:active')+part('.zm{','.zm.row')+part('.zm button{','.zm button.uk')+line('.pvwrap{')+line('.pvwrap .zm{');
// Reuse the application's actual preview projection, shoreline, detail, marks and touch handlers.
// Draw the archived sample at its own coordinates. Do not use the normal interpolated stream layer.
const code=[
  'const $=id=>document.getElementById(id);',
  line('function arrowHead('),line('function inRing('),part('function landAt(', '/* destructive buttons'),
  part('function drawBuoy(', '/* ---------------- the whole UK'),line('const ringArea ='),
  line('const LAND_FILL ='),part('function detDecode(', 'async function detLoad('),
  part('const DET_ROAD =','let landCache ='),
  part('const ZMIN =',"zoomButtons($('vZoom')").replace('ZMAX = 16','ZMAX = 128'),line('const pv = {doc:'),
  part('function drawVenuePreview(){','  const shores=[d,'),
  'const shores=[d], st=null, sb=null; drawHydroBed(ctx, w, h);',
  part('  ctx.fillStyle = LAND_FILL(hc); ctx.beginPath();\n  const edge = new Path2D();','  // tidal stream\n  const st = pv.st;'),
  'drawHydroCurrents(ctx,X,Y,w,h);',
  part('  // buoys\n  const small = d.buoys.length', "$('pvClose').onclick"),
  part('function pvZoomAt(', "$('pvZoom').onclick").replaceAll('drawVenuePreview();','refresh();')
    .replace("pv.z = 1; pv.c = null; refresh();","frame();"),
  here('preview.js')
].join('\n');
new Function(code);
let html=here('preview.html').replace(/<!-- SOURCE ONLY -->[\s\S]*?<!-- END SOURCE ONLY -->/,'')
  .replace('</template>','').replace('APP_STYLE',()=>css)
  .replace('APP_CANVAS',()=>line('<div class="pvwrap"><canvas id="pvCanvas"').replace('</canvas>','</canvas><div hidden id="guideBadge"></div>'))
  .replace('APP_DATA',()=>JSON.stringify(venues).replaceAll('<','\\u003c'))
  .replace('APP_SCRIPT',()=>code);
html=html.replace('<!-- POLICY -->',tagFor(html).replace("connect-src 'self' https://api.sailhack.com","connect-src 'none'"));
writeFileSync(resolve(root,'SailHack-Hydro-App.html'),html);
writeFileSync(resolve(root,'SailHack-Model.html'),html);
if(venues[2])writeFileSync(resolve(root,'SailHack-Thames.html'),html);
writeFileSync(resolve(root,'SailHack-Arrow-Demo.html'),html.replace('<title>SailHack • Hydro venue preview','<title>SailHack • Fictional arrow demo'));

// Optional, separate offline land atlas. Never embed tide tables or forecast archives here.
const atlasRoot=resolve(root,'preview-check/atlas');
if(existsSync(resolve(atlasRoot,'venues/index.json'))){
  const read=name=>JSON.parse(readFileSync(resolve(atlasRoot,name+'.json'),'utf8'));
  const list=read('venues/index').venues.map(({id,name,area,region,covers})=>{
    const doc=read('venues/'+id),detail=read('venues/detail/'+id);
    if(doc.id!==id||!doc.land.length||!detail.places)throw Error('Invalid map '+id);
    return {doc,detail,name,region,area,covers};
  }).sort((a,b)=>a.name.localeCompare(b.name));
  if(venues[2])list.push({doc:venues[2].doc,detail:venues[2].detail,name:'Thames river',
    region:'South East',area:'Walton to the estuary',covers:'Kingston Hampton Court Richmond Teddington Westminster'});
  const script=code.slice(0,code.indexOf('drawHydroCurrents(ctx,X,Y,w,h);'))
    .replace('drawHydroBed(ctx, w, h);','paint(ctx,X,Y,w,h);')+
    part('  // buoys\n  const small = d.buoys.length','  // sample start line and Mark 1')+
    'ctx.fillStyle="#c5dae6";ctx.font="bold 12px system-ui";ctx.textAlign="right";ctx.fillText("N ↑",w-10,20);}\n'+
    part('function pvZoomAt(', "$('pvZoom').onclick").replaceAll('drawVenuePreview();','refresh();')+here('atlas.js');
  new Function(script);
  const page=here('atlas.html').replace('APP_STYLE',()=>css)
    .replace('APP_CANVAS',()=>line('<div class="pvwrap"><canvas id="pvCanvas"'))
    .replace('APP_DATA',()=>JSON.stringify({list,outline:read('app/uk-outline')}).replaceAll('<','\\u003c'))
    .replace('APP_SCRIPT',()=>script);
  writeFileSync(resolve(root,'SailHack-UK.html'),page.replace('<!-- POLICY -->',
    tagFor(page).replace("connect-src 'self' https://api.sailhack.com","connect-src 'none'")));
}

const bowl=resolve(root,'preview-check/bowl-grid.json');
if(existsSync(bowl)){
  const page=here('bowl.html').replace('BOWL_DATA',()=>JSON.stringify(JSON.parse(readFileSync(bowl,'utf8'))).replaceAll('<','\u003c'));
  writeFileSync(resolve(root,'SailHack-SCHISM.html'),page.replace('<!-- POLICY -->',
    tagFor(page).replace("connect-src 'self' https://api.sailhack.com","connect-src 'none'")));
}
writeFileSync(resolve(root,'SailHack-Target.html'),html
  .replace('Hydro venue preview','Target design • fictional currents')
  .replace('id="benchLink"',existsSync(bowl)?'id="benchLink"':'id="benchLink" hidden'));

// Standalone historical SCHISM replay. This page has no sketch, synthetic or forecast vectors.
if(existsSync(resolve(root,'preview-check/b40.json'))){
  function experiment(id,name){
    const r=local('preview-check/'+name);
    if(r.venue!==id||![50,100].includes(r.step)||r.seconds!==900||!Number.isFinite(Date.parse(r.start))||
       !r.points.length||!r.points.every(p=>p.length===4&&p.every(Number.isFinite))||
       !r.data.length||r.data.length!==r.levels.length||
       r.data.some(frame=>Buffer.from(frame,'base64').length!==8*r.points.length)||
       r.levels.some(a=>a.length!==(id==='solent'?2:1)||!a.every(Number.isFinite)))throw Error('Invalid experiment '+name);
    const path=resolve(root,'preview-check/'+name+'-delta.json');
    if(existsSync(path)){
      const d=JSON.parse(readFileSync(path,'utf8'));
      const digest=createHash('sha256').update(readFileSync(resolve(root,'preview-check/'+name+'.json'))).digest('hex');
      if(d.sha256!==digest||d.start!==r.start||d.venue!==id||d.base!==r.dt||d.refined*2!==d.base||
         d.delta.length!==r.data.length||d.delta.some(s=>Buffer.from(s,'base64').length!==r.points.length))
        throw Error('Mismatched time-step comparison '+name);
      r.check=d;
    }
    return r;
  }
  const active=venues.slice(0,2).flatMap(({doc,detail,grid,knots},i)=>{
    const prefix=i?'sx':'b';
    if(!existsSync(resolve(root,'preview-check/'+prefix+'40.json')))return [];
    const large=experiment(doc.id,prefix+'40');
    const small=existsSync(resolve(root,'preview-check/'+prefix+'small.json'))?experiment(doc.id,prefix+'small'):null;
    if(small&&(small.step!==large.step||small.data.length!==large.data.length))throw Error('Mismatched replay grids');
    return [{doc,detail,grid,knots,large,small}];
  });
  const preview=here('preview.js');
  const shared=preview.slice(preview.indexOf('const colors='),preview.indexOf('function flow('));
  const script=code.slice(0,code.indexOf('const records=JSON.parse('))+shared+here('local.js');
  new Function(script);
  const page=here('local.html').replace('APP_STYLE',()=>css)
    .replace('APP_CANVAS',()=>line('<div class="pvwrap"><canvas id="pvCanvas"').replace('</canvas>','</canvas><div id="stamp"></div>'))
    .replace('APP_DATA',()=>JSON.stringify(active).replaceAll('<','\\u003c'))
    .replace('APP_SCRIPT',()=>script);
  writeFileSync(resolve(root,'SailHack-Local.html'),page.replace('<!-- POLICY -->',
    tagFor(page).replace("connect-src 'self' https://api.sailhack.com","connect-src 'none'")));
}
