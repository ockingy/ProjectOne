"""Scientific smoke test: real LAT bed, artificial closed domain and initial conditions."""
import argparse
import json
from pathlib import Path
import numpy as np
from bathymetry import NODATA
from bathymetry_pack import read_layer
from hydro_solver import simulate,step,state,velocities,G

def build(pack,out):
    m=json.loads((pack/"manifest.json").read_text())
    r=json.loads((pack/"quality-report.json").read_text())
    if m["datum"]!="LAT" or m["step_m"]!=100:
        raise ValueError("Unexpected pilot bed")
    shape=(m["ny"],m["nx"])
    raw=read_layer(pack,m["elevation"],"<i2",shape)
    context=read_layer(pack,r["context"],"u1",shape)
    active=(raw!=NODATA)&np.isin(context,[4,5])
    z=np.where(active,raw.astype(float)*m["scale_m"],0.)
    q,rest=simulate(z,active,2.,60.)
    if rest["peak_speed_mps"]>1e-9 or abs(rest["mass_residual_m3"])>1e-3:
        raise ValueError("Real-bed resting equilibrium failed")
    # 0.1 m arbitrary Gaussian initial displacement, not a measured tide.
    yy,xx=np.indices(shape)
    eta=2.+.1*np.exp(-((xx-shape[1]*.55)**2+(yy-shape[0]*.5)**2)/100)
    h=np.where(active,np.maximum(eta-z,0),0.)
    q=state(h,np.zeros_like(h),np.zeros_like(h))
    initial=float(h.sum()*10000)
    t=0.;net=0.;peak=0.;n=0
    while t<120.:
        u,v=velocities(q)
        speed=np.max(abs(u)+abs(v)+2*np.sqrt(G*q[0]))
        dt=min(120.-t,.4*100/max(speed,1e-8))
        q,dv=step(q,z,active,dt,100.)
        t+=dt;net+=dv;n+=1
        peak=max(peak,float(np.linalg.norm(velocities(q),axis=0).max()))
    residual=float(q[0].sum()*10000-initial-net)
    if abs(residual)>1e-3 or not np.isfinite(q).all():
        raise ValueError("Real-bed synthetic disturbance failed mass/finite check")
    report={"status":"numerical smoke test on real seabed, NOT actual tidal currents",
        "active_cells":int(active.sum()),"resting_lake":rest,
        "synthetic_displacement":{"duration_s":120,"steps":n,"initial_volume_m3":initial,
            "mass_residual_m3":residual,"peak_speed_mps":peak,"min_depth_m":float(q[0].min())},
        "limitations":["All edges and missing/mapped-land cells are artificial reflecting walls.",
                       "100 m cell mean/representative bed, no sub-grid conveyance or storage coupling.",
                       "No real forcing, validated datum conversion, Coriolis, wind or calibrated friction.",
                       "Do not use synthetic velocity for navigation, laylines or model accuracy claims."]}
    out.mkdir(parents=True,exist_ok=True)
    (out/"solver-demo-report.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pack",type=Path,default=Path("out/bathymetry/solent"))
    p.add_argument("--out",type=Path,default=Path("out/hydro-solver-demo"))
    a=p.parse_args();build(a.pack,a.out)
