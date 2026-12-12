"""Describe ODN–LAT differences, never estimate a datum transformation from them."""
import argparse,json
from pathlib import Path
import numpy as np

def audit(subgrid,baseline):
    with np.load(subgrid,allow_pickle=False) as s,np.load(baseline,allow_pickle=False) as b:
        for k in ("epsg","x0","y0","step_m"):
            if int(s[k])!=int(b[k]): raise ValueError("Grid registration mismatch")
        a=s["mean_ODN"]; z=b["baseline_LAT_m"]; c=b["coastal_context"]
        if a.shape!=z.shape or c.shape!=z.shape: raise ValueError("Grid shape mismatch")
        valid=s["eligible"]&(c==4)&np.isfinite(a)&np.isfinite(z)
        d=a-z; v=d[valid]
        if not len(v): raise ValueError("No paired observations")
        q=np.percentile(v,[5,25,50,75,95])
        report={"status":"Descriptive cross-source differences only; not a datum transformation",
            "paired_cells":int(valid.sum()),"ODN_minus_LAT_quantiles_m":dict(zip(
                ["p05","p25","median","p75","p95"],map(float,q))),
            "median_centered_rmse_m":float(np.sqrt(np.mean((v-q[2])**2))),
            "columns_5km_bands":[]}
        for j in range(0,z.shape[1],50):
            band=d[:,j:j+50][valid[:,j:j+50]]
            if len(band):
                report["columns_5km_bands"].append({"easting_start_UTM":int(b["x0"])+j*100,
                    "paired_cells":len(band),"median_ODN_minus_LAT_m":float(np.median(band)),
                    "p05":float(np.percentile(band,5)),"p95":float(np.percentile(band,95))})
        return report
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--subgrid",type=Path,required=True);p.add_argument("--baseline",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    a=p.parse_args()
    a.out.write_text(json.dumps(audit(a.subgrid,a.baseline),indent=2)+"\n")
