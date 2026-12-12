"""Offline discretisation audit. Closed synthetic patches, no field accuracy claims."""
import json
import numpy as np
from hydro_solver import DRY, G, state, step, velocities
from hydro_subcell_momentum import run, samples


def patch(name, dx):
    # Preserve the original 2 m pixel centres at physical coordinates 1,3,... m.
    y, x = (np.indices((2*samples(dx),)*2)+.5)*dx/2-.5
    if name == "oblique":
        wet = (abs(y-21-.57*x) < 10) & ((x-46)**2+(y-48)**2 > 16)
        return np.where(wet, -1.1+.002*x-.003*y, 2.), np.where(x < 49.5, -.08, .17)+np.where(y < 49.5, .06, 0.)
    if name == "dogleg":
        wet = abs(x-62+18*np.tanh((y-51)/16)) < 8
        return np.where(wet, -1.35+.1*np.sin(y/15), 2.), np.where(y < 49.5, .21, 0.)
    if name == "basin":
        return -1.6+.004*x+.09*np.cos(y/8), np.where(x < 49.5, -.08, .17)+np.where(y < 49.5, .06, 0.)
    raise ValueError("Unknown case")


def faces(report):
    key = "coarse_" if "coarse_east_transfer_m3" in report["records"][0] else ""
    def pair(r, axis):
        return np.asarray(r[key+axis+("_transfer_m3" if key else "_m3")])
    return np.array([np.r_[pair(r, "east")[:, 1], pair(r, "north")[1, :]]
                     for r in report["records"]])


def metrics(result, ref, dx, fine):
    r, q = result
    rr, truth = ref
    a, b = faces(r), faces(rr)
    times = [row["time_s"] for row in r["records"]]
    if times != [row["time_s"] for row in rr["records"]] or not (dx/fine).is_integer():
        raise ValueError("Incompatible sampling")
    delta = a-b
    dt = np.diff(times)[:, None]
    def aggregate(field, k):
        return field.reshape(3, field.shape[1]//k, k, field.shape[2]//k, k).mean(axis=(2, 4))
    def rmse(u, v):
        mask = (u[0] > DRY) | (v[0] > DRY)
        return float(np.sqrt(np.mean(np.sum((velocities(u)-velocities(v))**2, axis=0)[mask])))
    def energy(field, spacing):
        return .5*spacing**2*np.sum(field[0]*np.sum(velocities(field)**2, axis=0))
    signal = abs(b[-1]) > 1e-8
    if not signal.any() or energy(truth, fine) <= 0:
        raise ValueError("No reference signal")
    matched = aggregate(truth, int(dx/fine))
    return dict(dx_m=dx, face_delta_m3=delta[-1].tolist(),
                max_face_abs_m3=float(abs(delta[-1]).max()),
                max_face_relative=float(abs(delta[-1, signal]/b[-1, signal]).max()),
                excluded_relative_faces=int((~signal).sum()),
                transfer_l2=float(np.linalg.norm(delta[-1])/np.linalg.norm(b[-1])),
                discharge_l2=float(np.linalg.norm(np.diff(delta, axis=0)/dt) /
                                   np.linalg.norm(np.diff(b, axis=0)/dt)),
                velocity_rmse_mps=rmse(q, matched),
                cell_rmse_mps=rmse(aggregate(q, samples(dx)), aggregate(truth, samples(fine))),
                kinetic_ratio=float(energy(q, dx)/energy(truth, fine)))


def solve(name, dx):
    report, arrays = run(*patch(name, dx), 12., dx=dx, output_interval=2.5)
    return report, arrays["state"]


def standing_wave(dx):
    # Small amplitude linear standing wave, quarter period. Constant along y.
    x = (np.arange(samples(dx))+.5)*dx
    k = np.pi/100
    c = np.sqrt(G)
    end = np.pi/(2*c*k)
    amp = 1e-6
    z = np.zeros((2, len(x)))
    h = 1+amp*np.cos(k*x)+z
    q = state(h, z, z)
    count = int(np.ceil(end*c/(.18*dx)))
    for _ in range(count):
        q, _ = step(q, z, np.ones_like(z, bool), end/count, dx, 0.)
    return float(np.sqrt(np.mean((velocities(q)[0]/(amp*c)-np.sin(k*x))**2)))


def ladder(name):
    grids = (4., 2., 1., .5)
    runs = [solve(name, dx) for dx in grids]
    rows = [metrics(r, runs[-1], dx, grids[-1]) for dx, r in zip(grids, runs)]
    series = np.array([faces(r)[-1] for r, _ in runs])
    changes = np.diff(series, axis=0)
    # Only estimate GCI on same-sign, decaying, nonzero successive differences.
    gci = []
    for early, late, value in zip(changes[-2], changes[-1], series[-1]):
        if early*late > 0 and abs(early) > abs(late) > 1e-8 and abs(value) > 1e-8:
            p = np.log2(early/late)
            gci.append(dict(order=float(p), fine_gci=float(1.25*abs(late/value)/(2**p-1))))
        else:
            gci.append(None)
    return dict(case=name, rows=rows, transfers_m3=series.tolist(), provisional_face_gci=gci)


if __name__ == "__main__":
    print(json.dumps(dict(wave=[standing_wave(dx) for dx in (4., 2., 1., .5)])), flush=True)
    for case in ("oblique", "dogleg"):
        print(json.dumps(ladder(case), allow_nan=False), flush=True)
