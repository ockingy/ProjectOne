"""Closed straight-channel reduced section solver; research only.

Resolves 2 m along-channel sections, with one stage and axial velocity
per section. Aggregates the existing hydrostatic numerical strip flux.
Not a 100 m operational solver; intended to diagnose transient closure.
"""
import numpy as np
from hydro_solver import G, DRY, state, flux
from hydro_subcell_momentum import validate_bed, N, DX


def run_sections(bed, west, east, duration, *, manning=.025, interval=2.5,
                 max_dt=.25):
    z=validate_bed(bed)
    if (z.shape!=(N,2*N) or not np.isfinite([west,east,duration,manning,interval,max_dt]).all()
            or not 0<duration<=60 or manning<0 or interval<=0 or max_dt<=0
            or duration/interval>1000):
        raise ValueError("Invalid section experiment")
    # Sorted elevations and exact piecewise-linear stage inversion.
    zs=np.sort(z,axis=0)
    prefix=np.cumsum(zs,axis=0)
    breaks=np.maximum.accumulate(np.maximum(
        np.arange(1,N+1)[:,None]*zs-prefix,0.),axis=0)
    cols=np.arange(2*N)
    eta=np.where(cols<N,west,east)
    h=np.maximum(eta[None,:]-z,0.)
    area=h.sum(axis=0)  # physical area = DX times this sum
    mom=np.zeros_like(area)  # physical discharge = DX times this sum
    initial=area.copy()
    ledger=np.zeros(2*N+1)
    records=[];t=0.;steps=0;peak=0.
    times=np.r_[np.arange(0.,duration,interval),duration]

    def reconstruct(a):
        if np.any(a<=DRY) or not np.isfinite(a).all():
            raise ValueError("Dry section unsupported")
        k=np.minimum(N,(breaks<a[None,:]).sum(axis=0))
        k=np.maximum(k,1)
        stage=(a+prefix[k-1,cols])/k
        depth=np.maximum(stage[None,:]-z,0.)
        wet=depth>DRY
        # No joining across multiple transverse wet strips.
        starts=wet[0].astype(int)+np.sum(wet[1:]&~wet[:-1],axis=0)
        if np.any(starts!=1):
            raise ValueError("Disconnected section unsupported")
        return depth

    for target in times:
        while t<target-1e-10:
            if steps>=100000:
                raise ValueError("Step budget exceeded")
            h=reconstruct(area)
            u=mom/area
            if not np.isfinite(u).all():
                raise ValueError("Nonfinite velocity")
            signal=float(np.max(abs(u)[None,:]+2*np.sqrt(G*h)))
            dt=min(max_dt,target-t,.4*DX/max(signal,1e-8))
            q=state(h,np.broadcast_to(u,h.shape),np.zeros_like(h))
            p=np.pad(q,((0,0),(0,0),(1,1)),mode="edge")
            p[1,:,0]*=-1;p[1,:,-1]*=-1
            zp=np.pad(z,((0,0),(1,1)),mode="edge")
            left,right=flux(p[:,:,:-1],p[:,:,1:],zp[:,:-1],zp[:,1:],0)
            mass=left[0].sum(axis=0)
            area=area-dt/DX*(mass[1:]-mass[:-1])
            mom=mom-dt/DX*(left[1,:,1:].sum(axis=0)-right[1,:,:-1].sum(axis=0))
            h=reconstruct(area)
            u=mom/area
            factor=1+dt*G*manning**2*abs(u)[None,:]/np.maximum(h,DRY)**(4./3.)
            mom=np.sum(np.where(h>DRY,h*u[None,:]/factor,0.),axis=0)
            ledger+=dt*DX*mass
            peak=max(peak,float(np.max(abs(mom/area))))
            t+=dt;steps+=1
        residual=(area-initial)*DX**2-ledger[:-1]+ledger[1:]
        if (not np.isfinite(residual).all() or
                np.max(abs(residual))>max(1e-7,1e-10*initial.sum()*DX**2)):
            raise ValueError("Section volume ledger failed")
        records.append(dict(time_s=float(target),transfer_m3=float(ledger[N]),
                            max_section_residual_m3=float(np.max(abs(residual)))))
    if abs(ledger[0])+abs(ledger[-1])>1e-7:
        raise ValueError("Unexpected open boundary flux")
    return dict(transfer_m3=float(ledger[N]),records=records,steps=steps,
                mass_residual_m3=float((area.sum()-initial.sum())*DX**2),
                max_section_residual_m3=float(np.max(abs(residual))),
                peak_section_mean_speed_mps=peak)
