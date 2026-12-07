"""One-off: find the bounding box of each new lake in data/lakes_todo.json with OSM Nominatim (1 request a second),
nearest to its hint, and write data/lakes_geocoded.json for review."""
import json, math, os, time, requests
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {'User-Agent': 'sailhack-venue-builder (github.com/ockingy/ProjectOne)'}
todo = json.load(open(os.path.join(ROOT, 'data', 'lakes_todo.json')))['lakes']
out = []
def km(a, b): return math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * math.cos(math.radians(a[0])))
for lk in todo:
    best = None
    for q in (lk['q'], lk['name']):
        try:
            r = requests.get('https://nominatim.openstreetmap.org/search', params={'q': q, 'format': 'jsonv2', 'limit': 8, 'countrycodes': 'gb,ie'}, headers=UA, timeout=30)
            res = r.json()
        except Exception as ex:
            print(lk['id'], 'error', ex); res = []
        time.sleep(1.2)
        for x in res:
            p = [float(x['lat']), float(x['lon'])]; d = km(p, lk['near'])
            water = x.get('category') in ('natural', 'water', 'landuse', 'leisure', 'waterway') or x.get('type') in ('water', 'reservoir', 'lake')
            score = d + (0 if water else 20)
            if d < 25 and (best is None or score < best[0]): best = (score, d, x)
        if best and best[0] < 20: break
    if not best:
        print(f"{lk['id']:14} NOT FOUND"); out.append(dict(lk, bbox=None)); continue
    _, d, x = best
    s, n, w, e = map(float, x['boundingbox'])
    pw, ph = max(0.004, (e - w) * 0.15), max(0.003, (n - s) * 0.15)
    bbox = [round(w - pw, 4), round(s - ph, 4), round(e + pw, 4), round(n + ph, 4)]
    print(f"{lk['id']:14} {d:5.1f} km from hint  {x.get('category')}/{x.get('type')}  {x['display_name'][:70]}  {bbox}")
    out.append(dict(lk, bbox=bbox, found=x['display_name'], km=round(d, 1)))
json.dump({'lakes': out}, open(os.path.join(ROOT, 'data', 'lakes_geocoded.json'), 'w'), indent=1)
