"""Static geometry exclusions for pilot rectangles, never an estimate of current."""
import argparse
import json
from pathlib import Path
import tempfile

import numpy as np
from pyproj import Transformer
from scipy.ndimage import label
from hydro_connectivity import FOUR, sample_cells
from hydro_colne_checkpoint import metadata


def classify(z, level):
    """Separate wet areas, including small pools. Dry and ambiguous are distinct."""
    if not np.isfinite(z).all():
        return '?'
    wet = z < level
    if not wet.any():
        return 'D'
    if wet.all():
        return 'W'
    return 'X' if label(wet, FOUR)[1] > 1 else 'W'


def check(directory, codes, epsg, x, y, width=2000):
    paths = []
    for code in codes:
        path, = directory.glob(f'surfzone_dem_2019-2019-2-{code}-*.zip')
        paths.append(path)
    with tempfile.TemporaryDirectory() as tmp:
        reg = Path(tmp)/'grid.npz'
        np.savez(reg, count=np.zeros((width//100, width//100)), epsg=epsg, step_m=100, x0=x, y0=y)
        cells, _, info = sample_cells(paths, reg)
    ll = Transformer.from_crs(epsg, 4326, always_xy=True)
    result = dict(inputs=info, centre=ll.transform(x+width/2,y+width/2),
                  index=metadata(paths)[0], grids={})
    for size in (100, 50):
        n = width//size
        step = size//2
        div = 100//size
        blocks = []
        for i, j in np.ndindex(n, n):
            z = cells.get((i//div, j//div))
            a, b = (i%div)*step, (j%div)*step
            blocks.append(None if z is None else z[a:a+step,b:b+step])
        coords = [ll.transform(x+j*size, y+i*size) for i,j in np.ndindex(n+1,n+1)]
        frames = []
        for tick in range(-10,11):
            flags = ''.join('?' if z is None else classify(z,tick/5) for z in blocks)
            frames.append(flags)
            if tick in (-5,0,5):
                print(epsg,size,tick/5,{k:flags.count(k) for k in 'WDX?'},flush=True)
        result['grids'][size] = dict(n=n,coords=coords,frames=frames)
    return result


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('tiles', type=Path)
    p.add_argument('output', type=Path)
    args = p.parse_args()
    result = dict(brightlingsea=check(args.tiles,['TM0515','TM1015'],32631,364300,5740800,3000),
                  solent=check(args.tiles,['SU4000','SU4500','SZ4095','SZ4595'],32630,617000,5629200))
    with args.output.open('x') as f:
        json.dump(result,f,allow_nan=False)
