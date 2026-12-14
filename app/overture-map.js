/* Overture display-only basemap. PMTiles v3 / MVT geometry reader.
 * No data from this module enters sailing, tide or wet/dry calculations.
 * The pinned exploration archive is opt-in until production hosting and field checks are approved.
 * Specs: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
 * https://github.com/mapbox/vector-tile-spec/tree/master/2.1
 */
(() => {
  'use strict';
  const CONFIG={release:'2026-11-18.0',url:'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-11-18.0/base.pmtiles',production:false};
  const CACHE='sailhack-overture-v1', MAX_BYTES=4*1024*1024, MAX_OBJECT_BYTES=16*1024*1024, MAX_DECODE_BYTES=32*1024*1024, MAX_TILES=160, MAX_CACHE_BYTES=64*1024*1024;
  const deg=Math.PI/180, latLimit=85.05112878;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  function tileID(z,x,y){
    if(!Number.isInteger(z)||z<0||z>22||!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=2**z||y>=2**z)throw Error('invalid tile');
    let d=0;
    for(let s=2**z/2;s>=1;s/=2){
      const rx=(x&s)?1:0,ry=(y&s)?1:0;
      d+=s*s*((3*rx)^ry);
      if(!ry){if(rx){x=s-1-x;y=s-1-y;}[x,y]=[y,x];}
    }
    return (4**z-1)/3+d;
  }
  class Reader{
    constructor(bytes){this.b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);this.p=0;}
    var(allowLarge=false){
      let v=0,m=1;
      for(let i=0;i<10;i++){if(this.p>=this.b.length)throw Error('truncated varint');const b=this.b[this.p++];v+=(b&127)*m;if(!Number.isSafeInteger(v)&&!allowLarge)throw Error('unsafe varint');if(!(b&128))return Number.isSafeInteger(v)?v:NaN;m*=128;}
      throw Error('oversize varint');
    }
    take(n){if(!Number.isSafeInteger(n)||n<0||this.p+n>this.b.length)throw Error('truncated bytes');const out=this.b.subarray(this.p,this.p+n);this.p+=n;return out;}
    bytes(){return this.take(this.var());}
    fields(fn){while(this.p<this.b.length){const tag=this.var(),field=Math.floor(tag/8),wire=tag%8;if(!field)throw Error('invalid field');if(wire===0)fn(field,wire,this.var(true));else if(wire===2)fn(field,wire,this.bytes());else if(wire===1)this.take(8);else if(wire===5)this.take(4);else throw Error('unsupported wire');}}
  }
  function directory(bytes){
    const r=new Reader(bytes),n=r.var();
    if(n>100000||n>r.b.length)throw Error('directory count');
    const a=Array.from({length:n},()=>({}));let id=0;
    for(const e of a){id+=r.var();e.id=id;}
    for(const e of a)e.run=r.var();
    for(const e of a)e.length=r.var();
    let end=0;
    for(let i=0;i<n;i++){const off=r.var();if(!i&&!off)throw Error('directory offset');a[i].offset=off?off-1:end;end=a[i].offset+a[i].length;if((!a[i].length&&!a[i].run)||!Number.isSafeInteger(end)||!Number.isSafeInteger(a[i].id))throw Error('invalid directory entry '+a[i].id);}
    if(r.p!==r.b.length)throw Error('directory trailing bytes');
    return a;
  }
  function entry(dir,id){
    let lo=0,hi=dir.length-1;
    while(lo<=hi){const m=(lo+hi)>>1;if(dir[m].id<=id)lo=m+1;else hi=m-1;}
    const e=dir[hi];return e&&(!e.run||id<e.id+e.run)?e:null;
  }
  function header(bytes){
    const b=new Uint8Array(bytes);
    if(b.length<127||String.fromCharCode(...b.slice(0,7))!=='PMTiles'||b[7]!==3)throw Error('not PMTiles v3');
    const d=new DataView(b.buffer,b.byteOffset,b.byteLength),u=p=>{const v=Number(d.getBigUint64(p,true));if(!Number.isSafeInteger(v))throw Error('archive offset');return v;};
    const h={root:u(8),rootLen:u(16),meta:u(24),metaLen:u(32),leaf:u(40),leafLen:u(48),data:u(56),dataLen:u(64),internal:b[97],compression:b[98],type:b[99],min:b[100],max:b[101]};
    if(h.type!==1||![1,2].includes(h.internal)||![1,2].includes(h.compression)||h.min>h.max||h.max>22||h.root<127||h.root+h.rootLen>16384||!h.rootLen)throw Error('unsupported archive');
    return h;
  }
  async function inflate(bytes,kind){
    if(kind===1)return new Uint8Array(bytes);
    if(kind!==2||typeof DecompressionStream!=='function')throw Error('gzip unavailable');
    const rd=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(),parts=[];let n=0;
    try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>MAX_DECODE_BYTES)throw Error('decompressed tile too large');parts.push(value);}}
    finally{rd.cancel().catch(()=>{});}
    const out=new Uint8Array(n);let p=0;for(const a of parts){out.set(a,p);p+=a.length;}return out;
  }
  let etag=null,archivePromise=null,roots=new Map();
  async function rangeChunk(off,len){
    if(!Number.isSafeInteger(off)||!Number.isSafeInteger(len)||off<0||len<1||len>MAX_BYTES)throw Error('archive range');
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),12000);
    try{
      const r=await fetch(CONFIG.url,{headers:{Range:'bytes='+off+'-'+(off+len-1)},signal:ac.signal,credentials:'omit',cache:'no-store'});
      if(r.status!==206){if(r.body)r.body.cancel().catch(()=>{});throw Error('archive HTTP '+r.status);}
      const cr=r.headers.get('content-range'),e=r.headers.get('etag');
      if(cr&&!cr.startsWith('bytes '+off+'-'+(off+len-1)+'/'))throw Error('archive range mismatch');
      if(etag&&e&&etag!==e)throw Error('archive changed; reload app');
      if(e)etag=e;
      const a=await r.arrayBuffer();if(a.byteLength!==len)throw Error('archive range length');return a;
    }finally{clearTimeout(timer);}
  }
  // Directory entries describe the archive, not the HTTP request budget.
  // Validate the selected object and split it into bounded ranges if necessary.
  async function range(off,len){
    if(!Number.isSafeInteger(off)||!Number.isSafeInteger(len)||off<0||len<1||len>MAX_OBJECT_BYTES||!Number.isSafeInteger(off+len))throw Error('archive object range: '+len+' bytes');
    if(len<=MAX_BYTES)return rangeChunk(off,len);
    const out=new Uint8Array(len);
    for(let p=0;p<len;p+=MAX_BYTES)out.set(new Uint8Array(await rangeChunk(off+p,Math.min(MAX_BYTES,len-p))),p);
    return out.buffer;
  }
  const version=CONFIG.release+(CONFIG.production?'-production':'-preview');
  const metaKey=version+'/metadata';
  const key=(z,x,y)=>version+'/'+z+'/'+x+'/'+y;
  const cacheURL=k=>new URL('./__overture_cache__/'+k,location.href.split('#')[0]).href;
  async function cacheOpen(){return typeof caches==='undefined'?null:caches.open(CACHE).catch(()=>null);}
  async function cached(k){try{const c=await cacheOpen();const r=c&&await c.match(cacheURL(k));return r?new Uint8Array(await r.arrayBuffer()):null;}catch{return null;}}
  let cacheQueue=Promise.resolve();
  async function store(k,bytes){
    const task=async()=>{
      const c=await cacheOpen();if(!c)return false;
      const u=cacheURL(k);
      await c.delete(u);
      await c.put(u,new Response(bytes,{headers:{'content-length':String(bytes.byteLength)}}));
      const keys=await c.keys();let total=0,count=0;
      for(const req of keys.reverse()){
        if(req.url===cacheURL(metaKey))continue;
        const r=await c.match(req),n=Number(r?.headers.get('content-length')||MAX_BYTES);
        total+=n;count++;
        if(count>MAX_TILES||total>MAX_CACHE_BYTES)await c.delete(req);
      }
      return !!(await c.match(u));
    };
    const p=cacheQueue.then(task);cacheQueue=p.catch(()=>{});return p.catch(()=>false);
  }
  let zoomInfo=null;
  async function archive(){
    if(archivePromise)return archivePromise;
    archivePromise=(async()=>{
      const h=header(await range(0,127));
      const root=directory(await inflate(await range(h.root,h.rootLen),h.internal));
      const meta=JSON.parse(new TextDecoder().decode(await inflate(await range(h.meta,h.metaLen),h.internal)));
      const names=(meta.vector_layers||[]).map(l=>l.id);
      if(!names.includes('land')||!names.includes('water'))throw Error('missing Overture land/water layers');
      zoomInfo={min:h.min,max:h.max};
      await store(metaKey,new TextEncoder().encode(JSON.stringify(zoomInfo)));
      return {h,root};
    })().catch(e=>{archivePromise=null;throw e;});
    return archivePromise;
  }
  async function metadata(){
    if(zoomInfo)return zoomInfo;
    try{const data=await cached(metaKey);if(data){const z=JSON.parse(new TextDecoder().decode(data));if(Number.isInteger(z.min)&&Number.isInteger(z.max)&&z.min>=0&&z.max<=22&&z.min<=z.max)return zoomInfo=z;}}catch{}
    return (await archive()).h&&zoomInfo;
  }
  async function tileBytes(z,x,y,requireSaved=true){
    const k=key(z,x,y),old=await cached(k);if(old)return {bytes:old,saved:true};
    const {h,root}=await archive(),id=tileID(z,x,y);
    let dir=root;
    for(let level=0;level<4;level++){
      const e=entry(dir,id);if(!e){const bytes=new Uint8Array(),saving=store(k,bytes);return {bytes,saved:requireSaved?await saving:false};}
      if(e.run){
        if(e.offset+e.length>h.dataLen)throw Error('tile outside archive');
        const bytes=e.length?await inflate(await range(h.data+e.offset,e.length),h.compression):new Uint8Array();
        const saving=store(k,bytes);
        return {bytes,saved:requireSaved?await saving:false};
      }
      if(e.offset+e.length>h.leafLen)throw Error('leaf outside archive');
      if(!roots.has(e.offset)){
        roots.set(e.offset,directory(await inflate(await range(h.leaf+e.offset,e.length),h.internal)));
        if(roots.size>32)roots.delete(roots.keys().next().value);
      }
      dir=roots.get(e.offset);
    }
    throw Error('directory depth');
  }
  const zig=v=>v%2?-(v+1)/2:v/2;
  function geometry(raw,type){
    const r=new Reader(raw),paths=[];let x=0,y=0,path=null;
    while(r.p<r.b.length){
      const c=r.var(),op=c%8,count=Math.floor(c/8);if(!count)throw Error('geometry command');
      if(op===7){if(type!==3||count!==1||!path||path.length<3)throw Error('invalid close');path.push(path[0]);path=null;continue;}
      if(op!==1&&op!==2)throw Error('unsupported geometry');
      if(count>Math.floor((r.b.length-r.p)/2))throw Error('truncated geometry coordinates');
      for(let i=0;i<count;i++){
        x+=zig(r.var());y+=zig(r.var());
        if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y)||Math.abs(x)>0x7fffffff||Math.abs(y)>0x7fffffff)throw Error('geometry coordinate limit');
        if(op===1){path=[];paths.push(path);}if(!path)throw Error('missing move');path.push([x,y]);
      }
    }
    if(type===3&&path)throw Error('unclosed polygon');
    return paths;
  }
  // Two passes over each relevant layer: metadata first, then stream features.
  // The decoded tile byte budget bounds work; valid dense layers are not errors.
  function decode(bytes,visit){
    if(bytes.byteLength>MAX_DECODE_BYTES)throw Error('decoded tile byte budget exceeded');
    const out={land:[],water:[],lines:[]};
    new Reader(bytes).fields((f,w,layer)=>{
      if(f!==3||w!==2)return;
      let name='',extent=4096;
      new Reader(layer).fields((f,w,v)=>{if(f===1&&w===2)name=new TextDecoder().decode(v);else if(f===5&&w===0)extent=v;});
      if(name!=='land'&&name!=='water')return;
      if(!Number.isInteger(extent)||extent<1||extent>0xffffffff)throw Error('MVT '+name+' invalid extent '+extent);
      new Reader(layer).fields((f,w,feature)=>{
        if(f!==2||w!==2)return;
        let type=0,raw=null;
        new Reader(feature).fields((f,w,v)=>{if(f===3&&w===0)type=v;else if(f===4&&w===2)raw=v;});
        if(!raw||!(type===3||(type===2&&name==='water')))return;
        const kind=type===2?'lines':name, value={extent,paths:geometry(raw,type)};
        if(visit)visit(kind,value);else out[kind].push(value);
      });
    });
    return out;
  }
  const latAt=y=>Math.atan(Math.sinh(Math.PI*(1-2*y)))/deg;
  const yAt=lat=>(1-Math.asinh(Math.tan(clamp(lat,-latLimit,latLimit)*deg))/Math.PI)/2;
  function tileList(box,z){
    const [w,s,e,n]=box,scale=2**z;
    if(!box.every(Number.isFinite)||w>=e||s>=n||w< -180||e>180||s< -latLimit||n>latLimit)return null;
    const x0=clamp(Math.floor((w+180)/360*scale),0,scale-1),x1=clamp(Math.ceil((e+180)/360*scale)-1,0,scale-1);
    const y0=clamp(Math.floor(yAt(n)*scale),0,scale-1),y1=clamp(Math.ceil(yAt(s)*scale)-1,0,scale-1);
    if((x1-x0+1)*(y1-y0+1)>48)return null;
    const out=[];for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)out.push({z,x,y,k:key(z,x,y)});return out;
  }
  function pathsFor(t,bytes){
    const scale=2**t.z,west=t.x/scale*360-180,north=latAt(t.y/scale);
    // MVT polygon rings have consistent winding (exteriors and holes opposite).
    // Batch the paths by layer and use nonzero fill so overlapping exteriors
    // remain filled. This avoids tens of thousands of canvas draw calls.
    const out={land:[],water:[],lines:[]};
    decode(bytes,(kind,f)=>{
      const path=out[kind][0]||(out[kind][0]=new Path2D());
      for(const ring of f.paths){
        ring.forEach(([x,y],i)=>{const lon=(t.x+x/f.extent)/scale*360-180,lat=latAt((t.y+y/f.extent)/scale);i?path.lineTo(lon-west,lat-north):path.moveTo(lon-west,lat-north);});
        if(kind!=='lines')path.closePath();
      }
    });
    return out;
  }
  const mem=new Map(),pending=new Map(),failed=new Map();let booting=false,bootRetry=0,notify=()=>{},redraw=false,lastError='',status='Connecting';
  function refresh(){if(redraw)return;redraw=true;requestAnimationFrame(()=>{redraw=false;try{notify();}catch(e){console.warn('Overture redraw',e);}});}
  function request(t){
    if(mem.has(t.k)||pending.has(t.k)||pending.size>=4||(failed.get(t.k)||0)>Date.now())return;
    pending.set(t.k,tileBytes(t.z,t.x,t.y,false).then(({bytes})=>{
      const p=pathsFor(t,bytes);
      mem.set(t.k,p);while(mem.size>72)mem.delete(mem.keys().next().value);failed.delete(t.k);
    }).catch(e=>{lastError=String(e?.message||e).slice(0,100);console.warn('Overture tile',t.k,lastError);failed.set(t.k,Date.now()+30000);while(failed.size>100)failed.delete(failed.keys().next().value);}).finally(()=>{pending.delete(t.k);refresh();}));
  }
  function viewport(box,w,info){
    const width=box[2]-box[0];if(!(width>0)||!(w>0))return null;
    let z=clamp(Math.ceil(Math.log2(360*w/(256*width))),info.min,info.max),list;
    while(z>=info.min&&!(list=tileList(box,z)))z--;
    return list?.length?list:null;
  }
  function coverage(list,available){
    let loaded=0,polygons=0;
    for(const t of list){const v=available.get(t.k);if(!v)continue;loaded++;polygons+=v.land.length+v.water.length;}
    // Successful empty tiles are valid. Failed or still-loading requests are not.
    return {loaded,polygons,ready:loaded===list.length&&polygons>0};
  }
  function ready(box,w){
    if(!zoomInfo){
      if(!booting&&Date.now()>bootRetry){booting=true;lastError='';metadata().catch(e=>{lastError=String(e?.message||e).slice(0,100);bootRetry=Date.now()+30000;console.warn('Overture archive',lastError);}).finally(()=>{booting=false;refresh();});}
      status=lastError?'Archive: '+lastError:'Connecting to Overture';return null;
    }
    const list=viewport(box,w,zoomInfo);
    if(!list){status='View outside supported tile bounds';return null;}
    for(const t of list){if(!mem.has(t.k))request(t);else{const v=mem.get(t.k);mem.delete(t.k);mem.set(t.k,v);}}
    const c=coverage(list,mem);
    if(c.ready){status='Overture z'+list[0].z+' · '+c.loaded+' tiles';return list;}
    if(c.loaded===list.length){status='No polygon geometry at this zoom';return null;}
    status='Tiles '+c.loaded+'/'+list.length+(list.some(t=>(failed.get(t.k)||0)>Date.now())?' · '+(lastError||'request failed'):' loading');
    // A complete, previously loaded lower zoom is preferable to switching maps while zooming.
    for(let z=list[0].z-1;z>=Math.max(zoomInfo.min,list[0].z-3);z--){
      const lower=tileList(box,z);if(lower?.length&&coverage(lower,mem).ready){status='Overture z'+z+' · refining';return lower;}
    }
    return null;
  }
  function draw(ctx,box,project,w,h,hc){
    try{
      const list=ready(box,w);if(!list)return false;
      // Precompute all transforms before touching the canvas: all-or-nothing fallback.
      const prepared=list.map(t=>{
        const scale=2**t.z,west=t.x/scale*360-180,east=(t.x+1)/scale*360-180,north=latAt(t.y/scale),south=latAt((t.y+1)/scale);
        const o=project({lon:west,lat:north}),u=project({lon:east,lat:north}),v=project({lon:west,lat:south});
        const a=(u.x-o.x)/(east-west),b=(u.y-o.y)/(east-west),c=(v.x-o.x)/(south-north),d=(v.y-o.y)/(south-north);
        if(![a,b,c,d,o.x,o.y].every(Number.isFinite)||Math.abs(a*d-b*c)<1e-12)throw Error('projection');
        return {t,west,east,north,south,o,a,b,c,d};
      });
      ctx.save();
      try{
        ctx.fillStyle=hc?'#d5e0e5':'#243746';ctx.fillRect(0,0,w,h);
        for(const q of prepared){
          const {t,west,east,north,south,o,a,b,c,d}=q,p=mem.get(t.k);
          ctx.save();
          try{
            ctx.transform(a,b,c,d,o.x,o.y);ctx.beginPath();ctx.rect(0,south-north,east-west,north-south);ctx.clip();
            ctx.fillStyle=hc?'#e9e4cf':'#294239';for(const path of p.land)ctx.fill(path,'nonzero');
            ctx.fillStyle=hc?'#76c5e4':'#164663';for(const path of p.water)ctx.fill(path,'nonzero');
            ctx.strokeStyle=hc?'#398db4':'#387a98';ctx.lineWidth=1/Math.max(Math.hypot(a,b),Math.hypot(c,d));for(const path of p.lines)ctx.stroke(path);
          }finally{ctx.restore();}
        }
      }finally{ctx.restore();}
      return true;
    }catch(e){status='Draw: '+String(e?.message||e).slice(0,100);console.warn('Overture drawing fallback',e);return false;}
  }
  async function saveArea(p,progress=()=>{}){
    if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))throw Error('location unavailable');
    const z=await metadata(),dy=0.045,dx=dy/Math.cos(p.lat*deg),box=[p.lon-dx,p.lat-dy,p.lon+dx,p.lat+dy];
    const items=[];
    for(let i=Math.max(z.min,z.max-3);i<=z.max;i++){const l=tileList(box,i);if(!l)throw Error('area exceeds download limit');items.push(...l);}
    if(items.length>90)throw Error('area exceeds download limit');
    let done=0;
    for(const t of items){const r=await tileBytes(t.z,t.x,t.y);decode(r.bytes);if(!r.saved)throw Error('device storage unavailable or full');progress(++done,items.length);}
    for(const t of items)if(!(await cached(t.k)))throw Error('offline area exceeds cache budget');
    return {tiles:done,box,minZoom:Math.max(z.min,z.max-3),maxZoom:z.max};
  }
  async function clearSaved(){await cacheQueue;return typeof caches!=='undefined'&&caches.delete(CACHE);}
  window.SailHackOverture={config:CONFIG,draw,saveArea,clearSaved,status:()=>status,setRedraw:fn=>{notify=fn;},test:{tileID,header,directory,entry,geometry,decode,tileList,latAt,yAt,metadata,tileBytes,viewport,coverage,range,pathsFor}};
})();
