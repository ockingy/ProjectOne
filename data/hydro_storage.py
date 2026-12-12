"""Conservative subgrid storage interface (survey ODN), not a momentum solver.

Volume bounds are the supplied survey curve knots, not inferred bathymetry.
Face exchanges are externally prescribed test or future momentum fluxes.
"""
import numpy as np


def validate(levels, curves):
    levels=np.asarray(levels,float); curves=np.asarray(curves,float)
    if (levels.ndim!=1 or len(levels)<2 or not np.isfinite(levels).all()
        or np.any(np.diff(levels)<=0) or curves.ndim!=2 or curves.shape[0]!=len(levels)
        or not np.isfinite(curves).all() or np.any(curves<0) or np.any(np.diff(curves,axis=0)<0)):
        raise ValueError('Invalid monotone storage table')
    return levels,curves


def volume_at(levels,curves,stage):
    l,c=validate(levels,curves)
    h=np.broadcast_to(np.asarray(stage,float),(c.shape[1],))
    if not np.isfinite(h).all() or np.any((h<l[0])|(h>l[-1])):
        raise ValueError('Stage outside known storage range')
    i=np.clip(np.searchsorted(l,h,side='right')-1,0,len(l)-2)
    j=np.arange(len(h)); f=(h-l[i])/(l[i+1]-l[i])
    return c[i,j]+f*(c[i+1,j]-c[i,j])


def stage_at(levels,curves,volume):
    l,c=validate(levels,curves)
    v=np.broadcast_to(np.asarray(volume,float),(c.shape[1],))
    if not np.isfinite(v).all() or np.any((v<c[0])|(v>c[-1])):
        raise ValueError('Volume outside known storage range')
    i=np.clip((c<=v[None,:]).sum(axis=0)-1,0,len(l)-2)
    j=np.arange(len(v)); dv=c[i+1,j]-c[i,j]
    f=np.divide(v-c[i,j],dv,out=np.zeros_like(v),where=dv>0)
    h=l[i]+f*(l[i+1]-l[i]);h=np.where(v==c[-1],l[-1],h)
    return np.where(v>0,h,np.nan)


def exchange(volume,lower,upper,src,dst,rate,dt):
    """Bounded internal mass transfer. Positive rate means src->dst (m³/s).

    Limit simultaneous outgoing/incoming demands to known curve capacity.
    No flux law, boundary source, connectivity determination or momentum update.
    """
    v,lo,hi,rate=[np.asarray(a,float) for a in (volume,lower,upper,rate)]
    a,b=np.asarray(src),np.asarray(dst)
    if (v.ndim!=1 or v.shape!=lo.shape or v.shape!=hi.shape or a.ndim!=1 or a.shape!=b.shape or a.shape!=rate.shape
        or a.dtype.kind not in 'iu' or b.dtype.kind not in 'iu' or not np.isfinite(dt) or dt<=0
        or not all(np.isfinite(x).all() for x in (v,lo,hi,rate)) or np.any(lo<0)
        or np.any((v<lo)|(v>hi)) or np.any(a<0) or np.any(b<0) or np.any(a>=len(v)) or np.any(b>=len(v)) or np.any(a==b)):
        raise ValueError('Invalid volume exchange')
    donor=np.where(rate>=0,a,b);receiver=np.where(rate>=0,b,a);want=abs(rate)*dt
    outgoing=np.bincount(donor,weights=want,minlength=len(v))
    incoming=np.bincount(receiver,weights=want,minlength=len(v))
    take=np.minimum(1.,np.divide(v-lo,outgoing,out=np.ones_like(v),where=outgoing>0))
    give=np.minimum(1.,np.divide(hi-v,incoming,out=np.ones_like(v),where=incoming>0))
    moved=want*np.minimum(take[donor],give[receiver])
    new=v+np.bincount(receiver,weights=moved,minlength=len(v))-np.bincount(donor,weights=moved,minlength=len(v))
    tol=1e-8
    if np.any(new<lo-tol) or np.any(new>hi+tol):raise ValueError('Volume bound violated')
    new=np.clip(new,lo,hi)
    if abs(new.sum()-v.sum())>max(1e-6,1e-12*v.sum()):raise ValueError('Mass budget failed')
    return new,np.sign(rate)*moved/dt
