"""Variable-resolution finite-volume momentum reference on a small, fully sampled survey patch.

This is a local closed-wall benchmark, not a tidal model or an operational
100 m solver. Fine-grid depth/momentum stays on the pixels through topology
changes; component labels are diagnostics, never a mass redistribution rule.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import label
from hydro_solver import G, DRY, state, step, velocities

N=50
DX=2.
FOUR=np.array([[0,1,0],[1,1,1],[0,1,0]],dtype=np.uint8)


def samples(dx):
    if not np.isfinite(dx) or not .5 <= dx <= 100 or not (100./dx).is_integer():
        raise ValueError("Spacing must divide 100 m and be at least 0.5 m")
    return int(100./dx)


def validate_bed(bed,dx=DX):
    width=samples(dx)
    z=np.asarray(bed,dtype=float)
    if (z.ndim!=2 or min(z.shape)<width or max(z.shape)>4*width
        or any(n%width for n in z.shape) or not np.isfinite(z).all()):
        raise ValueError("Require complete aligned patch of 1-4 cells per side")
    return z


def cell_volume(h,dx=DX):
    width=samples(dx)
    ny,nx=h.shape
    return h.reshape(ny//width,width,nx//width,width).sum(axis=(1,3),dtype=np.float64)*dx**2


def coarse_fluxes(east,north,dx=DX):
    """Sum signed numerical mass transfers across 100 m cell edges, m³."""
    width=samples(dx)
    ny,nx=east.shape[0],north.shape[1]
    if (east.shape!=(ny,nx+1) or north.shape!=(ny+1,nx)
        or ny%width or nx%width or min(ny,nx)<width
        or not np.isfinite(east).all() or not np.isfinite(north).all()):
        raise ValueError("Invalid fine-grid face arrays")
    e=east[:,::width].reshape(ny//width,width,nx//width+1).sum(axis=1)
    n=north[::width,:].reshape(ny//width+1,nx//width,width).sum(axis=2)
    net=e[:,:-1]-e[:,1:]+n[:-1,:]-n[1:,:]
    return e,n,net


def snapshot(h,threshold=DRY,dx=DX):
    """Partition wet pixels into local components; account for thin films too."""
    width=samples(dx)
    h=validate_bed(h,dx)
    if np.any(h<0) or not np.isfinite(threshold) or threshold<=0:
        raise ValueError("Invalid water depth or wet threshold")
    ny,nx=h.shape
    wet=h>threshold
    global_labels,ng=label(wet,structure=FOUR)
    local=np.zeros(h.shape,np.int32);owner=[];volumes=[];counts=[]
    offset=0;multi=0;enclosed=0
    for r in range(ny//width):
        for c in range(nx//width):
            sl=(slice(r*width,(r+1)*width),slice(c*width,(c+1)*width))
            a,n=label(wet[sl],structure=FOUR)
            if n>1:multi+=1
            ports=np.unique(np.concatenate((a[0],a[-1],a[:,0],a[:,-1])))
            enclosed+=n-int((ports>0).sum())
            local[sl]=np.where(a>0,a+offset,0)
            owner.extend([(r,c)]*n)
            counts.extend(np.bincount(a.ravel(),minlength=n+1)[1:])
            volumes.extend(np.bincount(a.ravel(),weights=h[sl].ravel(),minlength=n+1)[1:]*dx**2)
            offset+=n
    film=cell_volume(np.where(wet,0.,h),dx)
    v=np.asarray(volumes,float)
    if abs(v.sum()+film.sum()-h.sum()*dx**2)>max(1e-8,1e-12*h.sum()*dx**2):
        raise ValueError("Component mass partition failed")
    return {"global_labels":global_labels,"local_labels":local,
        "node_cell_rc":np.asarray(owner,np.int32).reshape(-1,2),
        "node_volume_m3":v,"node_wet_samples":np.asarray(counts,np.int32),
        "film_volume_m3":film,"global_components":int(ng),
        "local_components":offset,"multi_component_cells":multi,
        "interior_components":enclosed,"wet_area_m2":float(wet.sum()*dx**2),
        "total_volume_m3":float(h.sum()*dx**2)}


def overlap_events(before,after):
    """Sampled topological changes by spatial overlap, not a transfer matrix."""
    a=np.asarray(before);b=np.asarray(after)
    if (a.shape!=b.shape or a.ndim!=2 or a.dtype.kind not in "iu"
        or b.dtype.kind not in "iu" or np.any(a<0) or np.any(b<0)):
        raise ValueError("Invalid component labels")
    pairs=np.unique(np.column_stack((a.ravel(),b.ravel())),axis=0)
    pairs=pairs[(pairs[:,0]>0)&(pairs[:,1]>0)]
    old=np.unique(a[a>0]);new=np.unique(b[b>0])
    ids,counts=np.unique(pairs[:,0],return_counts=True)
    dest,parents=np.unique(pairs[:,1],return_counts=True)
    return {"old_components_with_multiple_successors":int((counts>1).sum()),
            "new_components_with_multiple_predecessors":int((parents>1).sum()),
            "old_components_without_overlap":int(len(old)-len(ids)),
            "new_components_without_overlap":int(len(new)-len(dest))}


def run(bed,eta,duration,*,manning=.025,output_interval=10.,max_dt=.25,
        wet_threshold=DRY,dx=DX):
    """Closed patch, initially resting with explicitly supplied stage field.
    Fine-grid CFL, positivity and per-coarse-cell mass checks are mandatory.
    """
    z=validate_bed(bed,dx)
    eta=np.broadcast_to(np.asarray(eta,float),z.shape)
    if (not np.isfinite(eta).all() or not np.isfinite(duration) or not 0<duration<=600
        or not np.isfinite(max_dt) or max_dt<=0
        or not np.isfinite(output_interval) or output_interval<=0
        or duration/output_interval>1200):
        raise ValueError("Invalid stage or bounded run settings")
    active=np.ones(z.shape,bool)
    h=np.maximum(eta-z,0.)
    q=state(h,np.zeros_like(h),np.zeros_like(h))
    initial=cell_volume(h,dx); ny,nx=initial.shape
    e=np.zeros((ny,nx+1)); n=np.zeros((ny+1,nx)); net=np.zeros_like(initial)
    peak=0.; t=0.; steps=0; boundary=0.; records=[]; previous=None
    times=np.r_[np.arange(0.,duration,output_interval),duration]
    for target in times:
        while t<target-1e-10:
            if steps>=100000:raise ValueError("Step budget exceeded")
            u,v=velocities(q)
            signal=float(np.max(abs(u)+abs(v)+2*np.sqrt(G*q[0])))
            dt=min(max_dt,target-t,.4*dx/max(signal,1e-8))
            flux={}
            q,dv=step(q,z,active,dt,dx,manning,mass_fluxes=flux)
            de,dn,dnet=coarse_fluxes(flux["east_m3"],flux["north_m3"],dx)
            e+=de;n+=dn;net+=dnet;boundary+=dv;t+=dt;steps+=1
            peak=max(peak,float(np.linalg.norm(velocities(q),axis=0).max()))
        snap=snapshot(q[0],wet_threshold,dx)
        residual=cell_volume(q[0],dx)-initial-net
        if np.max(abs(residual))>max(1e-7,1e-10*initial.sum()):
            raise ValueError("Per-cell mass budget failed")
        record={k:snap[k] for k in ("global_components","local_components",
            "multi_component_cells","interior_components","wet_area_m2","total_volume_m3")}
        record.update(time_s=float(target),thin_film_volume_m3=float(snap["film_volume_m3"].sum()),
                      max_cell_mass_residual_m3=float(np.max(abs(residual))),
                      coarse_east_transfer_m3=e.tolist(),coarse_north_transfer_m3=n.tolist())
        if previous is not None:
            record["overlap_events"]=overlap_events(previous,snap["global_labels"])
        previous=snap["global_labels"];records.append(record)
    final=cell_volume(q[0],dx); residual=final-initial-net
    if abs(boundary)>1e-7 or abs(final.sum()-initial.sum()-boundary)>max(1e-7,1e-10*initial.sum()):
        raise ValueError("Closed patch boundary or total volume budget failed")
    report={"status":"closed momentum reference; not tidal prediction",
        "datum":"ODN","fine_step_m":dx,"coarse_step_m":100,"patch_shape":list(z.shape),
        "duration_s":float(duration),"steps":steps,"peak_speed_mps":peak,
        "wet_threshold_m":float(wet_threshold),"initial_volume_m3":float(initial.sum()),
        "final_volume_m3":float(final.sum()),"net_boundary_influx_m3":float(boundary),
        "mass_residual_m3":float(final.sum()-initial.sum()-boundary),
        "max_cell_mass_residual_m3":float(np.max(abs(residual))),"records":records}
    arrays={"bed_ODN":z,"state":q,"initial_cell_volume_m3":initial,
        "final_cell_volume_m3":final,"coarse_east_transfer_m3":e,
        "coarse_north_transfer_m3":n,"cell_mass_residual_m3":residual,
        **{k:snap[k] for k in ("global_labels","local_labels","node_cell_rc",
           "node_volume_m3","node_wet_samples","film_volume_m3")}}
    return report,arrays


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--patch",type=Path,required=True,help="NPZ: bed_ODN and initial_eta_ODN")
    p.add_argument("--out",type=Path,required=True)
    p.add_argument("--duration",type=float,default=60.)
    p.add_argument("--interval",type=float,default=10.)
    p.add_argument("--dx",type=float,default=DX)
    a=p.parse_args()
    with np.load(a.patch,allow_pickle=False) as x:
        report,arrays=run(x["bed_ODN"],x["initial_eta_ODN"],a.duration,output_interval=a.interval,dx=a.dx)
    a.out.mkdir(parents=True,exist_ok=True)
    np.savez_compressed(a.out/"momentum-reference.npz",**arrays)
    (a.out/"momentum-report.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))


if __name__=="__main__":main()
