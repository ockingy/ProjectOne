"""Fixed-topology directional momentum projection prototype, research only.

Each connected wet region in a square sub-block stores volume and two
momentum components. Reconstruct uniform stage/velocity in the region,
advance the existing 2 m finite-volume fluxes, then conservatively
project back onto regions. Still evaluates the full fine flux stencil;
not a speed-optimised or operational 100 m network. Reject wetting/drying.
"""
import numpy as np
from scipy.ndimage import label
from hydro_solver import G, DRY, state, step, velocities
from hydro_subcell_momentum import N, DX, FOUR, validate_bed, coarse_fluxes, cell_volume


def groups(wet, block):
    wet=np.asarray(wet,bool)
    if (wet.ndim!=2 or not isinstance(block,int) or block<1 or N%block
            or any(n%block for n in wet.shape) or not wet.any()):
        raise ValueError("Invalid block or wet mask")
    ids=np.zeros(wet.shape,np.int32)
    offset=0
    for y in range(0,wet.shape[0],block):
        for x in range(0,wet.shape[1],block):
            sl=np.s_[y:y+block,x:x+block]
            a,n=label(wet[sl],structure=FOUR)
            ids[sl]=np.where(a>0,a+offset,0)
            offset+=n
    return ids,offset


def run_grouped(bed, eta, duration, *, block=5, manning=.025,
                output_interval=2.5,max_dt=.25):
    z=validate_bed(bed)
    eta=np.broadcast_to(np.asarray(eta,float),z.shape)
    if (not np.isfinite(eta).all() or not np.isfinite(
            [duration,manning,output_interval,max_dt]).all()
            or not 0<duration<=60 or manning<0 or output_interval<=0
            or max_dt<=0 or duration/output_interval>1000):
        raise ValueError("Invalid grouped experiment")
    h=np.maximum(eta-z,0.)
    wet=h>DRY
    if np.any((h>0)&~wet):
        raise ValueError("Initial thin films unsupported")
    ids,count=groups(wet,block)
    flat_ids=ids[wet]-1
    sizes=np.bincount(flat_ids,minlength=count)
    bed_sum=np.bincount(flat_ids,weights=z[wet],minlength=count)

    def aggregate(q):
        return np.array([np.bincount(flat_ids,weights=v[wet],minlength=count)
                         for v in q])

    def reconstruct(a):
        if not np.isfinite(a).all() or np.any(a[0]<=0):
            raise ValueError("Invalid grouped volume or momentum")
        level=(a[0]+bed_sum)/sizes
        depth=level[flat_ids]-z[wet]
        if np.any(depth<=DRY):
            raise ValueError("Changing wet topology unsupported")
        q=np.zeros((3,)+z.shape)
        q[0,wet]=depth
        q[1:,wet]=a[1:,flat_ids]/a[0,flat_ids]*depth
        return q

    q=state(h,np.zeros_like(h),np.zeros_like(h))
    a=aggregate(q)
    initial=cell_volume(h)
    ny,nx=initial.shape
    e=np.zeros((ny,nx+1));n=np.zeros((ny+1,nx))
    net=np.zeros_like(initial)
    t=0.;steps=0;boundary=0.;peak=0.;records=[]
    max_res=0.;max_projection=0.
    times=np.r_[np.arange(0.,duration,output_interval),duration]
    for target in times:
        while t<target-1e-10:
            if steps>=100000:
                raise ValueError("Step budget exceeded")
            q=reconstruct(a)
            projected=aggregate(q)
            delta=float(np.max(abs(projected-a))*DX**2)
            max_projection=max(max_projection,delta)
            if delta>max(1e-7,1e-10*np.max(abs(a))*DX**2):
                raise ValueError("Region projection ledger failed")
            u,v=velocities(q)
            signal=float(np.max(abs(u)+abs(v)+2*np.sqrt(G*q[0])))
            dt=min(max_dt,target-t,.4*DX/max(signal,1e-8))
            f={}
            q,dv=step(q,z,np.ones(z.shape,bool),dt,DX,manning,mass_fluxes=f)
            if np.any(q[0,wet]<=DRY) or np.any(q[0,~wet]>0.):
                raise ValueError("Changing wet topology unsupported")
            a=aggregate(q)
            de,dn,dnet=coarse_fluxes(f["east_m3"],f["north_m3"])
            e+=de;n+=dn;net+=dnet;boundary+=dv;t+=dt;steps+=1
            peak=max(peak,float(np.max(np.linalg.norm(a[1:]/a[0],axis=0))))
        q=reconstruct(a)
        residual=cell_volume(q[0])-initial-net
        max_res=max(max_res,float(np.max(abs(residual))))
        if max_res>max(1e-7,1e-10*initial.sum()):
            raise ValueError("Coarse volume ledger failed")
        records.append(dict(time_s=float(target),east_m3=e.tolist(),north_m3=n.tolist()))
    final=cell_volume(q[0])
    if abs(boundary)>1e-7 or abs(final.sum()-initial.sum())>max(1e-7,1e-10*initial.sum()):
        raise ValueError("Closed volume ledger failed")
    return dict(block_m=block*DX,regions=count,wet_pixels=int(wet.sum()),steps=steps,
                records=records,max_cell_residual_m3=max_res,
                max_projection_residual=max_projection,
                mass_residual_m3=float(final.sum()-initial.sum()),
                peak_region_mean_speed_mps=peak,
                east_m3=e.tolist(),north_m3=n.tolist())
