"""Prepare local subgrid input without combining ODN and LAT."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import numpy as np

def read_layer(pack,entry,dtype,shape):
    data=(pack/entry["file"]).read_bytes()
    if len(data)!=entry["bytes"] or hashlib.sha256(data).hexdigest()!=entry["sha256"]:
        raise ValueError("Layer integrity check failed")
    raw=gzip.decompress(data)
    if len(raw)!=np.prod(shape)*np.dtype(dtype).itemsize:
        raise ValueError("Layer length differs from grid")
    return np.frombuffer(raw,dtype).reshape(shape)

def build(pack,out):
    m=json.loads((pack/"manifest.json").read_text())
    q=json.loads((pack/"quality-report.json").read_text())
    if (m["schema"]!=1 or m["datum"]!="LAT" or m["positive"]!="up"
        or m["epsg"] not in (32630,32631) or m["step_m"]!=100
        or m["row_order"]!="south_to_north" or m["registration"]!="cell_center"
        or m["elevation_encoding"]!="int16_le" or m["scale_m"]!=.1
        or m["nodata"]!=-32768 or m["nx"]*m["ny"]>200000):
        raise ValueError("Unexpected subgrid baseline")
    shape=(m["ny"],m["nx"])
    raw=read_layer(pack,m["elevation"],"<i2",shape)
    context=read_layer(pack,q["context"],"u1",shape)
    if not np.isin(context,np.arange(7)).all() or not np.array_equal(raw!=-32768,np.isin(context,[2,3,4,5])):
        raise ValueError("Invalid or inconsistent coastal context")
    out.parent.mkdir(parents=True,exist_ok=True)
    np.savez_compressed(out,baseline_LAT_m=np.where(raw==-32768,np.nan,raw.astype(float)*.1),
        coastal_context=context,**{k:m[k] for k in ("epsg","x0","y0","step_m")})

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pack",type=Path,required=True);p.add_argument("--out",type=Path,required=True)
    a=p.parse_args();build(a.pack,a.out)
