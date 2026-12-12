"""Synthetic coarse closure calibration and geometry-held-out evaluation.

No survey data or tidal predictions. All candidates use the same closed
two-cell inertial equations; only the effective length differs. Select
one rule on training geometries before evaluating disjoint test geometries.
"""
import argparse
import json
from pathlib import Path

import numpy as np

from hydro_coarse_momentum import coarse_run, face_geometry, N
from hydro_subcell_momentum import run as fine_run

# (id, notch width m, bank length m, water depth m); hold out whole geometries.
TRAIN = (("T1", 20, 8, 1.), ("T2", 40, 20, 1.5),
         ("T3", 10, 12, .7), ("T4", 80, 4, 2.))
HOLDOUT = (("H1", 30, 16, 1.2), ("H2", 60, 8, .9),
           ("H3", 16, 28, 1.8), ("H4", 100, 4, 1.))
# (west-east head difference, duration, Manning n)
CONDITIONS = ((.1, 5., .015), (.3, 10., .025),
              (.5, 20., .04), (-.2, 10., .025))
RULES = ("centre100", "fixed10", "fixed20", "geom5", "geom10",
         "geom25", "geom50", "geom100")
DT = .25


def patch(width, bank_length, depth):
    """Symmetric straight notch, flat reservoirs, all dimensions aligned to 2 m."""
    if (width not in range(4, 101, 2) or bank_length not in range(4, 101, 4)
            or not np.isfinite(depth) or depth <= 0):
        raise ValueError("Invalid notch dimensions")
    z = np.full((N, 2*N), -depth)
    half = bank_length//4
    # Bank crest above every prescribed stage; notch is open at both stages.
    z[:, N-half:N+half] = 2.
    rows = width//2
    start = (N-rows)//2
    z[start:start+rows, N-half:N+half] = -depth
    return z


def effective_length(bed, west, east, rule):
    """Initial-stage geometric inertance length A_face * integral(dx/A(x)).

    Use centred strips over a fixed window (total length rule suffix, m).
    This assumes approximately uniform flux across each section, no
    momentum redistribution and frozen geometry. A small window is an
    empirical transient approximation, not a physical universal constant.
    """
    if rule not in RULES:
        raise ValueError("Unknown length rule")
    if rule == "centre100":
        return 100.
    if rule.startswith("fixed"):
        return float(rule[5:])
    z = np.asarray(bed, float)
    if z.shape != (N, 2*N) or not np.isfinite(z).all():
        raise ValueError("Invalid geometry")
    a, _ = face_geometry(np.maximum(z[:,N-1], z[:,N]), west, east)
    if a <= 0:
        raise ValueError("Geometric inertance requires a common wet opening")
    # Round odd-sized windows up to complete symmetric 2 m columns.
    half = int(np.ceil(float(rule[4:])/4.))
    section = 2.*np.maximum(min(west,east)-z[:,N-half:N+half],0.).sum(axis=0)
    if np.any(section <= 0):
        raise ValueError("No continuous cross-section in selected window")
    return float(2.*a*np.sum(1./section))


def cases(geometries):
    for name,width,bank,depth in geometries:
        z = patch(width,bank,depth)
        for i,(head,duration,n) in enumerate(CONDITIONS):
            # Keep lower stage zero, test both signed directions.
            west,east = max(head,0.),max(-head,0.)
            eta = np.full(z.shape,east); eta[:,:N] = west
            ref, arr = fine_run(z,eta,duration,manning=n,
                                output_interval=min(duration,5.))
            target = float(arr["coarse_east_transfer_m3"][0,1])
            if abs(target)<1e-8 or target*head<=0:
                raise ValueError("Unexpected near-zero or reversed fine reference")
            yield dict(id=f"{name}-{i+1}",geometry=name,width_m=width,
                       bank_length_m=bank,depth_m=depth,west_m=west,east_m=east,
                       duration_s=duration,manning=n,fine_transfer_m3=target,
                       fine_steps=ref["steps"]),z


def evaluate(case,z,rule):
    length = effective_length(z,case["west_m"],case["east_m"],rule)
    result = coarse_run(z,case["west_m"],case["east_m"],case["duration_s"],
                        manning=case["manning"],length=length,dt=DT)
    value = result["transfer_m3"]
    return dict(length_m=length,transfer_m3=value,
                signed_relative_error=(value-case["fine_transfer_m3"])/abs(case["fine_transfer_m3"]),
                absolute_relative_error=abs(value-case["fine_transfer_m3"])/abs(case["fine_transfer_m3"]),
                mass_residual_m3=result["max_cell_mass_residual_m3"])


def metrics(rows, rule):
    error = np.array([r["predictions"][rule]["absolute_relative_error"] for r in rows])
    return dict(cases=len(rows),mean_absolute_relative_error=float(error.mean()),
                median_absolute_relative_error=float(np.median(error)),
                max_absolute_relative_error=float(error.max()),
                within_10_percent=int(np.sum(error<=.10)))


def run():
    train=[]
    for c,z in cases(TRAIN):
        c["predictions"]={rule:evaluate(c,z,rule) for rule in RULES}
        train.append(c)
    scores={rule:metrics(train,rule) for rule in RULES}
    selected=min(RULES,key=lambda r:scores[r]["mean_absolute_relative_error"])
    # No candidate selection or fitting on held-out geometries.
    hold=[]
    for c,z in cases(HOLDOUT):
        c["predictions"]={rule:evaluate(c,z,rule) for rule in dict.fromkeys(("centre100",selected))}
        c["selected_half_dt_transfer_m3"]=coarse_run(
            z,c["west_m"],c["east_m"],c["duration_s"],dt=DT/2,
            manning=c["manning"],length=c["predictions"][selected]["length_m"])["transfer_m3"]
        hold.append(c)
    return dict(status="synthetic geometry-held-out numerical comparison, not tidal validation",
                dt_s=DT, selection_metric="training mean absolute relative transfer error",
                selected_rule=selected, training_scores=scores,
                holdout_scores={r:metrics(hold,r) for r in dict.fromkeys(("centre100",selected))},
                training=train,holdout=hold)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out",type=Path,required=True)
    a=p.parse_args()
    report=run()
    a.out.parent.mkdir(parents=True,exist_ok=True)
    a.out.write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k not in ("training","holdout")},indent=2))
    for row in report["holdout"]:
        p=row["predictions"][report["selected_rule"]]
        print(row["id"], "fine", round(row["fine_transfer_m3"],3),
              "coarse",round(p["transfer_m3"],3),"relative abs error",round(p["absolute_relative_error"],4))


if __name__=="__main__":
    main()
