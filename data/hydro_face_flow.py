"""Experimental closed, fully wet network: storage + quasi-steady face exchange.

All stages share ONE datum. Only explicitly connected faces are accepted.
No tidal boundary, inertia, advection, Coriolis, wetting/drying or prediction.
The method is a split pairwise diffusion test, NOT the full momentum solver.
"""
import numpy as np
from hydro_storage import validate, stage_at, volume_at


class Network:
    def __init__(self, levels, storage, src, dst, factor, *, connected,
                 spacing=100., manning=.025):
        self.levels,self.storage=validate(levels,storage)
        self.levels=self.levels.copy(); self.storage=self.storage.copy()
        # Strictly wet, strictly increasing storage range only. A caller must
        # choose a reviewed common stage range; zero storage is not a stage.
        if np.any(self.storage[0]<=0) or np.any(np.diff(self.storage,axis=0)<=0):
            raise ValueError("Prototype requires strictly wet storage range")
        self.src=np.asarray(src); self.dst=np.asarray(dst)
        a,b=self.src,self.dst
        n=self.storage.shape[1]
        if (a.ndim!=1 or b.shape!=a.shape or a.dtype.kind not in "iu"
            or b.dtype.kind not in "iu" or np.any(a<0) or np.any(b<0)
            or np.any(a>=n) or np.any(b>=n) or np.any(a==b)):
            raise ValueError("Invalid face endpoints")
        if len(set(zip(np.minimum(a,b).tolist(),np.maximum(a,b).tolist())))!=len(a):
            raise ValueError("Duplicate face")
        known=np.asarray(connected)
        if known.dtype.kind!="b" or known.shape!=a.shape or not known.all():
            raise ValueError("Every face needs explicit connectivity approval")
        self.src=a.copy(); self.dst=b.copy()
        self.factor=np.asarray(factor,float).copy()
        if (self.factor.shape!=(len(self.levels),len(a)) or not np.isfinite(self.factor).all()
            or np.any(self.factor<0) or np.any(np.diff(self.factor,axis=0)<0)):
            raise ValueError("Invalid monotone face strip factors")
        self.spacing=np.broadcast_to(np.asarray(spacing,float),a.shape).copy()
        self.manning=np.broadcast_to(np.asarray(manning,float),a.shape).copy()
        if any(not np.isfinite(x).all() or np.any(x<=0) for x in (self.spacing,self.manning)):
            raise ValueError("Positive finite spacing and roughness required")

    def volume(self,stage):
        return volume_at(self.levels,self.storage,stage)

    def stage(self,volume):
        return stage_at(self.levels,self.storage,volume)

    def energy(self,volume):
        """Integral of stage dV, relative to the lowest known curve knot.
        Proportional to gravitational potential energy (rho*g omitted).
        Only compares states in this fixed closed storage network.
        """
        v=np.asarray(volume,float)
        h=self.stage(v)
        i=np.clip(np.searchsorted(self.levels,h,side="right")-1,0,len(self.levels)-2)
        j=np.arange(len(h))
        full=.5*(self.levels[1:,None]+self.levels[:-1,None])*np.diff(self.storage,axis=0)
        prefix=np.vstack((np.zeros((1,len(h))),np.cumsum(full,axis=0)))
        return float(np.sum(prefix[i,j]+.5*(h+self.levels[i])*(v-self.storage[i,j])))

    def step(self,volume,dt,*,reverse=False):
        """One conservative sweep; returned discharge positive src -> dst.

        Freeze face conveyance at the initial lower stage of each pair.
        Solve an implicit two-cell exchange against its final head difference.
        No crossing of equilibrium; reject a step if known capacity binds
        before the root. Sweep order matters; alternate for experiments.
        """
        v=np.asarray(volume,float).copy()
        if v.shape!=(self.storage.shape[1],) or not np.isfinite(dt) or dt<=0:
            raise ValueError("Invalid state/time step")
        self.stage(v)
        initial=float(v.sum()); initial_energy=self.energy(v)
        q=np.zeros(len(self.src))
        order=range(len(q)-1,-1,-1) if reverse else range(len(q))
        for f in order:
            a,b=int(self.src[f]),int(self.dst[f])
            ca,cb=self.storage[:,a],self.storage[:,b]
            ha,hb=np.interp(v[a],ca,self.levels),np.interp(v[b],cb,self.levels)
            if ha==hb:continue
            sign=1. if ha>hb else -1.
            if sign<0:a,b,ca,cb,ha,hb=b,a,cb,ca,hb,ha
            k=np.interp(hb,self.levels,self.factor[:,f])/self.manning[f]
            if k==0:continue
            va,vb=v[a],v[b]
            capacity=min(va-ca[0],cb[-1]-vb)
            def residual(m):
                h1=np.interp(va-m,ca,self.levels)
                h2=np.interp(vb+m,cb,self.levels)
                return m-dt*k*np.sqrt(max(0.,h1-h2)/self.spacing[f])
            if capacity<=0 or residual(capacity)<0:
                raise ValueError("Exchange reaches unknown stage range; reduce dt")
            lo,hi=0.,capacity
            for _ in range(52):
                m=(lo+hi)*.5
                if residual(m)<0:lo=m
                else:hi=m
            moved=(lo+hi)*.5
            v[a]-=moved;v[b]+=moved
            q[f]=sign*moved/dt
        self.stage(v)
        if abs(v.sum()-initial)>max(1e-7,1e-12*initial):
            raise ValueError("Closed network mass budget failed")
        if self.energy(v)>initial_energy+max(1e-7,1e-12*abs(initial_energy)):
            raise ValueError("Closed network potential energy increased")
        return v,q
