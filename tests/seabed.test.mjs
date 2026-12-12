// Seabed preview decoding in app/index.html: UTM to lat/lon, the pack contract, int16 byte order, contour lines.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';

const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('/* seabed:begin */'), html.indexOf('/* seabed:end */'));
const B = new Function(code + '; return {utmInv, sbCheck, sbElev, sbLines, sbBand, sbAffine, SB_LEVELS};')();

// expected values from pyproj (EPSG:326zz -> EPSG:4326)
const known = [[30, 598500, 5614000, -1.60611024, 50.66950051], [30, 641400, 5636200, -0.99083125, 50.86018168],
               [31, 333000, 5730000, 0.58355358, 51.69607554], [31, 380000, 5752000, 1.25561124, 51.90580966]];
test('UTM to lat/lon matches pyproj within 0.1 m (Solent zone 30, Brightlingsea zone 31)', () => {
  for (const [z, E, N, lon, lat] of known) {
    const p = B.utmInv(E, N, z);
    assert.ok(Math.abs(p.lat - lat)*111195 < 0.1, `lat ${z} ${E}`);
    assert.ok(Math.abs(p.lon - lon)*111195*Math.cos(lat*Math.PI/180) < 0.1, `lon ${z} ${E}`);
  }
});

const V = 'a'.repeat(64);
const ptr = {schema:1, venue:'solent', version:V, manifest:V + '/manifest.json', manifest_sha256:'b'.repeat(64), status:'experimental'};
const man = () => ({version:V, venue:'solent', schema:1, status:'experimental', datum:'LAT', positive:'up', step_m:100, row_order:'south_to_north',
  registration:'cell_center', elevation_encoding:'int16_le', scale_m:0.1, nodata:-32768, epsg:32630, nx:3, ny:2, x0:598500, y0:5614000,
  files:{'elevation.i16.gz':{bytes:10, sha256:'c'.repeat(64)}, 'contours.json.gz':{bytes:10, sha256:'d'.repeat(64)}}});
test('accepts the pipeline contract and refuses anything else', () => {
  assert.equal(B.sbCheck(ptr, man(), 'solent'), null);
  assert.equal(B.sbCheck(ptr, null, 'solent'), null);
  assert.equal(B.sbCheck(ptr, man(), 'poole'), 'pointer');
  assert.equal(B.sbCheck({...ptr, version:'../x'}, null, 'solent'), 'pointer');
  for (const [k, v] of [['datum', 'MSL'], ['epsg', 27700], ['epsg', 32730], ['row_order', 'north_to_south'], ['step_m', 50], ['nx', 3000000], ['scale_m', 1], ['status', 'validated']])
    assert.equal(B.sbCheck(ptr, {...man(), [k]:v}, 'solent'), 'manifest', k);
  assert.equal(B.sbCheck(ptr, {...man(), files:{}}, 'solent'), 'files');
});

test('elevation is little-endian decimetres, missing stays missing', () => {
  const m = man(), raw = new Uint8Array(12), dv = new DataView(raw.buffer);
  [-25, 0, 12, -32768, -1234, 300].forEach((v, i) => dv.setInt16(2*i, v, true));
  const z = Array.from(B.sbElev(raw, m));
  assert.deepEqual(z.map(v => Number.isNaN(v) ? 'x' : Math.round(v*10)/10), [-2.5, 0, 1.2, 'x', -123.4, 30]);
  assert.throws(() => B.sbElev(new Uint8Array(10), m));
});

test('depth bands: 0-2 m lightest, above LAT apart, missing clear', () => {
  assert.equal(B.sbBand(NaN), null);
  assert.deepEqual(B.sbBand(1), [184, 182, 161]);
  assert.deepEqual(B.sbBand(-1), [189, 231, 219]);
  assert.deepEqual(B.sbBand(-25), [24, 60, 88]);
});

test('contour metres from the grid origin become lat/lon; outside the grid is refused', () => {
  const m = man(), L = B.sbLines({schema:1, levels:{'2':[[[0, 0], [300, 200]]]}}, m);
  assert.deepEqual(B.SB_LEVELS, [2, 5, 10, 20, 30, 50]);
  assert.equal(L[2].length, 1); assert.equal(L[5].length, 0);
  assert.ok(Math.abs(L[2][0][0] - known[0][3]) < 1e-6 && Math.abs(L[2][0][1] - known[0][4]) < 1e-6);
  assert.ok(L[2][0][3] > L[2][0][1], 'north is up');
  assert.throws(() => B.sbLines({schema:1, levels:{'2':[[[0, 0], [301, 0]]]}}, m));
  assert.throws(() => B.sbLines({schema:2, levels:{}}, m));
});

test('the shading affine puts grid cells where the projection does (within 5 m, a twentieth of a cell, 5 km away)', () => {
  const m = {...man(), nx:429, ny:222}, R = 6371000, D = Math.PI/180, ref = B.utmInv(620000, 5625000, 30);
  const F = (lat, lon) => ({x:(lon - ref.lon)*D*R*Math.cos(ref.lat*D), y:(lat - ref.lat)*D*R});
  const A = B.sbAffine(m, F, 21500, 11000);
  for (const [gx, gy] of [[21500, 11000], [24000, 13000], [18000, 8500]]) {
    const p = B.utmInv(m.x0 + gx, m.y0 + gy, 30), t = F(p.lat, p.lon);
    const x = A.a*gx + A.c*gy + A.e, y = A.b*gx + A.d*gy + A.f;
    assert.ok(Math.hypot(x - t.x, y - t.y) < 5, `${gx},${gy}: ${Math.hypot(x - t.x, y - t.y)}`);
  }
});

test('the app script still parses (a typo here stops the whole app)', () => {
  const src = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
  assert.doesNotThrow(() => new Function(src));
});

test('ODN preview requires distinct pack identity, attribution and matching contour datum', () => {
  const p = {...ptr, venue:'solent-odn'};
  const m = {...man(), venue:'solent-odn', base_venue:'solent', datum:'ODN', source:'EA SurfZone DEM 2019',
    credit:'© Environment Agency copyright and/or database right 2019. All rights reserved.',
    licence:'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/', validated_for_navigation:false};
  assert.equal(B.sbCheck(p,m,'solent-odn'),null);
  assert.equal(B.sbCheck(p,{...m,datum:'LAT'},'solent-odn'),'manifest');
  assert.equal(B.sbCheck(ptr,{...man(),datum:'ODN'},'solent'),'manifest');
  assert.equal(B.sbCheck(p,{...m,base_venue:'brightlingsea'},'solent-odn'),'survey');
  assert.equal(B.sbCheck(p,{...m,credit:''},'solent-odn'),'survey');
  assert.throws(()=>B.sbLines({schema:1,level_unit:'metres below LAT',levels:{}},m));
  assert.doesNotThrow(()=>B.sbLines({schema:1,level_unit:'metres below ODN',levels:{}},m));
});

test('app SURVEY_VENUES matches data/survey-venues.json and every venue has a reviewed pack', () => {
  const m = html.match(/const SURVEY_VENUES = new Set\((\[[^\]]*\])\)/);
  assert.ok(m, 'SURVEY_VENUES missing');
  const app = JSON.parse(m[1].replace(/'/g, '"')).sort();
  const listed = JSON.parse(readFileSync(new URL('../data/survey-venues.json', import.meta.url), 'utf8')).venues.slice().sort();
  assert.deepEqual(app, listed);
  for (const v of listed) assert.ok(existsSync(new URL(`../data/survey-packs/bathymetry/${v}-odn/latest.json`, import.meta.url)), v);
});
