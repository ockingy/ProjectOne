"""Manual all-coastal EMODnet rollout. Inland venues deliberately excluded.
No production writes unless --publish and SEABED_ROLLOUT_PUBLISH=YES.
Each venue is isolated: failed downloads never replace its existing pointer.
"""
import argparse, json, os, re, subprocess, sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
BATCH=8

def plan(venues,selection="all"):
    ids=[v["id"] for v in venues]
    if len(set(ids))!=len(ids) or any(not re.fullmatch(r"[a-z0-9_-]{1,40}",i) for i in ids):
        raise ValueError("Invalid or duplicate venue IDs")
    coastal=[v["id"] for v in venues if not v.get("inland")]
    if selection.strip()=="all":
        selected=coastal
    else:
        selected=selection.split()
        if not selected or len(set(selected))!=len(selected) or not set(selected)<=set(coastal):
            raise ValueError("Specify all or unique coastal venue IDs")
    batches=[{"batch":i//BATCH+1,"venues":" ".join(selected[i:i+BATCH])}
             for i in range(0,len(selected),BATCH)]
    return {"include":batches}, {"selected":len(selected),"coastal":len(coastal),
           "inland_excluded":[v["id"] for v in venues if v.get("inland")]}

def run_batch(venues,output,publish=False):
    if publish:
        if os.environ.get("SEABED_ROLLOUT_PUBLISH")!="YES":
            raise ValueError("Explicit publish gate required")
        if not all(os.environ.get(k) for k in ("R2_ACCESS_KEY_ID","R2_SECRET_ACCESS_KEY","R2_ENDPOINT")):
            raise ValueError("Release requires existing R2 credentials")
    from bathymetry_release import release_objects
    import bathymetry_pack as pack
    output.mkdir(parents=True,exist_ok=True)
    source=output/"source"; stage=output/"stage"
    report=[]
    for venue in venues:
        row={"venue":venue,"status":"failed","published":False}
        try:
            subprocess.run([sys.executable,str(ROOT/"data/bathymetry.py"),"--venue",venue,"--out",str(source)],
                           check=True,timeout=240)
            summary=pack.stage(source/venue,stage)
            objects=release_objects(stage,venue)
            native=json.loads((source/venue/"report.json").read_text())
            if native["below_LAT_cells"]<=0:raise ValueError("No submerged coverage")
            row.update(status="validated",cells=native["cells"],valid_cells=native["valid_cells"],
                       submerged_cells=native["below_LAT_cells"],
                       version=summary["version"],client_bytes=sum(len(d) for _,d,_,_ in objects))
            if publish:
                # Existing release script validates all objects again and checks R2 readback.
                subprocess.run([sys.executable,str(ROOT/"data/bathymetry_release.py"),"--stage",str(stage),"--venue",venue],
                               check=True,timeout=180)
                row.update(status="published_readback",published=True)
        except Exception as ex:
            row.update(status="failed",error=type(ex).__name__)
            print(f"{venue}: {type(ex).__name__}; no successful release claimed",flush=True)
        report.append(row)
        (output/"coverage.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))
    return report

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode",choices=("plan","build"));p.add_argument("--venues",default="all")
    p.add_argument("--out",type=Path,default=Path("out/coastal-rollout"));p.add_argument("--publish",action="store_true")
    a=p.parse_args()
    cfg=json.loads((ROOT/"data/venues.json").read_text())["venues"]
    matrix,summary=plan(cfg,a.venues)
    if a.mode=="plan":
        print(json.dumps({"matrix":matrix,**summary},indent=2))
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"],"a") as f:
                f.write("matrix="+json.dumps(matrix,separators=(",",":"))+"\n")
        return
    if a.venues=="all" or summary["selected"]>BATCH:raise ValueError("Build at most eight venues per batch")
    results=run_batch(a.venues.split(),a.out,a.publish)
    if any(x["status"]=="failed" for x in results):sys.exit(1)

if __name__=="__main__":main()
