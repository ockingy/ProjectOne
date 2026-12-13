"""Offline boundary checks, short-window harmonic fitting and creek QA. No app I/O."""
import numpy as np
from scipy.interpolate import CubicSpline
from hydro_validate import KNOT, metrics

# Angular speeds in degrees per mean solar hour. No local station constants.
SPEED = {"M2": 28.9841042, "S2": 30., "N2": 28.4397295, "K1": 15.0410686,
         "O1": 13.9430356, "M4": 57.9682084, "MS4": 58.9841042, "M6": 86.9523126}
SITES = ("Brightlingsea Creek", "Medway creeks", "Chichester Harbour entrance",
         "Flag Creek", "Calshot Spit")


def cycle_check(site, obs, model, phase, cycle, seaward):
    """Stratify one held-out station by independent labels, never by model sign.

    True EN depth means in m/s. The caller must establish a local seaward tangent,
    collocation, provenance, sample independence and observed reversal windows.
    One record per stratum demonstrates presence only, never acceptance.
    """
    stages = ("flood", "slack_after_flood", "ebb", "slack_after_ebb")
    ranges = ("neap", "building", "spring", "declining")
    o, p, axis = [np.asarray(a, float) for a in (obs, model, seaward)]
    phase, cycle = np.asarray(phase), np.asarray(cycle)
    if (site not in SITES or o.ndim != 2 or o.shape[1] != 2 or not len(o)
            or o.shape != p.shape or phase.shape != (len(o),) or cycle.shape != phase.shape
            or not np.isfinite([o, p]).all() or axis.shape != (2,)
            or not np.isclose(np.linalg.norm(axis), 1.)
            or not np.isin(phase, stages).all() or not np.isin(cycle, ranges).all()):
        raise ValueError("Require paired observations, independent labels and unit site axis")
    scores, missing = {}, []
    for tide in ranges:
        for stage in stages:
            key = tide + "/" + stage
            use = (cycle == tide) & (phase == stage)
            if not use.any():
                missing.append(key)
                continue
            row = scores[key] = metrics(o[use], p[use])
            if stage in ("flood", "ebb"):
                sign = 1 if stage == "ebb" else -1
                along = sign*(o[use]@axis)
                expected = along >= .5*KNOT
                row.update(established_along=int(expected.sum()),
                           observed_opposite=int((along <= -.5*KNOT).sum()),
                           wrong_or_stalled=int((expected & (sign*(p[use]@axis) <= 0)).sum()))
    return dict(site=site, missing=missing, scores=scores)


def external(utc, zos, current_utc, uv, normal, msl, *, datum, provenance):
    """Already collocated wet ocean nodes. UTC Unix seconds, true EN, m and m/s."""
    t, z, tc, v, n, mean = (np.asarray(a, float) for a in
                            (utc, zos, current_utc, uv, normal, msl))
    if (datum != "ODN" or not isinstance(provenance, str) or not provenance.strip()
            or t.ndim != 1 or tc.ndim != 1 or len(tc) < 4 or len(t) < 2
            or z.ndim != 2 or not z.shape[1] or z.shape[0] != len(t)
            or v.shape != (len(tc), z.shape[1], 2) or n.shape != v.shape[1:]
            or mean.shape != (z.shape[1],) or not np.all(np.diff(t) == 900)
            or not np.all(np.diff(tc) == 3600) or tc[0] > t[0] or tc[-1] < t[-1]
            or not all(np.isfinite(a).all() for a in (t, z, tc, v, n, mean))
            or not np.allclose(np.linalg.norm(n, axis=1), 1, rtol=0, atol=1e-7)):
        raise ValueError("Require covered wet nodes, unit normals and documented gauge MSL in ODN")
    # Demean each node over the entire analysis window, never day by day.
    eta = mean + (z-z.mean(axis=0))
    current = CubicSpline(tc-t[0], v, axis=0, extrapolate=False)(t-t[0])
    return eta, current, (current*n).sum(axis=2)


def radiation(eta, external_eta, outward_velocity, depth):
    """Linear Flather diagnostic, positive out of domain. Not SCHISM forcing files."""
    level, outside, speed, h = np.broadcast_arrays(eta, external_eta, outward_velocity, depth)
    if not np.isfinite([level, outside, speed, h]).all() or np.any(h <= 0):
        raise ValueError("Invalid wet radiation boundary")
    return speed+np.sqrt(9.81/h)*(level-outside)


def sponge_rate(distance, width, timescale):
    """Quadratic relaxation rate in 1/s, for a prescribed ocean-side strip only."""
    d = np.asarray(distance, float)
    if (not np.isfinite(d).all() or (d < 0).any()
            or not np.isfinite([width,timescale]).all() or min(width,timescale) <= 0):
        raise ValueError("Invalid relaxation scale")
    return np.maximum(1-d/width, 0.)**2/timescale


def basis(seconds):
    angles = np.outer(seconds/3600., np.deg2rad(list(SPEED.values())))
    return np.column_stack((np.ones(len(seconds)), np.cos(angles), np.sin(angles)))


def fit_cells(utc, uv, valid):
    """One 30-day 15-minute record, depth-averaged EN per 100 m cell.
    Call in batches. Eligibility must exclude intermittently dry and ambiguous cells.
    """
    t = np.asarray(utc, float)
    v = np.asarray(uv, float)
    ok = np.asarray(valid)
    if (t.shape != (2880,) or not np.isfinite(t).all() or not np.all(np.diff(t) == 900)
            or v.ndim != 3 or v.shape != (len(t), len(ok), 2)
            or ok.dtype != bool or ok.shape != (v.shape[1],) or not 0 < len(ok) <= 512):
        raise ValueError("Require 30 complete days and one eligibility flag per cell")
    keep = np.flatnonzero(ok & np.isfinite(v).all(axis=(0, 2)))
    if not len(keep):
        raise ValueError("No eligible cells")
    design = basis(t-t[0])
    target = v[:, keep].reshape(len(t), -1)
    weights, _, rank, singular = np.linalg.lstsq(design, target, rcond=None)
    if rank != design.shape[1] or singular[0]/singular[-1] > 10:
        raise ValueError("Unresolved fit")
    residual = (target-design@weights).reshape(len(t), -1, 2)
    return dict(epoch_utc_s=float(t[0]), names=list(SPEED), indices=keep,
                mean_cos_sin=weights.reshape(len(weights), -1, 2),
                fit_rmse_mps=np.sqrt(np.mean(np.sum(residual**2, axis=2), axis=0)))


def creek_check(site, obs, model, ebb, seaward):
    """Use held-out ebb labels and independently surveyed local channel tangents."""
    o, p, mask, axis = map(np.asarray, (obs, model, ebb, seaward))
    if (site not in SITES or o.ndim != 2 or o.shape[1] != 2 or o.shape != p.shape
            or mask.shape != (len(o),) or mask.dtype != bool or axis.shape != (2,)
            or not np.isfinite([o, p]).all() or not np.isclose(np.linalg.norm(axis), 1.)):
        raise ValueError("Require named site, paired EN vectors, ebb mask and unit seaward axis")
    strong = mask & (np.linalg.norm(o, axis=1) >= .5*KNOT)
    if not strong.any():
        raise ValueError("No established ebb observations")
    expected = strong & (o@axis > 0)
    return dict(site=site, observed_nonseaward=int((strong & ~expected).sum()),
                observed_seaward=int(expected.sum()),
                model_wrong_or_stalled=int((expected & (p@axis <= 0)).sum()),
                cross_channel_rmse_mps=float(np.sqrt(np.mean(
                    ((p[strong]-o[strong])@np.array([-axis[1], axis[0]]))**2))),
                **metrics(o[strong], p[strong]))
