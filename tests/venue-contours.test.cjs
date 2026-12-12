// Run from the repository root with node --test tests/venue-contours.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const html = require('node:fs').readFileSync('app/index.html', 'utf8');
const start = html.indexOf('function sbPreviewStatus(');
const end = html.indexOf('/* Land from the saved', start);
assert.ok(start > 0 && end > start);
const preview = new Function('lay', 'sbLineCol', 'sbLabel', `
  const SB_LEVELS = [2];
  ${html.slice(start,end)}
  return (ctx,p) => sbPreviewStatus(p, drawSeabedPv(ctx,p,x=>x,y=>y,390,200,false));
`);
function status(lines, enabled=true){
  const noop = () => {};
  const ctx = {save:noop,restore:noop,beginPath:noop,moveTo:noop,lineTo:noop,stroke:noop};
  return preview(k=>k==='contours' && enabled,noop,noop)(ctx,{lines:{2:lines},m:{datum:'ODN'}});
}
test('empty pack, off-screen lines and disabled contours are distinct',()=>{
  assert.match(status([]),/venue package/);
  assert.match(status([[10,230,30,220]]),/this view/);
  assert.match(status([],false),/off/);
});
test('visible and crossing lines suppress the missing contour message',()=>{
  assert.equal(status([[10,20,30,40]]),'');
  assert.equal(status([[-20,90,420,90]]),'');
});
