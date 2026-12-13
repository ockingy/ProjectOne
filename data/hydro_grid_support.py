"""Preflight only. Assess spatial support of candidate meshes without inventing currents."""
from pathlib import Path
import sys

import numpy as np
from pyproj import Proj, Transformer

from hydro_bowl_grid import groups
from hydro_schism_check import require


def true_vectors(xy, uv, epsg):
    """Rotate UTM east/north components to geographic east/north at cell centres."""
    require(epsg in (32630, 32631) and xy.shape == uv.shape and xy.shape[1:] == (2,),
            "expected UTM coordinates and vector pairs")
    require(np.isfinite(xy).all() and np.isfinite(uv).all(), "missing vectors")
    lon, lat = Transformer.from_crs(epsg, 4326, always_xy=True).transform(*xy.T, errcheck=True)
    gamma = np.radians(Proj(epsg).get_factors(lon, lat, errcheck=True).meridian_convergence)
    c, s = np.cos(gamma), np.sin(gamma)
    x, y = uv.T
    return np.column_stack((lon, lat)), np.column_stack((x*c+y*s, y*c-x*s))


def audit(path, region, epsg):
    with path.open() as src:
        require(next(src).strip() == f"{region} pilot EPSG:{epsg} depth positive below ODN",
                "unexpected survey registration")
        ne, n = map(int, next(src).split())
        nodes = np.loadtxt(src, max_rows=n)
        faces = np.loadtxt(src, max_rows=ne, dtype=int)
    require(nodes.shape == (n, 4) and np.array_equal(nodes[:, 0], np.arange(1, n+1))
            and np.isfinite(nodes).all(), "node order")
    require(faces.shape == (ne, 5) and np.array_equal(faces[:, 0], np.arange(1, ne+1))
            and np.all(faces[:, 1] == 3), "face order")
    tri = faces[:, 2:]-1
    require(tri.min() >= 0 and tri.max() < n, "face indices")
    xy = nodes[:, 1:3]
    a, b, c = xy[tri].transpose(1, 0, 2)
    require(np.linalg.det(np.stack((b-a, c-a), axis=1)).min() > 0, "inversion")
    for size in (50, 100):
        centres, ids, cells, _, full, _, _ = groups(xy, tri, size)
        counts = []
        for level in (-2, -1, 0, 1, 2):
            possible = full.copy()
            possible[cells[(nodes[:, 3][ids]+level <= .001).any(1)]] = False
            counts.append(int(possible.sum()))
        print(region, path.name, size, int(full.sum()), counts)


if __name__ == "__main__":
    for folder, region, epsg in [(sys.argv[1], "Colne", 32631), (sys.argv[2], "Solent", 32630)]:
        paths = sorted(Path(folder).glob("*-bank.gr3"))
        require(len(paths) == 3, "expected three adaptive pilot meshes")
        for path in paths:
            audit(path, region, epsg)
