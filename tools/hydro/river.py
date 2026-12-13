"""Local Thames map only. Join OSM water areas to the app's existing estuary polygons."""
import json
import sys
from pathlib import Path

from shapely import get_parts, make_valid
from shapely.geometry import LineString, Polygon, box, mapping
from shapely.ops import polygonize, unary_union


def water(records):
    lines = [LineString([(p['lon'], p['lat']) for p in r['geometry']])
             for r in records if len(r.get('geometry', [])) >= 2]
    return unary_union(list(polygonize(lines)))


def build(root):
    data = json.loads((root / 'river-osm.json').read_text())
    if data.get('remark'):
        raise ValueError(data['remark'])
    parts = []
    if (root / 'east-osm.json').exists():
        east = json.loads((root / 'east-osm.json').read_text())
        if east.get('remark'):
            raise ValueError(east['remark'])
        data['elements'].extend(east['elements'])
    for e in data['elements']:
        if e['tags'].get('waterway') == 'river':
            continue
        if e['type'] == 'relation':
            outer = water([r for r in e['members'] if r['role'] in ('outer', '')])
            holes = water([r for r in e['members'] if r['role'] == 'inner'])
            parts.append(outer.difference(holes))
        else:
            parts.append(water([e]))
    bounds = [-.46, 51.35, .85, 51.56]
    places = [['Kingston upon Thames', 1, -30300, 5141050], ['Hampton Court', 1, -33900, 5140400],
              ['Walton-on-Thames', 1, -41200, 5138600], ['Teddington Lock', 1, -32600, 5143100],
              ['Richmond', 1, -30200, 5146000], ['Kew', 2, -28600, 5148100],
              ['Putney', 2, -21800, 5146300], ['Westminster', 1, -12700, 5150100],
              ['London', 1, -11400, 5151500], ['Tower Bridge', 2, -7560, 5150550]]
    buoys = []
    for v in ('lowerthames', 'medway', 'thames'):
        doc = json.loads((root / f'{v}.json').read_text())
        land = unary_union([make_valid(Polygon(p[0], p[1:])) for p in doc['land']])
        parts.append(box(*doc['bbox']).difference(land))
        buoys.extend(doc['buoys'])
        places.extend(json.loads((root / f'{v}-detail.json').read_text())['places'])
    rivers = unary_union(parts).intersection(box(*bounds))
    main = max(get_parts(rivers), key=lambda p: p.area)
    print('Main water extent', main.bounds, 'OSM date', data['osm3s']['timestamp_osm_base'])
    if main.bounds[0] > -.40 or main.bounds[2] < .80:
        print([p.bounds for p in sorted(get_parts(rivers), key=lambda p: -p.area)[:10]])
        raise ValueError('Disconnected Thames')
    land = box(*bounds).difference(rivers).simplify(.000012, preserve_topology=True)
    rings = [mapping(p)['coordinates'] for p in get_parts(land) if p.geom_type == 'Polygon']
    return dict(doc=dict(id='river', name='Thames', bbox=bounds, land=rings, buoys=buoys),
                detail=dict(places=places), timestamp=data['osm3s']['timestamp_osm_base'])


if __name__ == '__main__':
    Path(sys.argv[2]).write_text(json.dumps(build(Path(sys.argv[1])), separators=(',', ':')))
