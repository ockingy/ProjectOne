"""Build the free venue map files: venues/<id>.json + venues/index.json.

Land comes from the OpenStreetMap land polygons (osmdata.openstreetmap.de), buoys and beacons
from OpenStreetMap seamark tags (the data OpenSeaMap draws) via the Overpass API.
Both are ODbL: the app shows "(c) OpenStreetMap contributors".

Usage: python data/build_venues.py <path to land-polygons-split-4326.zip>
With CHANGED_ONLY=1 (set on pushes to main), only venues with no file yet, or whose name, area, bbox, ref or
inland flag in data/venues.json differ from their file, are rebuilt; the rest keep last week's file. A full
rebuild takes ~45 minutes of Actions time, so that is left to the weekly run.
Runs weekly in .github/workflows/venues.yml. Needs: shapely, pyogrio, requests.
"""
import json, os, sys, time, hashlib
import requests, pyogrio, pyogrio.raw, shapely
from shapely.geometry import box, Polygon, MultiPolygon
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'venues')
TOL = 0.000015          # simplify tolerance in degrees (~1.7 m north-south, ~1 m east-west)
MIN_AREA = 3e-8        # drop specks of land under ~230 m2
# kumi.systems answers with HTML now; VK's maps.mail.ru mirror is a full public instance
OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
UA = {'User-Agent': 'SailHack-venue-builder/1.0 (sailing race app; weekly job)'}

# OSM seamark:type -> short kind used by the app
KINDS = {
    'buoy_lateral': 'lat', 'beacon_lateral': 'lat',
    'buoy_cardinal': 'card', 'beacon_cardinal': 'card',
    'buoy_special_purpose': 'spec', 'beacon_special_purpose': 'spec',
    'buoy_isolated_danger': 'isol', 'beacon_isolated_danger': 'isol',
    'buoy_safe_water': 'safe', 'beacon_safe_water': 'safe',
}


def r5(v):
    return round(v, 5)


def ring(coords):
    return [[round(x, 6), round(y, 6)] for x, y in coords]


def land_for(zip_path, bbox):
    w, s, e, n = bbox
    _, _, wkb, _ = pyogrio.raw.read('/vsizip/' + zip_path + '/land-polygons-split-4326/land_polygons.shp', bbox=(w, s, e, n), read_geometry=True, columns=[])
    clip = box(w, s, e, n)
    return rings_of(unary_union([g.intersection(clip) for g in shapely.from_wkb(wkb) if g is not None]))   # merges the split tiles


def inland_land(v, zip_path):
    """A lake or reservoir: OSM water areas in the box (as for the coast squares), everything else drawn as land."""
    from build_coast import lake_water
    water = lake_water([v])
    if not water:
        raise RuntimeError('no water areas from Overpass')
    land = box(*v['bbox'])
    if not v.get('inland'):  # Keep coastal water where a river meets the estuary.
        land = unary_union([Polygon(p[0], p[1:]).buffer(0) for p in land_for(zip_path, v['bbox'])])
    return rings_of(land.difference(water[0][1]))


def rings_of(geom):
    geom = geom.simplify(TOL, preserve_topology=True)
    polys = [geom] if isinstance(geom, Polygon) else list(getattr(geom, 'geoms', []))
    out = []
    for p in polys:
        if not isinstance(p, Polygon) or p.area < MIN_AREA:
            continue
        out.append([ring(p.exterior.coords)] + [ring(i.coords) for i in p.interiors if Polygon(i).area >= MIN_AREA])
    return out


def demo_spot(land, bbox, at=None):
    """Deepest open-water point in the venue (farthest from land), for the app's venue preview:
    a sample start line and Mark 1 are drawn around it. r = metres to the nearest land."""
    import math
    from shapely.geometry import Polygon
    from shapely.ops import polylabel, unary_union
    geom = unary_union([Polygon(p[0], p[1:]).buffer(0) for p in land]) if land else None
    water = box(*bbox) if geom is None else box(*bbox).difference(geom)
    parts = [water] if isinstance(water, Polygon) else list(getattr(water, 'geoms', []))
    parts = [p for p in parts if isinstance(p, Polygon) and not p.is_empty and p.area > 0]
    if not parts:
        return None
    big = max(parts, key=lambda p: p.area)
    from shapely.geometry import Point
    try:
        pt = Point(at[1], at[0]) if at else polylabel(big, tolerance=0.0005)   # at = [lat, lon] from venues.json "demo"
    except Exception:          # a sliver of water (a narrow river after simplifying): no preview spot rather than no venue
        return None
    d = big.exterior.distance(pt) if geom is None else geom.distance(pt)
    r = d * 111195 * math.cos(math.radians(pt.y))      # conservative: east-west degrees are the short ones
    return {'lat': r5(pt.y), 'lon': r5(pt.x), 'r': int(r)}


BUDGET = 40 * 60                   # seconds of Overpass time per run; after that, last build's files are kept
T0 = time.time()


def over_budget():
    return time.time() - T0 > BUDGET


def buoys_for(bbox, attempts=3):
    w, s, e, n = bbox
    q = ('[out:json][timeout:90];(node["seamark:type"~"^(buoy|beacon)_(lateral|cardinal|special_purpose|isolated_danger|safe_water)$"]'
         f'({s},{w},{n},{e}););out;')
    for attempt in range(attempts):
        if over_budget():
            raise RuntimeError('Overpass time budget used up')
        try:
            r = requests.post(OVERPASS[attempt % len(OVERPASS)], data={'data': q}, headers=UA, timeout=100)
            r.raise_for_status()
            try: js = r.json()
            except ValueError: raise RuntimeError(f'not JSON from {r.url[:40]}: {r.text[:80]!r}')
            if js.get('remark'):          # Overpass reports timeouts and overload here, with a partial (often empty) result
                raise RuntimeError(js['remark'][:120])
            break
        except Exception as ex:
            print('  overpass retry', attempt + 1, ex)
            time.sleep(10 * (attempt + 1))
    else:
        raise RuntimeError('Overpass failed')
    out = []
    for el in js.get('elements', []):
        t = el.get('tags', {})
        st = t.get('seamark:type', '')
        kind = KINDS.get(st)
        if not kind:
            continue
        b = {'n': t.get('seamark:name') or t.get('name') or '', 'k': kind, 'lat': r5(el['lat']), 'lon': r5(el['lon'])}
        cat = t.get(f'seamark:{st}:category')
        if cat:
            b['c'] = cat
        colour = t.get(f'seamark:{st}:colour')
        if colour:
            b['col'] = colour
        if st.startswith('beacon'):
            b['bcn'] = 1
        out.append(b)
    out.sort(key=lambda b: (b['n'] == '', b['n']))
    return out


CHANGED_ONLY = os.environ.get('CHANGED_ONLY') == '1'


def unchanged(v, path):
    """True when the venue's file exists and was built from the same settings as data/venues.json has now."""
    try:
        doc = json.load(open(path))
    except (OSError, ValueError):
        return False
    if bool(doc.get('river')) != bool(v.get('river')):
        return False
    return (doc.get('name'), doc.get('area', ''), doc.get('bbox'), doc.get('ref'), bool(doc.get('inland'))) == \
           (v['name'], v.get('area', ''), v['bbox'], v.get('ref'), bool(v.get('inland')))


def detail_entry(vid):
    """dv (hash) and dkb of the venue's land detail file (towns, roads, clubs; data/build_detail.py), if it has one."""
    try:
        raw = open(os.path.join(OUT, 'detail', vid + '.json'), 'rb').read()
    except OSError:
        return {}
    return {'dv': hashlib.sha1(raw).hexdigest()[:10], 'dkb': len(raw) // 1024 + 1}


def index_entry(v, text):
    return {k: v.get(k) for k in ('id', 'name', 'area', 'bbox', 'ref', 'region', 'covers')} | {'inland': bool(v.get('inland')), 'quality': v.get('quality', 'good')} | {'kb': len(text) // 1024 + 1, 'v': hashlib.sha1(text.encode()).hexdigest()[:10]} | ({'river': True} if v.get('river') else {}) | detail_entry(v['id'])


def refresh_index_detail():
    """Update dv/dkb in venues/index.json after the detail files change, leaving everything else as built."""
    path = os.path.join(OUT, 'index.json')
    idx = json.load(open(path))
    for e in idx['venues']:
        e.pop('dv', None); e.pop('dkb', None)
        e.update(detail_entry(e['id']))
    with open(path, 'w') as f:
        json.dump(idx, f, separators=(',', ':'))


def main():
    zip_path = sys.argv[1]
    cfg = json.load(open(os.path.join(ROOT, 'data', 'venues.json')))
    os.makedirs(OUT, exist_ok=True)
    index = []
    order = {v['id']: i for i, v in enumerate(cfg['venues'])}
    # venues with no file yet first, then lakes (they need Overpass for their shoreline), then the coast
    todo = sorted(cfg['venues'], key=lambda v: (os.path.exists(os.path.join(OUT, v['id'] + '.json')), not v.get('inland')))
    retried = set()
    while todo:
        v = todo.pop(0)
        old = os.path.join(OUT, v['id'] + '.json')
        if CHANGED_ONLY and unchanged(v, old):
            text = open(old).read()
            index.append(index_entry(v, text))
            continue
        print('venue', v['id'])
        if v.get('inland') or v.get('river'):
            try:
                if over_budget():
                    raise RuntimeError('Overpass time budget used up')
                land = inland_land(v, zip_path)
            except Exception as ex:   # Overpass busy: keep last week's file for this lake
                if not os.path.exists(old) or v.get('river'):
                    if v['id'] not in retried and not over_budget():   # Overpass often recovers: try once more at the end
                        retried.add(v['id']); todo.append(v); print('  will retry at the end:', ex); continue
                    if os.path.exists(old):
                        index.append(index_entry(v, open(old).read()))
                    print('  skipped:', ex); continue
                land = json.load(open(old))['land']; print('  kept last build:', ex)
            if not land:
                if not os.path.exists(old):
                    print('  skipped: no water found'); continue
                land = json.load(open(old))['land']
        else:
            land = land_for(zip_path, v['bbox'])
        try:
            buoys = [] if v.get('inland') else buoys_for(v['bbox'])     # lakes have no seamark buoys
        except RuntimeError:                               # all Overpass servers busy: keep last week's buoys
            buoys = json.load(open(old)).get('buoys', []) if os.path.exists(old) else []
            print('  Overpass unavailable: kept', len(buoys), 'buoys from the last build')
        doc = {'id': v['id'], 'name': v['name'], 'area': v.get('area', ''), 'bbox': v['bbox'], 'ref': v.get('ref'), 'inland': bool(v.get('inland')),
               'land': land, 'buoys': buoys, 'demo': demo_spot(land, v['bbox'], v.get('demo')), 'credit': '© OpenStreetMap contributors'}
        if v.get('river'):
            doc['river'] = True
        text = json.dumps(doc, separators=(',', ':'))
        with open(os.path.join(OUT, v['id'] + '.json'), 'w') as f:
            f.write(text)
        pts = sum(len(r) for p in land for r in p)
        print(f'  {len(land)} land polygons, {pts} points, {len(buoys)} buoys, {len(text) // 1024} KB')
        index.append(index_entry(v, text))
        time.sleep(3)   # be gentle with Overpass
    with open(os.path.join(OUT, 'index.json'), 'w') as f:
        json.dump({'venues': sorted(index, key=lambda x: order[x['id']])}, f, separators=(',', ':'))


if __name__ == '__main__':
    main()
