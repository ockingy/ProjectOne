"""Build private venue maps in a local output folder. No network requests."""
import argparse
import base64
import json
from pathlib import Path
import struct
import zipfile
import zlib

import numpy as np
from pyproj import Transformer
from rasterio.io import MemoryFile
from hydro_solent_checkpoint import sources


def png(grid):
    def chunk(tag, data):
        return struct.pack('>I', len(data))+tag+data+struct.pack('>I', zlib.crc32(tag+data))
    head = struct.pack('>IIBBBBB', grid.shape[1], len(grid), 8, 0, 0, 0, 0)
    raw = np.pad(grid, ((0, 0), (1, 0))).tobytes()
    image = b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', head)+chunk(b'IDAT', zlib.compress(raw, 6))+chunk(b'IEND', b'')
    return base64.b64encode(image).decode()


def raster(paths, x, y, w, h, step):
    grid = np.zeros((h//step, w//step), np.uint8)
    n = 5000//step
    for path in paths:
        with zipfile.ZipFile(path) as z:
            name, = [i for i in z.infolist() if i.filename.endswith('.tif')]
            if name.file_size > 64*1024**2:
                raise ValueError('Unexpected tile size')
            with MemoryFile(z.read(name)) as mem, mem.open() as src:
                if (src.crs.to_epsg() != 27700 or src.shape != (2500, 2500)
                        or src.nodata is None or src.count != 1
                        or tuple(src.transform)[:6] != (2, 0, src.bounds.left, 0, -2, src.bounds.top)
                        or src.bounds.top % 5000 or src.bounds.left % 5000):
                    raise ValueError('Unexpected registration')
                top = (y+h-int(src.bounds.top))//step
                left = (int(src.bounds.left)-x)//step
                if min(top, left) < 0 or top+n > len(grid) or left+n > grid.shape[1]:
                    raise ValueError('Outside map')
                target = grid[top:top+n, left:left+n]
                if target.any():
                    raise ValueError('Tile overlap')
                v = src.read(1, masked=True).filled(np.nan).reshape(n, step//2, n, step//2)
                count = np.isfinite(v).sum((1, 3))
                mean = np.nansum(v, axis=(1, 3), dtype=float)/np.maximum(1, count)
                # Outside, missing, partial and clipped blocks are unknown for inspection.
                target[:] = np.where(count == 0, 1, np.where(count < (step//2)**2, 2,
                                     np.clip(np.rint(mean*5)+183, 3, 255)))
    return dict(x=x, y=y, w=w, h=h, step=step, png=png(grid))


def knots(path):
    l, s, r, n = json.loads(path.read_text())['bbox']
    x, y = np.meshgrid(np.linspace(l, r, 65), np.linspace(s, n, 33))
    t = Transformer.from_crs(4326, 27700, always_xy=True)
    a, b = t.transform(x, y)
    def mid(z):
        return (z[:-1, :-1]+z[:-1, 1:]+z[1:, 1:]+z[1:, :-1])/4
    u, v = t.transform(mid(x), mid(y))
    if np.hypot(mid(a)-u, mid(b)-v).max() > .02:
        raise ValueError('Display transform midpoint check failed')
    return np.stack([a, b], axis=-1).round(3).tolist()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('inventory', 'tiles', 'client', 'out'):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    paths = [Path(x.strip()) for x in args.inventory.read_text().splitlines() if x.strip().endswith('.zip')]
    if len(paths) != 15:
        raise ValueError('Expected original Colne inventory')
    extra, = args.tiles.glob('surfzone*-TM1015-*.zip')
    grids = [raster(paths+[extra], 585000, 200000, 30000, 25000, 10),
             raster(sources(args.tiles)[0].values(), 425000, 85000, 50000, 25000, 20)]
    ll = {k: knots(args.client/'venues'/(k+'.json')) for k in ('brightlingsea', 'solent')}
    for name, obj in [('app-grids', grids), ('bng-knots', ll)]:
        with (args.out/f'hydro-{name}.json').open('x') as f:
            json.dump(obj, f)
