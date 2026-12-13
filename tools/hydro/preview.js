const records=JSON.parse($('payload').textContent);
const S={contrast:false}, W={dir:225}, D2R=Math.PI/180, deg=n=>Math.round(n)+'°';
const buzz=()=>{}, lay=k=>k==='places', detOf=()=>current.detail;
let pvInv, sbDefer, sbCov, current, pins=[], arrows=true, bed=true, buoys=false, level=0, course=false;
const cv=$('pvCanvas');
const sites=[
  [['Colne & harbour',51.805,1.008,3070],['Flag Creek',51.809,1.048,2100],['Lower Colne',51.795,1.011,2850],['Upper Colne',51.839,0.978,3650],['Harbour entrance',51.804,1.023,1560]],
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
// Hand-traced orientation guides only. Never used for current estimates.
const guides=[
  // Colne
  [[1.017609,51.787964],[1.015,51.79372],[1.010797,51.798666],[1.007319,51.801994],[1.002391,51.804692],[0.996159,51.80739],[0.991087,51.810357],[0.987464,51.813325],[0.985145,51.816923],[0.983261,51.821059],[0.981377,51.824567],[0.979348,51.827445],[0.978768,51.830502],[0.979783,51.83311],[0.981812,51.837427],[0.981957,51.838776],[0.979928,51.842373],[0.980362,51.845431],[0.979058,51.84741],[0.977174,51.848219],[0.971957,51.848399],[0.968623,51.849028],[0.963986,51.851456],[0.960652,51.853075],[0.956304,51.854424],[0.954855,51.854334]],
  // Brightlingsea to Flag Creek
  [[1.01,51.801697],[1.012609,51.803244],[1.015159,51.804179],[1.018696,51.804431],[1.02113,51.804179],[1.023913,51.803747],[1.028493,51.804503],[1.032319,51.804683],[1.035449,51.80497],[1.039275,51.804862],[1.041768,51.805258],[1.045652,51.806733],[1.04913,51.80774],[1.053884,51.80846],[1.056551,51.809035],[1.060029,51.810043],[1.062058,51.810978],[1.063333,51.812633],[1.064377,51.814323],[1.065362,51.81569]],
  // Southern arm
  [[1.02113,51.804179],[1.023797,51.80346],[1.025594,51.802488],[1.028493,51.801445],[1.030522,51.801157],[1.032435,51.801409],[1.035739,51.802236],[1.039275,51.803352],[1.042058,51.803999],[1.045304,51.804107],[1.049826,51.80551]]
];
function guidePoints(line,spacing){
  const points=[];
  let next=spacing/2;
  for(let i=1;i<line.length;i++){
    const [x,y]=line[i-1],[a,b]=line[i];
    const east=(a-x)*111195*Math.cos((y+b)*Math.PI/360),north=(b-y)*111195;
    const length=Math.hypot(east,north);
    for(;next<length;next+=spacing){
      points.push({lon:x+(a-x)*next/length,lat:y+(b-y)*next/length,
        dx:east/length,dy:-north/length});
    }
    next-=length;
  }
  return points;
}
function drawGuides(ctx,X,Y,w,h){
  const spacing=Number($('spacing').value),sign=$('guide').value==='up'?1:-1;
  const size=Math.min(11,spacing*pv.k0*pv.z/111195*.36);
  let count=0,unknown=0,incomplete=false;
  ctx.save();
  ctx.lineJoin='round';ctx.lineCap='round';
  const supported=(x,y)=>{
    const {lon,lat}=pvInv(x,y),z=bedAt(lon,lat);
    if(z===null)incomplete=true;
    return (z===null||z<level)&&!landAt(current.doc,lon,lat);
  };
  for(const line of guides)for(const p of guidePoints(line,spacing)){
    const x=X(p.lon),y=Y(p.lat),u=sign*p.dx,v=sign*p.dy;
    incomplete=false;
    if(!current.grid.values||size<1.6||x<size||x>w-size||y<size||y>h-size||!supported(x,y))continue;
    // Check both wings and tip against the mapped banks.
    const centreUnknown=incomplete;
    for(let r=size;r>=1.6;r*=.7){
      incomplete=centreUnknown;
      const tip=[x+r*u,y+r*v];
      const wings=[-1,1].map(k=>[x-r*(.65*u+k*.77*v),y-r*(.65*v-k*.77*u)]);
      if(!wings.every(([a,b])=>[0,.25,.5,.75,1].every(t=>supported(a+t*(tip[0]-a),b+t*(tip[1]-b)))))continue;
      ctx.beginPath();ctx.moveTo(...wings[0]);ctx.lineTo(...tip);ctx.lineTo(...wings[1]);
      ctx.strokeStyle='#061728';ctx.lineWidth=Math.min(5,r*.86);ctx.stroke();
      if(incomplete)unknown++;
      ctx.strokeStyle=incomplete?'#d7e1ed':'#ffe071';ctx.lineWidth=Math.min(2.7,r*.48);ctx.stroke();count++;
      break;
    }
  }
  ctx.restore();
  $('status').textContent=size<1.6?'Zoom in to see individual arrows.':count+' channel markers · '+unknown+' with unknown depth';
}
// Isolated visual fixture. Speeds are test values, never derived from tides or depths.
const westArm=[[1.002826,51.804332],[0.996594,51.805231],[0.990507,51.805681],[0.982971,51.805951],[0.977754,51.80676],[0.971232,51.808919],[0.966884,51.810088],[0.962826,51.810537],[0.95529,51.809908],[0.946594,51.808739],[0.938478,51.80685],[0.935725,51.805501]];
function demoLayer(){
  return pv.id==='brightlingsea'&&$('guide').value.startsWith('demo')&&!$('grid').value&&arrows;
}
function demoField(spacing,sign,wet){
  const result=[];
  for(const [branch,line] of [...guides,westArm].entries()){
    const limit=[1300,220,110,300][branch];
    for(const p of guidePoints(line,spacing)){
      if(!wet(p.lon,p.lat))continue;
      const scale=111195*Math.cos(p.lat*Math.PI/180);
      for(const side of [-1,1]){
        for(let offset=0;offset<=limit;offset+=10){
          const lon=p.lon+side*offset*p.dy/scale,lat=p.lat-side*offset*p.dx/111195;
          if(offset&&!wet(lon,lat))break;
          if(offset%spacing||(!offset&&side===1))continue;
          // Three fixed illustration bands to compare glyph lengths.
          const speed=offset===0?[1.5,1,.5,1][branch]:offset<=limit*.28?1:.5;
          result.push({lon,lat,speed,dx:p.dx*sign,dy:p.dy*sign,offset});
        }
      }
    }
  }
  return result.sort((a,b)=>a.offset-b.offset);
}
let fieldKey='',field=[],shown=[];
function drawDemo(ctx,X,Y,w,h){
  const spacing=Number($('spacing').value),sign=$('guide').value==='demoUp'?1:-1;
  const key=[spacing,sign,level].join('/');
  shown=[];
  if(!current.grid.values){$('status').textContent='Waiting for survey';return}
  const wet=(lon,lat)=>{
    const z=bedAt(lon,lat);
    return z!==null&&z<level&&!landAt(current.doc,lon,lat);
  };
  if(fieldKey!==key){
    field=demoField(spacing,sign,wet);fieldKey=key;
  }
  const labels=[];
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  ctx.font='bold 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  for(const p of field){
    const x=X(p.lon),y=Y(p.lat),{dx,dy,speed}=p;
    if(x<14||x>w-14||y<14||y>h-32||(x<70&&y>h-218))continue;
    const r=2+speed*6,head=3+speed*1.5;
    if(shown.some(q=>Math.hypot(x-q.x,y-q.y)<r+q.r+5))continue;
    const tipX=x+r*dx,tipY=y+r*dy;
    const inside=(a,b)=>{const v=pvInv(a,b);return wet(v.lon,v.lat)};
    const wings=[-1,1].map(k=>[tipX-head*(dx+k*.61*dy),tipY-head*(dy-k*.61*dx)]);
    if(![-1,-.75,-.5,-.25,.25,.5,.75,1].every(t=>inside(x+t*r*dx,y+t*r*dy))||
      !wings.every(([a,b])=>inside(a,b)))continue;
    ctx.beginPath();ctx.moveTo(x-r*dx,y-r*dy);ctx.lineTo(tipX,tipY);
    ctx.moveTo(...wings[0]);ctx.lineTo(tipX,tipY);ctx.lineTo(...wings[1]);
    ctx.lineWidth=4;ctx.strokeStyle='#071727';ctx.stroke();
    ctx.lineWidth=2.3;ctx.strokeStyle='#ff564c';ctx.stroke();
    shown.push({...p,x,y,r});
  }
  for(const {x,y,speed} of shown){
    if(x<32||x>w-32||y>h-63||labels.some(q=>Math.abs(x-q.x)<125&&Math.abs(y-q.y)<85))continue;
    const side=[1,-1].find(s=>y+21*s>10&&!shown.some(q=>Math.abs(q.x-x)<34&&Math.abs(q.y-y-21*s)<19));
    if(!side)continue;
    labels.push({x,y});
    ctx.fillStyle='#061728eb';ctx.fillRect(x-23,y+side*21-8,46,16);
    ctx.fillStyle='#ffe1d9';ctx.fillText(speed.toFixed(1)+' kn',x,y+side*21);
  }
  ctx.restore();
  $('status').textContent='Demo · '+shown.length+' arrows · zoom in for finer spacing';
}
function demoReading({lon,lat}){
  const k=pv.k0*pv.z;
  const distance=p=>Math.hypot((p.lon-lon)*pv.cl,p.lat-lat)*k;
  const p=shown.reduce((a,b)=>!a||distance(b)<distance(a)?b:a,null);
  if(!p||distance(p)>16)return 'Tap a red arrow to inspect it';
  const bearing=(Math.round(Math.atan2(p.dx,-p.dy)*180/Math.PI)+360)%360;
  return 'DEMO · '+p.speed.toFixed(1)+' kn → '+String(bearing).padStart(3,'0')+'°T';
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
  if(demoLayer())return drawDemo(ctx,X,Y,w,h);
  if(pv.id==='brightlingsea'&&$('guide').value)return drawGuides(ctx,X,Y,w,h);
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
  const local=pv.id==='brightlingsea',guide=local&&$('guide').value&&!$('grid').value&&arrows;
  $('orientation').hidden=!local;
  $('spacing').disabled=!$('guide').value;
  $('guideBadge').hidden=!guide;
  $('guideKey').hidden=!guide;
  $('guideBadge').textContent=($('guide').value==='up'?'Upstream':'Downstream')+' · '+$('spacing').value+' m · guide only, no tide data';
  $('guideKey').textContent=demoLayer()?'Red arrows · fictional speeds · tap for knots and bearing':'White arrows · depth unknown';
  $('demoScale').hidden=!demoLayer();
  if(demoLayer())$('guideBadge').textContent='DEMO · fictional speeds · no tide prediction';
  $('arrows').disabled=!!$('grid').value;
  $('level').textContent=level.toFixed(1)+' m ODN';
  for(const [id,on] of Object.entries({bed,arrows:arrows&&!$('grid').value,buoys,pvZoom:course,brightlingsea:pv.id==='brightlingsea',solent:pv.id==='solent'})){
    $(id).classList.toggle('on',on);$(id).setAttribute('aria-pressed',on);
  }
  pv.doc={...current.doc,demo:course?current.doc.demo:null,buoys:buoys?current.doc.buoys:[]};
  $('buoys').disabled=!current.doc.buoys.length;
  const g=current.grid;
  redraw();
  $('read').innerHTML=pins.map(({lon,lat},i)=>{
    const z=bedAt(lon,lat);
    const txt=landAt(current.doc,lon,lat)?'Mapped land':z===null?'No complete survey block':
      'Bed '+z.toFixed(1)+' m ODN · '+(level<=z?'at or above level':(level-z).toFixed(1)+' m below level');
    return '<b>'+('AB'[i])+'</b> '+txt+'<br><small>'+(demoLayer()?demoReading({lon,lat}):sampleDistance(lat,lon))+'</small>';
  }).join('<br>')||'Tap the map to start.';
  $('legend').innerHTML=bed?['Unknown','At or above level','0–2 m below','2–5 m','5–10 m','Over 10 m'].map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+l+'</span>').join(''):'Survey shading off';
  $('advice').textContent=g.failed?'Survey unavailable':!g.values?'Reading local survey…':
    course?'Original sample start and Mark 1. Wind is illustrative.':
    pv.id==='brightlingsea'&&$('area').value==='1'?'Flag Creek area · Eastern tile has 2017 LiDAR only. Submerged channel shape and current direction remain unverified.':
    'Survey averages on '+g.step+' m squares. Grey means incomplete or missing data. Reference wind is illustrative.';
  $('sample').textContent='Snapshot · '+current.sample.t.replace('T',' ').replace('Z',' UTC')+'. Source spacing ≈ 2 km. Purple arrows show flow direction. Tap the map to check sample distance. A nearby point can be across a bank.';
  if(guide)$('sample').textContent='Hand-traced bends with manual direction. White arrows mark unknown depth. Gold uses the test level to hide exposed banks. Neither indicates a navigable route, speed or tide phase.';
  if(demoLayer())$('sample').textContent='Display test only. Longer arrows show larger fictional speeds (0.5, 1.0 and 1.5 kn). Hand-drawn orientations. Missing depth and exposed areas are skipped. Zoom in to reduce overlap.';
  if(!arrows&&!$('grid').value)$('status').textContent='Arrows off';
  $('pvZoom').hidden=false;
}
function frame(){
  const [,lat,lon,span]=$('grid').value&&pv.id==='brightlingsea'?['Grid',51.8154,1.053,3640]:sites[records.indexOf(current)][+$('area').value];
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
for(const id of ['guide','spacing'])$(id).onchange=()=>{arrows=true;$('grid').value='';refresh()};
$('bed').onclick=()=>{bed=!bed;refresh()};
$('buoys').onclick=()=>{buoys=!buoys;refresh()};
$('stage').oninput=e=>{level=Number(e.target.value);refresh()};
for(const [k,v] of Object.entries({low:-2,zero:0,high:2}))$(k).onclick=()=>{$('stage').value=level=v;refresh()};
cv.addEventListener('click',e=>{if(pins.length===2)pins=[];pins.push(pvInv(e.offsetX,e.offsetY));refresh()});
cv.addEventListener('wheel',e=>{e.preventDefault();pvZoomAt(pv.z*(e.deltaY>0?.8:1.25),e.offsetX,e.offsetY)},{passive:false});
window.addEventListener('resize',refresh);
if(location.hash==='#demo'||location.pathname.endsWith('/SailHack-Arrow-Demo.html'))$('guide').value='demoUp';
records.forEach(prepare);choose(0);
