import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const html = read('app/index.html');
const datum = JSON.parse(read('app/depth-datum.js').match(/window\.DEPTH_DATUM = (\{.*\});/)[1]);
const ports = JSON.parse(read('data/datum/ports.json')).ports;
const check = JSON.parse(read('data/datum/emodnet-check.json'));
test('app datum file matches the reviewed port table and EMODnet check', () => {
  assert.deepEqual(datum.ports, ports.map(p => [p[1], p[2], p[3]]));
  for (const p of ports) assert.ok(p[3] < 0 && p[3] > -7, p[0]);
  const st = s => Object.entries(check.venues).filter(([, r]) => r.status === s).map(([k]) => k).sort();
  assert.deepEqual(datum.failed, st('failed'));
  assert.deepEqual(datum.checked, st('checked'));
  assert.ok(datum.failed.includes('brighton') && datum.failed.includes('bridlington'));
});
test('app chart-datum offset equals data/datum/build.py (IDW, 3 ports, power 2)', () => {
  const src = html.slice(html.indexOf('function cdOff('), html.indexOf('// Saving a venue also fetches'));
  const cdOff = new Function('window', 'DEPTH_DATUM', 'D2R', src + ';return cdOff')({DEPTH_DATUM:datum}, datum, Math.PI/180);
  // expected values from python data/datum/build.py offset()
  for (const [la, lo, want] of [[50.77, -1.30, -2.658], [50.69, -1.95, -1.411], [50.81, -0.13, -3.473], [54.15, -0.2, -3.293], [51.5, -2.9, -6.003]])
    assert.ok(Math.abs(cdOff(la, lo) - want) < 0.002, `${la},${lo}: ${cdOff(la, lo)}`);
});
test('survey rasters are converted to chart datum before drawing', () => {
  const src = html.slice(html.indexOf('async function surveyRaster('), html.indexOf('// March only between'));
  assert.match(src, /grid\[i\]=Math\.max\(-32767,Math\.min\(32767,grid\[i\]-o\)\)/);
  assert.ok(!html.includes("sbLabel(ctx,lv+'m ODN↓'"));
});
