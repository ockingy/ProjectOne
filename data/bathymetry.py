"""Build a compact, signed LAT seabed grid from the EMODnet 2024 published DTM.

Run from repo root: python data/bathymetry.py --venue solent
Dependencies: numpy, pyproj. No secrets, uploads, or changes to live tide logic.
"""
import argparse
import gzip
import hashlib
import io
import json
import math
import time
import http.client
import socket
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://erddap.emodnet.eu/erddap/griddap/bathymetry_dtm_2024"
METADATA = "https://erddap.emodnet.eu/erddap/info/bathymetry_dtm_2024/index.html"
STEP = 100
NODATA = -32768
SCALE = 0.1
CREDIT = ("Created by EMODnet (https://emodnet.ec.europa.eu/en/), owned by the EU "
          "and licensed under CC BY 4.0. Resampled and quantised by SailHack.")
NOTICE = "Indicative seabed geometry relative to LAT; not for navigation or safety at sea."

def download_native(req):
    """Retry only transient transport failures, with a bounded request/backoff budget.
    Data validation remains outside the retry loop; never retry invalid rasters.
    """
    delays = (10, 30)
    for attempt in range(len(delays) + 1):
        try:
            with urlopen(req, timeout=60) as response:
                return response.read(32 * 1024 * 1024 + 1)
        except HTTPError as exc:
            # Permanent errors (e.g. bad query, missing dataset) fail immediately.
            if exc.code not in (408, 429, 500, 502, 503, 504):
                raise
            retry_after = exc.headers.get("Retry-After", "") if exc.headers else ""
            exc.close()
            if attempt == len(delays):
                raise
            # Never override an explicit long server cooldown. Leave the venue
            # failed for a later manual retry rather than hammer the service.
            if retry_after:
                try:
                    wait = int(retry_after)
                except ValueError:
                    from email.utils import parsedate_to_datetime
                    try:
                        wait = max(0, parsedate_to_datetime(retry_after).timestamp() - time.time())
                    except (TypeError, ValueError, OverflowError):
                        raise exc
                if wait > 60:
                    raise
            else:
                wait = 0
            delay = max(delays[attempt], wait)
            reason = "HTTP " + str(exc.code)
        except (URLError, TimeoutError, ConnectionError, http.client.IncompleteRead,
                http.client.RemoteDisconnected) as exc:
            if isinstance(exc, URLError) and isinstance(exc.reason, socket.gaierror) and exc.reason.errno != socket.EAI_AGAIN:
                raise
            # Certificate verification is a configuration/trust error, not transient.
            import ssl
            if isinstance(exc, URLError) and isinstance(exc.reason, ssl.SSLError):
                raise
            if attempt == len(delays):
                raise
            delay = delays[attempt]
            reason = type(exc).__name__
        print(f"EMODnet transient failure ({reason}); retry {attempt+1}/{len(delays)} in {delay}s", flush=True)
        time.sleep(delay)
    raise AssertionError("unreachable")


def fetch_native(bbox):
    """Download native centres plus interpolation provenance, with a small margin."""
    w, s, e, n = bbox
    pad = 0.004
    subset = f"[({s-pad:.7f}):1:({n+pad:.7f})][({w-pad:.7f}):1:({e+pad:.7f})]"
    query = ",".join(v + subset for v in ("elevation", "interpolation_flag"))
    url = SOURCE + ".csv0?" + quote(query, safe=",")
    req = Request(url, headers={"User-Agent": "SailHack seabed prototype (sailhack.com)"})
    raw = download_native(req)
    if len(raw) > 32 * 1024 * 1024:
        raise ValueError("Source response too large; split the venue")
    return (*parse_native(raw, bbox), url)

def parse_native(raw, bbox):
    """Validate the ERDDAP CSV0 coordinate order and native cell spacing."""
    rows = np.loadtxt(io.BytesIO(raw), delimiter=",", ndmin=2)
    if rows.shape[1] != 4 or not np.isfinite(rows[:, :2]).all():
        raise ValueError("Unexpected ERDDAP CSV layout")
    lat, iy = np.unique(rows[:, 0], return_inverse=True)
    lon, ix = np.unique(rows[:, 1], return_inverse=True)
    if len(lat) < 2 or len(lon) < 2 or len(rows) != len(lat)*len(lon):
        raise ValueError("Source is not a complete rectangular grid")
    if np.unique(iy*len(lon)+ix).size != len(rows):
        raise ValueError("Duplicate source cells")
    w,s,e,n = bbox
    spacing = 1/960
    for axis, lo, hi in ((lat,s,n),(lon,w,e)):
        if not np.allclose(np.diff(axis), spacing, rtol=0, atol=1e-7):
            raise ValueError("Unexpected native grid spacing")
        if axis[0] > lo or axis[-1] < hi or axis[0] < lo-0.006 or axis[-1] > hi+0.006:
            raise ValueError("Source coordinates do not cover requested bounds")
    z = np.full((len(lat), len(lon)), np.nan)
    flags = np.full(z.shape, 255, dtype=np.uint8)
    z[iy, ix] = rows[:, 2]
    f = rows[:, 3]
    flags[iy, ix] = np.where(np.isin(f, [0, 1]), f, 255).astype(np.uint8)
    return lat, lon, z, flags

def nearest(axis, target):
    right = np.clip(np.searchsorted(axis, target), 1, len(axis)-1)
    left = right-1
    return np.where(abs(target-axis[left]) <= abs(target-axis[right]), left, right)

def pack(z):
    """Signed decimetres. Missing and out-of-range values are never zero-filled."""
    good = np.isfinite(z) & (z >= -3276.7) & (z <= 3276.7)
    out = np.full(z.shape, NODATA, dtype="<i2")
    out[good] = np.rint(z[good]/SCALE).astype("<i2")
    return out

def grid(bbox, lat, lon, z, flags):
    w,s,e,n = bbox
    if not (-180 <= w < e <= 180 and 0 < s < n < 84):
        raise ValueError("Only northern, non-antimeridian venues supported")
    zone = min(60, int(((w+e)/2+180)//6)+1)
    epsg = 32600 + zone
    forward = Transformer.from_crs(4326, epsg, always_xy=True)
    inverse = Transformer.from_crs(epsg, 4326, always_xy=True)
    # Densify the bounding box before projecting; retain complete 100 m cells.
    left,bottom,right,top = forward.transform_bounds(w,s,e,n,densify_pts=21)
    x0, y0 = math.floor(left/STEP)*STEP, math.floor(bottom/STEP)*STEP
    nx, ny = math.ceil((right-x0)/STEP), math.ceil((top-y0)/STEP)
    if nx*ny > 2_000_000:
        raise ValueError("Venue exceeds 2 million cells")
    xx, yy = np.meshgrid(x0+(np.arange(nx)+0.5)*STEP,
                         y0+(np.arange(ny)+0.5)*STEP)
    glon, glat = inverse.transform(xx, yy)
    inside = ((glon >= w)&(glon <= e)&(glat >= s)&(glat <= n)
              &(glon >= lon[0])&(glon <= lon[-1])
              &(glat >= lat[0])&(glat <= lat[-1]))
    iy, ix = nearest(lat, glat), nearest(lon, glon)
    vals = np.where(inside, z[iy, ix], np.nan)
    elev = pack(vals)
    quality = np.where(elev != NODATA, flags[iy, ix], 255).astype(np.uint8)
    return elev, quality, {"epsg":epsg,"x0":x0,"y0":y0,"nx":nx,"ny":ny,
                          "step_m":STEP,"row_order":"south_to_north",
                          "registration":"cell_center"}

def write_gzip(path, array):
    data = gzip.compress(array.tobytes(order="C"), compresslevel=9, mtime=0)
    path.write_bytes(data)
    return {"file":path.name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest()}

def preview(path, elev, quality, meta):
    """A local, north-up inspection image (not a chart or deployed app feature)."""
    from html import escape
    ny,nx = elev.shape
    # Paint unknown / above-LAT / shallow / deep separately.
    palette = ["#53616c","#b8b6a1","#bde7db","#80c9c8","#4993ad","#26617f","#183c58"]
    depth = -elev.astype(np.int32)*SCALE
    bands = np.digitize(depth,[0.00001,2,5,10,20])+1
    bands[elev==NODATA]=0
    paths = [[] for _ in palette]
    for y,row in enumerate(bands[::-1]):
        ends = np.r_[0,np.flatnonzero(row[1:] != row[:-1])+1,nx]
        for a,b in zip(ends[:-1],ends[1:]):
            paths[int(row[a])].append(f"M{a} {y}h{b-a}v1H{a}z")
    shapes = "".join(f'<path fill="{c}" d="{"".join(p)}"/>' for c,p in zip(palette,paths))
    labels = ["Unknown","At/above LAT","0–2 m","2–5 m","5–10 m","10–20 m","20+ m"]
    legend = " ".join(f'<span style="background:{c};color:{"#102536" if i in (1,2,3) else "white"};padding:6px;display:inline-block">{l}</span>' for i,(c,l) in enumerate(zip(palette,labels)))
    path.write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SailHack seabed preview</title>
<body style="background:#102536;color:#e8f3f9;font:16px system-ui;margin:20px;max-width:950px">
<h1>{escape(meta['venue'])} – seabed geometry</h1>
<p>{escape(NOTICE)} 100 m output grid; source resolution varies.</p>
<p>{legend}</p><svg role="img" aria-label="North-up indicative seabed elevation bands" style="width:100%;height:auto" viewBox="0 0 {nx} {ny}">{shapes}</svg>
<p>Depth bands are relative to LAT, not today's water depth. Above-LAT cells are not a land mask. No coastline overlay or tidal flow correction yet.</p>
<p>{escape(CREDIT)}</p></body></html>""", encoding="utf-8")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--venue",default="solent")
    p.add_argument("--out",type=Path,default=ROOT/"out"/"bathymetry")
    args=p.parse_args()
    venues=json.loads((ROOT/"data"/"venues.json").read_text())["venues"]
    v=next((x for x in venues if x["id"]==args.venue and not x.get("inland")),None)
    if v is None:
        p.error("Unknown or inland venue")
    lat,lon,z,flags,url=fetch_native(v["bbox"])
    elev,q,meta=grid(v["bbox"],lat,lon,z,flags)
    if not np.any((elev != NODATA)&(elev < 0)):
        raise ValueError("No valid submerged cells; refusing empty pack")
    dest=args.out/v["id"]
    dest.mkdir(parents=True,exist_ok=True)
    meta.update({"schema":1,"venue":v["id"],"bbox_wgs84":v["bbox"],
        "source":"EMODnet DTM 2024","source_url":url,"metadata_url":METADATA,
        "source_spacing_degrees":1/960,"datum":"LAT","positive":"up","unit":"m",
        "elevation_encoding":"int16_le","scale_m":SCALE,"nodata":NODATA,
        "quality_encoding":"uint8","quality_flags":{"0":"not flagged interpolated","1":"interpolated","255":"unknown"},
        "resampling":"nearest native centre","credit":CREDIT,"licence":"https://creativecommons.org/licenses/by/4.0/",
        "notice":NOTICE,"valid_cells":int(np.count_nonzero(elev!=NODATA)),
        "interpolated_cells":int(np.count_nonzero(q==1))})
    # Native, unquantised elevations and flags are retained for later solver development.
    # This archive is a development artifact, not part of the customer download.
    np.savez_compressed(dest/"native.npz", latitude=lat, longitude=lon,
                        elevation=z, interpolation_flag=flags)
    meta["elevation"]=write_gzip(dest/"elevation.i16.gz",elev)
    meta["quality"]=write_gzip(dest/"quality.u8.gz",q)
    valid = elev != NODATA
    wet = valid & (elev < 0)
    raw_bytes = elev.nbytes + q.nbytes
    packed_bytes = meta["elevation"]["bytes"] + meta["quality"]["bytes"]
    report = {"native_grid_shape":list(z.shape), "output_grid_shape":list(elev.shape),
              "cells":int(elev.size), "valid_cells":int(valid.sum()),
              "missing_cells":int((~valid).sum()), "below_LAT_cells":int(wet.sum()),
              "at_or_above_LAT_cells":int((valid & ~wet).sum()),
              "flagged_interpolated_cells":int((q==1).sum()),
              "unknown_quality_valid_cells":int((valid & (q==255)).sum()),
              "min_elevation_m_LAT":float(elev[valid].min()*SCALE),
              "max_elevation_m_LAT":float(elev[valid].max()*SCALE),
              "raw_grid_bytes":raw_bytes,"compressed_grid_bytes":packed_bytes,
              "compression_ratio":round(raw_bytes/packed_bytes,3),
              "native_archive_bytes":(dest/"native.npz").stat().st_size,
              "note":"Below LAT is not a validated water mask; grid statistics are not accuracy validation."}
    (dest/"report.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
    (dest/"manifest.json").write_text(json.dumps(meta,indent=2)+"\n",encoding="utf-8")
    preview(dest/"preview.html",elev,q,meta)
    print(json.dumps(meta,indent=2))

if __name__ == "__main__":
    main()
