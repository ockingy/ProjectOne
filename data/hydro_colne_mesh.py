"""Brightlingsea/Colne SCHISM geometry preflight. No solver launch or publication."""
import argparse
import json
import tempfile
from pathlib import Path

import numpy as np
from scipy.ndimage import label
from hydro_connectivity import FOUR, analyse, sample_cells

LEVELS = (-1., 0., 1.)


def axes(bed, spacing):
    """Pixel-edge indices. Refine entire strips approaching the -1 to +1 m band."""
    if spacing not in ("bank", 10, 20):
        raise ValueError("Expected bank, 10 or 20 m")
    def axis(z):
        step = 5 if spacing == 10 else 10
        edges = np.arange(0, len(z)+1, step)
        if spacing == "bank":
            shallow = z.reshape(-1, step, z.shape[1]).max(axis=(1, 2)) >= -1
            edges = np.sort(np.r_[edges, edges[:-1][shallow]+5])
        return edges
    return axis(bed), axis(bed.T)


def triangulate(bed, spacing=20):
    """Split SW to NE. Interpolate survey centres to mesh nodes."""
    ny, nx = bed.shape
    rows, cols = axes(bed, spacing)
    padded = np.pad(bed, 1, mode="edge")
    nodes = sum(padded[np.ix_(rows+i, cols+j)] for i in (0, 1) for j in (0, 1))/4
    ids = np.arange(1, nodes.size+1).reshape(nodes.shape)
    sw, se, ne, nw = ids[:-1, :-1], ids[:-1, 1:], ids[1:, 1:], ids[1:, :-1]
    triangles = np.stack((sw, se, ne, sw, ne, nw), axis=-1).reshape(-1, 3)
    # Evaluate linear triangles back at original survey centres for topology QA.
    def fractions(edges, size):
        x = np.arange(size)+.5
        idx = np.searchsorted(edges, x)-1
        return idx, (x-edges[idx])/np.diff(edges)[idx]
    i, b = fractions(rows, ny)
    i, b = i[:, None], b[:, None]
    j, a = fractions(cols, nx)
    surface = (nodes[i, j]*(1-np.maximum(a, b)) + nodes[i+1, j+1]*np.minimum(a, b)
               + nodes[i, j+1]*np.maximum(a-b, 0) + nodes[i+1, j]*np.maximum(b-a, 0))
    return nodes, ids, triangles, surface


def audit(cells, shape, bed, surface, level):
    stats, _ = analyse(cells, shape, level)
    before, n = label(bed < level, FOUR)
    after, m = label(surface < level, FOUR)
    overlap = (before > 0) & (after > 0)
    pairs = np.unique(before[overlap].astype(np.int64)*(m+1)+after[overlap])
    # Bijective component correspondence rejects lost pools and new shortcuts.
    match = (len(pairs) == n == m and np.unique(pairs//(m+1)).size == n
             and np.unique(pairs % (m+1)).size == m)
    return dict(level_m_ODN=level, survey_components=n, mesh_components=m,
                matched=bool(match), survey_volume_m3=stats["known_water_volume_m3"],
                mesh_sample_volume_m3=float(np.maximum(level-surface, 0).sum()*4),
                changed_area_m2=int(((before > 0) != (after > 0)).sum()*4))


def candidate(cells, shape, origin, south, *, epsg, datum, spacing=20, region="colne"):
    """Complete rectangular pilot patch. South cut indices are inclusive."""
    nr, nc = shape
    if (region not in ("colne", "solent") or epsg != (32631 if region == "colne" else 32630)
            or datum != "ODN" or min(shape) < 1 or nr*nc > 400
            or not np.isfinite(origin).all() or len(origin) != 2
            or set(cells) != set(np.ndindex(shape))):
        raise ValueError("Require complete regional UTM ODN rectangle, at most 400 cells")
    bed = np.block([[np.asarray(cells[r, c], float) for c in range(nc)] for r in range(nr)])
    if bed.shape != (50*nr, 50*nc) or not np.isfinite(bed).all():
        raise ValueError("Missing 2 m survey support")
    rows, cols = axes(bed, spacing)
    nodes, ids, triangles, surface = triangulate(bed, spacing)
    start, end = south
    if not 0 <= start < end < ids.shape[1] or np.any(nodes[0, start:end+1] >= min(LEVELS)):
        raise ValueError("South cut needs continuous submerged nodes")
    if np.any(bed[0, cols[start]:cols[end]] >= min(LEVELS)):
        raise ValueError("South cut crosses surveyed shoal")
    checks = [audit(cells, shape, bed, surface, level) for level in LEVELS]
    if not all(row["matched"] for row in checks):
        raise ValueError("Mesh changes connectivity, refine or relocate patch: "+json.dumps(checks))
    ocean = ids[0, start:end+1]
    land = np.r_[ids[0, end:], ids[1:, -1], ids[-1, -2::-1],
                 ids[-2:0:-1, 0], ids[0, :start+1]]
    lines = [f"{region.title()} pilot EPSG:{epsg} depth positive below ODN",
             f"{len(triangles)} {nodes.size}"]
    for i, j in np.ndindex(nodes.shape):
        lines.append(f"{ids[i,j]} {origin[0]+2*cols[j]:.3f} {origin[1]+2*rows[i]:.3f} {-nodes[i,j]:.9f}")
    lines.extend(f"{t} 3 {a} {b} {c}" for t, (a,b,c) in enumerate(triangles, 1))
    lines.extend(["1", str(len(ocean)), str(len(ocean)), *map(str, ocean),
                  "1", str(len(land)), f"{len(land)} 0", *map(str, land)])
    return "\n".join(lines)+"\n", dict(checks=checks, open_nodes=ocean.tolist(),
        status="Geometry preflight only. Artificial closed sides. No tidal boundary approval.")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--grid", required=True, type=Path)
    p.add_argument("--archives", required=True, nargs="+", type=Path)
    p.add_argument("--window", required=True, nargs=4, type=int, metavar=("ROW","COL","NY","NX"))
    p.add_argument("--south", required=True, nargs=2, type=int)
    p.add_argument("--out", required=True, type=Path)
    args = p.parse_args()
    i, j, ny, nx = args.window
    if min(i,j) < 0 or min(ny,nx) < 1 or ny*nx > 400 or len(args.archives) > 20:
        p.error("Invalid window or archive count")
    if any(not a.is_file() or a.stat().st_size > 128*1024**2 for a in args.archives):
        p.error("Expected local survey archives up to 128 MiB each")
    with np.load(args.grid, allow_pickle=False) as registration:
        shape = registration["count"].shape
        if (len(shape) != 2 or i+ny > shape[0] or j+nx > shape[1]
                or registration["epsg"].item() != 32631 or registration["step_m"].item() != 100):
            p.error("Window outside registered UTM 31N grid")
        origin = (registration["x0"].item()+100*j, registration["y0"].item()+100*i)
    if any(not np.isfinite(v) or v != int(v) for v in origin):
        p.error("Expected whole metre UTM origin")
    # Limit the sampler to this window, excluding all unrelated venue cells.
    with tempfile.TemporaryDirectory() as tmp:
        window = Path(tmp)/"registration.npz"
        np.savez(window, count=np.zeros((ny,nx), np.uint16), x0=origin[0], y0=origin[1],
                 epsg=32631, step_m=100)
        cells, _, meta = sample_cells(args.archives, window)
    grid, qa = candidate(cells, (ny,nx), origin, args.south, epsg=meta["epsg"], datum="ODN")
    args.out.mkdir(parents=True, exist_ok=False)
    (args.out/"hgrid.gr3").write_text(grid)
    (args.out/"qa.json").write_text(json.dumps(dict(**qa, source=meta, window=args.window), indent=2))


if __name__ == "__main__":
    main()
