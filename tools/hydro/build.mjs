// Private venue-preview harness. No account, paid data, service worker or production changes.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const here = name=>readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r\n','\n');
const root=resolve(process.argv[2]||'..');
const client=resolve(process.argv[3]||'../HydroApp');
const {tagFor}=await import(pathToFileURL(resolve(client,'tools/csp.mjs')));
const clientFile=name=>readFileSync(resolve(client,name),'utf8').replaceAll('\r\n','\n');
const local=name=>JSON.parse(readFileSync(resolve(root,name+'.json'),'utf8'));
const grids=local('hydro-app-grids'), knots=local('hydro-bng-knots');
const checks=local('hydro-wide-channels');
const offshore=existsSync(resolve(root,'hydro-offshore.json'))?local('hydro-offshore'):{};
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
  return {sea,tides:i?[]:tides,checks:checks[id].grids,doc,
    detail:JSON.parse(clientFile('venues/detail/'+id+'.json')),sample,grid:grids[i],knots:knots[id]};
});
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
writeFileSync(resolve(root,'SailHack-Arrow-Demo.html'),html.replace('<title>SailHack • Hydro venue preview','<title>SailHack • Fictional arrow demo'));
