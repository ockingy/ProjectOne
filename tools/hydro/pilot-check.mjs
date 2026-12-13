/** Screen the exported private replay against the owner's port predictions.
 * Compares event timing only. No height datum conversion or velocity correction.
 */
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const run=read(process.argv[2]),table=read(process.argv[3]);
assert.equal(run.venue,'brightlingsea');
assert.equal(run.seconds,900);
const start=Date.parse(run.start),step=run.seconds*1000;
const frames=run.data.map(s=>Buffer.from(s,'base64'));
const events=table.filter(([t])=>t>=start+3600000&&t<=start+(frames.length-1)*step-3600000);
function check(lon,lat){
  const matches=run.points.map(([x,y],i)=>({
    distance:111195*Math.hypot((x-lon)*Math.cos(lat*Math.PI/180),y-lat),i
  })).filter(q=>q.distance<=75).sort((a,b)=>a.distance-b.distance);
  const cell=matches.find(({i})=>frames.every(f=>f.readInt16LE(8*i)!==-32768));
  if(!cell)return {lon,lat,available:false};
  const values=frames.map(f=>f.readInt16LE(8*cell.i+4)/1000);
  const errors=events.map(([t,z])=>{
    const high=z>3;
    const middle=Math.round((t-start)/step);
    let best=middle;
    for(let i=middle-4;i<=middle+4;i++)
      if(high?values[i]>values[best]:values[i]<values[best])best=i;
    if(Math.abs(best-middle)===4)return null;
    return (start+best*step-t)/60000;
  });
  const north=frames.map(f=>f.readInt16LE(8*cell.i+2)/1000);
  return {lon,lat,offsetMetres:Math.round(cell.distance),errorsMinutes:errors,
    northRange:[Math.min(...north),Math.max(...north)]};
}
console.log(run.start,'interior events',events.length);
for(const [x,y] of [[1.01,51.8],[1.017,51.79],[.983,51.82],[1.055,51.81]])
  console.log(JSON.stringify(check(x,y)));
