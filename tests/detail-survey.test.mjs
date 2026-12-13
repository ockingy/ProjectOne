import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('app/index.html');
const index=JSON.parse(read('app/survey-index.js').split(' = ')[1].split(';')[0]);
test('EA 50 m pages match their hashes, registration, band counts and extents',()=>{
  let cells=0, tiles=0;
  for (const [name,[w,s,e,n]] of Object.entries(index)){
    const raw=read('survey50/'+name+'.json');
    assert.ok(createHash('sha256').update(raw).digest('hex').startsWith(name.split('_')[2]));
    for (const [corners,data] of JSON.parse(raw)){
      tiles++;
      assert.equal(corners.length,4);
      for (const [x,y] of corners) assert.ok(x>=w && y>=s && x<=e && y<=n);
      assert.ok(corners[0][1]>corners[2][1] && corners[0][0]<corners[1][0]);
      const buf=inflateSync(Buffer.from(data,'base64'));
      assert.equal(buf.length,20000);
      for (let i=0;i<buf.length;i+=2) if (buf.readInt16LE(i)!==-32768) cells++;
    }
  }
  assert.equal(tiles,1340);
  assert.equal(cells,5454672);
});
test('250 m overview matches its hash and the 50 m tiles',()=>{
  const name=read('app/survey-overview.js').match(/window\.SURVEY_OVERVIEW = "(overview_[0-9a-f]{16})";/)[1];
  const raw=read('survey50/'+name+'.json');
  assert.ok(createHash('sha256').update(raw).digest('hex').startsWith(name.slice(9)));
  const all=new Set();
  for (const page of Object.keys(index)) for (const [corners] of JSON.parse(read('survey50/'+page+'.json'))) all.add(JSON.stringify(corners));
  let tiles=0;
  for (const [corners,data] of JSON.parse(raw)){
    tiles++;
    assert.ok(all.has(JSON.stringify(corners)));
    assert.equal(inflateSync(Buffer.from(data,'base64')).length,800);
  }
  assert.equal(tiles,1256);
});
test('survey contours never cross missing samples',()=>{
  class Path { lines=0; moveTo(){} lineTo(){this.lines++;} }
  const lines=new Function('SB_LEVELS','Path2D',html.slice(html.indexOf('function surveyLines('),html.indexOf('function detailSurvey('))+';return surveyLines')([2],Path);
  const a=new Int16Array(10000).fill(-32768);
  a[0]=a[100]=-30; a[1]=-10;
  assert.equal(lines(a)[0].path.lines,0);
  a[101]=-10;
  assert.equal(lines(a)[0].path.lines,1);
});
test('coast expansion follows the viewport and respects the venue bounds',()=>{
  const source=html.slice(html.indexOf('function visibleShore('),html.indexOf('async function surveyPage('));
  const coast=new Function('coastIdx','coastCells','coastIdAt',source+';return visibleShore')(
    {g:[0,0,1,1],c:{'0_0':[1,'a'],'0_1':[1,'b']}},{'0_0':{id:'west'},'0_1':{id:'east'}},
    ({lat,lon})=>Math.floor(lat)+'_'+Math.floor(lon));
  const doc={bbox:[0,0,1,1]};
  assert.equal(coast([.1,.1,.9,.9],doc).length,0);
  assert.deepEqual(coast([.9,.1,1.1,.9],doc).map(d=>d.id),['west','east']);
});
