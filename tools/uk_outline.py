"""Builds app/uk-outline.json, the whole-UK coastline the race map shows when zoomed far out.

Source: Natural Earth 1:10m land (public domain), naturalearthdata.com. Download ne_10m_land.geojson, e.g. from
https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_land.geojson, then:
    python tools/uk_outline.py ne_10m_land.geojson app/uk-outline.json
It clips to the UK, Ireland and the near Continent, simplifies to about 200 m (fine for a map 20 km or more across)
and stores each ring as integer thousandths of a degree: first point, then deltas. Needs shapely.
Run by hand; the file is checked in, so no workflow minutes are spent on it.
"""
import json, math, sys
import shapely
from shapely.geometry import box, shape, Polygon

CLIP = (-11.5, 48.6, 3.2, 61.4)          # lon/lat: Scilly to Shetland, Kerry to the Dutch coast
TOL = 200.0                              # simplification, metres
C, M = math.cos(math.radians(54.5)), 111320.0


def to_m(g):
    return shapely.transform(g, lambda a: a * [C * M, M])


def to_deg(g):
    return shapely.transform(g, lambda a: a / [C * M, M])


def encode(coords, q=1000):
    pts = [(round(x * q), round(y * q)) for x, y in coords]
    out = [pts[0][0], pts[0][1]]
    for a, b in zip(pts, pts[1:]):
        if b != a:
            out += [b[0] - a[0], b[1] - a[1]]
    return out


def build(features, tol=TOL):
    clip, rings = box(*CLIP), []
    for f in features:
        g = shape(f['geometry'])
        if not g.intersects(clip):
            continue
        g = g.intersection(clip)
        for p in getattr(g, 'geoms', [g]):
            if not isinstance(p, Polygon):
                continue
            m = to_m(p)
            if m.area < (3 * tol) ** 2:   # islets smaller than ~600 m across vanish at this scale
                continue
            m = m.simplify(tol, preserve_topology=True)
            for pp in getattr(m, 'geoms', [m]):
                if pp.is_empty:
                    continue
                r = encode(to_deg(pp).exterior.coords)
                if len(r) >= 8:
                    rings.append(r)
    return {'v': 1, 'q': 1000, 'bbox': list(CLIP),
            'src': 'Natural Earth 1:10m land (public domain), simplified to about %d m' % tol, 'rings': rings}


if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]
    doc = build(json.load(open(src))['features'])
    with open(dst, 'w') as fh:
        json.dump(doc, fh, separators=(',', ':'))
    print(len(doc['rings']), 'rings', sum(len(r) // 2 for r in doc['rings']), 'points')
