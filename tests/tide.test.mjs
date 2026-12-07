// Tide AUTO maths from index.html. Run: TZ=Europe/London node --test tests/
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('/* tide-auto:begin'), html.indexOf('/* tide-auto:end */'));
const T = new Function(code + '; return {streamAt, streamLeg, stHw, stEnd, stPrep, stModelT, hhmmLocal, moonSpring, diamondVec, stAdjust, tackStream, lrnKey, lrnStats, channelDiamonds, admFresh, admAlign, tsVec, directLeg};')();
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

// a diamond: 090° at HW-6 .. 270° at HW+6, spring 2 kn, neap 1 kn
const DIA = {n: 'A', lat: 51.80, lon: 1.00, o: 0, r: Array.from({length: 13}, (_, i) => [i < 6 ? 90 : 270, 2, 1])};
const kn = v => Math.hypot(v.x, v.y) / 0.514444;

test('moon: springs just after new moon, neaps a week later', () => {
  // new moon 9 Dec 2026 00:52Z, full moon 24 Dec 2026
  assert.ok(T.moonSpring(Z('2026-12-10T12:00Z')) > 0.95);
  assert.ok(T.moonSpring(Z('2026-12-17T12:00Z')) < 0.1);
  assert.ok(T.moonSpring(Z('2026-12-25T12:00Z')) > 0.9);
});

test('diamond: rows by hour from HW, springs to neaps, chart HW offset', () => {
  const a = T.diamondVec(DIA, -3, 1);
  assert.ok(Math.abs(kn(a) - 2) < 1e-6 && a.x > 0);
  assert.ok(Math.abs(kn(T.diamondVec(DIA, 2, 0)) - 1) < 1e-6);
  assert.ok(Math.abs(kn(T.diamondVec(DIA, 2, 0.5)) - 1.5) < 1e-6);
  assert.ok(T.diamondVec(DIA, 3, 1).x < 0);
  // chart diamonds referred to a port whose HW is 2 h later: venue HW is chart HW-2
  assert.ok(T.diamondVec({...DIA, o: 120}, 0, 1).x > 0);
  assert.ok(T.diamondVec(DIA, 0, 1).x < 0);
  assert.equal(T.diamondVec({...DIA, r: Array(13).fill([null, null, null])}, 0, 1), null);
});

test('diamonds blend in near them and fade out by 1.5 km', () => {
  const d = doc({u: () => [0, 0], v: () => [50, 50], hours: 12, hw: [{k: 'HW', t: '2026-12-06T06:00Z', h: 2}]});
  const t = Z('2026-12-06T03:00Z'), X = {doc: d, dia: [DIA]};
  const m = T.streamAt(d, 51.80, 1.00, t);
  const at = T.stAdjust(m, 51.80, 1.00, t, X);
  assert.ok(at.x > 0.4 && Math.abs(at.y) < 1e-9);          // all diamond at its own spot
  const half = T.stAdjust(m, 51.80, 1.0109, t, X);         // ~750 m east: half and half
  assert.ok(Math.abs(half.y - 0.25) < 0.02);
  const far = T.stAdjust(T.streamAt(d, 51.80, 1.03, t), 51.80, 1.03, t, X);
  assert.ok(Math.abs(far.x) < 1e-9 && Math.abs(far.y - 0.5) < 1e-9);
  assert.deepEqual(T.stAdjust(m, 51.80, 1.00, t, null), m);
  // through streamLeg
  const leg = T.streamLeg(d, {lat: 51.80, lon: 1.00}, {lat: 51.80, lon: 1.00}, t, 5, X);
  assert.ok(leg.x > 0.4);
});

test('learned correction only once trusted: 8 readings, 3 days, agreeing', () => {
  const d = doc({u: () => [0, 0], v: () => [50, 50], hours: 12, hw: [{k: 'HW', t: '2026-12-06T06:00Z', h: 2}]});
  const t = Z('2026-12-06T03:00Z'), key = T.lrnKey(51.80, 1.00, -3);
  const smp = (day, ox) => [Z('2026-12-0' + day + 'T03:00Z') / 1000, ox, 50, 0, 50];   // seen 0.2 m/s east more than expected
  const few = [1, 1, 1, 2, 2, 2, 2, 2].map(dd => smp(dd, 20));
  assert.equal(T.lrnStats(few).w, 0);                                                       // only 2 days
  const ok = [1, 1, 2, 2, 3, 3, 4, 4].map(dd => smp(dd, 20));
  const st = T.lrnStats(ok);
  assert.ok(st.w > 0 && Math.abs(st.x - 0.2) < 1e-9 && st.days === 4);
  const noisy = [1, 1, 2, 2, 3, 3, 4, 4].map((dd, i) => smp(dd, i % 2 ? 60 : -20));
  assert.equal(T.lrnStats(noisy).w, 0);                                                      // spread over 0.3 kn
  const m = T.streamAt(d, 51.80, 1.00, t), out = T.stAdjust(m, 51.80, 1.00, t, {doc: d, learn: {[key]: ok}});
  assert.ok(Math.abs(out.x - 0.2*st.w) < 1e-9);
  assert.equal(T.stAdjust(m, 51.80, 1.00, t, {doc: d, learn: {[key]: ok}, noLearn: true}).x, 0);
});

test('tack pair: stream, boat speed and wind from two ground velocities', () => {
  const A = 84, w = 225, vb = 2.5, s = {x: 0.3, y: -0.4}, r = Math.PI / 180;
  const vel = c => ({x: vb * Math.sin(c * r) + s.x, y: vb * Math.cos(c * r) + s.y});
  const o = T.tackStream(vel(w + A / 2), vel(w - A / 2), A);
  assert.ok(Math.abs(o.s.x - 0.3) < 1e-9 && Math.abs(o.s.y + 0.4) < 1e-9);
  assert.ok(Math.abs(o.vb - 2.5) < 1e-9 && Math.abs(o.w - 225) < 1e-9);
  // a tacking angle 6° out moves the answer only a little
  const e = T.tackStream(vel(w + A / 2), vel(w - A / 2), 90);
  assert.ok(Math.hypot(e.s.x - 0.3, e.s.y + 0.4) < 0.25);
  assert.equal(T.tackStream({x: 1, y: 1}, {x: 1.1, y: 1}, 84), null);
});

test('channel: flood follows the line up the river, ebb back down, narrow reach', () => {
  // sea end at the south, a bend to the north-west
  const line = [[51.770, 1.000], [51.780, 1.000], [51.786, 0.990]];
  const ch = T.channelDiamonds(line, {g: 'Colne', sp: 2, np: 1});
  assert.ok(ch.length >= 4 && ch.every(d => d.rad === 500 && d.g === 'Colne'));
  assert.equal(ch[0].r[3][0], 0);            // HW-3 flood runs north on the first leg
  assert.equal(ch[0].r[9][0], 180);          // HW+3 ebb runs south
  assert.equal(ch[0].r[3][1], 2);
  assert.equal(ch[0].r[6][1], 0);            // slack at HW
  const bend = ch[ch.length - 1];
  assert.ok(bend.r[3][0] > 300 && bend.r[3][0] < 340);   // north-west up the bend
  // 600 m off the line the channel no longer counts
  const d = doc({u: () => [0, 0], v: () => [50, 50], hours: 12, hw: [{k: 'HW', t: '2026-12-06T06:00Z', h: 2}]});
  const t = Z('2026-12-06T03:00Z'), X = {doc: d, dia: ch};
  const off = T.stAdjust({x: 0, y: 0.5}, 51.775, 1.010, t, X);
  assert.deepEqual(off, {x: 0, y: 0.5});
});

// ADMIRALTY data (behind ADM_ON)
test('admiralty data is fresh for 24 hours only', () => {
  const got = Z('2026-12-08T06:00Z');
  assert.equal(T.admFresh({doc: {}, got}, got + 23.9 * 3600000), true);
  assert.equal(T.admFresh({doc: {}, got}, got + 24 * 3600000), false);
  assert.equal(T.admFresh(null, got), false);
});

test('model high and low waters take the Admiralty times', () => {
  const model = [{k: 'HW', t: '2026-12-08T09:30Z', h: 1.4}, {k: 'LW', t: '2026-12-08T15:40Z', h: -1.3}];
  const table = [{k: 'LW', t: '2026-12-08T03:20Z', h: 0.4}, {k: 'HW', t: '2026-12-08T09:47Z', h: 4.9}, {k: 'LW', t: '2026-12-08T15:52Z', h: 0.5}];
  const {warp, hw} = T.admAlign(model, table);
  assert.deepEqual(hw.map(x => x.t), ['2026-12-08T09:47Z', '2026-12-08T15:52Z']);
  assert.equal(warp[0][1] - warp[0][0], 17 * 60);
  assert.equal(hw[0].h, 1.4);   // heights stay the model's
});

test('a far-off table time is not matched', () => {
  const {warp} = T.admAlign([{k: 'HW', t: '2026-12-08T09:30Z'}], [{k: 'HW', t: '2026-12-08T13:00Z'}]);
  assert.equal(warp.length, 0);
});

test('stream station interpolates set and rate in time', () => {
  const t0 = Z('2026-12-08T00:00Z') / 1000;
  const dm = {t: [t0, t0 + 3600], d: [90, 90], r: [1, 2]};
  const v = T.tsVec(dm, Z('2026-12-08T00:30Z'));
  assert.ok(Math.abs(v.x - 1.5 * 0.514444) < 1e-9);
  assert.ok(Math.abs(v.y) < 1e-9);
  assert.equal(T.tsVec(dm, Z('2026-12-08T02:00Z')), null);
});

test('an Admiralty stream station overrides the model where it sits', () => {
  const t0 = Z('2026-12-06T00:00Z') / 1000;
  const d = doc({hours: 6, hw: [{k: 'HW', t: '2026-12-06T03:00Z'}]});
  const dm = {n: 'A', lat: 51.80, lon: 1.00, t: [t0, t0 + 6 * 3600], d: [0, 0], r: [2, 2]};
  const v = T.stAdjust({x: 0.5, y: 0}, 51.80, 1.00, Z('2026-12-06T02:00Z'), {doc: d, dia: [dm], learn: null});
  assert.ok(Math.abs(v.x) < 1e-9);
  assert.ok(Math.abs(v.y - 2 * 0.514444) < 1e-9);
});

test('direct leg: a beat, a reach or a run to Mark 1', () => {
  // wind from 0°, tacking angle 90°: close-hauled is 45° off the wind
  assert.equal(T.directLeg(0, 0, 90, 2.5, null).kind, 'UP');      // mark dead upwind
  assert.equal(T.directLeg(50, 0, 90, 2.5, null).kind, 'UP');     // just layable: still treat as a beat
  const r = T.directLeg(90, 0, 90, 2.5, null);                     // beam reach from the line to the mark
  assert.equal(r.kind, 'REACH'); assert.ok(Math.abs(r.h - 90) < 1e-9); assert.ok(Math.abs(r.twa - 90) < 1e-9);
  assert.equal(T.directLeg(180, 0, 90, 2.5, null).kind, 'RUN');
  // 1 kn of tide setting south on a reach east: steer up (left, north of east) to hold the line
  const t = T.directLeg(90, 0, 90, 2.5, {x: 0, y: -0.5144});
  assert.ok(t.h < 90 && t.h > 75, String(t.h));
  // the same tide pushes a 60° course to the mark up into 'can't lay it'
  assert.equal(T.directLeg(60, 0, 90, 2.5, null).kind, 'REACH');
  assert.equal(T.directLeg(60, 0, 90, 2.5, {x: 0.5, y: -0.3}).kind, 'UP');   // tide setting you right of the line
});
