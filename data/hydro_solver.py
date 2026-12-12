"""First-order finite-volume shallow-water research solver.

Conserved state [h,hu,hv], square cells, hydrostatic reconstruction and
Rusanov flux. Reflecting walls; optional synthetic west/east stage
characteristic ghost cells. Not an operational Solent model.
"""
import numpy as np

G=9.81
DRY=1e-6
OMEGA=7.292115e-5
RHO_WATER=1025.


def coriolis_parameter(latitude_deg):
    lat=np.asarray(latitude_deg,dtype=float)
    if not np.isfinite(lat).all() or np.any(abs(lat)>90):
        raise ValueError('Invalid latitude')
    return 2*OMEGA*np.sin(np.deg2rad(lat))


def momentum_sources(q,active,dt,manning=.025,coriolis=0.,wind_stress=None):
    """Local split source update. Wind stress is grid-axis N/m², not wind speed.
    Exact inertial rotation preserves speed; drag is semi-implicit.
    No wind impulse applied to dry or inactive cells; no volume source.
    """
    shape=q.shape[1:]
    n=np.broadcast_to(np.asarray(manning,float),shape)
    f=np.broadcast_to(np.asarray(coriolis,float),shape)
    if not np.isfinite(dt) or dt<=0 or not np.isfinite(n).all() or np.any(n<0) or not np.isfinite(f).all():
        raise ValueError('Invalid momentum source parameters')
    wet=active&(q[0]>DRY)
    if wind_stress is not None:
        tau=np.asarray(wind_stress,float)
        if tau.shape!=(2,)+shape or not np.isfinite(tau).all():
            raise ValueError('Expected finite grid-axis wind stress field')
        q[1:]+=np.where(wet[None,:,:],dt*tau/RHO_WATER,0.)
    # East/north (or rotated right-handed projected axes): du/dt=f*v, dv/dt=-f*u.
    cs=np.cos(f*dt);sn=np.sin(f*dt)
    mx,my=q[1].copy(),q[2].copy()
    q[1]=cs*mx+sn*my;q[2]=cs*my-sn*mx
    speed=np.linalg.norm(velocities(q),axis=0)
    factor=1+dt*G*n**2*speed/np.maximum(q[0],DRY)**(4/3)
    q[1:]/=factor
    q[1:,~wet]=0
    if not np.isfinite(q).all():raise ValueError('Nonfinite momentum update')
    return q


def velocities(q):
    return np.divide(q[1:],q[0],out=np.zeros_like(q[1:]),where=q[0]>DRY)

def state(h,u,v):
    return np.stack((h,h*u,h*v))

def flux(a,b,za,zb,axis):
    """Flux and one-sided hydrostatic pressure corrections."""
    top=np.maximum(za,zb)
    ha=np.maximum(a[0]+za-top,0.)
    hb=np.maximum(b[0]+zb-top,0.)
    ua,va=velocities(a); ub,vb=velocities(b)
    qa=state(ha,ua,va); qb=state(hb,ub,vb)
    normal=axis+1
    na=ua if axis==0 else va
    nb=ub if axis==0 else vb
    fa=qa*na; fb=qb*nb
    fa[normal]+=.5*G*ha**2; fb[normal]+=.5*G*hb**2
    speed=np.maximum(abs(na)+np.sqrt(G*ha),abs(nb)+np.sqrt(G*hb))
    common=.5*(fa+fb-speed*(qb-qa))
    left=common.copy(); right=common.copy()
    left[normal]+=.5*G*(a[0]**2-ha**2)
    right[normal]+=.5*G*(b[0]**2-hb**2)
    return left,right

def step(q,z,active,dt,dx,manning=.025,stage=None,open_state=None,coriolis=0.,wind_stress=None,*,mass_fluxes=None):
    """One conservative update, excluding masked cells as artificial walls."""
    ny,nx=z.shape
    if q.shape!=(3,ny,nx) or active.shape!=z.shape:
        raise ValueError("Grid shapes differ")
    if not np.isfinite(q).all() or np.any(q[0]<0) or dt<=0 or dx<=0:
        raise ValueError("Invalid state")
    if not np.isfinite(z[active]).all() or not active.any() or np.any(q[:,~active]):
        raise ValueError("Invalid active domain")
    u,v=velocities(q)
    if dt/dx*np.max(abs(u)+abs(v)+2*np.sqrt(G*q[0]))>.45+1e-12:
        raise ValueError("CFL exceeded")
    # Ghosts and masked internal faces are reflecting walls.
    xp=np.pad(q,((0,0),(0,0),(1,1)),mode="edge")
    xp[1,:,0]*=-1; xp[1,:,-1]*=-1
    yp=np.pad(q,((0,0),(1,1),(0,0)),mode="edge")
    yp[2,0,:]*=-1; yp[2,-1,:]*=-1
    zx=np.pad(z,((0,0),(1,1)),mode="edge")
    zy=np.pad(z,((1,1),(0,0)),mode="edge")
    # At a subcritical open boundary prescribe external water level and
    # retain outgoing Riemann invariant. Pilot only; wet side boundaries.
    if stage is not None:
        for k,side in enumerate((0,-1)):
            if not active[:,side].all() or np.any(q[0,:,side]<=DRY):
                raise ValueError("Open boundary must be entirely wet and active")
            hg=np.maximum(float(stage[k])-z[:,side],0)
            if np.any(hg<=DRY) or np.any(abs(u[:,side])>=np.sqrt(G*q[0,:,side])):
                raise ValueError("Unsupported dry/supercritical open boundary")
            ug=u[:,side]+(1 if k==0 else -1)*2*(np.sqrt(G*hg)-np.sqrt(G*q[0,:,side]))
            xp[:,:,side]=state(hg,ug,v[:,side])
    # Explicit exterior states, with incoming/outgoing characteristics
    # constructed by caller. Reflect elsewhere, including inactive faces.
    if open_state is not None:
        if stage is not None:
            raise ValueError("Choose one boundary interface")
        edges={"west":(xp[:,:,0],active[:,0]),"east":(xp[:,:,-1],active[:,-1]),
               "south":(yp[:,0,:],active[0,:]),"north":(yp[:,-1,:],active[-1,:])}
        for name,(mask,ghost) in open_state.items():
            target,edge=edges[name]
            if mask.shape!=edge.shape or ghost.shape!=target.shape or np.any(mask&~edge):
                raise ValueError("Invalid open edge")
            if not np.isfinite(ghost[:,mask]).all() or np.any(ghost[0,mask]<=DRY):
                raise ValueError("Invalid open ghost state")
            target[:,mask]=ghost[:,mask]
            gu,gv=velocities(ghost)
            if dt/dx*np.max(abs(gu)+abs(gv)+2*np.sqrt(np.maximum(ghost[0],0)*G))>.45+1e-12:
                raise ValueError("CFL exceeded by boundary")
    def faces(p,bed,mask,axis):
        if axis==0:
            a,b=p[:,:,:-1].copy(),p[:,:,1:].copy()
            za,zb=bed[:,:-1].copy(),bed[:,1:].copy()
            ma,mb=mask[:,:-1],mask[:,1:]
        else:
            a,b=p[:,:-1,:].copy(),p[:,1:,:].copy()
            za,zb=bed[:-1,:].copy(),bed[1:,:].copy()
            ma,mb=mask[:-1,:],mask[1:,:]
        onlya=ma&~mb; onlyb=mb&~ma
        b[:,onlya]=a[:,onlya]; b[axis+1,onlya]*=-1; zb[onlya]=za[onlya]
        a[:,onlyb]=b[:,onlyb]; a[axis+1,onlyb]*=-1; za[onlyb]=zb[onlyb]
        return flux(a,b,za,zb,axis)
    # finite sentinel in inactive cells is required only to avoid NaNs in flux
    lx,rx=faces(xp,zx,np.pad(active,((0,0),(1,1)),mode="edge"),0)
    ly,ry=faces(yp,zy,np.pad(active,((1,1),(0,0)),mode="edge"),1)
    new=q-dt/dx*(lx[:,:,1:]-rx[:,:,:-1]+ly[:,1:,:]-ry[:,:-1,:])
    new[:,~active]=0
    if np.any(new[0]<-1e-10) or not np.isfinite(new).all():
        raise ValueError("Nonpositive or nonfinite update; reduce timestep")
    new[0]=np.maximum(new[0],0)
    new=momentum_sources(new,active,dt,manning,coriolis,wind_stress)
    # positive means net influx across outer boundary, m3.
    net=dt*dx*(rx[0,:,0].sum()-lx[0,:,-1].sum()+ry[0,0,:].sum()-ly[0,-1,:].sum())
    if mass_fluxes is not None:
        # Signed volumes (m³) across fine-grid faces for this accepted step.
        # Hydrostatic corrections affect momentum only, so either side has
        # the same conservative depth flux. Includes outer boundary faces.
        mass_fluxes['east_m3']=dt*dx*lx[0].copy()
        mass_fluxes['north_m3']=dt*dx*ly[0].copy()
    return new,float(net)

def simulate(z,active,eta,duration,dx=100.,manning=.025,boundary=None,max_dt=10.):
    z=np.where(active,z,0.)
    h=np.where(active,np.maximum(eta-z,0),0.)
    q=state(h,np.zeros_like(h),np.zeros_like(h))
    initial=float(h.sum()*dx**2)
    t=0.; net=0.; steps=0; peak=0.
    while t<duration:
        u,v=velocities(q)
        signal=float(np.max(abs(u)+abs(v)+2*np.sqrt(G*q[0])))
        dt=min(max_dt,duration-t,.4*dx/max(signal,1e-8))
        q,dv=step(q,z,active,dt,dx,manning,None if boundary is None else boundary(t+dt/2))
        net+=dv; t+=dt; steps+=1
        peak=max(peak,float(np.linalg.norm(velocities(q),axis=0).max()))
    final=float(q[0].sum()*dx**2)
    return q,{"steps":steps,"duration_s":duration,"initial_volume_m3":initial,
        "final_volume_m3":final,"net_boundary_influx_m3":net,
        "mass_residual_m3":final-initial-net,"peak_speed_mps":peak,
        "min_depth_m":float(q[0].min())}
