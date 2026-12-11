"""Compare predicted tide events against independently observed 15-minute levels.

Prediction and observation locations must be reviewed by the caller. This is
a point comparison, not a spatial vertical transform or current validation.
Keep licensed prediction inputs and outputs outside public GitHub.
"""
import argparse,csv,json
from datetime import datetime,timezone
from pathlib import Path
import numpy as np

def utc(s):
    t=datetime.fromisoformat(s.replace("Z","+00:00"))
    if t.utcoffset() is None:
        raise ValueError("Timezone required")
    return t.astimezone(timezone.utc).timestamp()

def compare(events,observations,chart_zero_ODN_m,window_min=60):
    """Event height is above documented chart datum; observation is ODN.
    A single-station offset is never applied to a grid.
    Compare only complete, regular observation windows with interior extrema.
    """
    if not np.isfinite(chart_zero_ODN_m) or not 15<=window_min<=120:
        raise ValueError("Invalid documented point offset or window")
    t=np.array([utc(r["time_utc"]) for r in observations])
    z=np.array([float(r["sea_level_ODN_m"]) for r in observations])
    if len(t)<3 or not np.all(np.diff(t)==900) or not np.isfinite(z).all():
        raise ValueError("Expected complete consecutive 15-minute observations")
    results=[];used=set();last=-np.inf
    for e in events:
        when=utc(e["time_utc"]);kind=e["kind"];height=float(e["height_CD_m"])
        if kind not in ("HW","LW") or not np.isfinite(height) or when<=last:
            raise ValueError("Events must be ordered, finite and explicitly HW/LW")
        last=when
        idx=np.flatnonzero(abs(t-when)<=window_min*60)
        if t[0]>when-window_min*60 or t[-1]<when+window_min*60 or len(idx)<3:
            results.append({"kind":kind,"predicted_utc":e["time_utc"],"status":"incomplete window"});continue
        val=z[idx];extreme=val.max() if kind=="HW" else val.min()
        ties=idx[np.isclose(val,extreme,atol=1e-9,rtol=0)]
        if len(ties)!=1 or ties[0] in (idx[0],idx[-1]) or ties[0] in used:
            results.append({"kind":kind,"predicted_utc":e["time_utc"],"status":"ambiguous or edge extremum"});continue
        j=ties[0];used.add(j)
        pred=height+chart_zero_ODN_m
        results.append({"kind":kind,"predicted_utc":e["time_utc"],"observed_utc":observations[j]["time_utc"],
                        "predicted_ODN_m":pred,"observed_ODN_m":float(z[j]),
                        "time_error_min_observed_minus_predicted":float((t[j]-when)/60),
                        "height_error_m_observed_minus_predicted":float(z[j]-pred),"status":"matched"})
    pairs=[r for r in results if r["status"]=="matched"]
    return {"matched_events":len(pairs),"total_events":len(events),"events":results,
            "height_mae_m":float(np.mean([abs(r["height_error_m_observed_minus_predicted"]) for r in pairs])) if pairs else None,
            "time_mae_min":float(np.mean([abs(r["time_error_min_observed_minus_predicted"]) for r in pairs])) if pairs else None,
            "note":"Observed extrema use 15-minute mean samples, not continuous peak timing. Prediction is not observation; station datum offset is point-only."}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--events",type=Path,required=True);p.add_argument("--observations",type=Path,required=True)
    p.add_argument("--metadata",type=Path,required=True);p.add_argument("--out",type=Path,required=True)
    a=p.parse_args();m=json.loads(a.metadata.read_text())
    if not all(m.get(k) for k in ("prediction_source","observation_source","station","offset_source","collocation_review")) or m.get("prediction_datum")!="CD" or m.get("observation_datum")!="ODN":
        raise ValueError("Reviewed point metadata required")
    with a.events.open() as f: events=list(csv.DictReader(f))
    with a.observations.open() as f: obs=list(csv.DictReader(f))
    report=compare(events,obs,float(m["chart_zero_ODN_m"]))
    report["metadata"]=m
    a.out.write_text(json.dumps(report,indent=2)+"\n")

if __name__=="__main__":main()
