"""Build free coast map squares for the whole UK and Ireland coast: coast/<i>_<j>.json + coast/index.json in R2.

The coast is cut into a grid of squares (0.1 deg latitude x 0.15 deg longitude, about 11 x 10 km). A square is kept
if it has some coastline or any buoy. Each holds the land (OpenStreetMap land polygons, simplified like the venue
maps) and the buoys and beacons (OpenStreetMap seamark tags, the data OpenSeaMap draws). ODbL: the app shows
"(c) OpenStreetMap". The app downloads the squares around you ("SAVE MAP FOR HERE") and keeps them offline.

Usage: python data/build_coast.py <land-polygons-split-4326.zip>
Runs weekly in .github/workflows/coast.yml. Env: R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET.
Needs shapely, pyogrio, requests, boto3.
"""
import json, math, os, sys, time, hashlib, datetime as dt
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'data'))
OUT = os.path.join(ROOT, 'out', 'coast')
REGION = (-11.0, 49.0, 2.1, 61.0)   # west, south, east, north: UK, Ireland, Isle of Man, Channel Islands
DLAT, DLON = 0.1, 0.15
TOL = 0.00008
MIN_AREA = 2e-7
CHUNK = 2.0                        # Overpass query size in degrees
CREDIT = '© OpenStreetMap contributors'


def log(*a):
    print(*a, flush=True)


def cell_of(lat, lon):
    return int(math.floor((lat - REGION[1]) / DLAT + 1e-9)), int(math.floor((lon - REGION[0]) / DLON + 1e-9))


def cell_box(i, j):
    s, w = REGION[1] + i * DLAT, REGION[0] + j * DLON
    return [round(w, 5), round(s, 5), round(w + DLON, 5), round(s + DLAT, 5)]


def oriented_rings(geom):
    """Polygons as [exterior, *holes] rings with the exterior anticlockwise and holes clockwise,
    so the app can fill many squares in one path (nonzero) without overlaps showing."""
    from shapely.geometry import Polygon
    from shapely.geometry.polygon import orient
    from build_venues import ring
    polys = [geom] if isinstance(geom, Polygon) else list(getattr(geom, 'geoms', []))
    out = []
    for p in polys:
        if not isinstance(p, Polygon) or p.area < MIN_AREA:
            continue
        p = orient(Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area >= MIN_AREA]), 1.0)
        out.append([ring(p.exterior.coords)] + [ring(h.coords) for h in p.interiors])
    return out


def land_cells(zip_path):
    import pyogrio.raw, shapely
    from shapely.ops import unary_union
    w, s, e, n = REGION
    _, _, wkb, _ = pyogrio.raw.read('/vsizip/' + zip_path + '/land-polygons-split-4326/land_polygons.shp',
                                    bbox=(w, s, e, n), read_geometry=True, columns=[])
    geoms = shapely.from_wkb(wkb)
    geoms = geoms[~shapely.is_missing(geoms)]
    log(f'{len(geoms)} land polygons in the region')
    tree = shapely.STRtree(geoms)
    ni, nj = round((n - s) / DLAT), round((e - w) / DLON)
    cells, full = {}, 0
    for i in range(ni):
        for j in range(nj):
            b = cell_box(i, j)
            hit = tree.query(shapely.box(*b))
            if not len(hit):
                continue
            g = unary_union(shapely.clip_by_rect(geoms[hit], *b))
            if g.is_empty:
                continue
            if g.area >= DLAT * DLON * 0.9999:
                full += 1                      # all land: no coastline to show
                continue
            g = g.simplify(TOL, preserve_topology=True)
            rings = oriented_rings(g)
            if rings:
                cells[(i, j)] = rings
        if i % 10 == 0:
            log(f'  row {i}/{ni}: {len(cells)} coastal squares so far')
    log(f'{len(cells)} coastal squares, {full} all-land squares skipped')
    return cells


def all_buoys(chunks, previous):
    from build_venues import buoys_for
    out, failed = [], 0
    for k, (w, s, e, n) in enumerate(chunks):
        try:
            b = buoys_for((w, s, e, n))
            log(f'  buoys {k + 1}/{len(chunks)} ({s},{w}): {len(b)}')
        except RuntimeError:
            b = [x for x in previous if w <= x['lon'] < e and s <= x['lat'] < n]
            failed += 1
            log(f'  buoys {k + 1}/{len(chunks)}: Overpass unavailable, kept {len(b)} from last week')
        out += b
        time.sleep(3)
    return out, failed


def r2():
    need = ('R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_ENDPOINT')
    if not all(os.environ.get(k) for k in need):
        return None, None
    import boto3
    s3 = boto3.client('s3', endpoint_url=os.environ['R2_ENDPOINT'], aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],
                      aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'], region_name='auto')
    return s3, os.environ.get('R2_BUCKET') or 'sailhack-data'


def r2_json(s3, bucket, key, default):
    try:
        return json.loads(s3.get_object(Bucket=bucket, Key=key)['Body'].read())
    except Exception:
        return default


def main():
    zip_path = sys.argv[1]
    s3, bucket = r2()
    old_index = r2_json(s3, bucket, 'coast/index.json', {'c': {}}) if s3 else {'c': {}}
    old_buoys = r2_json(s3, bucket, 'coast/buoys.json', []) if s3 else []
    cells = land_cells(zip_path)
    # Overpass in 2-degree chunks, only where there is coast
    chunks = sorted({(math.floor((REGION[0] + (j + 0.5) * DLON) / CHUNK) * CHUNK, math.floor((REGION[1] + (i + 0.5) * DLAT) / CHUNK) * CHUNK)
                     for i, j in cells})
    buoys, failed = all_buoys([(w, s, w + CHUNK, s + CHUNK) for w, s in chunks], old_buoys)
    by_cell = {}
    for b in buoys:
        c = cell_of(b['lat'], b['lon'])
        if REGION[0] <= b['lon'] < REGION[2] and REGION[1] <= b['lat'] < REGION[3]:
            by_cell.setdefault(c, []).append(b)
    keys = sorted(set(cells) | set(by_cell))
    os.makedirs(OUT, exist_ok=True)
    index, files = {}, []
    for i, j in keys:
        cid = f'{i}_{j}'
        doc = {'id': cid, 'bbox': cell_box(i, j), 'land': cells.get((i, j), []), 'buoys': by_cell.get((i, j), []), 'credit': CREDIT}
        text = json.dumps(doc, separators=(',', ':'))
        v = hashlib.sha1(text.encode()).hexdigest()[:8]
        index[cid] = [len(text) // 1024 + 1, v]
        if (old_index.get('c') or {}).get(cid, [0, ''])[1] != v:
            path = os.path.join(OUT, cid + '.json')
            open(path, 'w').write(text)
            files.append((f'coast/{cid}.json', path))
    total = sum(x[0] for x in index.values())
    log(f'{len(index)} squares, {total // 1024} MB in all, {len(files)} changed since last week, {len(buoys)} buoys ({failed} buoy chunks from last week)')
    idx = {'g': [REGION[1], REGION[0], DLAT, DLON], 'built': dt.date.today().isoformat(), 'credit': CREDIT, 'c': index}
    ipath, bpath = os.path.join(OUT, 'index.json'), os.path.join(OUT, 'buoys.json')
    json.dump(idx, open(ipath, 'w'), separators=(',', ':'))
    json.dump(buoys, open(bpath, 'w'), separators=(',', ':'))
    if not s3:
        log('R2 secrets not set: files left in out/coast')
        return
    def put(kv):
        key, path = kv
        s3.upload_file(path, bucket, key, ExtraArgs={'ContentType': 'application/json', 'CacheControl': 'public, max-age=86400'})
    with ThreadPoolExecutor(16) as ex:
        list(ex.map(put, files))
    put(('coast/buoys.json', bpath))
    put(('coast/index.json', ipath))     # last, so the index never points at a square that isn't there yet
    gone = [c for c in (old_index.get('c') or {}) if c not in index]
    for c in gone:
        s3.delete_object(Bucket=bucket, Key=f'coast/{c}.json')
    log(f'uploaded {len(files)} squares, deleted {len(gone)}')


if __name__ == '__main__':
    main()
