"""Development-only quality audit of an existing SailHack bathymetry pack.

The OSM coastline is a mapped shoreline, approximately mean high water,
not a verified permanent-land or wet/dry solver boundary.
"""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen
from html import escape

import numpy as np
from pyproj import Transformer
from shapely import Polygon, union_all, intersects_xy
from shapely.validation import make_valid

import bathymetry as b

FIELDS = ("elevation", "interpolation_flag", "value_count", "cdi_index",
          "stdev", "elevation_min", "elevation_max")
CLASSES = {
    0: "Outside venue",
    1: "Mapped land / shore, missing elevation",
    2: "Mapped land / shore, at or above LAT",
    3: "Mapped land / below-LAT conflict",
    4: "Outside mapped land, below LAT",
    5: "Outside mapped land, at/above LAT (possible intertidal)",
    6: "Outside mapped land, missing elevation",
}
COLORS = ["#34404a","#a5a496","#b8b5a1","#dd965c","#286b8c","#9ec9b4","#d6af60"]

def fetch_fields(bbox):
    w,s,e,n = bbox
    pad = .004
    subset = f"[({s-pad:.7f}):1:({n+pad:.7f})][({w-pad:.7f}):1:({e+pad:.7f})]"
    url = b.SOURCE + ".csv0?" + quote(",".join(f+subset for f in FIELDS),safe=",")
    req = Request(url, headers={"User-Agent":"SailHack seabed audit (sailhack.com)"})
    with urlopen(req, timeout=180) as response:
        raw = response.read(64*1024*1024+1)
    if len(raw) > 64*1024*1024:
        raise ValueError("Source response too large")
    rows = np.loadtxt(io.BytesIO(raw),delimiter=",",ndmin=2)
    if rows.shape[1] != len(FIELDS)+2 or not np.isfinite(rows[:,:2]).all():
        raise ValueError("Unexpected extended source columns")
    lat,iy = np.unique(rows[:,0],return_inverse=True)
    lon,ix = np.unique(rows[:,1],return_inverse=True)
    if len(rows) != len(lat)*len(lon) or np.unique(iy*len(lon)+ix).size != len(rows):
        raise ValueError("Extended source is not rectangular")
    data = {}
    for i,name in enumerate(FIELDS):
        a = np.full((len(lat),len(lon)),np.nan)
        a[iy,ix] = rows[:,i+2]
        data[name] = a
    return lat,lon,data,url

def classify(elev,inside,land):
    """Keep missing and conflicts explicit; never turn them into zero depth."""
    valid = elev != b.NODATA
    result = np.zeros(elev.shape,dtype=np.uint8)
    result[inside & land & ~valid] = 1
    result[inside & land & valid & (elev>=0)] = 2
    result[inside & land & valid & (elev<0)] = 3
    result[inside & ~land & valid & (elev<0)] = 4
    result[inside & ~land & valid & (elev>=0)] = 5
    result[inside & ~land & ~valid] = 6
    return result

def coordinates(m):
    x,y = np.meshgrid(m["x0"]+(np.arange(m["nx"])+.5)*m["step_m"],
                      m["y0"]+(np.arange(m["ny"])+.5)*m["step_m"])
    lon,lat = Transformer.from_crs(m["epsg"],4326,always_xy=True).transform(x,y)
    w,s,e,n = m["bbox_wgs84"]
    return lon,lat,(lon>=w)&(lon<=e)&(lat>=s)&(lat<=n)

def mapped_land(doc,lon,lat):
    polys = [make_valid(Polygon(rings[0],rings[1:])) for rings in doc["land"] if rings]
    if not polys:
        raise ValueError("No coastline polygons: cannot distinguish land")
    return intersects_xy(union_all(polys),lon,lat)

def render_map(path, title, classes, labels, colors, note):
    ny,nx = classes.shape
    paths = [[] for _ in colors]
    for y,row in enumerate(classes[::-1]):
        ends=np.r_[0,np.flatnonzero(row[1:]!=row[:-1])+1,nx]
        for a,z in zip(ends[:-1],ends[1:]):
            paths[int(row[a])].append(f"M{a} {y}h{z-a}v1H{a}z")
    shapes="".join(f'<path fill="{c}" d="{"".join(p)}"/>' for c,p in zip(colors,paths))
    legend="".join(f'<div><span style="display:inline-block;width:18px;height:14px;background:{c}"></span> {escape(l)}</div>' for c,l in zip(colors,labels))
    path.write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{escape(title)}</title>
<body style="background:#102536;color:#e8f3f9;font:16px system-ui;margin:20px;max-width:1100px">
<h1>{escape(title)}</h1><p>{escape(note)}</p>
<svg role="img" aria-label="{escape(title)}" style="width:100%;height:auto" viewBox="0 0 {nx} {ny}">{shapes}</svg>
{legend}<p>{escape(b.CREDIT)} · © OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright).</p>
<p>Grid north up. Experimental data, not for navigation or safety at sea.</p></body></html>""",encoding="utf-8")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--venue",default="solent")
    p.add_argument("--out",type=Path,default=b.ROOT/"out"/"bathymetry")
    args=p.parse_args()
    if not args.venue.isascii() or not args.venue.replace("-","").replace("_","").isalnum():
        p.error("Invalid venue ID")
    dest=args.out/args.venue
    m=json.loads((dest/"manifest.json").read_text())
    coast_path=b.ROOT/"venues"/(args.venue+".json")
    coast_raw=coast_path.read_bytes()
    coast=json.loads(coast_raw)
    if coast["bbox"] != m["bbox_wgs84"] or coast["id"] != m["venue"]:
        raise ValueError("Coast and elevation venue bounds differ")
    elev=np.frombuffer(gzip.decompress((dest/m["elevation"]["file"]).read_bytes()),
                       dtype="<i2").reshape(m["ny"],m["nx"])
    lon,lat,inside=coordinates(m)
    land=mapped_land(coast,lon,lat)
    context=classify(elev,inside,land)
    lat0,lon0,fields,url=fetch_fields(m["bbox_wgs84"])
    with np.load(dest/"native.npz",allow_pickle=False) as native:
        if not (np.array_equal(lat0,native["latitude"]) and np.array_equal(lon0,native["longitude"])
                and np.array_equal(fields["elevation"],native["elevation"],equal_nan=True)):
            raise ValueError("Extended source changed relative to base pack")
    iy,ix=b.nearest(lat0,lat),b.nearest(lon0,lon)
    # Keep raw metadata, including unknown flags, without asserting accuracy.
    np.savez_compressed(dest/"native-provenance.npz",latitude=lat0,longitude=lon0,**fields)
    sampled={name:a[iy,ix] for name,a in fields.items()}
    water=context==4
    count=sampled["value_count"]
    cdi=sampled["cdi_index"]
    sd=sampled["stdev"]
    flag=sampled["interpolation_flag"]
    classes=np.zeros(elev.shape,dtype=np.uint8)
    classes[water]=1
    classes[water & (count>0)]=2
    classes[water & (flag==1)]=3
    classes[water & (flag==0)]=4
    n=int(water.sum())
    report={"scope":"Experimental mapped-water below-LAT cells; not accuracy estimates",
            "source_url":url,"coast_sha256":hashlib.sha256(coast_raw).hexdigest(),
            "coast_licence":"https://www.openstreetmap.org/copyright",
            "context_counts":{label:int((context==k).sum()) for k,label in CLASSES.items()},
            "mapped_water_below_LAT_cells":n,
            "positive_value_count_cells":int((water & (count>0)).sum()),
            "source_reference_index_present_cells":int((water & np.isfinite(cdi) & (cdi>=0)).sum()),
            "nonnegative_stdev_present_cells":int((water & np.isfinite(sd) & (sd>=0)).sum()),
            "minmax_present_cells":int((water & np.isfinite(sampled["elevation_min"]) & np.isfinite(sampled["elevation_max"])).sum()),
            "raw_flag_counts":{str(v):int((water & (flag==v)).sum()) for v in np.unique(flag[water & np.isfinite(flag)])},
            "raw_flag_missing_cells":int((water & ~np.isfinite(flag)).sum()),
            "context":b.write_gzip(dest/"coastal-context.u8.gz",context),
            "note":"OSM is mapped shoreline, not permanent land or a wet/dry mask. Source metadata does not measure forecast or depth accuracy. Keep derived OSM layer separate and review ODbL obligations before distribution."}
    (dest/"quality-report.json").write_text(json.dumps(report,indent=2)+"\n")
    render_map(dest/"coastal-context.html",args.venue+" coastal context",context,list(CLASSES.values()),COLORS,report["note"])
    render_map(dest/"source-quality.html",args.venue+" source metadata",classes,
        ["Not mapped-water below LAT","No positive count / unknown flag","Positive value count / unknown flag",
         "Flagged extrapolated","Not flagged extrapolated"],
        ["#53616c","#d6af60","#65a89b","#e0905d","#478caa"],
        "Metadata availability only. A positive count is not proof of surveyed accuracy. Unknown flags are not proof of inaccurate depth.")
    print(json.dumps(report,indent=2))

if __name__=="__main__":
    main()
