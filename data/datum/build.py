"""Chart-datum conversion data for the app's single depth display.

1. Offsets: Chart Datum relative to ODN at official ports (ports.json, NTSLF). The app interpolates them with
   inverse-distance weighting (nearest 3 ports, power 2) to convert EA survey elevations (ODN) to chart datum.
2. EMODnet check: for each reviewed survey venue, compare the released EMODnet LAT pack with the EA survey pack
   on wet cells (EMODnet below -2 m). If the overlap is strong (>= 500 wet cells, correlation >= 0.9), the
   median ODN-LAT gap must match the interpolated port offset within TOL, otherwise EMODnet is hidden at that
   venue. Weak or no overlap leaves the venue 'unchecked' (EMODnet shown, labelled as not cross-checked).
Writes data/datum/emodnet-check.json and app/depth-datum.js. Needs network to api.sailhack.com.
Run from the repository root: python data/datum/build.py
"""
import gzip, json, math, urllib.request
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
API = "https://api.sailhack.com/data/bathymetry/"
TOL = 0.6
PORTS = json.loads((ROOT/"data/datum/ports.json").read_text())


def dist_km(a, b, c, d):
    return 6371*math.hypot(math.radians(d-b)*math.cos(math.radians((a+c)/2)), math.radians(c-a))


def offset(lat, lon):
    """Chart datum minus ODN (m) at a point: inverse-distance weighting of the 3 nearest ports, power 2."""
    near = sorted((dist_km(lat, lon, p[1], p[2]), p[3]) for p in PORTS["ports"])[:3]
    if near[0][0] < 0.5: return near[0][1]
    w = [1/d**2 for d, _ in near]
    return sum(wi*o for wi, (_, o) in zip(w, near))/sum(w)


def get(url):
    req = urllib.request.Request(url, headers={"Origin": "https://sailhack.com", "User-Agent": "sailhack-datum-check"})
    return urllib.request.urlopen(req, timeout=60).read()


def pack(base, open_):
    p = json.loads(open_(base + "/latest.json")); m = json.loads(open_(base + "/" + p["manifest"]))
    z = np.frombuffer(gzip.decompress(open_(base + "/" + p["version"] + "/elevation.i16.gz")), "<i2").reshape(m["ny"], m["nx"])
    return m, z


def main():
    venues = {v["id"]: v for v in json.loads((ROOT/"data/venues.json").read_text())["venues"]}
    listed = json.loads((ROOT/"data/survey-venues.json").read_text())["venues"]
    report = {}
    for vid in listed:
        w, s, e, n = venues[vid]["bbox"]; port = offset((s+n)/2, (w+e)/2)
        om, oz = pack(str(ROOT/"data/survey-packs/bathymetry"/(vid+"-odn")), lambda f: Path(f).read_bytes())
        lm, lz = pack(API + vid, get)
        assert all(om[k] == lm[k] for k in ("epsg", "x0", "y0", "nx", "ny")), vid
        ok = (oz != -32768) & (lz != -32768); a = oz[ok]/10; b = lz[ok]/10; wet = b < -2
        r = {"port_offset_m": round(port, 2), "wet_cells": int(wet.sum())}
        if wet.sum() >= 500:
            r["correlation"] = round(float(np.corrcoef(a[wet], b[wet])[0, 1]), 3)
            r["emodnet_gap_m"] = round(float(np.median(a[wet] - b[wet])), 2)
        strong = r.get("correlation", 0) >= 0.9
        r["status"] = "unchecked" if not strong else ("checked" if abs(r["emodnet_gap_m"] - port) <= TOL else "failed")
        report[vid] = r
        print(vid, r, flush=True)
    (ROOT/"data/datum/emodnet-check.json").write_text(json.dumps({"tolerance_m": TOL, "venues": report}, indent=1) + "\n")
    js = {"ports": [[p[1], p[2], p[3]] for p in PORTS["ports"]],
          "failed": sorted(k for k, r in report.items() if r["status"] == "failed"),
          "checked": sorted(k for k, r in report.items() if r["status"] == "checked")}
    (ROOT/"app/depth-datum.js").write_text("window.DEPTH_DATUM = " + json.dumps(js, separators=(",", ":")) + ";\n")


if __name__ == "__main__":
    main()
