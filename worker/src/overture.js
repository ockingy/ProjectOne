const PATH=/^\/data\/overture\/[a-f0-9]{64}\/base\.pmtiles$/;
const MAX_RANGE=4*1024*1024;
export const isOverturePath=p=>PATH.test(p);
export async function overtureResponse(req,env,path){
  if(!isOverturePath(path))return new Response(null,{status:404});
  const headers={'access-control-allow-origin':'https://sailhack.com','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'range','access-control-expose-headers':'content-range, content-length, etag, accept-ranges','access-control-max-age':'86400','accept-ranges':'bytes','x-content-type-options':'nosniff'};
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='GET')return new Response(null,{status:405,headers:{...headers,allow:'GET, OPTIONS'}});
  const m=/^bytes=(\d{1,16})-(\d{1,16})$/.exec(req.headers.get('range')||'');
  if(!m)return new Response('Single explicit byte range required',{status:400,headers});
  const start=Number(m[1]),end=Number(m[2]),length=end-start+1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||length<1||length>MAX_RANGE)return new Response('Invalid or oversized range',{status:400,headers});
  const key=path.slice('/data/'.length),head=await env.DATA.head(key);
  if(!head)return new Response(null,{status:404,headers});
  if(end>=head.size)return new Response(null,{status:416,headers:{...headers,'content-range':'bytes */'+head.size}});
  const obj=await env.DATA.get(key,{range:{offset:start,length},onlyIf:{etagMatches:head.etag}});
  if(!obj||!obj.body||obj.etag!==head.etag)return new Response(null,{status:503,headers:{...headers,'cache-control':'no-store'}});
  return new Response(obj.body,{status:206,headers:{...headers,'content-type':'application/vnd.pmtiles','content-length':String(length),'content-range':'bytes '+start+'-'+end+'/'+head.size,etag:head.httpEtag,'cache-control':'public, max-age=31536000, immutable'}});
}
