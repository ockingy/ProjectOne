"""Experimental survey acquisition and comparison. Never modifies the customer grid.

SurfZone is ODN; the baseline is LAT. Report coverage and source elevations
without assuming a datum offset. Only an explicitly documented spatial offset
grid permits absolute comparison. Independence must be checked separately.
"""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET
import io
import zipfile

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
    cid="77e6f743-d708-4909-a80f-9510b7dbaa16__SurfZone_DEM_Elevation_2019"
    if cid not in ids:
        raise ValueError("Expected elevation coverage unavailable: "+repr(ids))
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

CATALOGUE="https://environment.data.gov.uk/tiles/collections/survey/search"
MAX_TILE_BYTES=64*1024*1024

def bounded_read(req,limit,timeout=120):
    with urlopen(req,timeout=timeout) as response:
        data=response.read(limit+1)
    if len(data)>limit:
        raise ValueError("Survey response exceeds size limit")
    return data

def survey_candidates(results):
    """Only the published 2019 2 m numerical SurfZone product."""
    return [r for r in results
            if "surfzone" in (str(r["product"]["id"])+str(r["product"]["label"])).lower().replace(" ","").replace("_","").replace("-","")
            and str(r["year"]["id"])=="2019"
            and str(r["resolution"]["id"])=="2"
            and "hillshade" not in str(r["product"]).lower()]

def validate_tiff(path):
    with rasterio.open(path) as src:
        if (src.crs is None or src.crs.to_epsg()!=27700 or src.count!=1
            or src.nodata is None or max(src.width,src.height)>2600
            or not np.allclose(np.abs(src.res),[2,2],atol=.01,rtol=0)):
            raise ValueError("Expected a numerical 2 m EPSG:27700 SurfZone raster with explicit nodata")
        if src.dtypes[0] not in ("float32","float64","int16","int32"):
            raise ValueError("Unexpected elevation encoding")
        if not np.any(np.isfinite(src.read(1,masked=True).astype(float).filled(np.nan))):
            raise ValueError("Survey contains no valid elevation")

def survey_metadata(path,source_url):
    validate_tiff(path)
    return {"source":"EA SurfZone DEM 2019","url":source_url,"metadata":METADATA,
            "licence":LICENCE,"credit":CREDIT,"vertical_datum":"ODN","positive":"up",
            "units":"m","sha256":sha(path),"independence":"unknown; may share underlying surveys with EMODnet",
            "redistribution_review":"pending source-index and region attribution review"}

def acquire_tile(dest):
    """Use the official survey-download catalogue, not another WCS request.
    One small search polygon and at most one advertised 5 km tile per run.
    """
    dest.mkdir(parents=True,exist_ok=True)
    w,s,e,n=-1.321,50.819,-1.319,50.821
    polygon={"type":"Polygon","coordinates":[[[w,s],[e,s],[e,n],[w,n],[w,s]]]}
    raw=bounded_read(Request(CATALOGUE,data=json.dumps(polygon).encode(),
                            headers={"Content-Type":"application/geo+json","User-Agent":"SailHack Hydro research (sailhack.com)"},
                            method="POST"),4*1024*1024)
    doc=json.loads(raw)
    candidates=survey_candidates(doc["results"])
    # Only log catalogue metadata and tile names; signed download URLs are not logged.
    inventory=[{k:r.get(k) for k in ("product","year","resolution","tile")} for r in doc["results"]]
    (dest/"catalogue.json").write_text(json.dumps(inventory,indent=2)+"\n")
    if not candidates:
        raise ValueError("No matching 2019 2 m SurfZone tile at pilot point; see catalogue.json")
    r=sorted(candidates,key=lambda r:str(r["tile"]["label"]))[0]
    url=r["uri"]
    parsed=urlparse(url)
    if parsed.scheme!="https" or parsed.hostname not in ("environment.data.gov.uk","dsp.environment.data.gov.uk"):
        raise ValueError("Unrecognised catalogue download host; review advertised link")
    print("Selected catalogue tile:",r["tile"]["label"])
    data=bounded_read(Request(url,headers={"User-Agent":"SailHack Hydro research (sailhack.com)"}),MAX_TILE_BYTES)
    path=dest/"surfzone-calshot.tif"
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        entries=[f for f in z.infolist() if f.filename.lower().endswith((".tif",".tiff")) and not f.is_dir()]
        if len(entries)!=1 or entries[0].file_size>MAX_TILE_BYTES:
            raise ValueError("Expected exactly one bounded GeoTIFF in survey zip")
        with z.open(entries[0]) as entry:
            contents=entry.read(MAX_TILE_BYTES+1)
        if len(contents)>MAX_TILE_BYTES:
            raise ValueError("Uncompressed survey exceeds limit")
        path.write_bytes(contents)
        metadata_names=[f.filename for f in z.infolist() if not f.is_dir() and f.filename.lower().endswith((".xml",".gpkg",".pdf",".txt"))]
        (dest/"tile-inventory.json").write_text(json.dumps({"tile":r["tile"],"files":z.namelist(),"metadata_files":metadata_names},indent=2)+"\n")
    meta=survey_metadata(path,CATALOGUE)
    meta["tile"]=r["tile"]["label"]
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
    p.add_argument("--source",choices=("tile","wcs","local"),default="tile")
    p.add_argument("--raster",type=Path,help="Locally downloaded official EA 2019 2 m GeoTIFF")
    p.add_argument("--metadata",type=Path,help="Verified source metadata JSON with SHA-256, source, licence, datum, sign, units and credit")
    p.add_argument("--out",type=Path,default=Path("out/hydro-survey"))
    args=p.parse_args()
    if args.source=="local":
        if not args.raster or not args.metadata:
            p.error("Local import requires both raster and reviewed metadata")
        path=args.raster
        meta=json.loads(args.metadata.read_text())
        if (meta.get("source")!="EA SurfZone DEM 2019" or meta.get("vertical_datum")!="ODN"
            or meta.get("positive")!="up" or meta.get("units")!="m"
            or meta.get("licence")!=LICENCE or not meta.get("credit") or not meta.get("url")
            or meta.get("sha256")!=sha(path)):
            p.error("Unverified local source metadata")
        validate_tiff(path)
    elif args.source=="wcs":
        path,meta=acquire(args.out)
    else:
        path,meta=acquire_tile(args.out)
    compare(args.pack,path,meta,args.out)

if __name__=="__main__":
    main()
