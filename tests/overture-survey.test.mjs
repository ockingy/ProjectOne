import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context={window:{}};
vm.runInNewContext(readFileSync(new URL('../app/overture-survey.js',import.meta.url),'utf8'),context);
const {offset,band,contours}=context.window.SailHackSurveyPreview;
test('survey datum uses nearest port within 500 m and preserves negative offsets',()=>{
  assert.equal(offset(51,1,[[51,1,-2.5],[51,2,-4],[52,1,-3]]),-2.5);
  assert.equal(offset(51,1,[]),null);
  assert.equal(offset(51,1,[[51,2,-2],[51,0,-2]]),-2);
});
test('no-data stays transparent, drying and water depth bands are distinct',()=>{
  assert.equal(band(-32768),null);
  assert.notEqual(String(band(0)),String(band(-1)));
  assert.notEqual(String(band(-19)),String(band(-20)));
  assert.notEqual(String(band(-49)),String(band(-50)));
  assert.notEqual(String(band(-99)),String(band(-100)));
  assert.notEqual(String(band(-199)),String(band(-200)));
});
test('contours require four known samples and produce no lines across survey gaps',()=>{
  const grid=new Int16Array(10000).fill(-32768);
  grid[0]=-10;grid[1]=-30;grid[100]=-10;
  assert.equal(contours(grid,(x,y)=>[x,y]).length,0);
  grid[101]=-30;
  const lines=contours(grid,(x,y)=>[x,y]);
  assert.equal(lines.length,1);
  assert.equal(lines[0].properties.depth,2);
  assert.equal(lines[0].geometry.coordinates[0][0],1);
});
test('ambiguous saddles are not joined across a channel',()=>{
  const grid=new Int16Array(10000).fill(-32768);
  grid[0]=-10;grid[1]=-30;grid[100]=-30;grid[101]=-10;
  assert.equal(contours(grid,(x,y)=>[x,y]).length,0);
});
