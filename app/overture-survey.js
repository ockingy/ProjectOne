/* Independent display-only EA survey layer for Overture preview.
 * Source: existing content-addressed SailHack 50m pages and chart datum offsets.
 * No shoreline clipping, interpolation across gaps, or tide model input.
 */
(() => {
  'use strict';
  const N=100, LEVELS=[2,5,10,20,30,50], NODATA=-32768;
  const empty=()=>({type:'FeatureCollection',features:[]});
  const intersects=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
  function offset(lat,lon,ports){
    const c=Math.cos(lat*Math.PI/180);
    const near=ports.map(([a,b,o])=>[6371*Math.PI/180*Math.hypot((lon-b)*c,lat-a),o]).sort((a,b)=>a[0]-b[0]).slice(0,3);
    if(!near.length)return null;
    if(near[0][0]<.5)return near[0][1];
    let ws=0,s=0;
    for(const [d,o] of near){ws+=1/(d*d);s+=o/(d*d);}
    return s/ws;
  }
  function band(v){
    if(v===NODATA)return null;
    if(v>=0)return [184,182,161,150];
    const d=-v/10;
    const c=d<2?[189,231,219]:d<5?[128,201,200]:d<10?[73,147,173]:d<20?[38,97,127]:[24,60,88];
    return [...c,205];
  }
  function contours(grid,at){
    const features=[];
    // Match existing SailHack rule: march between known cell centres only.
    for(let y=0;y<N-1;y++)for(let x=0;x<N-1;x++){
      const i=y*N+x,v=[grid[i],grid[i+1],grid[i+N+1],grid[i+N]];
      const min=Math.min(...v),max=Math.max(...v);
      if(min===NODATA||min===max)continue;
      for(const lv of LEVELS){
        const t=-10*lv;
        if(min>t||max<=t)continue;
        const points=[];
        for(let j=0;j<4;j++){
          const a=v[j],b=v[(j+1)%4];
          if((a>t)===(b>t))continue;
          const u=(t-a)/(b-a);
          points.push(at(x+.5+[u,1,1-u,0][j],y+.5+[0,u,1,1-u][j]));
        }
        if(points.length===2)features.push({type:'Feature',properties:{depth:lv},geometry:{type:'LineString',coordinates:points}});
      }
    }
    return features;
  }
  async function decode(corners,encoded,ports){
    if(!Array.isArray(corners)||corners.length!==4||corners.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))throw Error('survey corners');
    const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
    const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    const off=offset((box[1]+box[3])/2,(box[0]+box[2])/2,ports);
    if(!Number.isFinite(off))throw Error('missing datum');
    const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    const raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
    if(raw.byteLength!==2*N*N)throw Error('survey grid length');
    const dv=new DataView(raw),grid=new Int16Array(N*N);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=N;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(N,N);
    let valid=0;
    for(let i=0;i<grid.length;i++){
      const v=dv.getInt16(2*i,true);
      grid[i]=v===NODATA?NODATA:Math.max(-32767,Math.min(32767,v-Math.round(off*10)));
      const colour=band(grid[i]);
      if(colour){pixels.data.set(colour,4*i);valid++;}
    }
    ctx.putImageData(pixels,0,0);
    // Publisher stores TL, TR, BL, BR; MapLibre image order is TL, TR, BR, BL.
    const [a,b,c,d]=corners;
    const at=(x,y)=>{const u=x/N,w=y/N;return [0,1].map(k=>a[k]*(1-u)*(1-w)+b[k]*u*(1-w)+c[k]*(1-u)*w+d[k]*u*w);};
    return {box,valid,image:canvas.toDataURL(),coordinates:[a,b,d,c],features:contours(grid,at)};
  }
  async function readPage(name){
    const r=await fetch('../survey50/'+name+'.json');
    if(!r.ok)throw Error('survey page HTTP '+r.status);
    const raw=await r.arrayBuffer();
    if(raw.byteLength>8*1024*1024)throw Error('survey page too large');
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',raw))].map(v=>v.toString(16).padStart(2,'0')).join('');
    if(!hash.startsWith(name.split('_').pop()))throw Error('survey checksum');
    const doc=JSON.parse(new TextDecoder().decode(raw));
    if(!Array.isArray(doc))throw Error('survey page format');
    return doc;
  }
  function attach(map){
    const status=document.getElementById('survey-status'),shade=document.getElementById('depth-shade'),lines=document.getElementById('depth-contours');
    if(!window.SURVEY_INDEX||!window.DEPTH_DATUM||!window.DecompressionStream||!window.crypto?.subtle){
      status.textContent='DEFRA depth unavailable: index, datum or browser decoding support missing.';
      shade.disabled=lines.disabled=true;return;
    }
    const pages=new Map(),tiles=new Map(),active=new Set();
    let epoch=0,timer;
    const cache=(m,k,v,limit)=>{if(m.has(k))m.delete(k);m.set(k,v);while(m.size>limit)m.delete(m.keys().next().value);return v;};
    async function page(name){
      if(pages.has(name))return cache(pages,name,pages.get(name),24);
      return cache(pages,name,await readPage(name),24);
    }
    function remove(id){
      if(map.getLayer(id))map.removeLayer(id);
      if(map.getSource(id))map.removeSource(id);
      active.delete(id);
    }
    function clear(){
      for(const id of [...active])remove(id);
      map.getSource('survey-contours').setData(empty());
    }
    map.addSource('survey-contours',{type:'geojson',data:empty()});
    map.addLayer({id:'survey-contours',type:'line',source:'survey-contours',paint:{'line-color':'#173a57','line-width':['case',['<=',['get','depth'],5],1.5,1],'line-opacity':.86}});
    // Contour values are available on click; no external glyph dependency.
    map.on('click','survey-contours',e=>{
      if(!lines.checked||!e.features?.length)return;
      status.textContent='Survey contour: '+e.features[0].properties.depth+' m below estimated chart datum.';
    });
    function visibility(){
      for(const id of active)map.setLayoutProperty(id,'visibility',shade.checked?'visible':'none');
      map.setLayoutProperty('survey-contours','visibility',lines.checked?'visible':'none');
      schedule();
    }
    shade.addEventListener('change',visibility);lines.addEventListener('change',visibility);
    function schedule(){
      const token=++epoch;clearTimeout(timer);
      timer=setTimeout(()=>refresh(token),160);
    }
    async function refresh(token){
      if(token!==epoch)return;
      if(!shade.checked&&!lines.checked){clear();status.textContent='DEFRA depth off.';return;}
      const b=map.getBounds(),box=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
      if(map.getZoom()<10){clear();status.textContent='Zoom in to see available 50 m survey depths.';return;}
      const entries=Object.entries(window.SURVEY_INDEX).filter(([,bounds])=>intersects(box,bounds));
      if(!entries.length){clear();status.textContent='No published DEFRA survey coverage in this view.';return;}
      if(entries.length>12){clear();status.textContent='Zoom in to load survey pages.';return;}
      status.textContent='Loading published DEFRA survey pages…';
      const found=[];let failures=0;
      for(const [name] of entries){
        if(token!==epoch)return;
        try{
          const doc=await page(name);
          for(let i=0;i<doc.length;i++){
            const [corners,data]=doc[i];
            const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
            if(intersects(box,[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]))found.push({id:'survey-'+name+'-'+i,corners,data});
          }
        }catch(err){failures++;console.warn('DEFRA survey page',name,err);}
      }
      if(token!==epoch)return;
      if(found.length>72){clear();status.textContent='Zoom in for detailed DEFRA depths.';return;}
      const wanted=new Set(found.map(t=>t.id));
      for(const id of [...active])if(!wanted.has(id))remove(id);
      const all=[];let valid=0,loaded=0;
      for(const t of found){
        if(token!==epoch)return;
        try{
          const decoded=tiles.has(t.id)?cache(tiles,t.id,tiles.get(t.id),90):cache(tiles,t.id,await decode(t.corners,t.data,window.DEPTH_DATUM.ports),90);
          if(token!==epoch)return;
          if(!decoded.valid){remove(t.id);continue;}
          if(!active.has(t.id)){
            map.addSource(t.id,{type:'image',url:decoded.image,coordinates:decoded.coordinates});
            map.addLayer({id:t.id,type:'raster',source:t.id,layout:{visibility:shade.checked?'visible':'none'},paint:{'raster-resampling':'nearest','raster-fade-duration':0}},'survey-contours');
            active.add(t.id);
          }
          valid+=decoded.valid;loaded++;all.push(...decoded.features);
        }catch(err){failures++;console.warn('DEFRA survey tile',t.id,err);}
      }
      if(token!==epoch)return;
      map.getSource('survey-contours').setData({type:'FeatureCollection',features:all});
      map.setLayoutProperty('survey-contours','visibility',lines.checked?'visible':'none');
      status.textContent=(valid?'DEFRA survey PREVIEW · '+loaded+' tiles · 50 m grids (valid samples in loaded tiles: '+valid+')':'No valid survey samples loaded for this view.')+(failures?' · '+failures+' load/decode error(s)':'');
    }
    map.on('moveend',schedule);schedule();
  }
  window.SailHackSurveyPreview={attach,offset,band,contours};
})();
