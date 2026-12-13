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
  for(const r of p.local){
    const frame=decode(r.data[i]),quality=decode(r.delta[i]);
    r.points.forEach(([lon,lat],j)=>{
      const east=frame.getInt16(8*j,true);
      if(east!==-32768)points.push({lon,lat,u:east/1000,v:frame.getInt16(8*j+2,true)/1000,step:r.step,flag:quality.getUint8(j)>40});
    });
  }
  p.points.forEach(([lon,lat],j)=>points.push({lon,lat,u:sample(4*j),v:sample(4*j+2),step:0}));
  return points;
}
return {replayPack,replayFrame};
})();
