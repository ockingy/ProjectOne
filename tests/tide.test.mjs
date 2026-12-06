// Tide AUTO maths from index.html. Run: TZ=Europe/London node --test tests/
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('/* tide-auto:begin'), html.indexOf('/* tide-auto:end */'));
const T = new Function(code + '; return {streamAt, streamLeg, stHw, stEnd, stPrep, stModelT, hhmmLocal};')();
const Z = s => Date.parse(s);

// two model points 1.5 km apart; hourly stream from t0
function doc({t0 = '2026-12-06T00:00Z', hours = 6, u = h => [50, 50], v = h => [0, 0], warp = [], hw = []} = {}) {
  const U = [], V = [];
  for (let h = 0; h < hours; h++) { U.push(...u(h)); V.push(...v(h)); }
  return {id: 'x', t0, step: 3600, hours, pts: [[51.80, 1.00], [51.80, 1.0217]], q: [1, 1], u: U, v: V, warp, hw, ref: 'Brightlingsea'};
}

test('interpolates in time and gives m/s', () => {
  const d = doc({u: h => [h * 10, h * 10]});
  const s = T.streamAt(d, 51.80, 1.00, Z('2026-12-06T02:30Z'));
  assert.ok(Math.abs(s.x - 0.25) < 1e-9);
  assert.equal(s.y, 0);
});

test('inverse-distance weighting between points', () => {
  const d = doc({u: () => [0, 100]});
  const mid = T.streamAt(d, 51.80, 1.01085, Z('2026-12-06T01:00Z'));
  assert.ok(Math.abs(mid.x - 0.5) < 0.01);
  const near = T.streamAt(d, 51.80, 1.0005, Z('2026-12-06T01:00Z'));
  assert.ok(near.x < 0.05);
});

test('null outside the model area or after the forecast', () => {
  const d = doc();
  assert.equal(T.streamAt(d, 51.90, 1.00, Z('2026-12-06T01:00Z')), null);
  assert.equal(T.streamAt(d, 51.80, 1.00, Z('2026-12-06T05:30Z')), null);
  assert.equal(T.streamAt(d, 51.80, 1.00, Z('2026-12-05T23:00Z')), null);
});

test('time warp: corrected HW maps back to model HW, stretched between', () => {
  // model HW 02:00 corrected to 02:17 (+17), model LW 08:00 corrected to 08:06 (+6)
  const warp = [[Z('2026-12-06T02:00Z') / 1000, Z('2026-12-06T02:17Z') / 1000], [Z('2026-12-06T08:00Z') / 1000, Z('2026-12-06T08:06Z') / 1000]];
  const P = T.stPrep(doc({warp, hours: 12}));
  assert.equal(T.stModelT(P, Z('2026-12-06T02:17Z')), Z('2026-12-06T02:00Z'));
  assert.equal(T.stModelT(P, Z('2026-12-06T08:06Z')), Z('2026-12-06T08:00Z'));
  const mid = T.stModelT(P, Z('2026-12-06T05:11:30Z'));
  assert.equal(mid, Z('2026-12-06T05:00Z'));
  assert.equal(T.stModelT(P, Z('2026-12-06T01:00Z')), Z('2026-12-06T00:43Z'));   // before the first knot: first shift
});

test('leg average samples along the leg', () => {
  const d = doc({u: () => [0, 100]});
  const s = T.streamLeg(d, {lat: 51.80, lon: 1.00}, {lat: 51.80, lon: 1.0217}, Z('2026-12-06T01:00Z'));
  assert.ok(Math.abs(s.x - 0.5) < 0.02);
});

test('nearest high water and hours from it', () => {
  const d = doc({hw: [{k: 'HW', t: '2026-12-06T09:48Z', h: 1.6}, {k: 'LW', t: '2026-12-06T16:19Z', h: -2.4}, {k: 'HW', t: '2026-12-06T22:34Z', h: 1.5}]});
  const h = T.stHw(d, Z('2026-12-06T11:18Z'));
  assert.equal(h.t, Z('2026-12-06T09:48Z'));
  assert.equal(h.hrs, 1.5);
});

test('BST changeover: data stays in UTC, the clock shows local time', () => {
  assert.equal(process.env.TZ, 'Europe/London', 'run with TZ=Europe/London');
  // clocks go forward at 01:00 UTC on Sunday 29 March 2026
  assert.equal(T.hhmmLocal(Z('2026-03-28T09:57Z')), '09:57');   // GMT
  assert.equal(T.hhmmLocal(Z('2026-03-29T00:30Z')), '00:30');   // still GMT
  assert.equal(T.hhmmLocal(Z('2026-03-29T01:30Z')), '02:30');   // BST
  assert.equal(T.hhmmLocal(Z('2026-03-29T10:30Z')), '11:30');
  assert.equal(T.hhmmLocal(Z('2026-10-25T01:30Z')), '01:30');   // back to GMT on 25 October
  // the stream is continuous across the change: no hour is skipped or repeated
  const d = doc({t0: '2026-03-29T00:00Z', u: h => [h * 10, h * 10]});
  for (const [t, want] of [['2026-03-29T00:30Z', 0.05], ['2026-03-29T01:00Z', 0.10], ['2026-03-29T01:30Z', 0.15], ['2026-03-29T02:00Z', 0.20]])
    assert.ok(Math.abs(T.streamAt(d, 51.80, 1.00, Z(t)).x - want) < 1e-9, t);
  // HW in the file at 09:57Z on the 29th is 10:57 on the phone
  const h = T.stHw(doc({t0: '2026-03-29T00:00Z', hw: [{k: 'HW', t: '2026-03-29T09:57Z', h: 1.5}]}), Z('2026-03-29T09:00Z'));
  assert.equal(T.hhmmLocal(h.t), '10:57');
});
