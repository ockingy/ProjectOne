#!/usr/bin/env python3
"""Read-only Colne survey audit; native BNG coverage, not a SCHISM mesh."""
import argparse
import csv
import io
import json
from pathlib import Path
import zipfile

import numpy as np
from rasterio.io import MemoryFile

TARGETS = 'TL80ne TL90ne TL90nw TL90se TL90sw TL91ne TL91se TM00ne TM01ne TM01nw TM01se TM01sw TM02se TM02sw TM11sw'.split()
LEVELS = (-1, 0, 1)
CAP = 64 * 1024**2


def cell_stats(a):
    """North-to-south native 100 m blocks of 50 x 50 survey pixels."""
    a = np.ma.asarray(a, dtype=np.float32).filled(np.nan)
    if a.ndim != 2 or any(n % 50 for n in a.shape):
        raise ValueError('Raster must align to 100 m blocks')
    b = a.reshape(a.shape[0]//50, 50, a.shape[1]//50, 50).transpose(0, 2, 1, 3)
    valid = np.isfinite(b)
    count = valid.sum(axis=(2, 3))
    wet = [(valid & (b < h)).sum(axis=(2, 3)) for h in LEVELS]
    lo = np.where(valid, b, np.inf).min(axis=(2, 3))
    hi = np.where(valid, b, -np.inf).max(axis=(2, 3))
    return count, wet, lo, hi


def audit(inventory, output, *, targets=TARGETS):
    paths = [Path(s.strip()) for s in inventory.read_text().splitlines()
             if s.startswith('  ') and s.strip().lower().endswith('.zip')]
    if not 1 <= len(targets) <= 50 or len(paths) != len(targets) or len(set(paths)) != len(paths):
        raise ValueError('Expected one unique archive per target')
    expected = {f'SurfZone_DEM_2019_{t}_2m.tif'.lower(): t for t in targets}
    seen = set()
    origins = set()
    results = []
    csv_buffer = io.StringIO()
    writer = csv.writer(csv_buffer)
    writer.writerow(['tile','west_bng_m','south_bng_m','valid_pixels','below_minus1_m','below_0_m','below_plus1_m','min_z_m','max_z_m'])
    for path in paths:
        if path.stat().st_size > 128 * 1024**2:
            raise ValueError(f'Oversized archive: {path.name}')
        with zipfile.ZipFile(path) as z:
            matches = [e for e in z.infolist() if Path(e.filename).name.lower() in expected]
            if len(matches) != 1 or matches[0].file_size > CAP:
                raise ValueError(f'Expected one bounded target raster: {path.name}')
            e = matches[0]
            tile = expected[Path(e.filename).name.lower()]
            if tile in seen:
                raise ValueError(f'Duplicate tile: {tile}')
            seen.add(tile)
            meta = Path(e.filename).stem + '_Metadata.gpkg'
            metadata = [i for i in z.infolist() if Path(i.filename).name.lower() == meta.lower()]
            with MemoryFile(z.read(e)) as mem, mem.open() as src:
                t = src.transform
                if (src.crs is None or src.crs.to_epsg() != 27700 or src.shape != (2500, 2500)
                        or src.count != 1 or src.nodata is None or src.dtypes[0] != 'float32'
                        or not np.allclose([t.a,t.b,t.d,t.e], [2,0,0,-2], rtol=0, atol=1e-8)
                        or t.c % 5000 or t.f % 5000):
                    raise ValueError(f'Unexpected raster registration: {tile}')
                origin = (int(t.c), int(t.f))
                if origin in origins:
                    raise ValueError(f'Duplicate spatial origin: {tile}')
                origins.add(origin)
                count, wet, lo, hi = cell_stats(src.read(1, masked=True))
                valid = count > 0
                full = count == 2500
                for r,c in np.ndindex(count.shape):
                    writer.writerow([tile, origin[0]+100*c, origin[1]-100*(r+1),
                                     int(count[r,c]), *[int(w[r,c]) for w in wet],
                                     float(lo[r,c]) if valid[r,c] else '',
                                     float(hi[r,c]) if valid[r,c] else ''])
                results.append(dict(tile=tile, archive=path.name, epsg=27700,
                    bounds=list(src.bounds), valid_pixels=int(count.sum()),
                    valid_percent=float(100*count.sum()/6250000),
                    full_100m_cells=int(full.sum()), partial_100m_cells=int((valid & ~full).sum()),
                    empty_100m_cells=int((~valid).sum()),
                    full_mixed_below_zero_cells=int((full & (wet[1]>0) & (wet[1]<2500)).sum()),
                    full_all_below_minus1_cells=int((full & (wet[0]==2500)).sum()),
                    metadata_companion_count=len(metadata)))
                print(tile, 'valid %', round(results[-1]['valid_percent'],2), flush=True)
    if seen != set(targets):
        raise ValueError('Missing target tiles')
    report = dict(status='Native survey coverage only; no datum, licence, connectivity or mesh approval',
        levels_m_raw=list(LEVELS), horizontal_crs='EPSG:27700', pixel_m=2, block_m=100,
        tile_count=len(results), tiles=results,
        totals={k:sum(r[k] for r in results) for k in ('valid_pixels','full_100m_cells','partial_100m_cells','empty_100m_cells')},
        limitations=['Raw elevation thresholds are not tidal heights until vertical datum is verified.',
          'Native British National Grid blocks are not the UTM SailHack reporting grid.',
          'Metadata names are checked, not metadata contents, survey age, infill or licensing.',
          'No-data is unknown, not dry; no interpolation or extraction to disk.'])
    with zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_DEFLATED) as z:
        z.writestr('coverage.json', json.dumps(report, indent=2, allow_nan=False)+'\n')
        z.writestr('coverage_100m_bng.csv', csv_buffer.getvalue())
    print('Report created:', output)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('inventory', type=Path)
    p.add_argument('output', type=Path)
    a = p.parse_args()
    audit(a.inventory, a.output)
