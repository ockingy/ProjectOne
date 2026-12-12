"""Local PR85 evidence. Only use with trusted original EA 2019 archives."""
import argparse
from collections import Counter
import csv
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import zipfile

import numpy as np
from pyproj import Transformer
import shapely

from hydro_colne_mesh import axes, candidate, triangulate, LEVELS
from hydro_connectivity import sample_cells, FOUR, label
from hydro_sections import area

# PR73 docs/hydro-brightlingsea.md, southwest corner of 441 x 224 cells.
X0, Y0 = 338900, 5727900
BNG = Transformer.from_crs(32631, 27700, always_xy=True)
WINDOWS = dict(sonar=(124, 239, 3, 4), channel=(123, 238, 5, 6), bank=(124, 238, 4, 7),
               west=(124, 237, 4, 7), bend=(130, 235, 3, 6))


def metadata(paths):
    counts, features = Counter(), []
    for path in paths:
        with zipfile.ZipFile(path) as z:
            (gpkg,) = [i for i in z.infolist() if i.filename.endswith('_Metadata.gpkg')]
            if gpkg.file_size > 64*1024**2:
                raise ValueError("Oversized index")
            db = sqlite3.connect(':memory:')
            db.deserialize(z.read(gpkg))
            db.execute("pragma trusted_schema=off")
            db.execute("pragma query_only=on")
            for src, kind, year, blob in db.execute(
                    "SELECT SOURCE,SRVY_TYPE,SRVY_YEAR,Shape FROM survey_used_in_merging_process"):
                if blob[:2] != b'GP' or int.from_bytes(blob[4:8], 'little') != 27700:
                    raise ValueError("Expected BNG GeoPackage")
                offset = 8 + (0, 32, 48, 48, 64)[(blob[3] >> 1) & 7]
                key = f"{src.strip() or 'unknown'} / {kind} / {year}"
                counts[key] += 1
                features.append((key, shapely.from_wkb(blob[offset:])))
            db.close()
    return counts, features


def footprint(x, y, nx, ny, transform=BNG):
    return shapely.Polygon([transform.transform(x+100*j, y+100*i)
                            for j, i in [(0, 0), (nx, 0), (nx, ny), (0, ny)]])


def sill(z):
    """Lowest stage admitting a four-neighbour south-to-north path."""
    levels = np.unique(z)
    lo, hi = -1, len(levels)-1
    while hi-lo > 1:
        mid = (hi+lo)//2
        ids, _ = label(z <= levels[mid], FOUR)
        if np.intersect1d(ids[0, ids[0] > 0], ids[-1]).size:
            hi = mid
        else:
            lo = mid
    return float(levels[hi])


def geometry(z):
    return dict(sill_m=sill(z), band_m2=int(((z >= -1) & (z < 1)).sum()*4),
                sections={str(level): [area(row, 2, level) for row in z[25::50]]
                          for level in LEVELS})


def svg(path, title, grid, palette, legend, detail, overlay="", credit=""):
    h, w = grid.shape
    scale = min(940/w, 660/h)
    body = []
    for i, row in enumerate(grid[::-1]):
        ends = np.r_[0, np.where(np.diff(row) != 0)[0]+1, w]
        for l, r in zip(ends, ends[1:]):
            body.append(f'<path fill="{palette[row[l]]}" d="M{l} {i}h{r-l}v1H{l}Z"/>')
    path.write_text(f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 850">
<rect width="100%" height="100%" fill="white"/>
<g font-family="sans-serif" fill="#16344b">
<text x="30" y="38" font-size="24" font-weight="bold">{title}</text>
<text x="30" y="68" font-size="16">{detail} · North ↑</text>
<g transform="translate(30 90) scale({scale})">
<g shape-rendering="crispEdges">{''.join(body)}</g>{overlay}</g>
<text x="30" y="784" font-size="16">{legend}</text>
<text x="30" y="816" font-size="14">© Environment Agency copyright and/or database right 2019. All rights reserved. Research only.</text>
<text x="30" y="838" font-size="13">{credit}</text>
</g></svg>""")


def coverage(audit, out):
    with zipfile.ZipFile(audit) as z:
        rows = list(csv.DictReader(io.StringIO(z.read("coverage_100m_bng.csv").decode())))
        json.loads(z.read("coverage.json"))
    cells = {(int(r["west_bng_m"]), int(r["south_bng_m"])): int(r["valid_pixels"]) for r in rows}
    if len(cells) != len(rows) or len(rows) != 37500 or sum(cells.values()) != 55351066:
        raise ValueError("Expected December Colne audit")
    for name, title, x, y, w, h in [
            ("approaches", "Blackwater and Colne approaches", 585000, 200000, 300, 250),
            ("colne", "River Colne", 600000, 210000, 150, 150),
            ("creek", "Brightlingsea Creek", 606000, 213000, 60, 50)]:
        grid = np.full((h, w), -1)
        for (east, north), count in cells.items():
            i, j = (north-y)//100, (east-x)//100
            if 0 <= i < h and 0 <= j < w:
                grid[i, j] = 0 if count == 0 else 2 if count == 2500 else 1
        overlay = ""
        for key, (i, j, nr, nc) in WINDOWS.items():
            poly = footprint(X0+100*j, Y0+100*i, nc, nr)
            points = " ".join(f"{(a-x)/100},{h-(b-y)/100}" for a, b in poly.exterior.coords)
            overlay += f'<polygon points="{points}" fill="none" stroke="#c02b56" stroke-width=".22"><title>{key}</title></polygon>'
        svg(out/f"{name}.svg", title+" · 100 m survey support", grid,
            ["#cbd5df", "#f0ad37", "#168079", "#f6f6f6"],
            "Teal complete  ·  Amber partial  ·  Grey empty  ·  Pale outside audit  ·  Red test windows",
            f"BNG SW {x} E, {y} N · {w/10:g} × {h/10:g} km", overlay)


def run(inventory, audit, out):
    out.mkdir()
    coverage(audit, out)
    paths = [Path(x.strip()) for x in inventory.read_text().splitlines() if x.strip().endswith(".zip")]
    if len(paths) != 15:
        raise ValueError("Expected 15 original tiles")
    counts, features = metadata(paths)
    # All windows lie within the two east TM01 tiles.
    local = [p for p in paths if "TM0510" in p.name or "TM0515" in p.name]
    with tempfile.TemporaryDirectory() as tmp:
        reg = Path(tmp)/"grid.npz"
        np.savez(reg, x0=X0+23500, y0=Y0+12300, count=np.zeros((10, 10)), epsg=32631, step_m=100)
        cells, _, source = sample_cells(local, reg)
    result = dict(index=counts, source=source, windows={})
    for name, window in WINDOWS.items():
        inspect_patch(result, name, window, cells, source, features, out)
    (out/"qa.json").write_text(json.dumps(result, indent=2, allow_nan=False))


def inspect_patch(result, name, window, cells, source, features, out, *,
                  region="colne", offset=(123, 235), cut_m=(100, 400), credit=""):
    i, j, nr, nc = window
    epsg = source["epsg"]
    r, c = i-offset[0], j-offset[1]
    x, y = source["x0"]+100*c, source["y0"]+100*r
    if any((r+a, c+b) not in cells for a, b in np.ndindex(nr, nc)):
        result["windows"][name] = dict(window=window, rejected="Missing 2 m support")
        return
    patch = {(a, b): cells[r+a, c+b] for a, b in np.ndindex(nr, nc)}
    bed = np.block([[patch[a, b] for b in range(nc)] for a in range(nr)]).astype(float)
    poly = footprint(x, y, nc, nr, Transformer.from_crs(epsg, 27700, always_xy=True))
    groups = {}
    for key, geom in features:
        if geom.intersects(poly):
            groups.setdefault(key, []).append(geom.intersection(poly))
    summary = dict(window=window, origin=[x, y], samples=bed.size,
                   source_m2={k: shapely.union_all(v).area for k, v in groups.items()},
                   unclassified_m2=poly.difference(shapely.union_all(sum(groups.values(), []))).area,
                   survey=geometry(bed))
    result["windows"][name] = summary
    for spacing in (20, "bank", 10):
        rows, cols = axes(bed, spacing)
        cut = tuple(np.searchsorted(2*cols, cut_m))
        try:
            grid, qa = candidate(patch, (nr, nc), (x, y), cut, epsg=epsg,
                                 datum="ODN", spacing=spacing, region=region)
        except ValueError as exc:
            summary[str(spacing)] = dict(rejected=str(exc))
            continue
        prefix = out/f"{name}-{spacing}"
        prefix.with_suffix(".gr3").write_text(grid)
        nodes, ids, triangles, surface = triangulate(bed, spacing)
        summary[str(spacing)] = dict(**geometry(surface), checks=qa["checks"],
                                     nodes=nodes.size, elements=len(triangles))
        if spacing == "bank":
            lines = "".join(f"M{l} {len(bed)-a}H{r}V{len(bed)-b}Z"
                            for a, b in zip(rows, rows[1:]) for l, r in zip(cols, cols[1:]))
            lines += "".join(f"M0 {len(bed)-b}H{bed.shape[1]}" for b in rows)
            lines += "".join(f"M{r} 0V{len(bed)}" for r in cols)
            overlay = f'<path d="{lines}" stroke="#17324c" stroke-width=".16" fill="none"/>'
            overlay += f'<path d="M{cols[cut[0]]} {len(bed)}H{cols[cut[1]]}" stroke="#c02b56" stroke-width="1.5"/>'
            svg(prefix.with_suffix(".svg"), f"{region.title()} · {name} · mesh over survey",
                np.searchsorted(LEVELS, bed, side="right"),
                ["#6fb4ce", "#a4e1da", "#ead7aa", "#b9aa91"],
                "Blue below −1 m  ·  Mint −1 to 0  ·  Sand 0 to +1  ·  Brown above +1 m ODN  ·  Red artificial cut",
                f"UTM {epsg%100}N SW {x} E, {y} N · {nc*100} × {nr*100} m", overlay, credit)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("inventory", "audit", "out"):
        parser.add_argument(arg, type=Path)
    run(**vars(parser.parse_args()))
