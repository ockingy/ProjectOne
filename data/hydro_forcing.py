"""Acquire a small research forcing subset. Never publish or use unaligned heights."""
import argparse
from datetime import datetime, timedelta
import hashlib
import json
from pathlib import Path
import numpy as np

SSH="cmems_mod_nws_phy-ssh_anfc_1.5km-2D_PT15M-i"
CUR="cmems_mod_nws_phy-cur_anfc_1.5km-2D_PT15M-i"
PRODUCT="NWSHELF_ANALYSISFORECAST_PHY_004_013"

def check_time(t,interval=900):
    t=np.asarray(t,dtype="datetime64[s]")
    if t.ndim!=1 or len(t)<2 or np.isnat(t).any() or not np.all(np.diff(t)==np.timedelta64(interval,"s")):
        raise ValueError("Expected uninterrupted native UTC samples")
    return t

def align_vertical(z,offset,source_datum,target_datum,provenance):
    """Offset = source-datum zero elevation minus target-datum zero elevation.
    Do not estimate it by subtracting survey depths or matching mean tides.
    """
    if not provenance or not source_datum or not target_datum:
        raise ValueError("Explicit transformation provenance and datums required")
    if source_datum==target_datum:
        raise ValueError("Transformation not required")
    z=np.asarray(z,dtype=float); offset=np.asarray(offset,dtype=float)
    if offset.shape!=z.shape[-2:] or not np.isfinite(offset).all():
        raise ValueError("Complete spatial datum transformation grid required")
    return z+offset

DOMAINS={"solent":(-1.9,50.4,-.7,51.),"brightlingsea":(.45,51.45,1.65,52.10)}

def bounded_window(start, end):
    """At most 24 hours per explicit acquisition. Naive ISO inputs denote UTC."""
    fmt = "%Y-%m-%dT%H:%M:%S"
    values = []
    for value in (start, end):
        if not isinstance(value, str) or len(value) > 20:
            raise ValueError("Require UTC seconds")
        stamp = datetime.strptime(value.removesuffix("Z"), fmt)
        if stamp.strftime(fmt) != value.removesuffix("Z"):
            raise ValueError("Require ISO UTC seconds")
        values.append(stamp)
    if not timedelta(0) < values[1]-values[0] <= timedelta(days=1):
        raise ValueError("Acquisition must cover more than zero and at most 24 hours")
    return tuple(t.strftime(fmt) for t in values)


def acquire(out,start,end,venue="solent"):
    start, end = bounded_window(start, end)
    w,s,e,n=DOMAINS[venue]
    import copernicusmarine as cm
    out.mkdir(parents=True,exist_ok=True)
    # Extended offshore envelope for future domain design, not yet boundary nodes.
    kw=dict(minimum_longitude=w,maximum_longitude=e,
        minimum_latitude=s,maximum_latitude=n,
        start_datetime=start,end_datetime=end)
    records={}
    hourly="cmems_mod_nws_phy-cur_anfc_1.5km-3D_PT1H-i"
    for dataset,standards in ((SSH,["sea_surface_height_above_geoid"]),
            (CUR,["barotropic_eastward_sea_water_velocity","barotropic_northward_sea_water_velocity"])):
        chosen=dataset
        ds=cm.open_dataset(dataset_id=chosen,**kw)
        def inventory(d):
            return {name:{"standard_name":a.attrs.get("standard_name"),"long_name":a.attrs.get("long_name"),
                           "dims":list(a.dims)} for name,a in d.data_vars.items()}
        def select(d):
            return [next((k for k,a in d.data_vars.items() if a.attrs.get("standard_name")==std),None)
                    for std in standards]
        names=select(ds)
        print("Source variable inventory:",chosen,json.dumps(inventory(ds)))
        interval=900
        if None in names and dataset==CUR:
            ds.close()
            chosen=hourly
            ds=cm.open_dataset(dataset_id=chosen,**kw)
            names=select(ds); interval=3600
            print("Hourly alternative inventory:",chosen,json.dumps(inventory(ds)))
        with ds:
            if None in names:
                raise ValueError("Required physical standard names unavailable")
            ds=ds[names].load()
            times=check_time(ds.time.values,interval)
            expected_start=np.datetime64(start,"s")
            expected_end=np.datetime64(end,"s")
            if times[0]>expected_start or times[-1]<expected_end:
                raise ValueError("Incomplete requested forcing interval")
            for name in names:
                if set(ds[name].dims)!={"time","latitude","longitude"}:
                    raise ValueError("Unexpected dimension order: "+name)
                v=ds[name].transpose("time","latitude","longitude").values
                if not np.isfinite(v).any():
                    raise ValueError("No wet data for "+name)
                records[name]={"shape":list(v.shape),"units":ds[name].attrs.get("units"),
                    "standard_name":ds[name].attrs.get("standard_name"),
                    "min":float(np.nanmin(v)),"max":float(np.nanmax(v)),
                    "valid_values":int(np.isfinite(v).sum())}
            file=out/("ssh.nc" if dataset==SSH else "barotropic.nc")
            ds.to_netcdf(file)
            records[chosen]={"interval_seconds":interval,"time_start":str(times[0]),"time_end":str(times[-1]),
                "samples":len(times),"sha256":hashlib.sha256(file.read_bytes()).hexdigest(),
                "bytes":file.stat().st_size}
    # Staggered source grids retained independently. No nearest wet extrapolation.
    report={"status":"raw research forcing; not coupled to solver","product":PRODUCT,
        "venue":venue,"bbox":[w,s,e,n],"water_level_reference":"Copernicus model geoid; NOT LAT or ODN",
        "current_reference":"east/north depth-averaged velocity, not surface current",
        "source":"Copernicus Marine Service, DOI 10.48670/moi-00054","records":records,
        "gates":["verify model zero reference and spatial datum conversion",
                 "choose wider wet domain and boundary faces; rotate true east/north to grid axes",
                 "map source wet cells and validate transport; no interpolation across land",
                 "spin up and validate with independent observations"]}
    (out/"forcing-report.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out",type=Path,default=Path("out/hydro-forcing"))
    p.add_argument("--start",required=True);p.add_argument("--end",required=True)
    p.add_argument("--venue",choices=tuple(DOMAINS),default="solent")
    a=p.parse_args(); acquire(a.out,a.start,a.end,a.venue)
