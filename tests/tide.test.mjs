// Tide AUTO maths from index.html. Run: TZ=Europe/London node --test tests/
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('/* tide-auto:begin'), html.indexOf('/* tide-auto:end */'));
const T = new Function(code + '; return {streamAt, streamLeg, stHw, stEnd, stPrep, stModelT, hhmmLocal, moonSpring, diamondVec, stAdjust, tackStream, lrnKey, lrnStats, channelDiamonds, admFresh, admAlign, tsVec, directLeg, admFit, admPrep, admField, admDistTo, waterGrid, shoreFlow, gridCell, chPrep, chFlow, chRise};')();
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
  // counted from the server's fetch when that was earlier than this phone's download
  const fetched = '2026-12-08T05:30Z';
  assert.equal(T.admFresh({doc: {fetched}, got}, Z(fetched) + 23.9 * 3600000), true);
  assert.equal(T.admFresh({doc: {fetched}, got}, Z(fetched) + 24 * 3600000), false);
  assert.equal(T.admFresh({doc: {fetched: 'junk'}, got}, got + 23.9 * 3600000), true);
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

// ---- Admiralty as the truth: a bay with a shore to the north and a spit down the middle ----
// land: north of 51.79, and a spit at lon 0.995-1.005 from the shore down to 51.74
const bayWet = (lat, lon) => !(lat > 51.79 || (lat > 51.74 && lon > 0.995 && lon < 1.005));
function bayDoc(){
  const t0 = Z('2026-12-06T00:00Z'), hours = 30, pts = [], U = [], V = [];
  for (let la = 51.705; la < 51.79; la += 0.0135) for (let lo = 0.905; lo < 1.1; lo += 0.0217) if (bayWet(la, lo)) pts.push([+la.toFixed(4), +lo.toFixed(4)]);
  for (let h = 0; h < hours; h++) { const s = Math.sin(2*Math.PI*h/12.42); for (const p of pts) { U.push(Math.round(50*s)); V.push(0); } }   // model: east-west, 0.5 m/s
  const hw = []; for (let k = 0; k < 3; k++) hw.push({t: new Date(t0 + (3.1 + k*12.42)*3600000).toISOString().slice(0, 16) + 'Z', k: 'HW', h: 4});
  return {id: 'bay', t0: '2026-12-06T00:00Z', step: 3600, hours, pts, q: pts.map(() => 1), u: U, v: V, hw, warp: []};
}
// the "Admiralty" station: the model ×1.5, turned 20° anticlockwise, running 30 min ahead
function bayStation(lat, lon, n = 'A'){
  const T = [], d = [], r = [];
  for (let m = 60; m < 26*60; m += 30) {
    const t = Z('2026-12-06T00:00Z')/1000 + m*60, s = Math.sin(2*Math.PI*(m + 30)/60/12.42)*0.5*1.5;   // m/s along east, then turned
    const a = 20*Math.PI/180, x = s*Math.cos(a), y = s*Math.sin(a);
    T.push(t); d.push((Math.atan2(x, y)*180/Math.PI + 360) % 360); r.push(Math.hypot(x, y)/0.514444);
  }
  return {n, lat, lon, t: T, d, r};
}

test('Admiralty fit: gain, turn and time shift of the model at a station', () => {
  const doc = bayDoc(), f = T.admFit(doc, bayStation(51.75, 0.95));
  assert.ok(Math.abs(Math.hypot(f.g[0], f.g[1]) - 1.5) < 0.05, 'gain ' + Math.hypot(f.g[0], f.g[1]));
  assert.ok(Math.abs(Math.atan2(f.g[1], f.g[0])*180/Math.PI - 20) < 2, 'turn');
  assert.equal(f.tau, 1800);
  assert.ok(f.skill > 0.98);
});

test('Admiralty is exact at the station and shapes the model beyond it', () => {
  const doc = bayDoc(), G = T.waterGrid([0.9, 51.70, 1.1, 51.80], bayWet), st = bayStation(51.75, 0.95);
  const X = {doc, dia: [st], adm: T.admPrep(doc, [st], G), geo: G};
  const t = Z('2026-12-06T07:10Z'), at = T.stAdjust(T.streamAt(doc, 51.75, 0.95, t), 51.75, 0.95, t, X), tr = T.tsVec(st, t);
  assert.ok(Math.hypot(at.x - tr.x, at.y - tr.y) < 0.01, JSON.stringify([at, tr]));
  // 3 km away in open water (beyond the old 1.5 km diamond radius) it still follows the station's turn, not the raw model
  const p = T.stAdjust(T.streamAt(doc, 51.73, 0.93, t), 51.73, 0.93, t, X), raw = T.streamAt(doc, 51.73, 0.93, t);
  const ang = v => Math.atan2(v.y, v.x)*180/Math.PI;
  assert.ok(Math.abs(ang(raw)) < 1 || Math.abs(Math.abs(ang(raw)) - 180) < 1);
  assert.ok(Math.abs(Math.abs(ang(p)) - 20) < 6 || Math.abs(Math.abs(ang(p)) - 160) < 6, 'angle ' + ang(p));
});

test('corrections travel through water, not across the spit', () => {
  const doc = bayDoc(), G = T.waterGrid([0.9, 51.70, 1.1, 51.80], bayWet), A = T.admPrep(doc, [bayStation(51.77, 0.985)], G);
  const across = T.admDistTo(A, G, null, 0, 51.77, 1.015), straight = 2100;   // ~2 km as the crow flies, over the spit
  assert.ok(across > 5000, 'through water ' + across);
  const sameSide = T.admDistTo(A, G, null, 0, 51.77, 0.955);
  assert.ok(sameSide < straight + 400, 'same side ' + sameSide);
});

test('near the shore the stream runs along it, not into it', () => {
  const G = T.waterGrid([0.9, 51.70, 1.1, 51.80], bayWet);
  const into = {x: 0.3, y: 0.4};                                  // heading north-east, towards the north shore
  const atShore = T.shoreFlow(G, into, 51.7895, 0.93), mid = T.shoreFlow(G, into, 51.7885, 0.93), offshore = T.shoreFlow(G, into, 51.75, 0.93);
  assert.ok(atShore.y < 0.02 && Math.abs(atShore.x - 0.3) < 0.02, JSON.stringify(atShore));   // along the shore at the waterline
  assert.ok(mid.y > atShore.y && mid.y < 0.4, JSON.stringify(mid));                           // partly, ~150 m out
  assert.deepEqual(offshore, into);
  const away = {x: 0, y: -0.4};                                   // leaving the shore is left alone
  assert.deepEqual(T.shoreFlow(G, away, 51.7895, 0.93), away);
});

// a sea to the south and a river about 280 m wide running 6 km north from it; the model only has points at sea
const rivWet = (lat, lon) => lat < 51.78 || (lat < 51.84 && lon > 0.998 && lon < 1.002);
function rivDoc(dir = 90){   // model stream along `dir` °T, 0.5 m/s at its peak; HW 03:00, LW 09:12, HW 15:25...
  const t0 = Z('2026-12-06T00:00Z'), hours = 30, pts = [], U = [], V = [], a = dir*Math.PI/180;
  for (let la = 51.745; la < 51.78; la += 0.0135) for (let lo = 0.955; lo < 1.05; lo += 0.0217) pts.push([+la.toFixed(4), +lo.toFixed(4)]);
  for (let h = 0; h < hours; h++) { const s = Math.cos(2*Math.PI*(h - 0)/12.42); for (const p of pts) { U.push(Math.round(50*s*Math.sin(a))); V.push(Math.round(50*s*Math.cos(a))); } }
  const hw = []; for (let k = -1; k < 3; k++) { hw.push({t: new Date(t0 + (3 + k*12.42)*3600000).toISOString().slice(0, 16) + 'Z', k: 'HW', h: 2}); hw.push({t: new Date(t0 + (9.21 + k*12.42)*3600000).toISOString().slice(0, 16) + 'Z', k: 'LW', h: -2}); }
  return {id: 'riv', t0: '2026-12-06T00:00Z', step: 3600, hours, pts, q: pts.map(() => 1), u: U, v: V, hw, warp: []};
}
function rivX(doc){ const G = T.waterGrid([0.95, 51.74, 1.05, 51.85], rivWet); T.chPrep(G, doc.pts); return {doc, dia: [], geo: G}; }

test('rivers: the flood runs up, the ebb runs out, timed from high and low water', () => {
  const doc = rivDoc(90), X = rivX(doc);   // the model runs across the mouth, so the turn comes from HW and LW
  assert.ok(X.geo.chPts.length >= 8, 'arrow points up the river');
  assert.equal(T.chFlow(X, 51.76, 1.0, Z('2026-12-06T00:00Z')), null);   // open sea: the model as it is
  const fl = T.chFlow(X, 51.82, 1.0, Z('2026-12-06T00:05Z')), eb = T.chFlow(X, 51.82, 1.0, Z('2026-12-06T06:10Z'));
  assert.equal(fl.kind, 'flood'); assert.equal(eb.kind, 'ebb');
  assert.ok(fl.v.y > 0.3 && Math.abs(fl.v.x) < 0.05, JSON.stringify(fl));   // up the river (north), near the mouth's peak
  assert.ok(eb.v.y < -0.3 && Math.abs(eb.v.x) < 0.05, JSON.stringify(eb));
  assert.ok(fl.lag > 300 && fl.lag < 1200, 'later up the river: ' + fl.lag);
  const slack = T.chFlow(X, 51.82, 1.0, Z('2026-12-06T03:06Z'));             // HW at the mouth, reached ~6 min later up here
  assert.ok(Math.hypot(slack.v.x, slack.v.y) < 0.05, JSON.stringify(slack));
  // no model value up the river: stAdjust still gives the channel stream when asked to (the arrows up the channel)
  const v = T.stAdjust(T.streamAt(doc, 51.82, 1.0, Z('2026-12-06T00:05Z')), 51.82, 1.0, Z('2026-12-06T00:05Z'), {...X, chAll: true});
  assert.ok(v && v.y > 0.3, JSON.stringify(v));
});

test('rivers: when the arrows at the mouth point up the river, they set the timing', () => {
  const doc = rivDoc(0), X = rivX(doc);   // model runs north into the river, peaking at 00:00 and turning at 03:06
  const a = T.chFlow(X, 51.82, 1.0, Z('2026-12-06T02:30Z'));   // the table says flooding; the mouth says flood, just
  assert.equal(a.kind, 'flood');
  const b = T.chFlow(X, 51.82, 1.0, Z('2026-12-06T03:50Z'));   // the mouth has turned to the ebb (with its lag)
  assert.equal(b.kind, 'ebb'); assert.ok(b.v.y < 0);
});
