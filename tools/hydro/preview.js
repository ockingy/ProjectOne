const records=JSON.parse($('payload').textContent);
const S={contrast:false}, W={dir:225}, D2R=Math.PI/180, deg=n=>Math.round(n)+'°';
const buzz=()=>{}, lay=k=>k==='places', detOf=()=>current.detail;
let pvInv, sbDefer, sbCov, current, pins=[], arrows=true, bed=true, buoys=false, level=0, course=false;
const cv=$('pvCanvas');
const sites=[
  [['Colne entrance',51.793,1.013,5650],['Flag Creek',51.8154,1.053,3640],['Lower Colne',51.781,1.01,5400]],
  [['Cowes & Calshot',50.785,-1.294,7200],['Calshot Spit',50.8115,-1.3251,2650],['Central Solent',50.78,-1.27,4200]]
];
const colors=['#536577','#c89b54','#46c9ba','#238bac','#19587d','#102f57'];
const rgb=colors.map(s=>parseInt(s.slice(1),16));
function prepare(record){
  record.detail=detDecode(record.detail);
  const g=record.grid, im=new Image();
  im.onload=()=>{
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
    const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
    const px=ctx.getImageData(0,0,c.width,c.height).data;
    g.values=new Uint8Array(c.width*c.height);
    for(let i=0;i<g.values.length;i++)g.values[i]=px[4*i];
    if(current===record) refresh();
  };
  im.onerror=()=>{g.failed=true;if(current===record)refresh()};
  im.src='data:image/png;base64,'+g.png;
}
function bedAt(lon,lat){
  const g=current.grid, [l,b,r,t]=current.doc.bbox;
  if(!g.values||lon<l||lon>r||lat<b||lat>t)return null;
  const u=64*(lon-l)/(r-l),v=32*(lat-b)/(t-b);
  const i=Math.min(63,Math.floor(u)),j=Math.min(31,Math.floor(v)),a=u-i,c=v-j;
  const lo=current.knots[j],hi=current.knots[j+1];
  const interp=k=>(1-c)*((1-a)*lo[i][k]+a*lo[i+1][k])+c*((1-a)*hi[i][k]+a*hi[i+1][k]);
  const x=Math.floor((interp(0)-g.x)/g.step), y=Math.floor((g.y+g.h-interp(1))/g.step);
  if(x<0||x>=g.w/g.step||y<0||y>=g.h/g.step)return null;
  const val=g.values[y*g.w/g.step+x];
  return val<3||val===255||val===3?null:(val-183)/5;
}
const band=z=>z==null?0:z>=level?1:level-z<=2?2:level-z<=5?3:level-z<=10?4:5;
const surface=document.createElement('canvas');
let cached='';
function drawHydroBed(ctx,w,h){
  if(!bed||!current.grid.values)return;
  const key=[pv.id,pv.lon,pv.lat,pv.k0,pv.z,w,h,level].join('/');
  if(cached!==key){
    const scale=Math.max(1,Math.min(4,current.grid.step*pv.k0*pv.z/111195));
    surface.width=Math.ceil(w/scale);surface.height=Math.ceil(h/scale);
    const g=surface.getContext('2d'),img=g.createImageData(surface.width,surface.height);
    for(let y=0;y<surface.height;y++)for(let x=0;x<surface.width;x++){
      const p=pvInv((x+.5)*w/surface.width,(y+.5)*h/surface.height);
      const col=rgb[band(bedAt(p.lon,p.lat))],i=4*(y*surface.width+x);
      img.data[i]=col>>16;img.data[i+1]=(col>>8)&255;img.data[i+2]=col&255;img.data[i+3]=255;
    }
    g.putImageData(img,0,0);cached=key;
  }
  ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(surface,0,0,w,h);ctx.restore();
}
function flow(u,v){
  const speed=Math.hypot(u,v)*.01943844;
  const bearing=(Math.round(Math.atan2(u,v)*180/Math.PI)+360)%360;
  return speed.toFixed(2)+' kn'+(speed<.05?' · weak flow':' → '+String(bearing).padStart(3,'0')+'°T');
}
// Keep arrow centres at source positions. Only labels require a wide gap.
function layoutSamples(points){
  const bins=new Map(), visible=[];
  for(const p of points){
    const i=Math.floor(p.x/55), j=Math.floor(p.y/55);
    const nearby=[];
    for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
      for(const q of bins.get(a+','+b)||[]){
        const d=Math.hypot(p.x-q.x,p.y-q.y);
        if(d<55)nearby.push([q,d]);
      }
    }
    if(nearby.some(([,d])=>d<6))continue;
    p.gap=55;
    for(const [q,d] of nearby){
      p.gap=Math.min(p.gap,d);
      q.gap=Math.min(q.gap,d);
    }
    const key=i+','+j;
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(p);visible.push(p);
  }
  return visible;
}
function eligible(lat,lon,i){
  if(!current.sample.q[i]||landAt(current.doc,lon,lat))return false;
  const z=bedAt(lon,lat);
  return z===null||z<level;
}
function sampleDistance(lat,lon){
  let best=Infinity;
  current.sample.pts.forEach(([y,x],i)=>{
    const d=111195*Math.hypot(y-lat,(x-lon)*Math.cos(lat*D2R));
    if(d<best&&eligible(y,x,i))best=d;
  });
  return Number.isFinite(best)?'Nearest eligible current sample ≈ '+(best>=1000?(best/1000).toFixed(1)+' km':Math.round(best)+' m')+' away':'No eligible current samples';
}
function drawHydroCurrents(ctx,X,Y,w,h){
  if($('grid').value){
    const {coords,n,frames}=current.checks[$('grid').value];
    const flags=frames[Math.round(level*5)+10];
    ctx.save();
    for(let i=0;i<flags.length;i++){
      const a=Math.floor(i/n)*(n+1)+i%n;
      ctx.beginPath();
      for(const j of [a,a+1,a+n+2,a+n+1]){
        const [x,y]=coords[j];
        if(j===a)ctx.moveTo(X(x),Y(y));else ctx.lineTo(X(x),Y(y));
      }
      ctx.closePath();
      ctx.strokeStyle=flags[i]==='W'?'#77f5ceaa':'#d3e5f232';ctx.lineWidth=.8;ctx.stroke();
      if('X?'.includes(flags[i])){
        ctx.fillStyle=flags[i]==='X'?'#ef418ea6':'#ffbe5599';ctx.fill();
      }
    }
    ctx.restore();
    const count=c=>flags.split(c).length-1;
    $('gridInfo').textContent='Pink · '+count('X')+' split wet areas. Amber · '+count('?')+' incomplete. Green outline · '+count('W')+' with one wet area. '+count('D')+' dry. Geometry only, not flow.';
    $('status').textContent='Arrows paused for channel check';
    return;
  }
  $('gridInfo').textContent='Select 50 or 100 m to inspect '+(pv.id==='solent'?'Calshot Spit.':'Flag Creek.');
  if(!arrows)return;
  const s=current.sample;
  ctx.save();ctx.font='bold 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  const candidates=[],labels=[];
  s.pts.forEach(([lat,lon],i)=>{
    const x=X(lon),y=Y(lat),u=s.u[i],v=s.v[i],m=Math.hypot(u,v);
    if(x<4||x>w-4||y<4||y>h-4||(x<68&&y>h-205)||!eligible(lat,lon,i))return;
    candidates.push({x,y,u,v,m});
  });
  const taken=layoutSamples(candidates);
  taken.forEach(({x,y,u,v,m,gap})=>{
    ctx.strokeStyle='#06121f';ctx.lineWidth=5;ctx.fillStyle='#f0bfff';
    const r=Math.min(21,10+m*.09,gap*.39);
    if(m*.01943844>=.05){
      const dx=u/m,dy=-v/m;
      ctx.lineWidth=Math.min(5,r*.58);
      ctx.beginPath();ctx.moveTo(x-r*dx,y-r*dy);ctx.lineTo(x+r*dx,y+r*dy);ctx.stroke();
      ctx.strokeStyle='#f0bfff';ctx.lineWidth=Math.min(2.8,r*.32);ctx.stroke();
      arrowHead(ctx,x+r*dx,y+r*dy,dx,dy,Math.min(8,r));
    }else ctx.fillRect(x-2,y-2,4,4);
    if(gap<55||x<62||x>w-62||y>h-40||
       labels.some(([a,b])=>Math.abs(a-x)<126&&Math.abs(b-y)<55))return;
    labels.push([x,y]);
    const t=flow(u,v);
    ctx.fillStyle='rgba(3,14,32,.9)';ctx.fillRect(x-ctx.measureText(t).width/2-5,y+18,ctx.measureText(t).width+10,18);
    ctx.fillStyle='#f4dfff';ctx.fillText(t,x,y+27);
  });
  ctx.restore();
  $('status').textContent=taken.length?'Copernicus · '+taken.length+' sample point'+(taken.length===1?'':'s'):'No eligible current points in view. Blank water means unknown flow.';
}
function redraw(){
  drawVenuePreview();
  const ctx=cv.getContext('2d'),k=pv.k0*pv.z;
  ctx.save();
  pins.forEach(({lon,lat},i)=>{
    const x=pv.w/2+(lon-pv.lon)*pv.cl*k,y=pv.h/2-(lat-pv.lat)*k;
    ctx.fillStyle=i?'#ffce6e':'#6ee6da';ctx.strokeStyle='#071728';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(x,y,11,0,2*Math.PI);ctx.fill();ctx.stroke();
    ctx.fillStyle='#071728';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 13px system-ui';ctx.fillText('AB'[i],x,y);
  });
  const mpp=111195/k;
  const bar=[10,20,50,100,200,500,1000,2000,5000,10000].filter(m=>m/mpp<100).pop()||10;
  ctx.fillStyle='#fff';ctx.fillRect(10,pv.h-12,bar/mpp,2);
  ctx.font='bold 11px system-ui';ctx.textAlign='left';ctx.textBaseline='bottom';ctx.fillText(bar>=1000?bar/1000+' km':bar+' m',10,pv.h-14);
  ctx.restore();
}
function refresh(){
  $('arrows').disabled=!!$('grid').value;
  $('level').textContent=level.toFixed(1)+' m ODN';
  for(const [id,on] of Object.entries({bed,arrows:arrows&&!$('grid').value,buoys,pvZoom:course,brightlingsea:pv.id==='brightlingsea',solent:pv.id==='solent'})){
    $(id).classList.toggle('on',on);$(id).setAttribute('aria-pressed',on);
  }
  pv.doc={...current.doc,demo:course?current.doc.demo:null,buoys:buoys?current.doc.buoys:[]};
  $('buoys').disabled=!current.doc.buoys.length;
  const g=current.grid;
  $('read').innerHTML=pins.map(({lon,lat},i)=>{
    const z=bedAt(lon,lat);
    const txt=landAt(current.doc,lon,lat)?'Mapped land':z===null?'No complete survey block':
      'Bed '+z.toFixed(1)+' m ODN · '+(level<=z?'at or above level':(level-z).toFixed(1)+' m below level');
    return '<b>'+('AB'[i])+'</b> '+txt+'<br><small>'+sampleDistance(lat,lon)+'</small>';
  }).join('<br>')||'Tap the map to start.';
  $('legend').innerHTML=bed?['Unknown','At or above level','0–2 m below','2–5 m','5–10 m','Over 10 m'].map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+l+'</span>').join(''):'Survey shading off';
  $('advice').textContent=g.failed?'Survey unavailable':!g.values?'Reading local survey…':
    course?'Original sample start and Mark 1. Wind is illustrative.':
    pv.id==='brightlingsea'&&$('area').value==='1'?'Flag Creek area · Eastern tile has 2017 LiDAR only. Submerged channel shape and current direction remain unverified.':
    'Survey averages on '+g.step+' m squares. Grey means incomplete or missing data. Reference wind is illustrative.';
  $('sample').textContent='Snapshot · '+current.sample.t.replace('T',' ').replace('Z',' UTC')+'. Source spacing ≈ 2 km. Purple arrows show flow direction. Tap the map to check sample distance. A nearby point can be across a bank.';
  if(!arrows)$('status').textContent='Current arrows off';
  redraw();
  $('pvZoom').hidden=false;
}
function frame(){
  const [,lat,lon,span]=sites[records.indexOf(current)][+$('area').value];
  pv.area=course;pv.c=course?null:{lat,lon};pv.z=1;pins=[];
  refresh();
  if(!course){pv.z=zClamp(Math.min(pv.w,pv.h)*111195/(span*pv.k0));refresh()}
}
function choose(i){
  current=records[i];pv.id=current.doc.id;course=false;buoys=false;
  $('area').innerHTML=sites[i].map(([n],j)=>'<option value="'+j+'">'+n+'</option>').join('');
  if($('grid').value)$('area').value='1';
  frame();
}
$('brightlingsea').onclick=()=>choose(0);$('solent').onclick=()=>choose(1);
$('area').onchange=()=>{course=false;$('grid').value='';frame()};
$('grid').onchange=()=>{course=false;$('area').value=$('grid').value?'1':'0';frame()};
$('pvZoom').onclick=()=>{course=!course;$('grid').value='';frame()};
$('arrows').onclick=()=>{arrows=!arrows;refresh()};
$('bed').onclick=()=>{bed=!bed;refresh()};
$('buoys').onclick=()=>{buoys=!buoys;refresh()};
$('stage').oninput=e=>{level=Number(e.target.value);refresh()};
for(const [k,v] of Object.entries({low:-2,zero:0,high:2}))$(k).onclick=()=>{$('stage').value=level=v;refresh()};
cv.addEventListener('click',e=>{if(pins.length===2)pins=[];pins.push(pvInv(e.offsetX,e.offsetY));refresh()});
cv.addEventListener('wheel',e=>{e.preventDefault();pvZoomAt(pv.z*(e.deltaY>0?.8:1.25),e.offsetX,e.offsetY)},{passive:false});
window.addEventListener('resize',refresh);
records.forEach(prepare);choose(0);
