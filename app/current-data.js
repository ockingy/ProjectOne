const SHReplay=(()=>{
'use strict';
function replayPack(p){
  const pair=a=>Array.isArray(a)&&a.length>=2&&Number.isFinite(a[0])&&Number.isFinite(a[1])&&Math.abs(a[0])<=180&&Math.abs(a[1])<=90;
  const packed=(s,n)=>typeof s==='string'&&s.length===4*Math.ceil(n/3)&&atob(s).length===n;
  const count=p.frames.length;
  if(p.schema!=='sailhack-replay-1'||!p.points.length||!p.points.every(pair)||count<2||count>169||
    !p.frames.every(s=>packed(s,4*p.points.length))||p.local.length!==2||
    !Number.isFinite(Date.parse(p.local[0].start))||!p.local.every((r,i)=>
      r.venue===['brightlingsea','solent'][i]&&r.step===[50,100][i]&&r.seconds===900&&
      r.start===p.local[0].start&&r.data.length===4*(count-1)+1&&r.delta.length===r.data.length&&
      r.points.length&&r.points.every(pair)&&r.data.every(s=>packed(s,r.points.length*8))&&
      r.delta.every(s=>packed(s,r.points.length)))||
    !p.maps.length||!p.maps.every(m=>/^[a-z0-9_-]+$/.test(m.id)&&typeof m.name==='string'&&
      m.box.length===4&&m.box.every(Number.isFinite)&&m.rings.every(r=>r.every(pair))&&(!m.places||m.places.every(([n,x,y])=>typeof n==='string'&&pair([x,y]))))||
    !(p.outline.q>0)||!p.outline.rings.every(r=>r.length%2===0&&r.every(Number.isFinite)))throw Error('Invalid replay');
  return p;
}
const decode=s=>new DataView(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer);
function replayFrame(p,i){
  const hour=Math.floor(i/4),f=i/4-hour;
  const a=decode(p.frames[hour]),b=f?decode(p.frames[hour+1]):a;
  const sample=j=>(a.getInt16(j,true)*(1-f)+b.getInt16(j,true)*f)/100;
  const points=[];
  for(const r of p.local)for(const point of localFrame(r,i))points.push(point);
  p.points.forEach(([lon,lat],j)=>points.push({lon,lat,u:sample(4*j),v:sample(4*j+2),step:0}));
  return points;
}
// A private pilot_export.py run can also be opened without a regional archive.
function venueRun(file,id){
  const r=file.schema==='sailhack-replay-1'?replayPack(file).local.find(v=>v.venue===id):file;
  const step=id==='brightlingsea'?50:id==='solent'?100:0;
  const n=r.points.length;
  if(!step||r.venue!==id||r.step!==step||r.seconds!==900||!Number.isFinite(Date.parse(r.start))||
    !/(Z|[+-]\d\d:\d\d)$/.test(r.start)||!n||n>100000||
    !r.points.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=180&&Math.abs(y)<=90)||
    r.data.length<2||r.data.length>673||!r.data.every(s=>typeof s==='string'&&atob(s).length===8*n)||
    (r.delta!=null&&(r.delta.length!==r.data.length||!r.delta.every(s=>typeof s==='string'&&atob(s).length===n))))
    throw Error('Invalid venue run');
  return r;
}
function localFrame(r,i){
  const frame=decode(r.data[i]),quality=r.delta?decode(r.delta[i]):null,points=[];
  r.points.forEach(([lon,lat],j)=>{
    const at=k=>frame.getInt16(8*j+k,true);
    const east=at(0),north=at(2),level=at(4),depth=at(6);
    if(east===-32768||north===-32768||level===-32768||depth<=0)return;
    points.push({lon,lat,u:east/1000,v:north/1000,level:level/1000,depth:depth/100,
      cell:j,step:r.step,flag:!quality||quality.getUint8(j)>40});
  });
  return points;
}
// Decode only the aligned base64 groups covering one cell, even in a large run.
function levelSeries(run,cell){
  const offset=8*cell,start=Math.floor(offset/3)*4,j=offset%3;
  return run.data.map(s=>{
    const f=decode(s.slice(start,start+4*Math.ceil((j+8)/3)));
    const z=f.getInt16(j+4,true);
    return f.getInt16(j,true)===-32768||f.getInt16(j+2,true)===-32768||
      z===-32768||f.getInt16(j+6,true)<=0?null:z/1000;
  });
}
// Preview only. Approximate route traced on venues/brightlingsea.json, mouth first.
// Spacing controls the drawing density, not the accuracy of the tide estimate.
function creekRoute(){
  const bends=[[1.017,51.8046],[1.023,51.8046],[1.028,51.80445],[1.034,51.8050],
    [1.040,51.80495],[1.044,51.80625],[1.0483,51.80783],[1.053,51.8088],
    [1.058,51.8101],[1.0614,51.8116],[1.063,51.8138],[1.065,51.8160],[1.0653,51.8175]];
  const pts=[];
  for(let i=1;i<bends.length;i++){
    const [x,y]=bends[i-1],dx=bends[i][0]-x,dy=bends[i][1]-y;
    const east=dx*Math.cos(y*Math.PI/180),len=Math.hypot(east,dy);
    const n=Math.ceil(len*111195/100);
    for(let j=0;j<n;j++)pts.push({cell:pts.length,lon:x+dx*j/n,lat:y+dy*j/n,east:east/len,north:dy/len});
  }
  return pts;
}
function creekEstimate(run,events,now){
  const tick=900000;
  if(run){
    // The Brightlingsea pilot exports one Clacton boundary height at each model time.
    if(!Array.isArray(run.levels)||run.levels.length!==run.data.length||
      !run.levels.every(row=>Array.isArray(row)&&row.length===1&&Number.isFinite(row[0])&&Math.abs(row[0])<10))return null;
    const levels=run.levels.map(row=>row[0]);
    const slopes=levels.map((v,i)=>(levels[Math.min(i+1,levels.length-1)]-levels[Math.max(i-1,0)])/(i&&i<levels.length-1?2:1));
    const peak=Math.max(...slopes.map(Math.abs));
    return {levels,phase:slopes.map(v=>peak?v/peak:0),start:Date.parse(run.start),title:'Historical · Clacton proxy',unit:'m ODN'};
  }
  const tides=(events||[]).map(e=>({...e,t:Date.parse(e.t)})).sort((a,b)=>a.t-b.t);
  const levels=[],phase=[],start=Math.round(now/tick)*tick-48*tick;
  // Keep a single baseline across successive tides, even when neighbouring lows differ.
  const lows=tides.filter(e=>e.k==='LW'&&Number.isFinite(e.h)&&Math.abs(e.h)<20&&
    e.t>=start-9*3600000&&e.t<=start+33*3600000).map(e=>e.h);
  const baseline=Math.min(...lows);
  for(let i=0;i<=96;i++){
    const t=start+i*tick,j=tides.findIndex(e=>e.t>=t),a=tides[j-1],b=tides[j];
    const span=b&&a?b.t-a.t:0;
    if(span<3*3600000||span>9*3600000||!['HW','LW'].includes(a.k)||!['HW','LW'].includes(b.k)||a.k===b.k){
      phase.push(null);levels.push(null);continue;
    }
    const angle=Math.PI*(t-a.t)/span,sign=a.k==='LW'?1:-1;
    phase.push(sign*Math.sin(angle));
    // Forecast reference heights are not chart depths.
    const range=sign*(b.h-a.h);
    levels.push(Number.isFinite(a.h)&&Number.isFinite(b.h)&&range>0&&range<12&&Number.isFinite(baseline)?a.h-baseline+sign*range*(1-Math.cos(angle))/2:null);
  }
  if(phase[48]!=null)return {levels,phase,start,title:'Forecast estimate',unit:'m above reference low'};
  // No forecast. An explicitly untimed example cannot be mistaken for today's tide.
  return {levels:Array.from({length:51},(_,i)=>50*(1+Math.cos(i*Math.PI/25))),
    phase:Array.from({length:51},(_,i)=>-Math.sin(i*Math.PI/25)),title:'Example only',unit:'% of range'};
}
function creekFrame(route,phase,peak){
  if(phase==null)return [];
  const speed=phase*peak*1852/3600;
  return route.map(p=>({...p,u:p.east*speed,v:p.north*speed,estimate:true}));
}
// Display-only tidal filling estimate. Uniform storage, a southern outlet
// and closed banks. Depth changes the routes as well as the local speed.
const colneCache=new WeakMap();
// The forecast supplies a change in height, not an absolute chart level.
// A scenario needs a separate assumed low. Never use historical ODN values.
function colneStage(c,i,low){
  if(!Number.isFinite(low)||low< -2||low>6||!Number.isFinite(c.levels[i])||c.phase[i]==null)return null;
  const rise=c.start==null?c.levels[i]*.04:c.unit==='m above reference low'?c.levels[i]:null;
  return rise==null?null:Math.round((low+rise)*10)/10;
}
function colneGrid(map, mask, bed=null, stage=null){
  if(!map?.land?.length)return [];
  const w=.976, s=51.772, nx=130, ny=150, size=nx*ny;
  const dy=50/111195, dx=dy/Math.cos(51.805*Math.PI/180);
  const stride=nx*5;
  let cached=colneCache.get(map);
  if(!cached || cached.bed!==bed){
    const dry=mask([map.land],w,s,dx/5,dy/5,stride,ny*5);
    const z=new Float64Array(size).fill(NaN), water=[];
    for(let i=0;i<size;i++){
      const x=i%nx,y=Math.floor(i/nx);
      if(dry[(5*y+2)*stride+5*x+2])continue;
      const lon=w+(x+.5)*dx,lat=s+(y+.5)*dy;
      const value=bed?.(lon,lat);
      if(Number.isFinite(value))z[i]=value;
      water.push({i,lon,lat});
    }
    cached={bed,dry,z,water,fields:new Map()};
    colneCache.set(map,cached);
  }
  const {dry,z,water,fields}=cached;
  const dynamic=Number.isFinite(stage)&&!!bed;
  const key=dynamic?stage:null;
  if(fields.has(key))return fields.get(key);
  const surface=dynamic?stage:2;
  // Close dry cells BEFORE tracing connectivity. A pool behind an exposed
  // bank cannot take part in the tide. No assumed path across data gaps.
  const closed=new Uint8Array(size);
  if(dynamic)for(const {i} of water)closed[i]=!Number.isFinite(z[i])||z[i]>=surface;
  const links=new Uint8Array(size), seen=new Uint8Array(size), cells=[];
  const steps=[1,-1,nx,-nx], offsets=[1,-1,stride,-stride];
  for(let i=0;i<nx;i++){
    if(!closed[i]&&!dry[2*stride+i*5+2]){seen[i]=1;cells.push(i)}
  }
  for(let j=0;j<cells.length;j++){
    const i=cells[j], x=i%nx, y=Math.floor(i/nx), centre=(5*y+2)*stride+5*x+2;
    for(let d=0;d<4;d++){
      if((!d&&x===nx-1)||(d===1&&!x)||(d===2&&y===ny-1)||(d===3&&!y))continue;
      if(closed[i+steps[d]])continue;
      let t=1;
      while(t<=5&&!dry[centre+t*offsets[d]])t++;
      if(t<=5)continue;
      links[i]|=1<<d;
      const k=i+steps[d];
      if(!seen[k]){seen[k]=1;cells.push(k)}
    }
  }
  const array=()=>new Float64Array(size), depth=array(), conduct=array();
  const measured=new Uint8Array(size);
  for(const i of cells){
    measured[i]=Number.isFinite(z[i])?1:0;
    depth[i]=measured[i]?Math.max(.5,Math.min(12,surface-z[i])):2;
    conduct[i]=depth[i]**(5/3);
  }
  // Symmetric harmonic face weights keep a shallow sill from taking on
  // its deeper neighbour's full conveyance. Each face has a single flux.
  const ex=array(),nyFace=array(),inv=array();
  const face=(i,j)=>2*conduct[i]*conduct[j]/(conduct[i]+conduct[j]);
  for(const i of cells){
    if(links[i]&1)ex[i]=face(i,i+1);
    if(links[i]&4)nyFace[i]=face(i,i+nx);
  }
  const active=cells.filter(i=>i>=nx);
  const p=array(),r=array(),v=array(),a=array();
  let rr=0,err=active.length;
  for(const i of active){
    inv[i]=1/(ex[i]+ex[i-1]+nyFace[i]+nyFace[i-nx]);
    r[i]=1;v[i]=inv[i];rr+=v[i];
  }
  // Diagonally preconditioned conjugate gradients. Southern row held at zero.
  for(let it=0;it<1100&&err>1e-8*active.length;it++){
    let dot=0;
    for(const i of active){
      const z=v[i];
      a[i]=ex[i-1]*(z-v[i-1])+nyFace[i-nx]*(z-v[i-nx])+
        (ex[i]?ex[i]*(z-v[i+1]):0)+(nyFace[i]?nyFace[i]*(z-v[i+nx]):0);
      dot+=v[i]*a[i];
    }
    if(!(dot>0))return [];
    const alpha=rr/dot;
    let next=0;err=0;
    for(const i of active){
      p[i]+=alpha*v[i];r[i]-=alpha*a[i];next+=r[i]*r[i]*inv[i];err+=r[i]*r[i];
    }
    const beta=next/rr;
    for(const i of active)v[i]=r[i]*inv[i]+beta*v[i];
    rr=next;
  }
  if(!(err<=1e-8*active.length))return [];
  const out=[];
  for(const i of active){
    // Face transport divided by thickness gives a velocity proxy.
    const z=p[i];
    const u=((ex[i]?ex[i]*(p[i+1]-z):0)+ex[i-1]*(z-p[i-1]))/(2*depth[i]);
    const v=((nyFace[i]?nyFace[i]*(p[i+nx]-z):0)+nyFace[i-nx]*(z-p[i-nx]))/(2*depth[i]);
    out.push({lon:w+(i%nx+.5)*dx,lat:s+(Math.floor(i/nx)+.5)*dy,u,v,cell:i});
  }
  // Use the fast part of Flag Creek as the 1 kn reference, not the
  // maximum in a single constriction. Cap the Colne at its assumed 1.5 kn.
  const ref=out.filter(p=>p.lon>1.02&&p.lon<1.045&&p.lat>51.8&&p.lat<51.807)
    .map(p=>Math.hypot(p.u,p.v)).sort((a,b)=>a-b);
  // Keep the same rate calibration across the slider. Re-normalising
  // each frame would force the creek to peak even as it disconnects.
  if(!dynamic)cached.scale=ref[Math.floor(.95*ref.length)];
  else if(cached.scale==null)colneGrid(map,mask,bed,null);
  const scale=cached.scale;
  const points=[];
  if(scale>0)for(const p of out){
    if(!colneArea(p.lat,p.lon)||z[p.cell]>=surface)continue;
    const m=Math.hypot(p.u,p.v);
    const factor=1/Math.max(scale,m/1.5);
    points.push({lon:p.lon,lat:p.lat,cell:p.cell,weighted:!!measured[p.cell],east:p.u*factor,north:p.v*factor});
  }
  // Preview keeps the first point per screen bin. Prefer the channel core.
  points.sort((a,b)=>(b.east*b.east+b.north*b.north)-(a.east*a.east+a.north*a.north));
  if(dynamic){
    points.exposed=water.filter(p=>closed[p.i]&&Number.isFinite(z[p.i])&&colneArea(p.lat,p.lon));
    points.unknown=water.filter(p=>!Number.isFinite(z[p.i])&&colneArea(p.lat,p.lon));
    points.stage=stage;
  }
  if(fields.size>=8)fields.delete(fields.keys().next().value);
  fields.set(key,points);
  return points;
}
// Omit the outer buffer, where the artificial closed sides affect flow most.
function colneArea(lat,lon){
  return lat>=51.778&&lat<=51.828&&lon>=.982&&lon<=1.068;
}
return {colneStage,colneGrid,colneArea,replayPack,replayFrame,venueRun,localFrame,levelSeries,creekRoute,creekEstimate,creekFrame};
})();
