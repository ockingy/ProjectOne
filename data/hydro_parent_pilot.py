"""Coarse historical parent-to-local solver integration test, NOT a fine-grid forecast.

Uses the parent model's own bathymetry and reference; no survey datum merge.
Compare against driving model only as a diagnostic, never independent validation.
"""
import argparse,json,time
from pathlib import Path
import numpy as np
from pyproj import Transformer,Geod
from hydro_solver import G,DRY,state,velocities,step,coriolis_parameter
from hydro_forcing import DOMAINS,acquire

STATIC="cmems_mod_nws_phy_anfc_1.5km_static"
DX=1500.
CUTS={"solent":(32630,-1.78,50.48,-.82,50.80),
      "brightlingsea":(32631,.66,51.53,1.53,51.99)}

def fetch_bed(p,venue):
    import copernicusmarine as cm
    w,s,e,n=DOMAINS[venue]
    with cm.open_dataset(dataset_id=STATIC,dataset_part="bathy",
            minimum_longitude=w,maximum_longitude=e,
            minimum_latitude=s,maximum_latitude=n) as ds:
        inventory={k:{"standard_name":a.attrs.get("standard_name"),"units":a.attrs.get("units"),
                      "dims":list(a.dims)} for k,a in ds.data_vars.items()}
        print("Static inventory",json.dumps(inventory),flush=True)
        names=[k for k,a in ds.data_vars.items() if a.attrs.get("standard_name")=="sea_floor_depth_below_geoid"]
        if len(names)!=1:
            raise ValueError("Cannot uniquely establish parent bathymetry reference")
        a=ds[names[0]].squeeze(drop=True)
        if set(a.dims)!={"latitude","longitude"}:
            raise ValueError("Unexpected bathymetry dimensions")
        # Static ARCO product omits units; PUM issue 3.0 (Nov 2025), p14 explicitly defines deptho in m.
        if a.attrs.get("units") is None and names[0]=="deptho":
            a=a.assign_attrs(units="m",units_source="CMEMS-NWS-PUM-013 issue 3.0, p14: https://documentation.marine.copernicus.eu/PUM/CMEMS-NWS-PUM-004-013.pdf")
        if a.attrs.get("units") not in ("m","metre","meters"):
            raise ValueError("Unexpected bathymetry units")
        a.rename("depth").load().to_dataset().to_netcdf(p/"parent-bed.nc")

def remap(lon,lat,a,lo,la):
    """Strict bilinear interpolation; every corner finite at every time."""
    ix=np.searchsorted(lon,lo)-1; iy=np.searchsorted(lat,la)-1
    inside=(ix>=0)&(iy>=0)&(ix<len(lon)-1)&(iy<len(lat)-1)
    ix=np.clip(ix,0,len(lon)-2);iy=np.clip(iy,0,len(lat)-2)
    x=(lo-lon[ix])/(lon[ix+1]-lon[ix]);y=(la-lat[iy])/(lat[iy+1]-lat[iy])
    vals=[a[...,iy,ix],a[...,iy,ix+1],a[...,iy+1,ix],a[...,iy+1,ix+1]]
    result=vals[0]*(1-x)*(1-y)+vals[1]*x*(1-y)+vals[2]*(1-x)*y+vals[3]*x*y
    valid=inside&np.logical_and.reduce([np.isfinite(v) for v in vals])
    return np.where(valid,result,np.nan)

def ghost(q,z,ext_h,ext_u,ext_v,normal,mask):
    """Linearised characteristic radiation about external state.
    Incoming wave from parent, outgoing wave from local interior.
    """
    u,v=velocities(q)
    nx,ny=normal
    ci=np.sqrt(G*np.maximum(q[0],DRY));ce=np.sqrt(G*np.maximum(ext_h,DRY))
    ui=u*nx+v*ny;ue=ext_u*nx+ext_v*ny
    outgoing=ui+2*ci;incoming=ue-2*ce
    cg=(outgoing-incoming)/4;ug=(outgoing+incoming)/2
    h=cg**2/G
    if np.any(mask&((cg<=0)|(abs(ug)>=cg)|(abs(ui)>=ci)|(abs(ue)>=ce))):
        raise ValueError("Dry or supercritical characteristic boundary")
    tang=-ext_u*ny+ext_v*nx
    # Outflow tangential speed taken from interior.
    tang=np.where(ug>=0,-u*ny+v*nx,tang)
    return state(np.where(mask,h,0),np.where(mask,ug*nx-tang*ny,0),
                 np.where(mask,ug*ny+tang*nx,0))

def run(p,venue,hours=24,dx=1500.,rotation=False):
    if dx not in (1500.,750.,500.):raise ValueError('Unsupported research spacing')
    DX=dx
    import xarray as xr
    with xr.open_dataset(p/"ssh.nc") as s,xr.open_dataset(p/"barotropic.nc") as c,xr.open_dataset(p/"parent-bed.nc") as b:
        if s.zos.attrs.get("standard_name")!="sea_surface_height_above_geoid" or b.depth.attrs.get("standard_name")!="sea_floor_depth_below_geoid":
            raise ValueError("Reference names do not match parent contract")
        epsg,w,so,e,n=CUTS[venue]
        fwd=Transformer.from_crs(4326,epsg,always_xy=True)
        inv=Transformer.from_crs(epsg,4326,always_xy=True)
        x0,y0=fwd.transform(w,so);x1,y1=fwd.transform(e,n)
        # Retain exactly the original coarse footprint for grid sensitivity.
        nx=len(np.arange(x0+750,x1,1500));ny=len(np.arange(y0+750,y1,1500))
        x=x0+(np.arange(nx*int(1500/DX))+.5)*DX
        y=y0+(np.arange(ny*int(1500/DX))+.5)*DX
        X,Y=np.meshgrid(x,y);lo,la=inv.transform(X,Y)
        def extract(d,name):
            d=d.sortby("latitude").sortby("longitude")
            a=d[name];dims=("time","latitude","longitude") if "time" in a.dims else ("latitude","longitude")
            return remap(d.longitude.values,d.latitude.values,a.transpose(*dims).values,lo,la)
        bed=extract(b,"depth");eta=extract(s,"zos");u=extract(c,"ubar");v=extract(c,"vbar")
        ts=s.time.values.astype("datetime64[s]").astype("int64");tc=c.time.values.astype("datetime64[s]").astype("int64")
    if ts[0]!=tc[0] or ts[-1]!=tc[-1] or np.any(np.diff(ts)!=900) or np.any(np.diff(tc)!=3600):
        raise ValueError("Parent times differ")
    ts=ts-ts[0];tc=tc-tc[0]
    duration=hours*3600
    if duration>ts[-1]:raise ValueError("Insufficient parent coverage")
    # Rotate true east/north velocities into projected local axes.
    lo1,la1=inv.transform(X+100,Y)
    az,_,_=Geod(ellps="WGS84").inv(lo,la,lo1,la1)
    sn=np.sin(np.deg2rad(az));cs=np.cos(np.deg2rad(az))
    u,v=u*sn+v*cs,-u*cs+v*sn
    # Fixed deep wet footprint: exclude shallow/missing corners; no fictitious infill.
    active=np.isfinite(bed)&(bed>0)&np.isfinite(eta).all(axis=0)&np.isfinite(u).all(axis=0)&np.isfinite(v).all(axis=0)
    active &= np.min(np.where(np.isfinite(eta),eta,-np.inf)+bed,axis=0)>2
    f=coriolis_parameter(la) if rotation else 0.
    z=np.where(active,-bed,0.)
    eta=np.where(active,eta,0);u=np.where(active,u,0);v=np.where(active,v,0)
    if not active.any():raise ValueError("No active parent cells")
    edges={"west":((slice(None),0),(-1,0)),"east":((slice(None),-1),(1,0)),
           "south":((0,slice(None)),(0,-1)),"north":((-1,slice(None)),(0,1))}
    counts={k:int(active[idx].sum()) for k,(idx,_) in edges.items()}
    if sum(counts.values())<4:raise ValueError("No usable open boundary")
    def interp(a,times,t):
        i=min(np.searchsorted(times,t,side="right")-1,len(times)-2)
        f=(t-times[i])/(times[i+1]-times[i])
        return (1-f)*a[i]+f*a[i+1]
    q=state(np.where(active,eta[0]-z,0),u[0],v[0]);initial=float(q[0].sum()*DX**2)
    net=0.;t=0.;steps=0;records=[];snapshots=[]
    def record():
        uv=velocities(q);eu=interp(u,tc,t);ev=interp(v,tc,t);ee=interp(eta,ts,t)
        # Interior only; parent comparison is not independent.
        mask=active.copy();mask[[0,-1],:]=False;mask[:,[0,-1]]=False
        if not mask.any():raise ValueError("No interior comparison cells")
        records.append({"hour":t/3600,"parent_vector_rmse_mps":float(np.sqrt(np.mean(((uv[0]-eu)**2+(uv[1]-ev)**2)[mask]))),
            "parent_ssh_rmse_m":float(np.sqrt(np.mean((q[0]+z-ee)[mask]**2))),
            "mass_residual_m3":float(q[0].sum()*DX**2-initial-net),
            "max_speed_mps":float(np.linalg.norm(uv,axis=0).max())})
        snapshots.append(np.where(active[None,:,:],q,np.nan))
    record();start=time.monotonic()
    while t<duration:
        uv=velocities(q);signal=np.max(abs(uv[0])+abs(uv[1])+2*np.sqrt(G*q[0]))
        dt=min(20.,duration-t,3600-(t%3600),.25*DX/max(signal,1e-8))
        if dt<1e-7:raise ValueError("Timestep underflow")
        mid=t+dt/2
        ee=interp(eta,ts,mid);eu=interp(u,tc,mid);ev=interp(v,tc,mid)
        opens={}
        for k,(idx,normal) in edges.items():
            mask=active[idx]
            if mask.any():
                opens[k]=(mask,ghost(q[(slice(None),)+idx],z[idx],ee[idx]-z[idx],eu[idx],ev[idx],normal,mask))
        q,dv=step(q,z,active,dt,DX,open_state=opens,coriolis=f)
        net+=dv;t+=dt;steps+=1
        if abs(t/3600-round(t/3600))<1e-8:
            t=round(t/3600)*3600.;record()
    report={"status":"parent-grid historical integration only; not independent validation or 100 m forecast",
            "venue":venue,"grid_m":DX,"coriolis_enabled":rotation,"epsg":epsg,"shape":list(z.shape),"active_cells":int(active.sum()),
            "open_face_counts":counts,"duration_hours":hours,"steps":steps,"runtime_s":time.monotonic()-start,
            "initial_volume_m3":initial,"net_influx_m3":net,"final_mass_residual_m3":records[-1]["mass_residual_m3"],
            "hourly":records,"limitations":["Parent geoid-referenced bed only; no ODN or LAT merge.",
                "Fixed wet footprint excludes shallow areas and may artificially close channels.",
                "First-order solver, approximate projected square cells; no calibrated friction, real wind or rivers.",
                "Boundary characteristics use parent states; parent comparison is not field validation."]}
    if abs(report["final_mass_residual_m3"])>max(1.,initial*1e-9):
        raise ValueError("Mass conservation tolerance exceeded")
    tag=f"{int(DX)}m"+("-rotating" if rotation else "-baseline")
    (p/f"parent-pilot-{tag}-report.json").write_text(json.dumps(report,indent=2)+"\n")
    np.savez_compressed(p/f"parent-pilot-{tag}.npz",x=x,y=y,bed_geoid=z,active=active,states=np.asarray(snapshots),
        epsg=epsg,hours=np.array([r["hour"] for r in records]))
    print(json.dumps(report,indent=2),flush=True)

if __name__=="__main__":
    a=argparse.ArgumentParser(description=__doc__);a.add_argument("--venue",choices=tuple(CUTS),required=True)
    a.add_argument("--out",type=Path,required=True);a.add_argument("--hours",type=int,default=24)
    a.add_argument('--dx',type=float,choices=(1500.,750.,500.),default=1500.)
    a.add_argument('--coriolis',action='store_true')
    a.add_argument("--reuse",action="store_true");p=a.parse_args()
    if not p.reuse:
        acquire(p.out,"2026-08-01T00:00:00","2026-08-02T00:00:00",p.venue)
        fetch_bed(p.out,p.venue)
    run(p.out,p.venue,p.hours,p.dx,p.coriolis)
