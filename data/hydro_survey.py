"""Experimental survey acquisition and comparison. Never modifies the customer grid.

SurfZone is ODN; the baseline is LAT. Report coverage and source elevations
without assuming a datum offset. Only an explicitly documented spatial offset
grid permits absolute comparison. Independence must be checked separately.
"""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET
import math

import numpy as np
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
from pyproj import Transformer
from bathymetry import NODATA
from bathymetry_pack import read_layer

WCS="https://environment.data.gov.uk/spatialdata/ea-surfzone-dem-2019/wcs"
METADATA="https://www.data.gov.uk/dataset/fe455db0-5ce5-4d63-8b38-d74612eb43d5/surfzone-digital-elevation-model-dem-2m"
CREDIT="© Environment Agency copyright and/or database right 2019. All rights reserved. Data/image courtesy of the Channel Coastal Observatory. Data available under New Forest District Council. Verify survey-region attribution against metadata index before redistribution."
LICENCE="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def request(params,limit=4*1024*1024):
    url=WCS+"?"+urlencode(params,doseq=True)
    with urlopen(Request(url,headers={"User-Agent":"SailHack Hydro research (sailhack.com)"}),timeout=90) as r:
        data=r.read(limit+1)
    if len(data)>limit:
        raise ValueError("Response exceeds development size limit")
    return data,url

def local(el):
    return el.tag.rsplit("}",1)[-1]

def acquire(dest):
    """Discover WCS coverage and download only a 2 km square at Calshot."""
    dest.mkdir(parents=True,exist_ok=True)
    base={"service":"WCS","version":"2.0.1"}
    xml,url=request(dict(base,request="GetCapabilities"))
    (dest/"capabilities.xml").write_bytes(xml)
    root=ET.fromstring(xml)
    ids=[e.text.strip() for e in root.iter() if local(e)=="CoverageId" and e.text]
    matches=[i for i in ids if "surf" in i.lower()]
    if len(matches)==1:
        cid=matches[0]
    elif len(ids)==1:
        cid=ids[0]
    else:
        raise ValueError("Cannot uniquely select SurfZone coverage: "+repr(ids))
    xml,_=request(dict(base,request="DescribeCoverage",coverageId=cid))
    (dest/"coverage.xml").write_bytes(xml)
    root=ET.fromstring(xml)
    envelopes=[e for e in root.iter() if local(e)=="Envelope" and e.get("axisLabels")]
    if not envelopes:
        raise ValueError("Coverage axis metadata unavailable")
    env=envelopes[0]
    crs=env.get("srsName","")
    axes=env.get("axisLabels","").split()
    if "27700" not in crs or len(axes)!=2 or axes[0].lower() not in ("e","x","easting") or axes[1].lower() not in ("n","y","northing"):
        raise ValueError("Unexpected coverage CRS or axes: "+crs+" "+repr(axes))
    x,y=Transformer.from_crs(4326,27700,always_xy=True).transform(-1.32,50.82)
    x,y=round(x/100)*100,round(y/100)*100
    bbox=[x-1000,y-1000,x+1000,y+1000]
    data,url=request(dict(base,request="GetCoverage",coverageId=cid,format="image/tiff",
                           subset=[f"{axes[0]}({bbox[0]},{bbox[2]})",f"{axes[1]}({bbox[1]},{bbox[3]})"]),32*1024*1024)
    if data[:4] not in (b"II*\x00",b"MM\x00*",b"II+\x00",b"MM\x00+"):
        raise ValueError("WCS did not return a TIFF")
    path=dest/"surfzone-calshot.tif"
    path.write_bytes(data)
    with rasterio.open(path) as src:
        if src.crs is None or src.crs.to_epsg()!=27700 or src.count!=1 or max(src.width,src.height)>1200:
            raise ValueError("Unexpected returned survey raster")
        if max(abs(src.res[0]),abs(src.res[1]))>2.01:
            raise ValueError("Returned grid is coarser than 2 m")
    meta={"source":"EA SurfZone DEM 2019","url":url,"metadata":METADATA,"licence":LICENCE,
          "credit":CREDIT,"vertical_datum":"ODN","positive":"up","units":"m","sha256":sha(path),
          "independence":"unknown; may share underlying surveys with EMODnet"}
    (dest/"survey.json").write_text(json.dumps(meta,indent=2)+"\n")
    return path,meta

def metrics(base, reference, offset=None, eligible=None):
    """offset = elevation_LAT - elevation_ODN for the same physical point."""
    mask=np.isfinite(base)&np.isfinite(reference)
    if eligible is not None:
        mask &= eligible
    if offset is not None:
        if offset.shape!=base.shape:
            raise ValueError("Datum grid must match baseline shape")
        mask &= np.isfinite(offset)
    if not np.any(mask):
        return {"paired_cells":0,"absolute_comparison":False}
    ref=reference if offset is None else reference+offset
    delta=ref[mask]-base[mask]
    result={"paired_cells":int(mask.sum()),"absolute_comparison":offset is not None}
    # De-meaned differences are descriptive only, not an inferred datum shift.
    result["centred_difference_rmse_m"]=float(np.sqrt(np.mean((delta-np.median(delta))**2)))
    if offset is not None:
        result.update(bias_m=float(np.mean(delta)),mae_m=float(np.mean(np.abs(delta))),
                      rmse_m=float(np.sqrt(np.mean(delta**2))))
    return result

def compare(pack, path, meta, dest):
    m=json.loads((pack/"manifest.json").read_text())
    if m["datum"]!="LAT" or m["positive"]!="up" or meta["vertical_datum"]!="ODN":
        raise ValueError("Unexpected datum contract")
    if sha(path)!=meta["sha256"]:
        raise ValueError("Survey checksum mismatch")
    nx,ny=m["nx"],m["ny"]
    shape=(ny,nx)
    base=read_layer(pack,m["elevation"],"<i2",shape).astype(float)
    base[base==NODATA]=np.nan
    base*=m["scale_m"]
    # Sample at 10 m spacing (100 subcells per 100 m cell), count valid samples.
    # This is approximate coverage, not an exact area-weighted survey average.
    # Only compare cells with >=90% survey samples; missing is never zero.
    step=m["step_m"]
    if step!=100 or nx*ny>200000:
        raise ValueError("Comparison pilot restricted to <=200,000 100 m cells")
    hi=np.full((ny*10,nx*10),np.nan,dtype=np.float32)
    t=from_origin(m["x0"],m["y0"]+ny*step,10,10)
    with rasterio.open(path) as src:
        if src.crs is None or src.nodata is None:
            raise ValueError("Survey CRS and nodata must be explicit")
        a=src.read(1,masked=True).astype(np.float32).filled(np.nan)
        reproject(a,hi,src_transform=src.transform,src_crs=src.crs,src_nodata=np.nan,
                  dst_transform=t,dst_crs="EPSG:"+str(m["epsg"]),dst_nodata=np.nan,
                  resampling=Resampling.nearest)
    cells=hi[::-1].reshape(ny,10,nx,10)
    count=np.isfinite(cells).sum(axis=(1,3))
    mean=np.divide(np.nansum(cells,axis=(1,3)),count,out=np.full(shape,np.nan),where=count>0)
    full=count>=90
    report={"source":meta,"survey_sample_spacing_m":10,"comparison_grid_m":100,
            "cells_with_any_survey_samples":int((count>0).sum()),
            "cells_with_90pct_coverage":int(full.sum()),
            "baseline_missing_cells_with_90pct_coverage":int((full & ~np.isfinite(base)).sum()),
            "comparison":metrics(base,mean,eligible=full),
            "status":"ODN vs LAT: no absolute bias, RMSE or merge permitted; centred differences only",
            "note":"Source independence unknown. A high-resolution survey can be an EMODnet input."}
    dest.mkdir(parents=True,exist_ok=True)
    np.savez_compressed(dest/"survey-grid-ODN.npz",elevation_ODN=mean,sample_count=count)
    (dest/"comparison.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pack",type=Path,default=Path("out/bathymetry/solent"))
    p.add_argument("--out",type=Path,default=Path("out/hydro-survey"))
    args=p.parse_args()
    path,meta=acquire(args.out)
    compare(args.pack,path,meta,args.out)

if __name__=="__main__":
    main()
