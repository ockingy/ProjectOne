"""Offline Solent survey and geometry preflight. No forcing or publication."""
import argparse
import csv
import io
import json
from pathlib import Path
import tempfile
import zipfile

import numpy as np
from pyproj import Transformer

from hydro_colne_audit import audit
from hydro_colne_checkpoint import footprint, inspect_patch, metadata, svg
from hydro_connectivity import sample_cells

CREDIT = ("Data/image courtesy of the Channel Coastal Observatory. "
          "Data available under New Forest District Council.")
X, Y = 598500, 5614000
BNG = Transformer.from_crs(32630, 27700, always_xy=True)
WINDOWS = dict(bramble=(124, 235, 6, 8), central=(140, 230, 5, 6),
               calshot=(157, 199, 3, 3), spit=(154, 194, 3, 3),
               gap=(142, 210, 4, 5))


def sources(directory):
    # Intersect the registered 429 x 222 grid with native 5 km tile boxes.
    bounds = BNG.transform_bounds(X, Y, X+42900, Y+22200)
    paths, missing = {}, []
    for x in range(int(bounds[0]//5000)*5, int(bounds[2]/1000)+1, 5):
        for y in range(int(bounds[1]//5000)*5, int(bounds[3]/1000)+1, 5):
            prefix = "SU" if y >= 100 else "SZ"
            code = f"{prefix}{x%100:02}{y%100:02}"
            tile = f"{prefix}{x%100//10}{y%100//10}" + ("n" if y%10 else "s") + ("e" if x%10 else "w")
            matches = list(directory.glob(f"surfzone_dem_2019-2019-2-{code}-*.zip"))
            if not matches:
                missing.append(tile)
            else:
                paths[tile], = matches
    return paths, missing


def run(directory, out):
    out.mkdir()
    paths, missing = sources(directory)
    archive = out/"coverage.zip"
    with tempfile.TemporaryDirectory() as tmp:
        inventory = Path(tmp)/"tiles.txt"
        inventory.write_text("".join(f"  {p}\n" for p in paths.values()))
        audit(inventory, archive, targets=list(paths))
    counts, features = metadata(paths.values())
    with zipfile.ZipFile(archive) as z:
        report = json.loads(z.read("coverage.json"))
        rows = csv.DictReader(io.StringIO(z.read("coverage_100m_bng.csv").decode()))
        coverage = np.full((250, 500), -1)
        for row in rows:
            i = (int(row["south_bng_m"])-85000)//100
            j = (int(row["west_bng_m"])-425000)//100
            count = int(row["valid_pixels"])
            coverage[i, j] = 2 if count == 2500 else int(count > 0)
    result = dict(index=counts, totals=report["totals"], missing=missing, windows={})
    print("Native tile totals", result["totals"], "Absent", missing, flush=True)
    overlay = ""
    for name, window in WINDOWS.items():
        i, j, nr, nc = window
        x, y = X+100*j, Y+100*i
        poly = footprint(x, y, nc, nr, BNG)
        points = " ".join(f"{(a-425000)/100},{(110000-b)/100}" for a, b in poly.exterior.coords)
        overlay += f'<polygon points="{points}" fill="none" stroke="#c02b56" stroke-width="1"><title>{name}</title></polygon>'
        left, bottom, right, top = poly.buffer(5).bounds
        local = [paths[t["tile"]] for t in report["tiles"] for l, b, r, n in [t["bounds"]]
                 if l < right and r > left and b < top and n > bottom]
        if not local:
            result["windows"][name] = dict(window=window, rejected="No tile")
            continue
        with tempfile.TemporaryDirectory() as tmp:
            reg = Path(tmp)/"grid.npz"
            np.savez(reg, x0=x, y0=y, count=np.zeros((nr, nc)), epsg=32630, step_m=100)
            cells, _, source = sample_cells(local, reg)
        inspect_patch(result, name, window, cells, source, features, out, region="solent",
                      offset=(i, j), cut_m=(100, 200) if nc >= 4 else (160, 200), credit=CREDIT)
        entry = result["windows"][name]
        entry["source"] = source
        print(name, len(cells), "of", nr*nc, "complete cells",
              "mesh written" if "nodes" in entry.get("bank", {}) else "rejected", flush=True)
    svg(out/"solent.svg", "Solent · 100 m native survey support", coverage,
        ["#cbd5df", "#f0ad37", "#168079", "#f6f6f6"],
        "Teal complete  ·  Amber partial  ·  Grey empty  ·  Pale missing tile  ·  Red test windows",
        "BNG SW 425000 E, 85000 N · 50 × 25 km · full tile envelope", overlay, CREDIT)
    (out/"qa.json").write_text(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("out", type=Path)
    run(**vars(parser.parse_args()))
