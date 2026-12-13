"""Build a private, historical replay pack. Run outside the publication directory."""
import argparse
import base64
import hashlib
import json
import zipfile
from pathlib import Path
from datetime import datetime, timedelta
import numpy as np
import shapely as sh


def check(ok, message):
    if not ok:
        raise ValueError(message)


def load(path):
    return json.loads(path.read_bytes())


def shelf_cells(path, start, hours):
    """Read only native, persistently wet NW Shelf surface points at matching UTC hours."""
    from netCDF4 import Dataset, num2date
    with Dataset(path) as ds:
        time = ds["time"]
        stamp = num2date(time[:], time.units, calendar=getattr(time, "calendar", "standard"))
        lookup = {v.strftime("%Y-%m-%dT%H:%M:%S"): i for i, v in enumerate(stamp)}
        times = [lookup[(start+timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M:%S")] for h in range(hours)]
        check(times == list(range(times[0], times[0]+hours)), "Non-hourly regional file")
        lat, lon = ds["latitude"][:].filled(np.nan), ds["longitude"][:].filled(np.nan)
        check(lat.ndim == lon.ndim == 1 and np.all(np.diff(lat)>0) and np.all(np.diff(lon)>0),
              "Expected increasing NW Shelf coordinates")
        check(.012 < np.median(np.diff(lat)) < .015 and .025 < np.median(np.diff(lon)) < .035,
              "Expected NW Shelf 1.5 km grid")
        def read(var):
            check(var.units in ("m s-1", "m/s", "m s^-1"), "Expected m/s")
            check(var.dimensions == ("time", "depth", "latitude", "longitude"), "Unexpected dimensions")
            return var[times[0]:times[-1]+1, 0, ::3, ::3].filled(np.nan)
        check(0 <= ds["depth"][0] <= 1, "Surface data required")
        uv = np.stack([read(ds["uo"]), read(ds["vo"])], axis=-1)
        wet = (np.isfinite(uv) & (abs(uv)<15)).all(axis=(0, 3))
        # Keep every third native point for the offshore overview. Never extend a vector onto a dry cell.
        for j, i in zip(*np.where(wet)):
            x, y = float(lon[i*3]), float(lat[j*3])
            if -11.5 <= x <= 3.2 and 48.6 <= y <= 61.4:
                yield (round(x, 4), round(y, 4)), np.rint(uv[:, j, i]*100)


def make(root, archive, shelf=None):
    atlas = root/"atlas"
    runs = []
    for prefix, venue in [("b", "brightlingsea"), ("sx", "solent")]:
        path = root/(prefix+"40.json")
        r = load(path)
        check(r["venue"] == venue and r["seconds"] == 900, "Wrong local run")
        d = load(root/(prefix+"40-delta.json"))
        check(d["sha256"] == hashlib.sha256(path.read_bytes()).hexdigest(), "Wrong comparisons")
        r["delta"] = d["delta"]
        runs.append(r)
    start = datetime.fromisoformat(runs[0]["start"].replace("Z", "+00:00"))
    check(runs[0]["start"] == runs[1]["start"] and start.minute == start.second == 0, "Start")
    count = len(runs[0]["data"])
    check(count % 4 == 1 and count == len(runs[1]["data"]), "Length")
    hours = (count-1)//4+1
    index = {v["id"]: v for v in load(atlas/"venues/index.json")["venues"]}
    maps, sea, conflicts = [], {}, set()
    with zipfile.ZipFile(archive) as z:
        for name in sorted(z.namelist()):
            if not name.startswith("stream/") or not name.endswith("/latest.json"):
                continue
            f = json.loads(z.read(name))
            key = f["id"]
            check(name == f"stream/{key}/latest.json" and key in index, "Venue")
            check(f["model"] == "NWSHELF_ANALYSISFORECAST_PHY_004_013" and f["step"] == 3600, "Source")
            t = datetime.fromisoformat(f["t0"].replace("Z", "+00:00"))
            i = (start-t)//timedelta(hours=1)
            check(i >= 0 and t+timedelta(hours=i) == start and i+hours <= f["hours"], "Time")
            doc = load(atlas/"venues"/(key+".json"))
            land = [sh.make_valid(sh.Polygon(p[0], p[1:])) for p in doc["land"]]
            shape = sh.union_all(land)
            sh.prepare(shape)
            simple = sh.simplify(shape, .000035 if key in ("solent", "brightlingsea") else .00018)
            polys = [sh.get_coordinates(r).round(5).tolist() for p in sh.get_parts(simple)
                     if p.geom_type == "Polygon" for r in sh.get_rings(p)]
            detail = load(atlas/"venues/detail"/(key+".json"))
            places = [[name, x/100000, y/100000] for name, rank, x, y in detail["places"][:120]]
            maps.append(dict(id=key, name=index[key]["name"], box=doc["bbox"], rings=polys, places=places))
            pts = np.asarray(f["pts"])
            wet = ~sh.intersects_xy(shape, pts[:, 1], pts[:, 0])
            uv = np.stack([np.asarray(f[c]).reshape(f["hours"], len(pts))[i:i+hours]
                           for c in ("u", "v")], axis=2)
            check(np.isfinite(uv).all() and abs(uv).max() < 1500 and (uv == np.round(uv)).all(), "Units")
            for j in np.flatnonzero(wet & (np.asarray(f["q"]) == 1)):
                point = tuple(pts[j, ::-1].tolist())
                if point in sea and not np.array_equal(sea[point], uv[:, j]):
                    conflicts.add(point)
                sea[point] = uv[:, j]
    for point in conflicts:
        del sea[point]
    if shelf:
        check(start.utcoffset() == timedelta(0), "UTC required")
        for point, values in shelf_cells(shelf, start, hours):
            if point not in conflicts:
                sea.setdefault(point, values)
    regional = np.stack(list(sea.values()), axis=1).astype("<i2")
    print(len(maps), "maps", len(sea), "regional points", len(conflicts), "conflicts", hours, "hours")
    return dict(schema="sailhack-replay-1", maps=maps, outline=load(atlas/"app/uk-outline.json"),
                local=runs, points=list(sea), frames=[base64.b64encode(a).decode() for a in regional])


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("inputs", type=Path)
    p.add_argument("archive", type=Path)
    p.add_argument("target", type=Path)
    p.add_argument("--shelf", type=Path, help="Matching NW Shelf hourly surface uo/vo NetCDF subset")
    args = p.parse_args()
    result = make(args.inputs, args.archive, args.shelf)
    args.target.write_text(json.dumps(result, allow_nan=False, separators=(",", ":")), encoding="utf8")
