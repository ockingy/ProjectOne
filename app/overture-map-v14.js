/* Overture display-only basemap. PMTiles v3 / MVT geometry reader.
 * No data from this module enters sailing, tide or wet/dry calculations.
 * The pinned exploration archive is opt-in until production hosting and field checks are approved.
 * Specs: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
 * https://github.com/mapbox/vector-tile-spec/tree/master/2.1
 */
(() => {
  'use strict';
  const CONFIG={release:'2026-11-18.0',url:'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-11-18.0/base.pmtiles',production:false};
  const CACHE='sailhack-overture-v1', MAX_BYTES=4*1024*1024, MAX_OBJECT_BYTES=16*1024*1024, MAX_TILE_INPUT_BYTES=64*1024*1024, MAX_DECODE_BYTES=32*1024*1024, MAX_TILES=160, MAX_CACHE_BYTES=64*1024*1024;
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
  // Read a gzip tile as a stream. Keep only land/water geometry, not land
  // cover, infrastructure, keys, values, IDs or feature tags. The input budget
  // is separate from the smaller retained geometry budget.
  const MAX_STREAM_BYTES=256*1024*1024;
  class StreamReader{
    constructor(rd){this.rd=rd;this.b=new Uint8Array();this.i=0;this.pos=0;this.total=0;}
    async next(){
      while(this.i===this.b.length){
        const {done,value}=await this.rd.read();
        if(done)return false;
        this.total+=value.byteLength;
        if(this.total>MAX_STREAM_BYTES)throw Error('tile input exceeds streaming budget');
        this.b=value;this.i=0;
      }
      return true;
    }
    async var(end=Infinity){
      let n=0,m=1;
      for(let i=0;i<10;i++){
        if(this.pos>=end||!(await this.next()))throw Error('truncated stream varint');
        const v=this.b[this.i++];this.pos++;n+=(v&127)*m;
        if(!(v&128))return Number.isSafeInteger(n)?n:NaN;
        m*=128;
      }
      throw Error('stream varint too long');
    }
    async take(n,end,keep=false){
      if(!Number.isSafeInteger(n)||n<0||n>end-this.pos||(keep&&n>MAX_DECODE_BYTES))throw Error('stream field length');
      const out=keep?new Uint8Array(n):null;
      for(let p=0;p<n;){
        if(!(await this.next()))throw Error('truncated stream field');
        const count=Math.min(n-p,this.b.length-this.i);
        if(keep)out.set(this.b.subarray(this.i,this.i+count),p);
        this.i+=count;this.pos+=count;p+=count;
      }
      return out;
    }
    async skip(w,end){
      if(w===0)await this.var(end);
      else if(w===2)await this.take(await this.var(end),end);
      else if(w===1||w===5)await this.take(w===1?8:4,end);
      else throw Error('unsupported stream wire');
    }
  }
  function vi(n){
    const a=[];while(n>=128){a.push((n%128)|128);n=Math.floor(n/128);}a.push(n);return Uint8Array.from(a);
  }
  class Writer{
    constructor(){this.parts=[];this.buf=new Uint8Array(65536);this.p=0;this.length=0;}
    add(bytes){
      this.length+=bytes.length;if(this.length>MAX_DECODE_BYTES)throw Error('retained land/water geometry exceeds byte budget');
      for(let i=0;i<bytes.length;){const n=Math.min(bytes.length-i,this.buf.length-this.p);this.buf.set(bytes.subarray(i,i+n),this.p);this.p+=n;i+=n;if(this.p===this.buf.length){this.parts.push(this.buf);this.buf=new Uint8Array(65536);this.p=0;}}
    }
    field(f,bytes){this.add(vi(f*8+2));this.add(vi(bytes.length));this.add(bytes);}
    num(f,n){this.add(vi(f*8));this.add(vi(n));}
    finish(){const a=new Uint8Array(this.length);let p=0;for(const b of this.parts){a.set(b,p);p+=b.length;}a.set(this.buf.subarray(0,this.p),p);return a;}
  }
  async function filterTile(bytes,kind){
    if(![1,2].includes(kind))throw Error('unsupported tile compression');
    let stream=bytes&&typeof bytes.getReader==='function'?bytes:new Blob([bytes]).stream();
    if(kind===2){if(typeof DecompressionStream!=='function')throw Error('gzip unavailable');stream=stream.pipeThrough(new DecompressionStream('gzip'));}
    const rd=stream.getReader(),r=new StreamReader(rd),out=new Writer(),decoder=new TextDecoder(),encoder=new TextEncoder();
    try{
      while(await r.next()){
        const tag=await r.var(),f=Math.floor(tag/8),w=tag%8;
        if(f!==3||w!==2){await r.skip(w,Infinity);continue;}
        const n=await r.var(),end=r.pos+n;
        if(!Number.isSafeInteger(end)||end>MAX_STREAM_BYTES)throw Error('invalid vector layer length');
        let name='',extent=4096,version=2,features=new Writer();
        while(r.pos<end){
          const tag=await r.var(end),f=Math.floor(tag/8),w=tag%8;
          if(f===1&&w===2){
            name=decoder.decode(await r.take(await r.var(end),end,true));
            if(name!=='land'&&name!=='water'){await r.take(end-r.pos,end);features=null;break;}
          }else if(f===2&&w===2){
            const feature=await r.take(await r.var(end),end,true);
            let type=0,raw=null;
            new Reader(feature).fields((f,w,v)=>{if(f===3&&w===0)type=v;else if(f===4&&w===2)raw=v;});
            // Some writers put the layer name last; retain eligible geometry
            // until the name is known. No tags or IDs survive.
            if(raw&&(type===3||(type===2&&name!=='land'))){
              const size=2+1+vi(raw.length).length+raw.length;
              features.add(vi(18));features.add(vi(size));features.num(3,type);features.field(4,raw);
            }
          }else if(f===5&&w===0)extent=await r.var(end);
          else if(f===15&&w===0)version=await r.var(end);
          else await r.skip(w,end);
        }
        if(!features||!['land','water'].includes(name))continue;
        if(!Number.isInteger(extent)||extent<1||extent>0xffffffff||![1,2].includes(version))throw Error('invalid MVT layer metadata');
        const layer=new Writer();layer.field(1,encoder.encode(name));layer.num(5,extent);layer.num(15,version);layer.add(features.finish());
        out.field(3,layer.finish());
      }
      return out.finish();
    }finally{rd.cancel().catch(()=>{});}
  }
  let etag=null,archivePromise=null,roots=new Map();
  // Retrying a complete byte range is safe: no bytes are released to the
  // decompressor until the response length and archive identity are checked.
  // Never retry a wrong range, changed ETag or permanent HTTP rejection.
  async function rangeChunk(off,len){
    if(!Number.isSafeInteger(off)||!Number.isSafeInteger(len)||off<0||len<1||len>MAX_BYTES)throw Error('archive range');
    const wanted='bytes='+off+'-'+(off+len-1);
    for(let attempt=0;attempt<4;attempt++){
      const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),12000);
      let response,retry=false;
      try{
        try{response=await fetch(CONFIG.url,{headers:{Range:wanted},signal:ac.signal,credentials:'omit',cache:'no-store'});}
        catch(e){retry=true;throw e;}
        if(response.status!==206){
          retry=[408,429,500,502,503,504].includes(response.status);
          throw Error('archive HTTP '+response.status);
        }
        const cr=response.headers.get('content-range'),e=response.headers.get('etag');
        if(cr&&!cr.startsWith('bytes '+off+'-'+(off+len-1)+'/'))throw Error('archive range mismatch');
        if(etag&&e&&etag!==e)throw Error('archive changed; reload app');
        if(e)etag=e;
        let a;
        try{a=await response.arrayBuffer();}
        catch(e){retry=true;throw e;}
        if(a.byteLength!==len){retry=a.byteLength<len;throw Error('archive range length');}
        return a;
      }catch(e){
        if(response?.body&&!response.bodyUsed)response.body.cancel().catch(()=>{});
        if(!retry||attempt===3)throw e;
        console.warn('Overture range retry',wanted,attempt+1,String(e?.message||e));
      }finally{clearTimeout(timer);}
      await new Promise(resolve=>setTimeout(resolve,250*2**attempt));
    }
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
  // Stream large compressed tile objects without allocating an object-sized
  // buffer. Keep directory reads separate and capped at MAX_OBJECT_BYTES.
  // Limit each network request and each chunk fed into decompression.
  function rangeStream(off,len){
    if(!Number.isSafeInteger(off)||!Number.isSafeInteger(len)||off<0||len<1||len>MAX_TILE_INPUT_BYTES||!Number.isSafeInteger(off+len))throw Error('tile compressed input budget: '+len+' bytes');
    let received=0,buffer=null,cursor=0,cancelled=false;
    return new ReadableStream({
      async pull(controller){
        if(cancelled)return;
        if(!buffer||cursor===buffer.length){
          if(received===len){controller.close();return;}
          const count=Math.min(MAX_BYTES,len-received);
          const part=new Uint8Array(await rangeChunk(off+received,count));
          if(cancelled)return;
          received+=count;buffer=part;cursor=0;
        }
        const end=Math.min(buffer.length,cursor+65536);
        controller.enqueue(buffer.subarray(cursor,end));cursor=end;
        if(cursor===buffer.length){buffer=null;cursor=0;}
      },
      cancel(){cancelled=true;buffer=null;}
    },{highWaterMark:0});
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
        const bytes=e.length?await filterTile(rangeStream(h.data+e.offset,e.length),h.compression):new Uint8Array();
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
    if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))return null;
    let [w,s,e,n]=box;const scale=2**z;
    if(w>=e||s>=n||s>=latLimit||n<=-latLimit)return null;
    // Limit to a single world; retain unwrapped longitude for drawing across 180°.
    if(e-w>360){const centre=(w+e)/2;w=centre-180;e=centre+180;}
    s=Math.max(s,-latLimit);n=Math.min(n,latLimit);
    const x0=Math.floor((w+180)/360*scale),x1=Math.ceil((e+180)/360*scale)-1;
    const y0=clamp(Math.floor(yAt(n)*scale),0,scale-1),y1=clamp(Math.ceil(yAt(s)*scale)-1,0,scale-1);
    if((x1-x0+1)*(y1-y0+1)>48)return null;
    const out=[];
    for(let raw=x0;raw<=x1;raw++)for(let y=y0;y<=y1;y++){
      const x=((raw%scale)+scale)%scale;
      out.push({z,x,y,k:key(z,x,y),shift:(raw-x)/scale*360});
    }
    return out;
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
  // A small offline overview is a truthful fallback for country/continent
  // views. Never use this generalized geometry for close-up racing.
  let overview=null,overviewLoading=false,overviewRetry=0,display='legacy';
  function parseOverview(data){
    if(data?.q!==1000||!Array.isArray(data.rings)||data.rings.length>1000)throw Error('world overview format');
    let points=0;
    return data.rings.map(r=>{
      if(!Array.isArray(r)||r.length<8||r.length%2)throw Error('world overview ring');
      let x=0,y=0,minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
      const xy=[];
      for(let i=0;i<r.length;i+=2){
        if(!Number.isSafeInteger(r[i])||!Number.isSafeInteger(r[i+1]))throw Error('world overview coordinate');
        x+=r[i];y+=r[i+1];
        if(Math.abs(x)>180001||Math.abs(y)>90001||++points>30000)throw Error('world overview bounds');
        const lon=x/1000,lat=y/1000;
        xy.push([lon,lat]);minX=Math.min(minX,lon);maxX=Math.max(maxX,lon);minY=Math.min(minY,lat);maxY=Math.max(maxY,lat);
      }
      return {xy,minX,maxX,minY,maxY};
    });
  }
  function loadOverview(){
    if(overview||overviewLoading||Date.now()<overviewRetry)return;
    overviewLoading=true;
    fetch(new URL('./world-outline.json',location.href),{credentials:'same-origin'}).then(r=>{
      if(!r.ok)throw Error('world overview HTTP '+r.status);
      return r.json();
    }).then(d=>{overview=parseOverview(d);}).catch(e=>{overviewRetry=Date.now()+30000;console.warn('World overview',e);}).finally(()=>{overviewLoading=false;refresh();});
  }
  function broadView(box){return box[2]-box[0]>=8||box[3]-box[1]>=8;}
  function drawOverview(ctx,box,project,w,h,hc){
    if(!broadView(box))return false;
    if(!overview){loadOverview();display='loading';return true;}
    const [west,south,east,north]=box,mid=(west+east)/2;
    const shift=Math.round(mid/360)*360,path=new Path2D();
    for(const r of overview){
      if(r.maxY<south||r.minY>north)continue;
      for(const off of [shift-360,shift,shift+360]){
        if(r.maxX+off<west||r.minX+off>east)continue;
        for(let i=0;i<r.xy.length;i++){
          const [lon,lat]=r.xy[i],p=project({lon:lon+off,lat:clamp(lat,-latLimit,latLimit)});
          if(i)path.lineTo(p.x,p.y);else path.moveTo(p.x,p.y);
        }
        path.closePath();
      }
    }
    ctx.save();
    try{
      ctx.fillStyle=hc?'#daedfa':'#103653';ctx.fillRect(0,0,w,h);
      ctx.fillStyle=hc?'#e9e4cf':'#294239';ctx.fill(path,'nonzero');
    }finally{ctx.restore();}
    display='overview';return true;
  }
  const mem=new Map(),pending=new Map(),failed=new Map();let booting=false,bootRetry=0,notify=()=>{},redraw=false,lastError='',status='Connecting';
  function refresh(){if(redraw)return;redraw=true;requestAnimationFrame(()=>{redraw=false;try{notify();}catch(e){console.warn('Overture redraw',e);}});}
  function request(t){
    if(mem.has(t.k)||pending.has(t.k)||pending.size>=(t.z<=7?1:4)||(failed.get(t.k)||0)>Date.now())return;
    pending.set(t.k,tileBytes(t.z,t.x,t.y,false).then(({bytes})=>{
      const p=pathsFor(t,bytes);
      mem.set(t.k,p);while(mem.size>72)mem.delete(mem.keys().next().value);failed.delete(t.k);
    }).catch(e=>{lastError=String(e?.message||e).slice(0,100);console.warn('Overture tile',t.k,lastError);failed.set(t.k,Date.now()+30000);while(failed.size>100)failed.delete(failed.keys().next().value);}).finally(()=>{pending.delete(t.k);refresh();}));
  }
  function viewport(box,w,info){
    const width=Math.min(360,box[2]-box[0]);if(!(width>0)||!(w>0))return null;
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
    display='legacy';
    try{
      // Continental/world browsing uses the bundled generalized coastline.
      // The exploration PMTiles can contain multi-megabyte low-zoom tiles:
      // downloading them on a phone adds little visible value at this scale.
      // No archive metadata or tile requests are made for these broad views.
      if(broadView(box)){
        status='Zoom in for detailed Overture';
        return drawOverview(ctx,box,project,w,h,hc);
      }
      const list=ready(box,w);
      if(!list)return false;
      // Precompute all transforms before touching the canvas: all-or-nothing fallback.
      const prepared=list.map(t=>{
        const scale=2**t.z,west=t.x/scale*360-180+t.shift,east=(t.x+1)/scale*360-180+t.shift,north=latAt(t.y/scale),south=latAt((t.y+1)/scale);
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
      display='overture';return true;
    }catch(e){status='Draw: '+String(e?.message||e).slice(0,100);console.warn('Overture drawing fallback',e);return false;}
  }
  async function saveArea(p,progress=()=>{}){
    if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))throw Error('location unavailable');
    const z=await metadata(),dy=0.045,dx=dy/Math.cos(p.lat*deg),box=[p.lon-dx,p.lat-dy,p.lon+dx,p.lat+dy];
    const items=[];
    for(let i=Math.max(z.min,z.max-3);i<=z.max;i++){const l=tileList(box,i);if(!l)throw Error('area exceeds download limit');items.push(...l);}
    const unique=[...new Map(items.map(t=>[t.k,t])).values()];
    if(unique.length>90)throw Error('area exceeds download limit');
    let done=0;
    for(const t of unique){const r=await tileBytes(t.z,t.x,t.y);decode(r.bytes,()=>{});if(!r.saved)throw Error('device storage unavailable or full');progress(++done,unique.length);}
    for(const t of unique)if(!(await cached(t.k)))throw Error('offline area exceeds cache budget');
    return {tiles:done,box,minZoom:Math.max(z.min,z.max-3),maxZoom:z.max};
  }
  async function clearSaved(){await cacheQueue;return typeof caches!=='undefined'&&caches.delete(CACHE);}
  window.SailHackOverture={config:CONFIG,draw,saveArea,clearSaved,status:()=>status,display:()=>display,setRedraw:fn=>{notify=fn;loadOverview();},test:{tileID,header,directory,entry,geometry,decode,tileList,latAt,yAt,metadata,tileBytes,viewport,coverage,range,pathsFor,filterTile,rangeStream,parseOverview,broadView}};
})();
