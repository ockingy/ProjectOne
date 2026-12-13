const {list,outline}=JSON.parse($('payload').textContent);
const S={contrast:false},buzz=()=>{},D2R=Math.PI/180,cv=$('pvCanvas');
let pvInv,sbDefer,sbCov,detail,active,dots=[],down;
const enabled=id=>$(id).getAttribute('aria-pressed')==='true';
const lay=()=>enabled('detail'),detOf=()=>detail;
const uk={doc:{id:'uk',bbox:[-11,49,2.2,61.1],land:[],buoys:[]},name:'UK & Ireland'};
const centre=([a,b,c,d])=>[(a+c)/2,(b+d)/2];
const venues=list.filter(v=>v.doc.id!=='river');
const river=list.find(v=>v.doc.id==='river');
$('count').textContent=venues.length+' venue maps · Offline';
$('river').hidden=!river;
function paint(ctx,X,Y,w,h){
  const [a,b,c,d]=active.doc.bbox;
  ctx.fillStyle='#495c6a';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#103751';dots=[];
  if(active!==uk){
    ctx.fillRect(X(a),Y(d),X(c)-X(a),Y(b)-Y(d));
    return;
  }
  ctx.fillRect(0,0,w,h);ctx.fillStyle='#233e35';ctx.strokeStyle='#86ad98';ctx.beginPath();
  for(const ring of outline.rings){
    let x=0,y=0;
    for(let i=0;i<ring.length;i+=2){
      x+=ring[i];y+=ring[i+1];
      const p=X(x/outline.q),q=Y(y/outline.q);
      if(i)ctx.lineTo(p,q);else ctx.moveTo(p,q);
    }
    ctx.closePath();
  }
  ctx.fill('evenodd');ctx.stroke();
  for(const v of venues){
    const [lon,lat]=centre(v.doc.bbox),x=X(lon),y=Y(lat);
    dots.push({v,x,y});
    ctx.fillStyle='#47cafa';ctx.strokeStyle='#061421';
    ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
}
function refresh(){
  pv.doc={...active.doc,demo:null,buoys:enabled('marks')?active.doc.buoys:[]};
  drawVenuePreview();
  const ctx=cv.getContext('2d'),mpp=111195/(pv.k0*pv.z);
  const m=[1,2,5,10,20,50,100,200,500,1000,2000,5000,10000,20000,50000,100000,200000,500000].filter(n=>n/mpp<95).pop()||1;
  ctx.fillStyle='white';ctx.font='bold 12px system-ui';ctx.textAlign='left';
  ctx.fillRect(10,pv.h-9,m/mpp,2);ctx.fillText(m>=1000?m/1000+' km':m+' m',10,pv.h-14);
}
function show(v){
  active=v;detail=v.detail?detDecode(v.detail):null;
  Object.assign(pv,{id:v.doc.id,c:null,z:1,area:false});
  $('pick').value=pv.id;
  $('uk').setAttribute('aria-pressed',v===uk);$('river').setAttribute('aria-pressed',v===river);
  $('detail').disabled=$('marks').disabled=v===uk;
  $('note').textContent=v===uk?'Tap a dot to open a venue. Zoom in to separate nearby venues.':
    v.name+' · '+v.area+' · '+v.region;
  refresh();
  if(v===river){pv.c={lon:-.324,lat:51.406};pv.z=zClamp(Math.min(pv.w,pv.h)*111195/(4380*pv.k0));refresh()}
  else if(detail){
    const query=$('find').value.trim().toLowerCase();
    const places=[...detail.places,...detail.pois];
    const focus=(query.length>=3&&places.find(p=>p.n.toLowerCase().startsWith(query)))||
      places.find(p=>p.n===v.name)||places.find(p=>p.n===v.area.split(',')[0]);
    const [lon,lat]=centre(v.doc.bbox);
    pv.c=focus?{lat:focus.lat,lon:focus.lon}:{lat,lon};
    pv.z=zClamp(Math.max(1,Math.min(pv.w,pv.h)*111195/((focus?11000:18000)*pv.k0)));refresh();
  }
}
function filter(){
  const term=$('find').value.toLowerCase().trim();
  const matches=list.filter(v=>[v.name,v.area,v.region,v.covers].join(' ').toLowerCase().includes(term)||
    v.detail.places.some(([n])=>n.toLowerCase().includes(term))||
    v.detail.pois?.some(([,n])=>n.toLowerCase().includes(term)));
  $('pick').replaceChildren();
  for(const v of matches)$('pick').append(new Option(v.name+' · '+v.region,v.doc.id));
  if(!matches.length){$('pick').append(new Option('No matches',''));return}
  if(term)show(matches.find(v=>v.name.toLowerCase().startsWith(term))||matches[0]);
  else $('pick').value=active?.doc.id||'';
}
$('find').oninput=filter;
$('pick').onchange=()=>{const v=list.find(v=>v.doc.id===$('pick').value);if(v)show(v)};
function openMap(v){$('find').value='';filter();show(v)}
$('uk').onclick=()=>openMap(uk);$('river').onclick=()=>openMap(river);
for(const id of ['detail','marks'])$(id).onclick=()=>{$(id).setAttribute('aria-pressed',!enabled(id));refresh()};
cv.addEventListener('pointerdown',e=>down=[e.offsetX,e.offsetY]);
cv.addEventListener('click',e=>{
  if(active!==uk||!down||Math.hypot(e.offsetX-down[0],e.offsetY-down[1])>6)return;
  const dist=p=>Math.hypot(e.offsetX-p.x,e.offsetY-p.y);
  const hit=dots.filter(p=>dist(p)<14).sort((a,b)=>dist(a)-dist(b))[0];
  if(hit)openMap(hit.v);
});
cv.addEventListener('wheel',e=>{e.preventDefault();pvZoomAt(pv.z*(e.deltaY>0?.8:1.25),e.offsetX,e.offsetY)},{passive:false});
window.addEventListener('resize',refresh);
openMap(list.find(v=>v.doc.id===(location.hash.slice(1)||'brightlingsea'))||uk);
