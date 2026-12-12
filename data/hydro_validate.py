"""Compare collocated, depth-averaged current measurements to model predictions.

CSV must be pre-collocated in space and time with quality-controlled, held-out
observations. Do not use boat GPS drift or the driving model as observations.
"""
import argparse
import csv
import json
from pathlib import Path
import numpy as np

KNOT=1852/3600

def metrics(obs,pred):
    obs=np.asarray(obs,float);pred=np.asarray(pred,float)
    if obs.shape!=pred.shape or obs.ndim!=2 or obs.shape[1]!=2:
        raise ValueError("Expected paired east/north vectors")
    valid=np.isfinite(obs).all(axis=1)&np.isfinite(pred).all(axis=1)
    o,p=obs[valid],pred[valid]
    if not len(o):
        raise ValueError("No valid pairs")
    delta=p-o
    os=np.linalg.norm(o,axis=1);ps=np.linalg.norm(p,axis=1)
    established=os>=.5*KNOT
    strong=established & (ps>1e-10)
    angle=np.degrees(np.arctan2(p[:,1]*o[:,0]-p[:,0]*o[:,1],np.sum(o*p,axis=1)))
    return {"pairs":len(o),"vector_rmse_kn":float(np.sqrt(np.mean(np.sum(delta**2,axis=1)))/KNOT),
        "speed_mae_kn":float(np.mean(abs(ps-os))/KNOT),
        "east_bias_kn":float(np.mean(delta[:,0])/KNOT),"north_bias_kn":float(np.mean(delta[:,1])/KNOT),
        "direction_pairs":int(strong.sum()),
        "undefined_model_direction":int((established & ~strong).sum()),
        "median_direction_error_deg":float(np.median(abs(angle[strong]))) if strong.any() else None}

def validate(csv_path,metadata):
    required=("observation_source","licence","measurement_method","observation_depth_processing",
              "model_version","collocation_method","held_out","independent_of_forcing")
    if any(not metadata.get(k) for k in required) or metadata["held_out"] is not True or metadata["independent_of_forcing"] is not True:
        raise ValueError("Reviewed independent held-out observation metadata required")
    if metadata.get("units")!="m/s" or metadata.get("vector_reference")!="true_east_north" or metadata.get("velocity_type")!="depth_averaged":
        raise ValueError("Vectors must be depth averaged true east/north m/s")
    if not csv_path.is_file() or csv_path.stat().st_size > 32*1024**2:
        raise ValueError("Observation CSV must be a regular file at most 32 MiB")
    with csv_path.open() as f:
        rows = []
        for row in csv.DictReader(f):
            if len(rows) >= 100000:
                raise ValueError("Observation CSV exceeds 100000 rows")
            rows.append(row)
    by_site={}; seen=set()
    for r in rows:
        key=(r["site_id"],r["time_utc"])
        if key in seen or not r["time_utc"].endswith("Z"):
            raise ValueError("Duplicate or non-UTC observation")
        np.datetime64(r["time_utc"][:-1],"s")
        seen.add(key)
        if r["qc"]!="accepted":
            continue
        v=[float(r[k]) for k in ("obs_east","obs_north","model_east","model_north")]
        by_site.setdefault(r["site_id"],[]).append(v)
    if not by_site:
        raise ValueError("No accepted independent records")
    result={}
    for site,rows in by_site.items():
        a=np.asarray(rows)
        result[site]=metrics(a[:,:2],a[:,2:])
    return {"status":"diagnostic only; release requires coverage, phase/reversal, sea-level and bias review",
            "metadata":metadata,"stations":result,
            "proposed_targets":{"speed_mae_kn":.2,"median_direction_error_deg":15,"min_observed_kn":.5},
            "note":"No automatic release decision; assess spring/neap, sites, holdout periods and uncertainty."}

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pairs",type=Path,required=True);p.add_argument("--metadata",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    a=p.parse_args();a.out.write_text(json.dumps(validate(a.pairs,json.loads(a.metadata.read_text())),indent=2)+"\n")
