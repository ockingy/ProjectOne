"""Prepare a separate, static LAT backdrop from verified local SailHack packs."""
import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
from pyproj import Transformer


def prepare(root, venue):
    m = json.loads((root / f'{venue}-manifest.json').read_text())
    expected = dict(schema=1, venue=venue, source='EMODnet DTM 2024',
                    datum='LAT', positive='up', row_order='south_to_north',
                    scale_m=0.1, step_m=100, registration='cell_center',
                    elevation_encoding='int16_le', nodata=-32768)
    cells = m['nx'] * m['ny']
    if (any(m[k] != v for k, v in expected.items()) or not 0 < cells <= 2000000
            or not 32601 <= m['epsg'] <= 32660):
        raise ValueError('Unsupported depth pack')
    info = m['files']['elevation.i16.gz']
    data = (root / f'{venue}-elevation.i16.gz').read_bytes()
    if len(data) != info['bytes'] or hashlib.sha256(data).hexdigest() != info['sha256']:
        raise ValueError('Depth checksum failed')
    with gzip.open(root / f'{venue}-elevation.i16.gz', 'rb') as f:
        raw = f.read(2*cells + 1)
    if len(raw) != 2*cells:
        raise ValueError('Wrong grid size')
    l, b, r, t = m['bbox_wgs84']
    lon, lat = np.meshgrid(np.linspace(l, r, 65), np.linspace(b, t, 33))
    transform = Transformer.from_crs(4326, m['epsg'], always_xy=True)
    x, y = transform.transform(lon, lat)

    def mid(z):
        return (z[:-1, :-1]+z[1:, :-1]+z[:-1, 1:]+z[1:, 1:])/4

    a, c = transform.transform(mid(lon), mid(lat))
    if np.hypot(mid(x)-a, mid(y)-c).max() > .05:
        raise ValueError('Offshore display transform failed')
    result = {k: m[k] for k in ('venue', 'version', 'nx', 'ny', 'x0', 'y0',
                                 'bbox_wgs84', 'datum', 'credit', 'licence')}
    result.update(knots=np.stack([x, y], axis=-1).round(3).tolist(),
                  data=base64.b64encode(raw).decode())
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('packs', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    grids = {v: prepare(args.packs, v) for v in ('brightlingsea', 'solent')}
    args.output.write_text(json.dumps(grids))
