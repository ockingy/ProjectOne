"""Candidate offshore cuts, raw model geoid reference; not actual solver faces."""
import argparse
import json
from pathlib import Path
import numpy as np
from pyproj import Transformer, Geod

def sample(lon,lat,fields,a,b):
    ix=np.searchsorted(lon,a)-1; iy=np.searchsorted(lat,b)-1
    if not (0<=ix<len(lon)-1 and 0<=iy<len(lat)-1):
        return None
    fx=(a-lon[ix])/(lon[ix+1]-lon[ix])
    fy=(b-lat[iy])/(lat[iy+1]-lat[iy])
    w=np.array([[(1-fx)*(1-fy),fx*(1-fy)],[(1-fx)*fy,fx*fy]])
    blocks=[q[:,iy:iy+2,ix:ix+2] for q in fields]
    if not all(np.isfinite(k).all() for k in blocks):
        return None
    return [np.sum(k*w,axis=(1,2)) for k in blocks]

def build(p,venue='solent'):
    import xarray as xr
    with xr.open_dataset(p/"ssh.nc") as s,xr.open_dataset(p/"barotropic.nc") as c:
        lon=s.longitude.values.astype(float);lat=s.latitude.values.astype(float)
        ts=s.time.values.astype("datetime64[s]").astype(np.int64)
        tc=c.time.values.astype("datetime64[s]").astype(np.int64)
        if not np.array_equal(lon,c.longitude.values) or not np.array_equal(lat,c.latitude.values):
            raise ValueError("Parent grids differ; handle individually")
        if np.any(np.diff(ts)!=900) or np.any(np.diff(tc)!=3600) or ts[0]<tc[0] or ts[-1]>tc[-1]:
            raise ValueError("Parent time coverage or intervals differ")
        z=s.zos.transpose("time","latitude","longitude").values
        u=c.ubar.transpose("time","latitude","longitude").values
        v=c.vbar.transpose("time","latitude","longitude").values
    if not (np.all(np.diff(lon)>0) and np.all(np.diff(lat)>0)):
        raise ValueError("Expected increasing parent axes")
    epsg,west,east,south,north,mid = (32630,-1.80,-.80,50.48,50.75,-1.3) if venue=="solent" else (32631,.65,1.55,51.52,52.00,1.1)
    fwd=Transformer.from_crs(4326,epsg,always_xy=True)
    inv=Transformer.from_crs(epsg,4326,always_xy=True)
    xw,ys=fwd.transform(west,south);xe,_=fwd.transform(east,south)
    _,yn=fwd.transform(mid,north)
    xs=np.arange(np.ceil(xw/1000)*1000,xe,1000)
    y0=np.arange(np.ceil(ys/1000)*1000,yn,1000)
    cuts={"west":(np.full(len(y0),xw),y0,-1,0),
          "east":(np.full(len(y0),xe),y0,1,0),
          "south":(xs,np.full(len(xs),ys),0,-1)}
    if venue=="brightlingsea":
        cuts["north"]=(xs,np.full(len(xs),yn),0,1)
    geod=Geod(ellps="WGS84")
    report={}; rows=[];series=[]
    for name,(x,y,nx,ny) in cuts.items():
        lo,la=inv.transform(x,y)
        lo1,la1=inv.transform(x+nx*100,y+ny*100)
        az,_,_=geod.inv(lo,la,lo1,la1)
        ne=np.sin(np.deg2rad(az));nn=np.cos(np.deg2rad(az));kept=0
        for j,(a,b) in enumerate(zip(lo,la)):
            vals=sample(lon,lat,(z,u,v),a,b)
            if vals is None: continue
            sh,ue,vn=vals
            ui=np.interp(ts,tc,ue);vi=np.interp(ts,tc,vn)
            normal=ui*ne[j]+vi*nn[j]
            rows.append([x[j],y[j],a,b,ne[j],nn[j]])
            series.append(np.stack((sh,ui,vi,normal),axis=1))
            kept+=1
        report[name]={"candidate_points":len(x),"accepted_all_four_wet_all_times":kept,"excluded":len(x)-kept}
    if not rows: raise ValueError("No fully wet candidate points")
    arr=np.array(series)
    np.savez_compressed(p/"candidate-boundary.npz",time_unix_utc=ts,points=np.array(rows),fields=arr,
        point_columns=["x_utm","y_utm","lon","lat","normal_east","normal_north"],
        field_columns=["zos_model_geoid_m","east_mps","north_mps","outward_normal_mps"])
    result={"venue":venue,"epsg":epsg,"status":"candidate offshore cuts only; raw geoid reference; not solver boundary",
        "cuts":report,"sample_times":len(ts),"accepted_points":len(rows),
        "min_outward_mps":float(arr[:,:,3].min()),"max_outward_mps":float(arr[:,:,3].max()),
        "method":"All four parent points wet at all times; hourly velocities interpolated linearly to 15-minute times; normals rotated from UTM; no extrapolation."}
    (p/"candidate-boundary-report.json").write_text(json.dumps(result,indent=2)+"\n")
    print(json.dumps(result,indent=2))

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--forcing",type=Path,default=Path("out/hydro-forcing"))
    p.add_argument("--venue",choices=("solent","brightlingsea"),default="solent")
    a=p.parse_args();build(a.forcing,a.venue)
