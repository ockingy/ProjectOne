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
return {replayPack,replayFrame,venueRun,localFrame,levelSeries};
})();
