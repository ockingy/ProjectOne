"""Experimental closed two-cell inertial discharge closure (not a tidal solver).

Uses surveyed storage and paired face strips, with one level per cell.
Disconnected wet regions and unsupported one-sided wetting are rejected.
No parent forcing, advection or dynamic multi-region momentum.
"""
import argparse
import json
from pathlib import Path
from time import perf_counter

import numpy as np
from scipy.ndimage import label

from hydro_subcell_momentum import run as fine_run, FOUR
from hydro_solver import G

N = 50
PIXEL_AREA = 4.
WIDTH = 2.
LENGTH = 100.


class Storage:
    """Exact piecewise-linear volume/stage relationship for one 100 m cell."""
    def __init__(self, bed):
        self.z = np.asarray(bed, float)
        if self.z.shape != (N, N) or not np.isfinite(self.z).all():
            raise ValueError("Incomplete cell")
        self.sorted = np.sort(self.z.ravel())
        self.prefix = np.cumsum(self.sorted)
        self.breaks = PIXEL_AREA * (np.arange(1, N*N+1)*self.sorted-self.prefix)
        self.breaks = np.maximum.accumulate(np.maximum(self.breaks, 0.))

    def volume(self, stage):
        return float(PIXEL_AREA*np.maximum(stage-self.z, 0.).sum())

    def stage(self, volume):
        if not np.isfinite(volume) or volume <= 0:
            raise ValueError("Dry or invalid coarse storage is unsupported")
        k = min(N*N, np.searchsorted(self.breaks, volume, side="right"))
        return float((volume/PIXEL_AREA+self.prefix[k-1])/k)

    def check_connected(self, stage):
        if label(self.z < stage, structure=FOUR)[1] != 1:
            raise ValueError("Disconnected wet regions require multi-region storage")


def face_geometry(sill, west, east):
    """Common wet cross-section A and strip conveyance K without Manning n."""
    depth = np.maximum(min(west, east)-sill, 0.)
    return float(WIDTH*depth.sum()), float(WIDTH*np.sum(depth**(5./3.)))


def coarse_run(bed, west, east, duration, *, dt=.25, manning=.025,
               length=LENGTH, loss=0.):
    """Advance shared signed Q (m3/s) and conservative cell volumes.

    dQ/dt = g A (eta_w-eta_e)/L
            - [g A n^2/K^2 + loss/(2 L A)] Q |Q|.
    Pressure is explicit; quadratic drag uses lagged magnitude implicitly.
    loss is a nonnegative dimensionless minor-loss coefficient.
    """
    z = np.asarray(bed, float)
    if (z.shape != (N, 2*N) or not np.isfinite(z).all()
            or not np.isfinite([west,east,duration,dt,manning,length,loss]).all()
            or not 0 < duration <= 600 or not 0 < dt <= 1
            or duration/dt > 100000 or manning < 0 or length <= 0 or loss < 0):
        raise ValueError("Invalid patch or bounded coarse run settings")
    cells = [Storage(z[:, :N]), Storage(z[:, N:])]
    sill = np.maximum(z[:, N-1], z[:, N])
    stages = [float(west), float(east)]
    initial = np.array([c.volume(s) for c,s in zip(cells,stages)])
    volumes = initial.copy()
    if np.any(volumes <= 0):
        raise ValueError("Both coarse cells require positive storage")
    q = transfer = peak = peak_q = t = 0.
    steps = 0
    while t < duration-1e-10:
        h = min(dt, duration-t)
        w,e = stages
        a,k = face_geometry(sill,w,e)
        if a == 0:
            if max(w,e) > sill.min() or abs(q) > 1e-10:
                raise ValueError("One-sided wetting or closing moving face unsupported")
            # Closed bank: no exchange, even if isolated pools exist.
            q = 0.
        else:
            for c,s in zip(cells,stages):
                c.check_connected(s)
            drag = G*a*manning**2/k**2 + loss/(2*length*a)
            q = (q+h*G*a*(w-e)/length)/(1+h*drag*abs(q))
            peak = max(peak,abs(q)/a)
        dv = h*q
        volumes += [-dv,dv]
        if np.any(volumes <= 0) or not np.isfinite(volumes).all():
            raise ValueError("Step exhausts storage; reduce dt or use wetting solver")
        if dv != 0.:
            stages = [c.stage(v) for c,v in zip(cells,volumes)]
        if a > 0:
            for c,s in zip(cells,stages):
                c.check_connected(s)
            new_a,_ = face_geometry(sill,*stages)
            if new_a == 0:
                raise ValueError("Closing moving face unsupported")
        transfer += dv
        peak_q = max(peak_q,abs(q))
        t += h
        steps += 1
    residual = volumes-initial-np.array([-transfer,transfer])
    if np.max(abs(residual)) > max(1e-7,1e-10*initial.sum()):
        raise ValueError("Coarse mass budget failed")
    return dict(transfer_m3=float(transfer), final_stage_m=stages,
                initial_volume_m3=initial.tolist(), final_volume_m3=volumes.tolist(),
                mass_residual_m3=float(volumes.sum()-initial.sum()),
                max_cell_mass_residual_m3=float(np.max(abs(residual))),
                peak_face_mean_speed_mps=float(peak), peak_discharge_m3s=float(peak_q),
                steps=steps, dt_s=float(dt), manning=float(manning),
                length_m=float(length), minor_loss=float(loss))


def compare(bed, west, east, duration, *, dt=.25, manning=.025, loss=0.):
    """Rerun identical closed fine experiment; report errors, not accuracy claims."""
    z = np.asarray(bed,float)
    start = perf_counter()
    coarse = coarse_run(z,west,east,duration,dt=dt,manning=manning,loss=loss)
    coarse_seconds = perf_counter()-start
    refined = coarse_run(z,west,east,duration,dt=dt/2,manning=manning,loss=loss)
    eta = np.full(z.shape,east); eta[:,:N] = west
    start = perf_counter()
    ref, arrays = fine_run(z,eta,duration,manning=manning,output_interval=min(5.,duration))
    fine_seconds = perf_counter()-start
    target = float(arrays["coarse_east_transfer_m3"][0,1])
    error = coarse["transfer_m3"]-target
    return dict(status="experimental closed geometry; not tidal prediction",
                initial_stage_m=[west,east], duration_s=duration,
                coarse=coarse, coarse_half_dt=refined,
                fine_transfer_m3=target, transfer_error_m3=error,
                transfer_relative_error=error/abs(target) if abs(target)>1e-8 else None,
                coarse_dt_difference_m3=coarse["transfer_m3"]-refined["transfer_m3"],
                fine_peak_local_speed_mps=ref["peak_speed_mps"],
                fine_steps=ref["steps"], coarse_seconds=coarse_seconds,
                fine_seconds=fine_seconds)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--patch",type=Path,required=True,help="Local NPZ containing bed_ODN")
    p.add_argument("--west",type=float,required=True)
    p.add_argument("--east",type=float,required=True)
    p.add_argument("--duration",type=float,default=30.)
    p.add_argument("--dt",type=float,default=.25)
    p.add_argument("--manning",type=float,default=.025)
    p.add_argument("--loss",type=float,default=0.)
    p.add_argument("--out",type=Path,required=True)
    a = p.parse_args()
    with np.load(a.patch,allow_pickle=False) as x:
        result = compare(x["bed_ODN"],a.west,a.east,a.duration,dt=a.dt,
                         manning=a.manning,loss=a.loss)
    a.out.parent.mkdir(parents=True,exist_ok=True)
    a.out.write_text(json.dumps(result,indent=2,allow_nan=False)+"\n")
    print(json.dumps(result,indent=2,allow_nan=False))


if __name__ == "__main__":
    main()
