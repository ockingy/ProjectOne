"""Stage a versioned EMODnet-only customer pack. No network upload or R2 credentials.

Contour coordinates are integer metres relative to the manifest's projected
grid origin; levels are metres below LAT. Never fill or contour missing cells.
"""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
from html import escape

import numpy as np
from contourpy import contour_generator

import bathymetry as b

LEVELS = (2, 5, 10, 20, 30, 50)

def json_bytes(doc):
    return (json.dumps(doc,sort_keys=True,separators=(",",":"),allow_nan=False)+"\n").encode()

def sha(data):
    return hashlib.sha256(data).hexdigest()

def read_layer(directory, entry, dtype, shape):
    path = directory / entry["file"]
    data = path.read_bytes()
    if len(data) != entry["bytes"] or sha(data) != entry["sha256"]:
        raise ValueError("Layer integrity check failed: "+path.name)
    raw = gzip.decompress(data)
    if len(raw) != np.prod(shape)*np.dtype(dtype).itemsize:
        raise ValueError("Layer dimensions do not match manifest")
    return np.frombuffer(raw,dtype=dtype).reshape(shape)

def contours(elev, step):
    """Marching squares on valid cell centres. No extrapolation over holes."""
    if min(elev.shape)<2:
        raise ValueError("Grid too small for contours")
    ny,nx=elev.shape
    depth=np.ma.array(-elev.astype(np.float64)*b.SCALE,mask=elev==b.NODATA)
    g=contour_generator(x=(np.arange(nx)+.5)*step,
                        y=(np.arange(ny)+.5)*step,z=depth,
                        corner_mask=False,line_type="Separate")
    result={}
    for level in LEVELS:
        lines=[]
        for line in g.lines(level):
            pts=np.rint(line).astype(np.int64)
            keep=np.r_[True,np.any(np.diff(pts,axis=0)!=0,axis=1)]
            pts=pts[keep]
            if len(pts)>=2:
                lines.append(pts.tolist())
        result[str(level)]=lines
    return {"schema":1,"coordinates":"integer metres east/north of grid origin",
            "level_unit":"metres below LAT","levels":result}

def stage(directory, output):
    source=json.loads((directory/"manifest.json").read_text())
    if source["schema"]!=1 or source["datum"]!="LAT" or source["positive"]!="up" or source["step_m"]!=100:
        raise ValueError("Unsupported elevation contract")
    shape=(source["ny"],source["nx"])
    elev=read_layer(directory,source["elevation"],"<i2",shape)
    read_layer(directory,source["quality"],"u1",shape)
    c=contours(elev,source["step_m"])
    gz=gzip.compress(json_bytes(c),compresslevel=9,mtime=0)
    blobs={source[k]["file"]:(directory/source[k]["file"]).read_bytes() for k in ("elevation","quality")}
    blobs["contours.json.gz"]=gz
    # Version is content-addressed, including the spatial reference and attribution.
    contract={k:source[k] for k in ("venue","bbox_wgs84","epsg","x0","y0","nx","ny","step_m",
        "row_order","registration","datum","positive","unit","elevation_encoding","scale_m","nodata",
        "quality_encoding","quality_flags","source","source_spacing_degrees","source_url","metadata_url",
        "credit","licence","notice","resampling")}
    contract.update(schema=1,status="experimental",validated_for_navigation=False,
                    contour_levels_m=list(LEVELS),contour_encoding="gzip JSON integer metre polylines",
                    files={name:{"bytes":len(data),"sha256":sha(data)} for name,data in blobs.items()})
    version=sha(json_bytes(contract))
    contract["version"]=version
    root=output/"bathymetry"/source["venue"]
    dest=root/version
    dest.mkdir(parents=True,exist_ok=True)
    for name,data in blobs.items():
        (dest/name).write_bytes(data)
    manifest=json_bytes(contract)
    (dest/"manifest.json").write_bytes(manifest)
    pointer={"schema":1,"venue":source["venue"],"version":version,
             "manifest":version+"/manifest.json","manifest_sha256":sha(manifest),
             "status":"experimental","notice":source["notice"]}
    # Pointer last; this is only a local staging tree, not a publication.
    (root/"latest.json").write_bytes(json_bytes(pointer))
    summary={"venue":source["venue"],"version":version,
             "contour_polyline_counts":{k:len(v) for k,v in c["levels"].items()},
             "contour_vertex_count":sum(len(line) for v in c["levels"].values() for line in v),
             "elevation_bytes":len(blobs[source["elevation"]["file"]]),
             "quality_bytes":len(blobs[source["quality"]["file"]]),
             "contour_bytes":len(gz),"manifest_bytes":len(manifest),
             "total_pack_bytes":sum(map(len,blobs.values()))+len(manifest),
             "note":"Staged only; OSM-derived coastal context and native scientific archives excluded."}
    (directory/"pack-report.json").write_bytes(json_bytes(summary))
    preview(directory/"contour-preview.html",elev,c,contract)
    return summary

def preview(path,elev,c,m):
    from bathymetry_quality import render_map
    # Render background bands and append contours in the same coordinate system.
    depth=-elev.astype(np.float64)*b.SCALE
    bands=np.digitize(depth,[.00001,2,5,10,20])+1
    bands[elev==b.NODATA]=0
    render_map(path,m["venue"]+" — indicative seabed contours",bands,
        ["Unknown","At/above LAT","0–2 m","2–5 m","5–10 m","10–20 m","20+ m"],
        ["#53616c","#b8b6a1","#bde7db","#80c9c8","#4993ad","#26617f","#183c58"],
        "Experimental EMODnet contours at 2, 5, 10, 20, 30 and 50 m below LAT; no extrapolation across missing cells. Grid north up.")
    html=path.read_text()
    # This preview contains no OSM geometry.
    html=html.replace(" · © OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright).","")
    paths=[]
    for level,lines in c["levels"].items():
        for line in lines:
            coords=" ".join(f"{x/m['step_m']:.2f},{m['ny']-y/m['step_m']:.2f}" for x,y in line)
            paths.append(f'<polyline points="{coords}" fill="none" stroke="#eef7f9" stroke-width=".45" opacity=".8"><title>{escape(level)} m below LAT</title></polyline>')
    path.write_text(html.replace("</svg>","".join(paths)+"</svg>"),encoding="utf-8")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--venue",default="solent")
    p.add_argument("--out",type=Path,default=b.ROOT/"out"/"bathymetry")
    p.add_argument("--stage",type=Path,default=b.ROOT/"out"/"bathymetry-stage")
    args=p.parse_args()
    if not args.venue.isascii() or not args.venue.replace("-","").replace("_","").isalnum():
        p.error("Invalid venue ID")
    print(json.dumps(stage(args.out/args.venue,args.stage),indent=2))

if __name__=="__main__":
    main()
