"""Offline OLDIO verification for the three pinned PR85 cases (one populated stack)."""
import argparse
from contextlib import ExitStack
import hashlib
import json
from pathlib import Path
import re

from netCDF4 import Dataset
import numpy as np
from scipy.integrate import solve_ivp

G = 9.81


def require(ok, message):
    if not ok:
        raise ValueError(message)


def frames(out, n, times, ranks, *, elements=None):
    """Assemble every global node once. Check shared values before discarding ghosts."""
    with ExitStack() as files:
        partitions = []
        seen = np.zeros(n, bool)
        if elements is not None:
            face_seen = np.zeros(elements, bool)
        require(len(list(out.glob("local_to_global_*"))) == ranks, "rank count")
        for rank in range(ranks):
            with (out/f"local_to_global_{rank:06}").open() as f:
                header = list(map(int, next(f).split()))
                require(header[2] == n and header[4] == ranks, "partition header")
                next(f)
                count = int(next(f))
                face_ids = None
                if elements is None:
                    for _ in range(count):
                        next(f)
                else:
                    require(header[1] == elements and count > 0, "element header")
                    mapping = np.loadtxt(f, dtype=int, max_rows=count, ndmin=2)
                    face_ids = mapping[:, 1]-1
                    require(np.array_equal(mapping[:, 0], np.arange(1, count+1))
                            and face_ids.min() >= 0 and face_ids.max() < elements
                            and len(np.unique(face_ids)) == count
                            and not face_seen[face_ids].any(), "element IDs")
                    face_seen[face_ids] = True
                pairs = np.loadtxt(f, dtype=int, max_rows=int(next(f)))
            ids = pairs[:, 1]-1
            require(np.array_equal(pairs[:, 0], np.arange(1, len(ids)+1))
                    and ids.min() >= 0 and ids.max() < n and len(set(ids)) == len(ids), "node IDs")
            ds = files.enter_context(Dataset(out/f"schout_{rank:06}_1.nc"))
            require(np.array_equal(ds["time"][:], times), "incomplete time axis")
            partitions.append((ids, seen[ids], ds, face_ids))
            seen[ids] = True
        require(seen.all(), "missing global nodes")
        if elements is not None:
            require(face_seen.all(), "missing global elements")
        for k, t in enumerate(times):
            a = np.empty((n, 4))
            if elements is not None:
                face_wet = np.empty(elements, bool)
            for ids, shared, ds, face_ids in partitions:
                if elements is not None:
                    flags = ds["wetdry_elem"][k]
                    require(flags.shape == face_ids.shape and not np.ma.is_masked(flags)
                            and np.isin(flags, [0, 1]).all(), "element wet flags")
                    face_wet[face_ids] = flags == 0
                fields = [ds[v][k] for v in ("elev", "dahv", "wetdry_node")]
                require(not any(np.ma.is_masked(v) for v in fields), "missing data")
                local = np.column_stack(fields)
                require(np.allclose(a[ids[shared]], local[shared], atol=1e-6, rtol=0),
                        f"rank disagreement at {t}")
                a[ids] = local
            require(np.isfinite(a).all() and np.isin(a[:, 3], [0, 1]).all(), "invalid data")
            row = t, a[:, 0], a[:, 1:3], a[:, 3] == 0
            yield row if elements is None else (*row, face_wet)


def bowl(xy, t):
    # Uniform radial dilation. b^2(0)=1/1.25 and central water depth=1/b^2.
    w = np.sqrt(8*G)/1500
    b2 = 1.025 - .225*np.cos(w*t)
    h = 1/b2 - (xy**2).sum(1)/(1500*b2)**2
    return h, xy*(.225*w*np.sin(w*t)/(2*b2))


def annulus(xy):
    # Linear inviscid radial wave, depth k*r. Zero inner normal flow.
    r = np.linalg.norm(xy, axis=1)
    w, k = .0001405257, 1.67/10160
    sol = solve_ivp(lambda x, y: [y[1], -2*y[1]/x-w*w*y[0]/(G*k*x)],
                    (60960, 152400), [1., 0.], dense_output=True, rtol=1e-11, atol=1e-15)
    require(sol.success and r.min() > 60959 and r.max() < 152401, "annulus geometry")
    z, dz = sol.sol(r)*(.3048/sol.sol(152400)[0])
    return w, z, -G/w*dz[:, None]*xy/r[:, None]


def check(root, case, every=1):
    out = root/"outputs"
    require("Run completed successfully" in (out/"mirror.out").read_text()
            and not (out/"fatal.error").stat().st_size, "incomplete run")
    params = (out/"param.out.nml").read_text()

    def param(key):
        return float(re.search(r"\b"+key+r"\s*=\s*([^,\s]+)", params)[1])

    ring = case == "annulus"
    lake = case == "lake"
    expected = dict(ICS=1, IHOT=0, NCHI=0, NCOR=0, CORICOEF=0, NWS=0, IF_SOURCE=0,
                    IC_ELEV=int(case == "bowl"), IHORCON=0, ISHAPIRO=int(ring),
                    H0=.01 if ring else .001)
    for key, value in expected.items():
        require(param(key) == value, key)
    with (root/"hgrid.gr3").open() as f:
        next(f)
        ne, n = map(int, next(f).split())
        nodes = np.loadtxt(f, max_rows=n)
        faces = np.loadtxt(f, max_rows=ne, dtype=int)[:, 2:]-1
    require(np.array_equal(nodes[:, 0], np.arange(1, n+1)), "node order")
    xy, d = nodes[:, 1:3], nodes[:, 3]
    files = ["param.nml", "hgrid.gr3", "vgrid.in", "drag.gr3", "bctides.in"]

    def field(name):
        a = np.loadtxt(root/name, skiprows=2, max_rows=n)
        require(np.array_equal(a[:, :3], nodes[:, :3]), name)
        return a[:, 3]

    require(not field("drag.gr3").any(), "drag")
    end = 432000 if ring else 600 if lake else 5280
    stride = param("DT")*param("NSPOOL")
    times = np.arange(stride, end+.01, stride)
    require(times[-1] == end, "unexpected output interval")
    require(every >= 1 and len(times) % every == 0, "uneven sampling")
    report = dict(records=len(times), dt=param("DT"), seconds=end, sample_s=stride*every)
    if ring:
        w, z, u = annulus(xy)
        require(np.max(abs(d-np.linalg.norm(xy, axis=1)*1.67/10160)) < .001, "slope")
        samples = []
    else:
        require((n, ne) == (58141, 115600) and faces.shape[1] == 3, "wrong bowl")
        r2 = (xy**2).sum(1)/1500**2
        report["bed_max_m"] = abs(d-(1-r2)).max()
        require(report["bed_max_m"] < 1e-7, "bed")
        initial = np.zeros(n)
        if not lake:
            files.append("elev.ic")
            initial = field("elev.ic")
            report["ic_max_m"] = abs(initial-(.25-.5625*r2)).max()
            require(report["ic_max_m"] < 1e-7, "initial surface")
        a, b, c = xy[faces].transpose(1, 0, 2)
        area = np.linalg.det(np.stack((b-a, c-a), axis=1))/2
        require(area.min() > 0, "inverted triangle")
        weights = np.bincount(faces.ravel(), weights=np.repeat(area/3, 3))
        h0 = np.maximum(d+initial, 0)
        volume = weights@h0
        drift, shore, peak, energy = [], [], [], []
        exposure = np.zeros(n)
        ref_exposure = np.zeros(n)
        # Mechanical energy above the zero-stage resting state, per unit density.
        def mechanical(h, v):
            return weights@(.5*h*(v*v).sum(1)+G*(.5*h*h-d*h+.5*np.maximum(d, 0)**2))
        e0 = mechanical(h0, np.zeros_like(xy))
    se = np.zeros(4)
    for t, eta, uv, wet in frames(out, n, times, 2 if ring else 4):
        if t % (stride*every):
            continue
        if ring:
            require(wet.all(), "dry annulus")
            if t <= 3*86400:
                continue
            ref, vel = z*np.cos(w*t), u*np.sin(w*t)
            samples.append(eta)
            common = union = wet
        else:
            exact, vel = (d, np.zeros_like(xy)) if lake else bowl(xy, t)
            ref = exact-d
            target = exact > .001
            exposure += wet*stride*every
            ref_exposure += target*stride*every
            common, union = wet & target, wet | target
            h = np.where(wet, np.maximum(0, d+eta), 0)
            drift.append(weights@h/volume-1)
            shore.append(weights@(wet ^ target))
            peak.append([abs(eta[wet]).max(), np.linalg.norm(uv[wet], axis=1).max()])
            energy.append(mechanical(h, uv))
            uv[~wet], vel[~target] = 0, 0
        se += [np.sum((eta[common]-ref[common])**2), common.sum(),
               np.sum((uv[union]-vel[union])**2), union.sum()]
    report.update(elev_rmse_m=np.sqrt(se[0]/se[1]), vector_rmse_ms=np.sqrt(se[2]/se[3]))
    if ring:
        phase = w*times[times > 3*86400]
        cos, sin, mean = np.linalg.lstsq(
            np.column_stack((np.cos(phase), np.sin(phase), np.ones_like(phase))), samples,
            rcond=None)[0]
        report.update(max_amp_error_m=abs(np.hypot(cos, sin)-abs(z)).max(),
                      max_lag_abs_s=abs(np.arctan2(sin*np.sign(z), cos*np.sign(z))/w).max(),
                      max_mean_m=abs(mean).max(), outer_radial_ms=np.linalg.norm(u[18]))
    else:
        moving = (ref_exposure > 0) & (ref_exposure < end)
        report["wet_duration_mae_s"] = (float(abs(exposure-ref_exposure)[moving].mean())
                                        if moving.any() else None)
        report.update(initial_m3=volume, max_abs_dV_fraction=max(map(abs, drift)),
                      final_dV_fraction=drift[-1], max_wet_xor_m2=max(shore),
                      max_abs_eta_m=max(x[0] for x in peak), max_speed_ms=max(x[1] for x in peak),
                      final_energy_ratio=None if lake else energy[-1]/e0)
    report["sha256"] = {f: hashlib.sha256((root/f).read_bytes()).hexdigest() for f in files}
    return report


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("case", choices=["lake", "bowl", "annulus"])
    p.add_argument("root", type=Path)
    p.add_argument("--every", type=int, default=1)
    args = p.parse_args()
    print(json.dumps(check(args.root, args.case, args.every), indent=2, allow_nan=False))
