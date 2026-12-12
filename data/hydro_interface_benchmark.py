"""Offline closed-wall comparisons. Run as a script from the repository root."""
import argparse
import json
import platform
from statistics import median
from time import perf_counter

import numpy as np
import scipy
from hydro_grouped_momentum import run_grouped
from hydro_interface_momentum import experiment
from hydro_subcell_momentum import run


def cases():
    y, x = np.indices((100, 100))
    head = np.where(x < 50, -.08, .17) + np.where(y < 50, .06, 0.)
    # Uncalibrated oblique channel, separate island and sloping bed.
    path = (abs(y-21-.57*x) < 10) & ((x-46)**2 + (y-48)**2 > 16)
    yield "oblique", np.where(path, -1.1+.002*x-.003*y, 2.), head, False
    yield "basin", -1.6+.004*x+.09*np.cos(y/8), head, False
    # Initially separate arms, asymmetric overtopping through a low saddle.
    channel = abs(y-53) < 16
    saddle = np.where(abs(y-47) < 6, .04, .42)
    z = np.where(channel, np.where(abs(x-50) <= 2, saddle, -1.), 2.)
    yield "saddle", z, np.where(x < 48, .28, -.08), True
    flat = np.where(abs(y-48) < 26, .018*(x-58)+.04*np.sin(y/4), 2.)
    yield "foreshore", flat, np.where(x < 43, .31, -.06), True


    # Second geometry added after inspecting oblique results.
    bend = abs(x-62+18*np.tanh((y-51)/16)) < 8
    yield "dogleg", np.where(bend, -1.35+.1*np.sin(y/15), 2.), np.where(y < 50, .21, 0.), False


def series(report, prefix=""):
    suffix = "_transfer_m3" if prefix else "_m3"
    return np.array([np.r_[np.asarray(r[prefix+"east"+suffix])[:, 1],
                           np.asarray(r[prefix+"north"+suffix])[1, :]]
                     for r in report["records"]])


def compare(name, z, eta, dynamic, repeats):
    args = (z, eta, 12.)
    methods = dict(fine=lambda: run(*args, output_interval=2.5)[0])
    if not dynamic:
        methods["grouped"] = lambda: run_grouped(*args)
        methods["sparse"] = lambda: experiment(*args)[0]
    methods["adaptive"] = lambda: experiment(*args, dynamic=True)[0]
    if name in ("oblique", "dogleg"):
        methods["sparse4"] = lambda: experiment(*args, block=2)[0]
        methods["adaptive4"] = lambda: experiment(*args, block=2, dynamic=True)[0]
    results = {k: f() for k, f in methods.items()}  # warm-up
    timings = {k: [] for k in methods}
    for i in range(repeats):
        keys = list(methods)
        for k in keys[i % len(keys):]+keys[:i % len(keys)]:
            start = perf_counter()
            methods[k]()
            timings[k].append(perf_counter()-start)
    truth = series(results["fine"], "coarse_")
    if np.linalg.norm(truth[-1]) < 1e-8:
        raise ValueError("No reference signal")
    for k, r in results.items():
        values = series(r, "coarse_" if k == "fine" else "")
        diff = values-truth
        dt = np.diff([row["time_s"] for row in r["records"]])[:, None]
        row = dict(case=name, method=k, seconds=timings[k], median_s=median(timings[k]),
                   speedup=median(timings["fine"])/median(timings[k]),
                   endpoint=float(np.linalg.norm(diff[-1])/np.linalg.norm(truth[-1])),
                   discharge=float(np.linalg.norm(np.diff(diff, axis=0)/dt) /
                                   np.linalg.norm(np.diff(truth, axis=0)/dt)),
                   reference_m3=truth[-1].tolist(), prediction_m3=values[-1].tolist())
        if k == "sparse":
            row["max_grouped_delta_m3"] = float(abs(values-series(results["grouped"])).max())
        row.update({key: r[key] for key in ("steps", "interface_faces", "wetted", "dried",
                    "merges", "splits", "max_cell_residual_m3", "mass_residual_m3") if key in r})
        print(json.dumps(row), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repeats", type=int, default=5, choices=range(1, 11))
    options = parser.parse_args()
    print(json.dumps(dict(python=platform.python_version(), numpy=np.__version__,
                          scipy=scipy.__version__, machine=platform.machine())))
    for case in cases():
        compare(*case, options.repeats)
