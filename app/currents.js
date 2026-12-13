'use strict';
const {replayPack,replayFrame}=SHReplay;
// View only. Never write a replay vector to the race state or service worker.
const el=id=>document.getElementById(id),cv=el('map'),ctx=cv.getContext('2d');
let pack,frame=[],shown=[],lon=1.01,lat=51.8,span=8500,scale,cos,drag,selected,timer;
const on=id=>el(id).getAttribute('aria-pressed')==='true';
function draw(){
  if(!pack)return;
  const w=cv.clientWidth,h=cv.clientHeight,k=window.devicePixelRatio||1;
  cv.width=w*k;cv.height=h*k;ctx.setTransform(k,0,0,k,0,0);
  scale=111195*Math.min(w,h)/span;cos=Math.cos(lat*Math.PI/180);
  const X=x=>w/2+(x-lon)*cos*scale,Y=y=>h/2-(y-lat)*scale;
  const land=rings=>{
    ctx.beginPath();
    for(const r of rings){
      r.forEach(([x,y],i)=>i?ctx.lineTo(X(x),Y(y)):ctx.moveTo(X(x),Y(y)));
      ctx.closePath();
    }
    ctx.fillStyle='#1c322e';ctx.fill('evenodd');ctx.strokeStyle='#6b998b';ctx.lineWidth=.9;ctx.stroke();
  };
  ctx.fillStyle='#103653';ctx.fillRect(0,0,w,h);
  land(pack.coast);
  const visible=pack.maps.filter(({box:[a,b,c,d]})=>X(a)<w&&X(c)>0&&Y(d)<h&&Y(b)>0);
  if(span<180000)for(const m of visible){
    const [a,b,c,d]=m.box;
    ctx.fillStyle='#103653';ctx.fillRect(X(a),Y(d),X(c)-X(a),Y(b)-Y(d));land(m.rings);
  }
  const tile=span>200000?14:span>40000?15:16,occupied=new Set(),labels=new Set();
  shown=[];
  let fine=0;
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 10px system-ui';ctx.lineCap='round';
  const enabledLocal=on('local'),enabledRegional=on('regional'),numbers=on('labels');
  for(const p of frame){
    if(p.step?!enabledLocal:!enabledRegional)continue;
    const x=X(p.lon),y=Y(p.lat);
    if(x<7||y<8||x>w-7||y>h-9||x<65&&y>h-126)continue;
    const id=Math.floor(x/tile)+','+Math.floor(y/tile);
    if(occupied.has(id))continue;
    occupied.add(id);
    const speed=Math.hypot(p.u,p.v),kn=speed*3600/1852;
    const dx=p.u/(speed||1),dy=-p.v/(speed||1),r=Math.min(tile*.46,3+3*kn);
    const color=p.step?(p.flag?'#ffca60':'#ff6558'):'#d5acff';
    if(p.step)fine++;
    shown.push({x,y,p,kn});
    ctx.beginPath();
    if(kn<.05){ctx.fillStyle=color;ctx.arc(x,y,1.6,0,2*Math.PI);ctx.fill();continue}
    const tx=x+dx*r,ty=y+dy*r;
    ctx.moveTo(x-dx*r,y-dy*r);ctx.lineTo(tx,ty);
    for(const s of [-1,1]){ctx.moveTo(tx,ty);ctx.lineTo(tx-4*dx+s*3*dy,ty-4*dy-s*3*dx)}
    ctx.lineWidth=3.7;ctx.strokeStyle='#041624';ctx.stroke();ctx.lineWidth=1.9;ctx.strokeStyle=color;ctx.stroke();
    if(numbers&&span<65000&&x>20&&x<w-20&&y<h-32){
      const a=Math.floor(x/40),b=Math.floor(y/40);
      if(!labels.has(a+','+b)){
        for(let j=-1;j<=1;j++)for(let l=-1;l<=1;l++)labels.add((a+j)+','+(b+l));
        ctx.fillStyle='#051524ed';ctx.fillRect(x-17,y+10,34,13);
        ctx.fillStyle='#fff';ctx.fillText(kn.toFixed(1)+'kn',x,y+16);
      }
    }
  }
  {
    ctx.font='bold 12px system-ui';ctx.lineWidth=3;ctx.strokeStyle='#061420';ctx.fillStyle='#f1faff';
    const used=[];
    const names=span>45000?visible.map(({name,box:[a,b,c,d]})=>[name,(a+c)/2,(b+d)/2]):visible.flatMap(m=>m.places||[]);
    for(const [name,lo,la] of names){
      const x=X(lo),y=Y(la);
      if(x<30||x>w-30||y<30||y>h-30||used.some(q=>Math.abs(x-q.x)<100&&Math.abs(y-q.y)<32))continue;
      used.push({x,y});ctx.strokeText(name,x,y);ctx.fillText(name,x,y);
    }
  }
  const m=[5,10,20,50,100,200,500,1000,2000,5000,10000,20000,50000,100000,200000].filter(v=>v*scale/111195<100).pop()||1;
  ctx.fillStyle='white';ctx.font='bold 12px system-ui';ctx.textAlign='right';ctx.fillRect(w-12-m*scale/111195,h-10,m*scale/111195,2);
  ctx.fillText(m>=1000?m/1000+' km':m+' m',w-12,h-21);ctx.fillText('N ↑',w-10,16);
  const hit=shown.find(q=>q.p===selected);
  if(hit){
    const {x,y,p,kn}=hit;
    ctx.beginPath();ctx.arc(x,y,12,0,2*Math.PI);ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke();
    el('read').textContent=(p.step?'SCHISM '+p.step+' m'+(p.flag?' · caution':''):'Copernicus')+' · '+kn.toFixed(2)+' kn'+
      (kn<.05?'':' → '+((Math.round(Math.atan2(p.u,p.v)*180/Math.PI)+360)%360)+'°T');
  }else el('read').textContent=shown.length?fine+' local · '+(shown.length-fine)+' regional':'No vectors displayed here';
  el('status').textContent=pack.maps.length+' venue areas · Zoom in for more arrows. Offshore coverage is incomplete.';
}
function update(i){
  const t=Math.max(0,Math.min(+el('time').max,i));
  el('time').value=t;frame=replayFrame(pack,t);selected=null;
  el('clock').textContent=new Date(Date.parse(pack.local[0].start)+t*900000).toISOString().slice(0,16).replace('T',' · ')+' UTC';
  draw();
}
function go(x,y,m,id=''){
  lon=x;lat=y;span=m;selected=null;el('venue').value=id;draw();
}
function zoom(f,x=cv.clientWidth/2,y=cv.clientHeight/2){
  const next=Math.min(1800000,Math.max(500,span*f)),a=1-next/span;
  go(lon+(x-cv.clientWidth/2)*a/(scale*cos),lat-(y-cv.clientHeight/2)*a/scale,next);
}
function start(data){
  pack=replayPack(data);
  pack.coast=pack.outline.rings.map(r=>{
    let x=0,y=0;const out=[];
    for(let i=0;i<r.length;i+=2)out.push([(x+=r[i])/pack.outline.q,(y+=r[i+1])/pack.outline.q]);
    return out;
  });
  el('load').hidden=true;el('viewer').hidden=false;el('error').textContent='';
  el('venue').append(new Option('Jump to venue',''));
  for(const m of pack.maps)el('venue').append(new Option(m.name,m.id));
  el('time').max=pack.local[0].data.length-1;update(Math.min(80,+el('time').max));
}
el('venue').onchange=e=>{
  const m=pack.maps.find(v=>v.id===e.target.value);if(!m)return;
  const [a,b,c,d]=m.box;go((a+c)/2,(b+d)/2,Math.max((d-b)*110000,(c-a)*67000),m.id);
};
el('uk').onclick=()=>go(-4.4,55.3,1440000);
el('bsea').onclick=()=>go(1.01,51.8,8500,'brightlingsea');
el('sol').onclick=()=>go(-1.207,50.77,10800,'solent');
for(const id of ['labels','local','regional'])el(id).onclick=()=>{el(id).setAttribute('aria-pressed',String(!on(id)));draw()};
el('plus').onclick=()=>zoom(.6);el('minus').onclick=()=>zoom(1/.6);
cv.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?.75:1/.75,e.offsetX,e.offsetY)};
cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);drag={x:e.offsetX,y:e.offsetY,lon,lat,scale,cos}};
cv.onpointermove=e=>{
  if(!drag)return;
  lon=drag.lon-(e.offsetX-drag.x)/(drag.scale*drag.cos);
  lat=Math.max(47,Math.min(63,drag.lat+(e.offsetY-drag.y)/drag.scale));draw();
};
cv.onpointerup=e=>{
  if(drag&&Math.hypot(e.offsetX-drag.x,e.offsetY-drag.y)<6){
    const dist=q=>Math.hypot(e.offsetX-q.x,e.offsetY-q.y);
    selected=shown.filter(q=>dist(q)<15).sort((a,b)=>dist(a)-dist(b))[0]?.p;draw();
  }
  drag=null;
};
cv.onpointercancel=()=>{drag=null};
el('time').oninput=e=>update(+e.target.value);
el('back').onclick=()=>update(+el('time').value-4);
el('forward').onclick=()=>update(+el('time').value+4);
el('play').onclick=()=>{
  if(timer){clearInterval(timer);timer=null;el('play').textContent='Play';return}
  el('play').textContent='Pause';
  timer=setInterval(()=>update(+el('time').value>=+el('time').max?0:+el('time').value+1),600);
};
window.addEventListener('resize',draw);
el('file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{if(file.size>64000000)throw Error();start(JSON.parse(await file.text()))}
  catch{el('error').textContent='Cannot read this pack. Choose a valid SailHack replay file under 64 MB.'}
};
if(el('embedded'))start(JSON.parse(el('embedded').textContent));
