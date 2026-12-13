const records=JSON.parse($('payload').textContent);
const S={contrast:false}, W={dir:225}, D2R=Math.PI/180, deg=n=>Math.round(n)+'°';
const buzz=()=>{}, lay=k=>k==='places', detOf=()=>current.detail;
let pvInv, sbDefer, sbCov, current, pins=[], arrows=true, bed=true, buoys=false, level=0, course=false;
const cv=$('pvCanvas');
const target=location.pathname.endsWith('/SailHack-Target.html');
$('targetBar').hidden=!target;
if(target){
  $('guide').value='demoUp';
  $('spacing').value='100';
}
const sites=[
  [['Colne & harbour',51.805,1.008,3070],['Flag Creek',51.809,1.048,2100],['Lower Colne',51.795,1.011,2850],['Upper Colne',51.839,0.978,3650],['Harbour entrance',51.804,1.023,1560]],
  [['Cowes & Calshot',50.785,-1.294,7200],['Calshot Spit',50.8115,-1.3251,2650],['Central Solent',50.78,-1.27,4200]]
];
sites[0].push(['Colne offshore',51.766,1.027,7100]);
sites[0].push(['Estuary & creeks',51.796,1.018,5600],['Flag Creek bend',51.807,1.047,1050]);
sites[1].push(['Western Solent',50.742,-1.46,6400],['Eastern approaches',50.713,-1.059,8400]);
sites.push([['Kingston & Hampton Court',51.406,-.324,4380],['Walton-on-Thames',51.393,-.417,4900],
  ['Teddington',51.432,-.326,2500],['Richmond & Kew',51.464,-.301,6300],['Putney',51.469,-.217,3750],
  ['Westminster',51.499,-.123,3450],['Tower Bridge',51.505,-.076,3700],['Greenwich',51.489,0,4900],
  ['Dartford',51.47,.255,8500],['Gravesend',51.45,.38,7600],['Medway & estuary',51.467,.65,21000]]);
const riverMode=()=>pv.id==='river';
const colors=['#536577','#c89b54','#46c9ba','#238bac','#19587d','#102f57','#648bc5','#4365a1','#30467f'];
const rgb=colors.map(s=>parseInt(s.slice(1),16));
function prepare(record){
  record.detail=detDecode(record.detail);
  if(record.doc.id==='river')return;
  if(record.sea)record.sea.values=new DataView(Uint8Array.from(atob(record.sea.data),c=>c.charCodeAt(0)).buffer);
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
function mapGrid(lon,lat,knots){
  const [l,b,r,t]=current.doc.bbox;
  if(lon<l||lon>r||lat<b||lat>t)return null;
  const u=64*(lon-l)/(r-l),v=32*(lat-b)/(t-b);
  const i=Math.min(63,Math.floor(u)),j=Math.min(31,Math.floor(v)),a=u-i,c=v-j;
  const lo=knots[j],hi=knots[j+1];
  const interp=k=>(1-c)*((1-a)*lo[i][k]+a*lo[i+1][k])+c*((1-a)*hi[i][k]+a*hi[i+1][k]);
  return [interp(0),interp(1)];
}
function bedAt(lon,lat){
  const g=current.grid,xy=mapGrid(lon,lat,current.knots);
  if(!xy||!g.values)return null;
  const x=Math.floor((xy[0]-g.x)/g.step), y=Math.floor((g.y+g.h-xy[1])/g.step);
  if(x<0||x>=g.w/g.step||y<0||y>=g.h/g.step)return null;
  const val=g.values[y*g.w/g.step+x];
  return val<3||val===255||val===3?null:(val-183)/5;
}
// Static depths below LAT only. Never convert to ODN or shift with the UK clock.
function seaAt(lon,lat){
  const g=current.sea;
  if(!g?.values||!$('sea').checked)return null;
  const xy=mapGrid(lon,lat,g.knots);
  if(!xy)return null;
  const i=Math.floor((xy[0]-g.x0)/100),j=Math.floor((xy[1]-g.y0)/100);
  if(i<0||i>=g.nx||j<0||j>=g.ny)return null;
  const z=g.values.getInt16(2*(j*g.nx+i),true);
  return z===-32768||z>=0?null:-z/10;
}
function displayBand(lon,lat){
  const z=bedAt(lon,lat);
  if(z!==null)return band(z);
  const d=seaAt(lon,lat);
  return d===null?0:d<=5?6:d<=10?7:8;
}
const band=z=>z==null?0:z>=level?1:level-z<=2?2:level-z<=5?3:level-z<=10?4:5;
const surface=document.createElement('canvas');
let cached='';
function drawHydroBed(ctx,w,h){
  if(riverMode()){
    ctx.fillStyle='#536577';ctx.fillRect(0,0,w,h);
    const [l,b,r,t]=current.doc.bbox,k=pv.k0*pv.z;
    ctx.fillStyle='#217798';
    ctx.fillRect(w/2+(l-pv.lon)*pv.cl*k,h/2+(pv.lat-t)*k,(r-l)*pv.cl*k,(t-b)*k);
    return;
  }
  if(!bed||!current.grid.values)return;
  const key=[pv.id,pv.lon,pv.lat,pv.k0,pv.z,w,h,level,$('sea').checked].join('/');
  if(cached!==key){
    const scale=Math.max(1,Math.min(4,current.grid.step*pv.k0*pv.z/111195));
    surface.width=Math.ceil(w/scale);surface.height=Math.ceil(h/scale);
    const g=surface.getContext('2d'),img=g.createImageData(surface.width,surface.height);
    for(let y=0;y<surface.height;y++)for(let x=0;x<surface.width;x++){
      const p=pvInv((x+.5)*w/surface.width,(y+.5)*h/surface.height);
      const col=rgb[displayBand(p.lon,p.lat)],i=4*(y*surface.width+x);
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
  let best=Infinity,idx;
  current.sample.pts.forEach(([y,x],i)=>{
    const d=111195*Math.hypot(y-lat,(x-lon)*Math.cos(lat*D2R));
    if(d<best&&eligible(y,x,i)){best=d;idx=i}
  });
  if(!Number.isFinite(best))return 'No eligible current samples';
  const rate=best<100?flow(current.sample.u[idx],current.sample.v[idx])+' · ':'';
  return rate+'Nearest model point ≈ '+(best>=1000?(best/1000).toFixed(1)+' km':Math.round(best)+' m')+' away';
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
  return $('guide').value.startsWith('demo')&&!$('grid').value&&arrows;
}
// Synthetic display fixture only. Nearest sketch segment controls glyph angle.
// Never feed this field to the forecast, prediction scoring or routing.
function demoLines(id){
  return id==='solent'
    ? [[[-1.6,50.69],[-1.5,50.74],[-1.36,50.78],[-1.26,50.78],[-1.13,50.76],[-1,50.75]],
       [[-1.31,50.78],[-1.33,50.81],[-1.38,50.86]]]
    : [[[1.065,51.69],[1.027,51.764],...guides[0]],guides[1],guides[2],westArm];
}
function demoField(id,spacing,sign,wet,box,cl){
  const [left,bottom,right,top]=box,sy=111195,sx=sy*cl;
  const lines=demoLines(id),segments=[];
  for(const line of lines)for(let i=1;i<line.length;i++){
    const [a,b]=line[i-1],[c,d]=line[i];
    const u=(c-a)*sx,v=(b-d)*sy,len=Math.hypot(u,v);
    segments.push({a,b,len,dx:u/len,dy:v/len});
  }
  const result=[];
  function add(lon,lat){
    if(lon<left||lon>right||lat<bottom||lat>top||!wet(lon,lat))return;
    let best=Infinity,axis;
    for(const s of segments){
      const x=(lon-s.a)*sx,y=(s.b-lat)*sy;
      const t=Math.max(0,Math.min(s.len,x*s.dx+y*s.dy));
      const d=(x-t*s.dx)**2+(y-t*s.dy)**2;
      if(d<best){best=d;axis=s}
    }
    // Deliberately fixed example bands, no time, tide or surveyed speed input.
    const speed=best<75**2?1.5:best<270**2?1:.5;
    result.push({lon,lat,dx:axis.dx*sign,dy:axis.dy*sign,speed});
  }
  // Anchor the grid to geographic coordinates so panning keeps positions stable.
  for(let y=Math.ceil(bottom*sy/spacing);y<=top*sy/spacing;y++)
    for(let x=Math.ceil(left*sx/spacing);x<=right*sx/spacing;x++)
      add(x*spacing/sx,y*spacing/sy);
  // A narrow bend can pass entirely between grid centres.
  for(const line of lines)for(const p of guidePoints(line,spacing))add(p.lon,p.lat);
  return result;
}
let shown=[];
function drawDemo(ctx,X,Y,w,h){
  const spacing=Number($('spacing').value),sign=$('guide').value==='demoUp'?1:-1;
  shown=[];
  if(!current.grid.values){$('status').textContent='Waiting for survey';return}
  const wet=(lon,lat)=>{
    const z=bedAt(lon,lat);
    return (z===null?seaAt(lon,lat)!==null:z<level)&&!landAt(current.doc,lon,lat);
  };
  const mpp=111195/(pv.k0*pv.z);
  const step=spacing*Math.max(1,Math.ceil((target?8:34)*mpp/spacing));
  const pitch=step/mpp,scale=target?Math.min(1,pitch/25):1;
  const nw=pvInv(0,0),se=pvInv(w,h);
  const field=demoField(pv.id,step,sign,wet,[nw.lon,se.lat,se.lon,nw.lat],pv.cl);
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  ctx.font='bold 10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  for(const p of field){
    const x=X(p.lon),y=Y(p.lat),{dx,dy,speed}=p;
    if(x<16||x>w-16||y<14||y>h-27||(x<78&&(y>h-206||y<66)))continue;
    const r=(2+speed*5)*scale,head=(3+speed*1.5)*scale;
    const gap=target?Math.min(32,pitch*.86):32;
    if(shown.some(q=>Math.abs(x-q.x)<gap&&Math.abs(y-q.y)<gap))continue;
    const tipX=x+r*dx,tipY=y+r*dy;
    const inside=(a,b)=>{const v=pvInv(a,b);return wet(v.lon,v.lat)};
    const wings=[-1,1].map(k=>[tipX-head*(dx+k*.61*dy),tipY-head*(dy-k*.61*dx)]);
    if(![-1,-.75,-.5,-.25,.25,.5,.75,1].every(t=>inside(x+t*r*dx,y+t*r*dy))||
      !wings.every(([a,b])=>inside(a,b)))continue;
    ctx.beginPath();ctx.moveTo(x-r*dx,y-r*dy);ctx.lineTo(tipX,tipY);
    ctx.moveTo(...wings[0]);ctx.lineTo(tipX,tipY);ctx.lineTo(...wings[1]);
    ctx.lineWidth=Math.max(2.3,4*scale);ctx.strokeStyle='#071727';ctx.stroke();
    ctx.lineWidth=Math.max(1.25,2.3*scale);ctx.strokeStyle='#ff564c';ctx.stroke();
    shown.push({...p,x,y,r});
  }
  const labels=[];
  for(const p of shown){
    const {x,y,speed}=p;
    if(target&&labels.some(q=>Math.abs(x-q.x)<43&&Math.abs(y-q.y)<44))continue;
    p.label=true;
    labels.push({x,y});
    ctx.fillStyle='#061728e6';ctx.fillRect(x-15,y+10,30,12);
    ctx.fillStyle='#fff';ctx.fillText(speed.toFixed(1)+'kn',x,y+16);
  }
  ctx.restore();
  if(target)$('density').textContent=shown.length+' examples · '+step+' m display'+(step>spacing?' · zoom for '+spacing+' m':'');
  $('status').textContent='Demo · '+shown.length+' arrows · '+step+' m display grid'+(step>spacing?' · zoom for '+spacing+' m':'');
}
function nearbyDemo({lon,lat}){
  const k=pv.k0*pv.z;
  const distance=p=>{
    const x=(p.lon-lon)*pv.cl*k,y=(lat-p.lat)*k;
    return p.label&&Math.abs(x)<=15&&Math.abs(y+16)<=6?0:Math.hypot(x,y);
  };
  const p=shown.reduce((a,b)=>!a||distance(b)<distance(a)?b:a,null);
  if(!p||distance(p)>16)return null;
  const bearing=(Math.round(Math.atan2(p.dx,-p.dy)*180/Math.PI)+360)%360;
  return {point:p,bearing};
}
function demoReading(pin){
  if(!pin.demo)return 'No demo arrow selected here';
  const {point,bearing}=pin.demo;
  return 'DEMO · '+point.speed.toFixed(1)+'kn → '+String(bearing).padStart(3,'0')+'°T';
}
function compareDemo(a,b){
  const change=b.point.speed-a.point.speed;
  const turn=Math.abs((b.bearing-a.bearing+540)%360-180);
  return 'Demo · '+(change===0?'Equal speeds':(change>0?'B':'A')+' faster by '+Math.abs(change).toFixed(1)+'kn')+' · '+turn+'° apart';
}
function drawHydroCurrents(ctx,X,Y,w,h){
  if(pv.id==='river')return;
  if($('grid').value){
    const {coords,n,frames}=current.checks[$('grid').value];
    const nearest=Math.round(level*5);
    if(level< -2||level>2){
      $('gridInfo').textContent='Channel check only covers −2 to +2 m ODN. Grid hidden at this level.';
      $('status').textContent='Arrows paused for channel check';return;
    }
    const flags=frames[nearest+10];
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
    $('gridInfo').textContent='Grid at '+(nearest/5).toFixed(1)+' m ODN · '+$('gridInfo').textContent;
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
    if(gap<36||x<24||x>w-24||y>h-40||
       labels.some(([a,b])=>Math.abs(a-x)<48&&Math.abs(b-y)<35))return;
    labels.push([x,y]);
    const t=m*.01943844<.05?'weak':(m*.01943844).toFixed(1)+'kn';
    ctx.fillStyle='rgba(3,14,32,.9)';ctx.fillRect(x-ctx.measureText(t).width/2-5,y+18,ctx.measureText(t).width+10,18);
    ctx.fillStyle='#f4dfff';ctx.fillText(t,x,y+27);
  });
  ctx.restore();
  $('status').textContent=taken.length?'Copernicus · '+taken.length+' sample point'+(taken.length===1?'':'s'):'No eligible current points in view. Blank water means unknown flow.';
  if(current.runs?.length)$('guideBadge').textContent=taken.length?'Surface model · '+taken.length+' points · no creek-scale resolution':'No model points here at this time';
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
  document.body.classList.toggle('river',riverMode());
  $('river').classList.toggle('on',riverMode());
  if(riverMode()){
    for(const id of ['brightlingsea','solent','guideBadge','demoScale','seaControl','seaInfo']){
      if(['brightlingsea','solent'].includes(id)){$(id).classList.remove('on');$(id).setAttribute('aria-pressed',false)}
      else $(id).hidden=true;
    }
    $('sourceLine').textContent='Thames · shoreline only · Walton to the estuary · no depth or current predictions';
    $('advice').textContent='OpenStreetMap riverbanks and islands. Teddington marks the tidal limit. Drag or zoom to follow the river.';
    pv.doc={...current.doc,demo:null,buoys:buoys?current.doc.buoys:[]};
    $('buoys').disabled=false;$('buoys').classList.toggle('on',buoys);redraw();return;
  }
  $('seaControl').hidden=!current.sea;
  $('seaInfo').hidden=!current.sea||!$('sea').checked||!bed;
  const guide=$('guide').value&&!$('grid').value&&arrows;
  if(target){
    document.body.classList.toggle('design',demoLayer());
    $('density').hidden=!demoLayer();
    $('overview').textContent=pv.id==='solent'?'Central Solent':'Estuary';
    $('channel').textContent=pv.id==='solent'?'Calshot':'Flag Creek';
    $('native').classList.toggle('on',!$('guide').value);
    $('reverse').disabled=!demoLayer();
    for(const [id,value] of [['fifty','50'],['hundred','100']])
      $(id).classList.toggle('on',demoLayer()&&$('spacing').value===value);
  }
  $('spacing').hidden=!$('guide').value;
  $('guideBadge').hidden=!guide&&(!current.runs.length||!arrows||!!$('grid').value);
  $('guideBadge').classList.toggle('demo',demoLayer());
  $('guideKey').hidden=!guide;
  $('guideBadge').textContent=($('guide').value==='up'?'Upstream':'Downstream')+' · '+$('spacing').value+' m · guide only, no tide data';
  $('guideKey').textContent=demoLayer()?'Red arrows · fictional speeds · tap for knots and bearing':'White arrows · depth unknown';
  $('demoScale').hidden=!demoLayer();
  if(demoLayer())$('guideBadge').textContent='DEMO · fictional speeds · no tide prediction';
  if(target&&demoLayer())$('guideBadge').textContent='DESIGN ONLY · fictional arrows · independent of clock';
  $('arrows').disabled=!!$('grid').value;
  $('level').textContent=level.toFixed(2)+' m ODN';
  for(const [id,on] of Object.entries({bed,arrows:arrows&&!$('grid').value,buoys,pvZoom:course,brightlingsea:pv.id==='brightlingsea',solent:pv.id==='solent'})){
    $(id).classList.toggle('on',on);$(id).setAttribute('aria-pressed',on);
  }
  pv.doc={...current.doc,demo:course?current.doc.demo:null,buoys:buoys?current.doc.buoys:[]};
  $('buoys').disabled=!current.doc.buoys.length;
  const g=current.grid;
  redraw();
  $('read').innerHTML=pins.map(({lon,lat},i)=>{
    const z=bedAt(lon,lat);
    const depth=z===null?seaAt(lon,lat):null;
    const txt=landAt(current.doc,lon,lat)?'Mapped land':depth!==null?'EMODnet · '+depth.toFixed(1)+' m below LAT · static':z===null?'No complete survey block':
      'Bed '+z.toFixed(1)+' m ODN · '+(level<=z?'at or above level':(level-z).toFixed(1)+' m below level');
    return '<b>'+('AB'[i])+'</b> '+txt+'<br><small>'+(demoLayer()?demoReading(pins[i]):sampleDistance(lat,lon))+'</small>';
  }).join('<br>')||(demoLayer()?'Tap two red arrows to compare.':'Tap the map to start.');
  if(demoLayer()&&pins.length===2&&pins.every(p=>p.demo))
    $('read').innerHTML+='<hr>'+compareDemo(pins[0].demo,pins[1].demo);
  $('legend').innerHTML=bed?['Unknown','At or above level','0–2 m below','2–5 m','5–10 m','Over 10 m'].map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+l+'</span>').join(''):'Survey shading off';
  $('advice').textContent=g.failed?'Survey unavailable':!g.values?'Reading local survey…':
    course?'Original sample start and Mark 1. Wind is illustrative.':
    pv.id==='brightlingsea'&&$('area').value==='1'?'Flag Creek area · Eastern tile has 2017 LiDAR only. Submerged channel shape and current direction remain unverified.':
    'Survey averages on '+g.step+' m squares. Grey means incomplete or missing data. Reference wind is illustrative.';
  $('sample').textContent='Snapshot · '+current.sample.t.replace('T',' ').replace('Z',' UTC')+'. Source spacing ≈ 2 km. Purple arrows show flow direction. Tap the map to check sample distance. A nearby point can be across a bank.';
  if(current.runs.length){
    const runs=current.runs,last=runs[0],available=current.sample.pts.length>0;
    const dates=ukDay.format(runs.at(-1).start)+' to '+ukDay.format(last.start+(last.hours-1)*HR);
    $('sample').textContent='Copernicus surface currents · hourly east/north components interpolated in time only. '+dates+'. Blank means no usable sample. Nearby vectors may repeat. Channel bends and creeks are unresolved.';
    $('sourceLine').textContent=guide||!arrows?'':ukDay.format(selectedTime)+' · '+ukTime.format(selectedTime)+' · '+(available?'Copernicus surface model · native points ~1.5–2 km · run '+ukDay.format(current.sample.start):'No current data · archive '+dates);
  }else $('sourceLine').textContent=guide?'':$('sample').textContent;
  if(guide)$('sample').textContent='Hand-traced bends with manual direction. White arrows mark unknown depth. Gold uses the test level to hide exposed banks. Neither indicates a navigable route, speed or tide phase.';
  if(demoLayer())$('sample').textContent='Display test only. Longer arrows show larger fictional speeds (0.5, 1.0 and 1.5 kn). Hand-drawn orientations. Offshore depths are static. Zoom in to reduce overlap.';
  if(!arrows&&!$('grid').value)$('status').textContent='Arrows off';
  $('pvZoom').hidden=false;
}
function frame(){
  const whole=$('area').value==='whole';
  const [,lat,lon,span]=whole?[]:$('grid').value&&pv.id==='brightlingsea'?['Grid',51.8154,1.053,3640]:sites[records.indexOf(current)][+$('area').value];
  if(whole&&!course){pv.area=false;pv.c=null;pv.z=1;pins=[];refresh();return}
  pv.area=course;pv.c=course?null:{lat,lon};pv.z=1;pins=[];
  refresh();
  if(!course){pv.z=zClamp(Math.min(pv.w,pv.h)*111195/(span*pv.k0));refresh()}
}
// UK calendar days have 23, 24 or 25 hours. Keep every event in UTC.
const ukDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'});
const ukTime=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
function dayBounds(day){
  const d=Date.parse(day+'T00:00Z');
  const midnight=t=>ukDay.format(t-3600000)===ukDay.format(t)?t-3600000:t;
  return [midnight(d),midnight(d+86400000)];
}
function tableAt(events,ms){
  const i=events.findIndex(([t])=>t>=ms);
  if(i<0)return null;
  const [b,v]=events[i];
  if(b===ms)return {height:v,label:(events[i][2]?events[i][2]==='HW':v>3)?'High water':'Low water'};
  if(!i)return null;
  const [a,u]=events[i-1];
  return {height:u+(v-u)*(1-Math.cos(Math.PI*(ms-a)/(b-a)))/2,label:v>u?'Rising estimate':'Falling estimate'};
}
const HR=3600000;
function forecastAt(runs,ms){
  const r=runs.find(d=>ms>=d.start&&ms<=d.start+(d.hours-1)*HR);
  if(!r)return null;
  const h=(ms-r.start)/HR,i=Math.floor(h),f=h-i,n=r.pts.length;
  const q=r.q.slice(),u=[],v=[];
  for(let k=0;k<n;k++){
    const a=i*n+k,b=f?a+n:a;
    if((!r.u[a]&&!r.v[a])||(!r.u[b]&&!r.v[b]))q[k]=0;
    u.push(r.u[a]*(1-f)+r.u[b]*f);v.push(r.v[a]*(1-f)+r.v[b]*f);
  }
  return {pts:r.pts,u,v,q,t:new Date(ms).toISOString(),start:r.start};
}
function tideCycles(events){
  const cycles=[];
  for(let i=1;i<events.length;i++){
    const [a,z]=events[i-1],[b,w]=events[i];
    if(b-a<3*HR||b-a>9*HR||w===z)continue;
    cycles.push({a,b,rising:w>z,range:Math.abs(w-z)});
  }
  return cycles;
}
function compareRange(cycles,ms,runs,high){
  const ref=cycles.find(c=>c.a<=ms&&ms<c.b);
  if(!ref)return null;
  const f=(ms-ref.a)/(ref.b-ref.a);
  const options=cycles.filter(c=>c.rising===ref.rising).map(c=>({
    time:Math.round((c.a+f*(c.b-c.a))/60000)*60000,range:c.range
  })).filter(c=>runs.some(r=>r.start<=c.time&&c.time<=r.start+(r.hours-1)*HR));
  return options.sort((a,b)=>(high?-1:1)*(a.range-b.range)||Math.abs(ms-a.time)-Math.abs(ms-b.time))[0];
}
function modelEvents(runs){
  const out=[];
  for(const r of runs)for(const e of r.events)
    if(!out.some(a=>a[2]===e[2]&&Math.abs(a[0]-e[0])<4*HR))out.push(e);
  return out.sort((a,b)=>a[0]-b[0]);
}
let selectedTime=Date.now(),followNow=true;
function jump(time,now=false){
  if(!Number.isFinite(time)||!ukDay.format(time).startsWith('2026-'))return;
  followNow=now;useClock(time);
}
function updateClock(){
  const events=current.events;
  if(!events.length)return;
  const day=$('clockDay').value;
  if(!/^2026-/.test(day)){ $('clockDay').value=ukDay.format(events[0][0]);return updateClock() }
  const [start,end]=dayBounds(day);
  $('clockMinute').max=(end-start)/60000-1;
  const ms=start+Number($('clockMinute').value)*60000;
  selectedTime=ms;
  const runs=current.runs;
  if(runs.length)current.sample=forecastAt(runs,ms)||{pts:[],q:[],u:[],v:[],t:new Date(ms).toISOString()};
  const est=tableAt(events,ms);
  const local=current.tides.length>0;
  $('tideNow').textContent=ukTime.format(ms)+' · '+(est?(local?est.height.toFixed(2)+' m · ':'')+est.label:'Outside tide record');
  $('now').classList.toggle('on',followNow);
  $('turns').replaceChildren();
  for(const [t,h,kind] of events)if(t>=start&&t<end){
    const btn=document.createElement('button');
    btn.textContent=kind+' '+ukTime.format(t).split(' ')[0]+(local?' · '+h.toFixed(1)+'m':'');
    btn.title=ukTime.format(t);btn.classList.toggle('on',ms===t);
    btn.onclick=()=>jump(t);
    $('turns').append(btn);
  }
  const highs=events.filter(e=>e[2]==='HW');
  const cycle=current.cycles.find(c=>c.a<=ms&&ms<c.b);
  $('phase').textContent=cycle?'Range '+cycle.range.toFixed(1)+' m · '+(Math.abs(ms-(cycle.rising?cycle.b:cycle.a))/HR).toFixed(1)+' h '+(cycle.rising?'before':'after')+' HW':'';
  const jumps={prevHour:ms-HR,nextHour:ms+HR,prevTide:highs.filter(e=>e[0]<ms).at(-1)?.[0],nextTide:highs.find(e=>e[0]>ms)?.[0]};
  $('cycle').hidden=!runs.length;
  for(const id of ['spring','neap']){
    const target=compareRange(current.cycles,ms,runs,id==='spring');
    jumps[id]=target?.time;
    $(id).textContent=(id==='spring'?'Spring':'Neap')+(target?' · '+target.range.toFixed(1)+'m':'');
  }
  for(const [id,time] of Object.entries(jumps)){
    $(id).disabled=!Number.isFinite(time)||!ukDay.format(time).startsWith('2026-');
    $(id).onclick=()=>jump(time);
  }
  $('tideNote').textContent=local?'2026 harbour predictions · cosine estimate between printed highs and lows. No weather correction.':'Portsmouth model turns. Relative ranges only. Local timing varies across the Solent.';
  $('tideMode').disabled=!est;
  if(!est)$('tideMode').checked=false;
  if(est&&local&&$('tideMode').checked){
    level=est.height-2.44;
    $('stage').value=level;
    if(demoLayer())pins=[];
  }
  refresh();
}
function useClock(ms){
  const day=ukDay.format(ms);
  $('clockDay').value=day;
  $('clockMinute').max=1499;
  $('clockMinute').value=Math.floor((ms-dayBounds(day)[0])/60000);
  updateClock();
}
function setupLevel(){
  const bsea=pv.id==='brightlingsea';
  const events=current.events=current.tides.length?current.tides.map(([t,h])=>[t,h,h>3?'HW':'LW']):modelEvents(current.runs);
  current.cycles=tideCycles(events);
  $('station').textContent=(bsea?'Brightlingsea':'Portsmouth')+' · UK time';
  $('linkLevel').hidden=!current.tides.length;
  $('clockPanel').hidden=!events.length;
  const min=bsea?-2.6:-2,max=bsea?3.2:2;
  Object.assign($('stage'),{min,max,step:bsea ? .01 : .2,value:0});
  for(const [id,v] of [['low',min],['zero',0],['high',max]]){
    $(id).textContent=(v>0?'+':'')+v+' m';
    $(id).onclick=()=>setLevel(v);
  }
  level=0;
  $('tideMode').checked=false;
  if(events.length){
    const now=Date.now(),inYear=ukDay.format(now).startsWith('2026-');
    $('now').disabled=!inYear;
    useClock(inYear?(followNow?now:selectedTime):events[0][0]);
  }
}
$('clockDay').onchange=$('clockMinute').oninput=()=>{followNow=false;updateClock()};
$('tideMode').onchange=updateClock;
$('now').onclick=()=>jump(Date.now(),true);
setInterval(()=>{if(followNow&&current.events?.length)jump(Date.now(),true)},60000);
function choose(i){
  current=records[i];pv.id=current.doc.id;course=false;buoys=false;
  $('area').innerHTML=sites[i].map(([n],j)=>'<option value="'+j+'">'+n+'</option>').join('');
  $('area').insertAdjacentHTML('beforeend','<option value="whole">Whole venue</option>');
  $('area').value='0';
  if(riverMode()){$('grid').value='';pins=[];frame();return}
  if(target&&demoLayer())$('area').value=i?'2':'6';
  if(!$('guide').value&&current.runs.length)$('area').value=i?'2':'5';
  for(const option of $('guide').options)option.hidden=!!i&&['up','down'].includes(option.value);
  if(i&&['up','down'].includes($('guide').value))$('guide').value='';
  $('guide').querySelector('[value="demoUp"]').textContent=i?'Red demo · eastward':'Red demo · upstream';
  $('guide').querySelector('[value="demoDown"]').textContent=i?'Red demo · westward':'Red demo · downstream';
  if($('grid').value)$('area').value='1';
  pins=[];setupLevel();
  frame();
}
$('brightlingsea').onclick=()=>choose(0);$('solent').onclick=()=>choose(1);
$('river').hidden=records.length<3;$('river').onclick=()=>choose(2);
$('area').onchange=()=>{course=false;$('grid').value='';frame()};
if(target){
  $('overview').onclick=()=>{$('area').value=pv.id==='solent'?'2':'6';$('area').onchange()};
  $('channel').onclick=()=>{$('area').value=pv.id==='solent'?'1':'7';$('area').onchange()};
  $('native').onclick=()=>{$('guide').value='';$('guide').onchange()};
  $('reverse').onclick=()=>{$('guide').value=$('guide').value==='demoUp'?'demoDown':'demoUp';$('guide').onchange()};
  for(const [id,value] of [['fifty','50'],['hundred','100']])$(id).onclick=()=>{
    if(!demoLayer())$('guide').value='demoUp';
    $('spacing').value=value;$('spacing').onchange();
    const z=zClamp(45*111195/(pv.k0*Number(value)));
    pvZoomAt(z,pv.w/2,pv.h/2);
  };
}
$('grid').onchange=()=>{course=false;$('area').value=$('grid').value?'1':'0';frame()};
$('pvZoom').onclick=()=>{course=!course;$('grid').value='';frame()};
$('arrows').onclick=()=>{arrows=!arrows;refresh()};
for(const id of ['guide','spacing'])$(id).onchange=()=>{pins=[];arrows=true;$('grid').value='';refresh()};
$('bed').onclick=()=>{bed=!bed;refresh()};
$('sea').onchange=()=>{pins=[];refresh()};
$('buoys').onclick=()=>{buoys=!buoys;refresh()};
function setLevel(v){$('tideMode').checked=false;if(pins.some(p=>p.demo))pins=[];$('stage').value=level=v;refresh()}
$('stage').oninput=e=>setLevel(Number(e.target.value));
cv.addEventListener('click',e=>{
  if(riverMode())return;
  if(pins.length===2)pins=[];
  const pin=pvInv(e.offsetX,e.offsetY);
  const demo=demoLayer()?nearbyDemo(pin):null;
  if(!demo&&!$('guide').value&&arrows&&!$('grid').value){
    let limit=14,nearest=null;
    current.sample.pts.forEach(([lat,lon],i)=>{
      const d=Math.hypot((pin.lon-lon)*pv.cl,lat-pin.lat)*pv.k0*pv.z;
      if(d<limit&&eligible(lat,lon,i)){limit=d;nearest={lon,lat}}
    });
    if(nearest)Object.assign(pin,nearest);
  }
  pins.push(demo?{lon:demo.point.lon,lat:demo.point.lat,demo}:pin);
  refresh();
});
cv.addEventListener('wheel',e=>{e.preventDefault();pvZoomAt(pv.z*(e.deltaY>0?.8:1.25),e.offsetX,e.offsetY)},{passive:false});
window.addEventListener('resize',refresh);
if(location.hash==='#demo'||location.pathname.endsWith('/SailHack-Arrow-Demo.html'))$('guide').value='demoUp';
records.forEach(prepare);choose(records[2]&&location.pathname.endsWith('/SailHack-Thames.html')?2:0);
