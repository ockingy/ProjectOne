"""Report the pinned radial SCHISM bowl on complete, wet 50/100 m footprints only."""
import json
from pathlib import Path
import sys

import numpy as np
from hydro_schism_check import bowl, frames, require


def groups(xy, faces, scale):
    """Clip the original mesh to reporting squares without retriangulating across gaps."""
    import shapely as sh
    require(scale in (50, 100), "spacing")
    tri = xy[faces]
    polygons = sh.polygons(tri)
    require(np.all(sh.is_valid(polygons)), "invalid mesh faces")
    low = np.floor(xy.min(0)/scale).astype(int)
    high = np.ceil(xy.max(0)/scale).astype(int)
    x, y = np.mgrid[low[0]:high[0], low[1]:high[1]].reshape(2, -1)*scale
    cells = sh.box(x, y, x+scale, y+scale)
    ci, fi = sh.STRtree(polygons).query(cells)
    cuts = sh.intersection(cells[ci], polygons[fi])
    use = sh.area(cuts) > 1e-9
    ci, fi, cuts = ci[use], fi[use], cuts[use]
    require(np.all(sh.get_type_id(cuts) == 3), "non-polygon")
    # Linear basis integrated over a clipped face equals its centroid value times area.
    pts = sh.get_coordinates(sh.centroid(cuts))
    base = tri[fi, 0]
    matrix = (tri[fi, 1:]-base[:, None]).transpose(0, 2, 1)
    ab = np.linalg.solve(matrix, (pts-base)[..., None])[..., 0]
    weights = np.column_stack((1-ab.sum(1), ab))
    require(weights.min() >= -1e-6, "centroid outside face")
    area = sh.area(cuts)
    total = np.bincount(ci, area, minlength=len(x))
    require(total.max() <= scale**2+1e-5, "overlapping mesh")
    return (np.column_stack((x, y))+scale/2, faces[fi], ci, weights*area[:, None],
            np.abs(total-scale**2) < 1e-5, fi, len(faces))


def report(mesh, depth, uv, wet, face_wet):
    centres, nodes, ci, weights, complete, fi, count = mesh
    require(face_wet.shape == (count,) and face_wet.dtype == bool, "face mask")
    require(wet.dtype == bool and wet.shape == depth.shape and uv.shape == (len(depth), 2)
            and np.isfinite(depth).all() and np.isfinite(uv).all(), "invalid fields")
    # Reject a square if even one intersecting triangle has a dry vertex.
    ok = complete.copy()
    ok[ci[~face_wet[fi]]] = False
    ok[ci[~(wet & (depth > .001))[nodes].all(1)]] = False
    # Integrate piecewise-linear nodal transport and depth separately.
    def integrate(field):
        return np.bincount(ci, (field[nodes]*weights).sum(1), minlength=len(ok))[ok]
    volume = integrate(depth)
    return centres[ok], np.column_stack([integrate(depth*v)/volume for v in uv.T])


def main(root, target):
    out = root / "outputs"
    require("Run completed successfully" in (out/"mirror.out").read_text()
            and not (out/"fatal.error").stat().st_size, "incomplete run")
    with (root/"hgrid.gr3").open() as src:
        next(src)
        ne, n = map(int, next(src).split())
        nodes = np.loadtxt(src, max_rows=n)
        faces = np.loadtxt(src, max_rows=ne, dtype=int)
    require((ne, n) == (115600, 58141) and np.all(faces[:, 1] == 3), "wrong benchmark")
    require(np.array_equal(nodes[:, 0], np.arange(1, n+1)), "node ordering")
    require(np.all((faces[:, 2:] >= 1) & (faces[:, 2:] <= n)), "node references")
    grids = {s: groups(nodes[:, 1:3], faces[:, 2:]-1, s) for s in (50, 100)}
    results = []
    for t, eta, uv, wet, face_wet in frames(out, n, np.arange(6, 5281, 6), 4, elements=ne):
        if t > 1080:
            break
        if t % 60:
            continue
        row = {"seconds": int(t)}
        for s, grid in grids.items():
            xy, velocity = report(grid, nodes[:, 3]+eta, uv, wet, face_wet)
            require(len(xy) and np.isfinite(velocity).all(), "invalid report")
            _, reference = bowl(xy, t)
            error = np.sqrt(np.mean(np.sum((reference-velocity)**2, axis=1)))
            row[s] = {"points": np.column_stack((xy, velocity.round(5))).tolist(),
                      "centre_rmse": float(error)}
        results.append(row)
    for s in grids:
        counts = [len(r[s]["points"]) for r in results]
        print(s, "m", len(results), "frames", min(counts), max(counts),
              "full wet cells, max frame RMS vs centre", max(r[s]["centre_rmse"] for r in results))
    target.write_text(json.dumps(results, separators=(",", ":"), allow_nan=False))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
