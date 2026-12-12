"""Build the land detail for the venue maps: venues/detail/<id>.json.

Towns and villages, main roads, built-up areas, sailing clubs and marinas from OpenStreetMap (Overpass API),
so the race map shows where you are on land and not just a blank shore. ODbL: "(c) OpenStreetMap contributors".
The app loads the file next to the venue map and keeps it in the same offline cache.

Usage: python data/build_detail.py [venue ids, comma separated; empty or "all" = every venue]
Runs from .github/workflows/venues.yml (by hand with part=detail, and on the first weekly run of each month).
Needs: shapely, requests.

File format (coordinates are integers in 1e-5 degrees, each line or ring delta-encoded: x0, y0, dx1, dy1, ...):
  places: [[name, rank, lon, lat]]   rank 1 city, 2 town, 3 village, 4 hamlet or suburb
  roads:  [[class, line]]            class 1 motorway/trunk, 2 primary, 3 secondary, 4 tertiary
  built:  [[outer ring, holes...]]   built-up land (residential, commercial, industrial, retail), merged into blobs
  pois:   [[kind, name, lon, lat]]   kind "c" sailing club, "m" marina
"""
import json, os, re, sys, time
import requests
from shapely.geometry import box, LineString, Polygon, MultiLineString
from shapely.ops import unary_union, linemerge

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'venues', 'detail')
OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
UA = {'User-Agent': 'SailHack-venue-builder/1.0 (sailing race app; monthly job)'}
CLUB_NAME = re.compile(r'(sailing|yacht|boat|cruising) club|\b(SC|YC)\b', re.I)
RANK = {'city': 1, 'town': 2, 'village': 3, 'hamlet': 4, 'suburb': 4}
ROAD = {'motorway': 1, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4}
ROAD_TOL = 0.00008     # ~9 m north-south: plenty for a map you look at from 1-20 km across
BUILT_TOL = 0.00012
BUILT_GAP = 0.0004     # close gaps of ~40 m between housing estates so a town reads as one area
BUILT_MIN = 4e-7       # drop built-up specks under ~0.3 ha
MAX_BYTES = 200_000    # over this, drop tertiary roads, then small villages' built-up specks
BUDGET = float(os.environ.get('DETAIL_BUDGET_S', 40 * 60))
T0 = time.time()


def query(bbox):
    w, s, e, n = bbox
    return (f'[out:json][timeout:150][bbox:{s},{w},{n},{e}];'
            'node[place~"^(city|town|village|hamlet|suburb)$"][name];out;'
            'way[highway~"^(motorway|trunk|primary|secondary|tertiary)$"];out tags geom;'
            'way[landuse~"^(residential|commercial|industrial|retail)$"];out geom;'
            '(nwr[club=sailing][name];nwr[sport=sailing][name];nwr[leisure=marina][name];);out center tags;')


def overpass(bbox, attempts=4):
    q = query(bbox)
    for attempt in range(attempts):
        if time.time() - T0 > BUDGET:
            raise RuntimeError('time budget used up')
        try:
            r = requests.post(OVERPASS[attempt % len(OVERPASS)], data={'data': q}, headers=UA, timeout=200)
            r.raise_for_status()
            js = r.json()
            if js.get('remark'):
                raise RuntimeError(js['remark'][:120])
            return js['elements']
        except Exception as ex:
            print('  overpass retry', attempt + 1, str(ex)[:120])
            time.sleep(15 * (attempt + 1))
    raise RuntimeError('Overpass failed')


def enc(coords):
    """[(lon, lat), ...] -> [x0, y0, dx, dy, ...] in 1e-5 degrees, repeated points dropped."""
    out, px, py = [], None, None
    for lon, lat in coords:
        x, y = round(lon * 1e5), round(lat * 1e5)
        if px is None:
            out += [x, y]
        elif (x, y) != (px, py):
            out += [x - px, y - py]
        else:
            continue
        px, py = x, y
    return out


def lines_of(g):
    if g.is_empty:
        return []
    if isinstance(g, LineString):
        return [g]
    return [x for x in getattr(g, 'geoms', []) if isinstance(x, LineString)] + \
           [y for x in getattr(g, 'geoms', []) if isinstance(x, MultiLineString) for y in x.geoms]


def polys_of(g):
    if isinstance(g, Polygon):
        return [g]
    return [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon)]


def build(v):
    clip = box(*v['bbox'])
    els = overpass(v['bbox'])
    places, roads, built, pois, seen = [], {}, [], [], set()
    for el in els:
        t = el.get('tags', {})
        if el['type'] == 'node' and t.get('place') in RANK:
            places.append([t['name'], RANK[t['place']], round(el['lon'] * 1e5), round(el['lat'] * 1e5)])
        elif el['type'] == 'way' and t.get('highway') in ROAD and len(el.get('geometry', [])) > 1:
            roads.setdefault(ROAD[t['highway']], []).append(LineString([(p['lon'], p['lat']) for p in el['geometry']]))
        elif el['type'] == 'way' and t.get('landuse') and len(el.get('geometry', [])) > 3:
            pg = Polygon([(p['lon'], p['lat']) for p in el['geometry']]).buffer(0)
            if not pg.is_empty:
                built.append(pg)
        elif t.get('name') and (t.get('club') == 'sailing' or t.get('sport') == 'sailing' or t.get('leisure') == 'marina'):
            c = el.get('center') or el
            if 'lat' not in c:
                continue
            club = t.get('club') == 'sailing' or t.get('sport') == 'sailing' or CLUB_NAME.search(t['name'])
            kind = 'c' if club else 'm'
            key = (kind, t['name'])
            if key in seen:
                continue
            seen.add(key)
            pois.append([kind, t['name'], round(c['lon'] * 1e5), round(c['lat'] * 1e5)])
    road_out = []
    for cls in sorted(roads):
        u = unary_union(roads[cls])
        merged = (linemerge(u) if isinstance(u, MultiLineString) else u).intersection(clip).simplify(ROAD_TOL, preserve_topology=False)
        for ln in lines_of(merged):
            if ln.length > 0.0002:
                road_out.append([cls, enc(ln.coords)])
    built_out = []
    if built:
        g = unary_union(built).buffer(BUILT_GAP, 2).buffer(-BUILT_GAP, 2).intersection(clip).simplify(BUILT_TOL, preserve_topology=True)
        for p in sorted(polys_of(g), key=lambda p: -p.area):
            if p.area >= BUILT_MIN:
                built_out.append([enc(p.exterior.coords)] + [enc(i.coords) for i in p.interiors if Polygon(i).area >= BUILT_MIN])
    places.sort(key=lambda p: (p[1], p[0]))
    pois.sort(key=lambda p: (p[0], p[1]))
    doc = {'id': v['id'], 'v': 1, 'places': places, 'roads': road_out, 'built': built_out, 'pois': pois, 'credit': '© OpenStreetMap contributors'}
    text = json.dumps(doc, separators=(',', ':'), ensure_ascii=False)
    if len(text.encode()) > MAX_BYTES:   # big boxes: keep the main roads and the larger built-up areas
        doc['roads'] = [r for r in road_out if r[0] < 4]
        text = json.dumps(doc, separators=(',', ':'), ensure_ascii=False)
    while len(text.encode()) > MAX_BYTES and doc['built']:
        doc['built'] = doc['built'][:int(len(doc['built']) * 0.8)]
        text = json.dumps(doc, separators=(',', ':'), ensure_ascii=False)
    return doc, text


def main():
    want = (sys.argv[1] if len(sys.argv) > 1 else '').strip()
    cfg = json.load(open(os.path.join(ROOT, 'data', 'venues.json')))['venues']
    ids = None if want in ('', 'all') else {x.strip() for x in want.split(',') if x.strip()}
    if ids:
        unknown = ids - {v['id'] for v in cfg}
        if unknown:
            sys.exit('unknown venue ids: ' + ', '.join(sorted(unknown)))
    os.makedirs(OUT, exist_ok=True)
    # oldest (or missing) files first, so a run cut short by the time budget picks up where the last one stopped
    todo = sorted((v for v in cfg if not ids or v['id'] in ids),
                  key=lambda v: os.path.getmtime(p) if os.path.exists(p := os.path.join(OUT, v['id'] + '.json')) else 0)
    failed = []
    for v in todo:
        print('detail', v['id'])
        try:
            doc, text = build(v)
        except Exception as ex:   # keep the last good file for this venue
            print('  failed, kept the last build:', str(ex)[:160]); failed.append(v['id'])
            if time.time() - T0 > BUDGET:
                break
            continue
        with open(os.path.join(OUT, v['id'] + '.json'), 'w', encoding='utf-8') as f:
            f.write(text)
        print(f"  {len(doc['places'])} places, {len(doc['roads'])} roads, {len(doc['built'])} built-up, {len(doc['pois'])} clubs/marinas, {len(text.encode()) // 1024} KB")
        time.sleep(3)   # be gentle with Overpass
    # the venue index carries each detail file's hash so phones pick up a newer one
    sys.path.insert(0, os.path.join(ROOT, 'data'))
    from build_venues import refresh_index_detail
    refresh_index_detail()
    if failed:
        print('failed:', ', '.join(failed))


if __name__ == '__main__':
    main()
