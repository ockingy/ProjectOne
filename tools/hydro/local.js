const records=JSON.parse($('payload').textContent);
const S={contrast:false},W={dir:225},D2R=Math.PI/180,deg=n=>Math.round(n)+'°',buzz=()=>{};
const cv=$('pvCanvas'),lay=k=>k==='places',detOf=()=>current.detail,riverMode=()=>false;
const areas={
  brightlingsea:[['Colne & harbour',51.8,1.011,3120],['Estuary',51.802,1.008,5750],['Harbour entrance',51.802,1.015,1150],['Upper Colne',51.826,.981,3200],['Flag Creek',51.807,1.047,1900]],
  solent:[['Central channel',50.77,-1.207,4300],['Western section',50.784,-1.235,2200],['Eastern section',50.755,-1.165,3200]]
};
let current,pvInv,sbDefer,sbCov,bed=true,level=0,marks=false,labels=true,spacing=100;
let timer,run,data,shown=[],pins=[],index=80;
let delta;
const date=t=>new Date(t).toISOString().slice(5,16).replace(/12-(\d+)T/,'$1 Dec · ');
const at=i=>Date.parse(run.start)+i*900000;
function value(i,frame=data){
  const offset=i*8;
  if(frame.getInt16(offset,true)===-32768)return null;
  const east=frame.getInt16(offset,true)/1000,north=frame.getInt16(offset+2,true)/1000;
  const speed=Math.hypot(east,north)*3600/1852;
  return {speed,angle:Math.atan2(east,north),eta:frame.getInt16(offset+4,true)/1000,depth:frame.getInt16(offset+6,true)/100};
}
let series=[],seriesKey='';
function decode(encoded){return new DataView(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer)}
function historyPlot(){
  $('history').hidden=!pins.length;
  if(!pins.length)return;
  const key=run.venue+run.start+pins.join(',');
  if(key!==seriesKey){
    series=run.data.map(encoded=>{
      const f=decode(encoded);
      return pins.map(i=>value(i,f)?.speed??null);
    });
    seriesKey=key;
  }
  const chart=$('chart'),w=chart.clientWidth,h=chart.clientHeight,d=window.devicePixelRatio||1;
  chart.width=w*d;chart.height=h*d;
  const ctx=chart.getContext('2d'),max=Math.max(1,Math.ceil(Math.max(...series.flat())));
  const x=i=>32+(w-42)*i/(series.length-1),y=v=>h-15-(h-29)*v/max;
  ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#bfcedb';ctx.font='11px system-ui';
  for(const v of [0,max/2,max]){
    ctx.fillText(String(v),6,y(v)+3);ctx.fillStyle='#254660';
    ctx.fillRect(32,y(v),w-42,1);ctx.fillStyle='#bfcedb';
  }
  pins.forEach((_,j)=>{
    ctx.beginPath();ctx.strokeStyle=j?'#ffca60':'#61eadb';ctx.lineWidth=2;
    series.forEach((r,i)=>{
      if(r[j]===null)return;
      if(i&&series[i-1][j]!==null)ctx.lineTo(x(i),y(r[j]));
      else ctx.moveTo(x(i),y(r[j]));
    });
    ctx.stroke();
  });
  ctx.fillStyle='white';ctx.fillRect(x(index),5,1,h-10);
  chart.onclick=e=>{stop();update(Math.round((e.offsetX-32)/(w-42)*(series.length-1)))};
}
function reading(i){
  const v=value(i);
  if(!v)return 'No wet cell at this time';
  const bearing=(Math.round(v.angle*180/Math.PI)+360)%360;
  return v.speed.toFixed(2)+' kn '+(v.speed<.05?'· weak':'→ '+String(bearing).padStart(3,'0')+'°T')+
    '<br><small>Surface '+v.eta.toFixed(2)+' m ODN · '+v.depth.toFixed(1)+' m mean water depth'+
    (!delta?'':delta.getUint8(i)===255?' · No pair':' · Δ '+(delta.getUint8(i)===254?'≥2.54':(delta.getUint8(i)/100).toFixed(2))+' kn')+'</small>';
}
function rehearsal(ctx,X,Y){
  const result=$('result'),[a,b]=pins;
  if(a==null){result.textContent='Select an arrow for boat A.';return}
  const v=value(a);
  if(!v){result.textContent='No wet model cell at A.';return}
  const [track,sog,tack]=['track','sog','tack'].map(id=>$(id).value===''?NaN:Number($(id).value));
  if(!(track>=0&&track<360&&sog>=0&&sog<=60&&tack>0&&tack<=60)){
    result.textContent='Use a track from 0 to 359° and speeds up to 60 kn.';return
  }
  const vector=(angle,speed)=>[Math.sin(angle)*speed,Math.cos(angle)*speed];
  const current=vector(v.angle,v.speed),ground=vector(track*D2R,sog);
  const water=ground.map((x,i)=>x-current[i]);
  if(sog<=.5*3600/1852||Math.hypot(...water)<=.5*3600/1852){
    result.textContent='Speed too low for a stable course.';return
  }
  const angle=Math.atan2(...water);
  result.textContent='Water ≈ '+((Math.round(angle/D2R)+360)%360)+'°T · '+Math.hypot(...water).toFixed(1)+' kn'+
    (!delta?' · unchecked':delta.getUint8(a)>40?' · unreliable cell':' · experimental');
  function ray(i,d,length,color,dashes){
    const [lon,lat]=run.points[i],x=X(lon),y=Y(lat),k=length/Math.hypot(...d);
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+k*d[0],y-k*d[1]);
    ctx.setLineDash(dashes);ctx.lineWidth=5;ctx.strokeStyle='#04131a';ctx.stroke();
    ctx.lineWidth=2.5;ctx.strokeStyle=color;ctx.stroke();
  }
  ctx.save();
  if(b!=null&&value(b)){
    const paths=[180,270].map(h=>vector(h*D2R,tack).map((x,i)=>x+current[i]));
    if(paths.every(([e,n])=>e+n<0)){
      paths.forEach((p,i)=>ray(b,p,-Math.max(pv.w,pv.h)*1.5,i?'#ff5266':'#49ff87',[11,7]));
    }else result.textContent+=' · No upwind pair';
  }
  ray(a,water,61,'white',[]);ray(a,ground,85,'#43edff',[7,6]);ctx.restore();
}
for(const id of ['track','sog','tack'])$(id).oninput=()=>refresh();
function drawHydroCurrents(ctx,X,Y,w,h){
  shown=[];
  const tick=Math.max(run.step,spacing);
  const stride=Math.ceil(10*111195/(pv.k0*pv.z*tick))*tick/run.step;
  const pitch=run.step*stride*pv.k0*pv.z/111195;
  ctx.save();ctx.lineJoin=ctx.lineCap='round';ctx.font='bold 10px system-ui';
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(let i=0;i<run.points.length;i++){
    const [lon,lat,a,b]=run.points[i];
    if(a%stride||b%stride)continue;
    const x=X(lon),y=Y(lat);
    if(x<6||y<7||x>w-6||y>h-14||(x<75&&(y>h-202||y<65)))continue;
    const v=value(i);
    if(!v)continue;
    const dx=Math.sin(v.angle),dy=-Math.cos(v.angle);
    const scale=Math.min(1,pitch/25),r=scale*(3.4+Math.min(2,v.speed)*3.8);
    const head=scale*(3.6+Math.min(1.8,v.speed));
    const tx=x+r*dx,ty=y+r*dy;
    ctx.beginPath();
    if(v.speed<.05){
      ctx.arc(x,y,1.3,0,2*Math.PI);ctx.fillStyle='white';ctx.fill();
      ctx.strokeStyle='#05192d';ctx.lineWidth=1;ctx.stroke();
    }else{
      ctx.moveTo(x-r*dx,y-r*dy);ctx.lineTo(tx,ty);
      for(const sign of [-1,1]){
        ctx.moveTo(tx,ty);ctx.lineTo(tx-head*(dx+sign*.65*dy),ty-head*(dy-sign*.65*dx));
      }
      ctx.lineWidth=Math.max(2.5,4*scale);ctx.strokeStyle='#061321';ctx.stroke();
      ctx.lineWidth=Math.max(1.35,2.3*scale);ctx.strokeStyle=delta&&delta.getUint8(i)>40?'#ffca60':'#ff594b';ctx.stroke();
    }
    shown.push({x,y,i,speed:v.speed});
  }
  const taken=[];
  if(labels)for(const p of shown){
    const {x,y,speed}=p;
    if(x<17||x>w-17||y>h-30||taken.some(q=>Math.abs(q.x-x)<39&&Math.abs(q.y-y)<37))continue;
    p.label=true;taken.push(p);
    ctx.fillStyle='#061728ed';ctx.fillRect(x-16,y+11,32,13);
    ctx.fillStyle='#fff';ctx.fillText(speed.toFixed(1)+'kn',x,y+17);
  }
  rehearsal(ctx,X,Y);
  pins.forEach((i,n)=>{
    const [lon,lat]=run.points[i],x=X(lon),y=Y(lat);
    ctx.fillStyle=n?'#ffca60':'#5eedd4';ctx.strokeStyle='#061421';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(x,y,10,0,2*Math.PI);ctx.fill();ctx.stroke();
    ctx.fillStyle='#071427';ctx.fillText('AB'[n],x,y);
  });
  const mpp=111195/(pv.k0*pv.z);
  const bar=[1,2,5,10,20,50,100,200,500,1000,2000,5000,10000].filter(m=>m/mpp<88).pop()||1;
  ctx.fillStyle='white';ctx.textAlign='left';ctx.fillRect(10,h-10,bar/mpp,2);
  ctx.fillText(bar>=1000?bar/1000+' km':bar+' m',10,h-19);ctx.restore();
  $('counts').textContent=shown.length?shown.length+' displayed · '+stride*run.step+' m spacing · '+run.step+' m model cells'+(stride*run.step>spacing?' · zoom in for selected spacing':''):'No connected wet model cells displayed here. Try zooming out.';
}
function refresh(){
  pv.doc={...current.doc,buoys:marks?current.doc.buoys:[],demo:null};
  drawVenuePreview();
  for(const [id,on] of Object.entries({brightlingsea:pv.id==='brightlingsea',solent:pv.id==='solent',
    marks,labels,bed,fine:spacing===50,coarse:spacing===100,smaller:run===current.small,larger:run===current.large})){
    $(id).classList.toggle('on',on);$(id).setAttribute('aria-pressed',String(on));
  }
  $('legend').innerHTML=bed?'Static bed at 0 m ODN '+['Unknown','Above datum','0–2 m','2–5 m','5–10 m','Over 10 m'].map((t,i)=>'<span><i style="background:'+colors[i]+'"></i>'+t+'</span>').join(''):'Survey shading off';
  $('read').innerHTML=pins.map((i,n)=>'<b>'+'AB'[n]+'</b> '+reading(i)).join('<br>')||'Tap an arrow to inspect it.';
  if(pins.length===2){
    const [a,b]=pins.map(i=>value(i));
    if(a&&b)$('read').innerHTML+='<hr>Speed difference '+Math.abs(a.speed-b.speed).toFixed(2)+' kn';
  }
  historyPlot();
}
function update(i){
  index=Math.min(run.data.length-1,Math.max(0,i));$('time').value=index;
  data=decode(run.data[index]);
  delta=run.check?decode(run.check.delta[index]):null;
  $('sensitivity').textContent=delta?run.check.base+' s vs '+run.check.refined+' s · 90th percentile vector difference '+
    run.check.stats.p90_kn.toFixed(2)+' kn across the run. Amber arrows differ by over 0.4 kn or lack a matching cell. Agreement does not establish accuracy.':
    'No paired run for these dates. All speeds remain unverified.';
  $('when').textContent=date(at(index))+' GMT';
  $('stamp').textContent=date(at(index))+' · Experimental';
  $('back').disabled=index===0;$('next').disabled=index===run.data.length-1;
  const readings=run.levels[index].map(x=>x.toFixed(2)+' m');
  $('forcing').textContent='Boundary levels above ODN · '+(pv.id==='brightlingsea'?'Clacton '+readings[0]:'Portsmouth '+readings[0]+' · Cowes '+readings[1]);
  refresh();
}
function stop(){clearInterval(timer);timer=null;$('play').textContent='Play'}
function replay(r){
  stop();pins=[];run=r;
  $('time').max=run.data.length-1;
  $('range').textContent=date(at(0))+' to '+date(at(run.data.length-1))+' GMT · 2026';
  update(index);
}
function frame(){
  const [,lat,lon,span]=areas[pv.id][+$('area').value];
  pv.c={lon,lat};pv.area=false;pv.z=1;pins=[];refresh();
  pv.z=zClamp(Math.min(pv.w,pv.h)*111195/(span*pv.k0));refresh();
}
function choose(id){
  current=records.find(r=>r.doc.id===id);pv.id=id;
  spacing=Math.max(spacing,current.large.step);
  $('fine').disabled=current.large.step>50;
  $('area').innerHTML=areas[id].map(([name],i)=>'<option value="'+i+'">'+name+'</option>').join('');
  $('area').value='0';$('cycles').hidden=!current.small;
  if(current.small){
    $('cycleTitle').textContent=(id==='solent'?'Portsmouth':'Clacton')+' range over each replay · dates change, clock time stays fixed';
    const range=r=>{
      const levels=r.levels.map(row=>row[0]);
      return (Math.max(...levels)-Math.min(...levels)).toFixed(2)+' m';
    };
    $('smaller').textContent='3–4 Dec · '+range(current.small);
    $('larger').textContent='11–12 Dec · '+range(current.large);
  }
  $('risk').textContent=id==='brightlingsea'?'The Colne Barrier water-level check failed. Local speed spikes remain unexplained. No reliable Flag Creek flow. Clacton levels drive an artificial southern boundary.':'Central and eastern Solent section only. Extra friction near artificial boundaries can change through-flow. Speed and timing have not been verified.';
  index=id==='solent'?Math.min(46,current.large.data.length-1):80;
  replay(current.large);frame();
}
$('brightlingsea').onclick=()=>choose('brightlingsea');
$('solent').disabled=!records.some(r=>r.doc.id==='solent');
$('solent').onclick=()=>choose('solent');
$('area').onchange=frame;
$('bed').onclick=()=>{bed=!bed;refresh()};
$('labels').onclick=()=>{labels=!labels;refresh()};
$('marks').onclick=()=>{marks=!marks;refresh()};
$('smaller').onclick=()=>replay(current.small);$('larger').onclick=()=>replay(current.large);
for(const [id,step] of [['fine',50],['coarse',100]])$(id).onclick=()=>{
  spacing=step;pvZoomAt(zClamp(Math.max(pv.z,19*111195/(step*pv.k0))),pv.w/2,pv.h/2);
};
$('time').oninput=e=>{stop();update(+e.target.value)};
$('back').onclick=()=>{stop();update(index-4)};
$('next').onclick=()=>{stop();update(index+4)};
$('play').onclick=()=>{
  if(timer){stop();return}
  if(index===run.data.length-1)update(0);
  $('play').textContent='Pause';
  timer=setInterval(()=>{update(index+1);if(index===run.data.length-1)stop()},450);
};
cv.addEventListener('click',e=>{
  const distance=p=>p.label&&Math.abs(e.offsetX-p.x)<=16&&Math.abs(e.offsetY-p.y-17)<=6?0:Math.hypot(e.offsetX-p.x,e.offsetY-p.y);
  const p=shown.reduce((a,b)=>!a||distance(b)<distance(a)?b:a,null);
  if(!p||distance(p)>12)return;
  if(pins.length===2)pins=[];
  pins.push(p.i);refresh();
});
cv.addEventListener('wheel',e=>{e.preventDefault();pvZoomAt(pv.z*(e.deltaY>0?.8:1.25),e.offsetX,e.offsetY)},{passive:false});
window.addEventListener('resize',refresh);
records.forEach(prepare);
choose(location.hash==='#solent'&&!$('solent').disabled?'solent':'brightlingsea');
