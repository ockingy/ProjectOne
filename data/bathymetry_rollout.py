"""Manual all-coastal EMODnet rollout. Inland venues deliberately excluded.
No production writes unless --publish and SEABED_ROLLOUT_PUBLISH=YES.
Each venue is isolated: failed downloads never replace its existing pointer.
"""
import argparse, hashlib, json, os, re, subprocess, sys, time
from urllib.request import Request, urlopen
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

def fetch_public(url,limit):
    req=Request(url,headers={"User-Agent":"SailHack coverage audit","Cache-Control":"no-cache","Origin":"https://sailhack.com"})
    with urlopen(req,timeout=30) as r:
        data=r.read(limit+1)
        if r.headers.get("Access-Control-Allow-Origin") not in ("*","https://sailhack.com"):
            raise ValueError("Missing app CORS permission")
        if len(data)>limit:raise ValueError("Oversized response")
        return data

def verify_public(venue,version=None):
    base="https://api.sailhack.com/data/bathymetry/"+venue+"/"
    p=json.loads(fetch_public(base+"latest.json?audit="+str(int(time.time())),4096))
    if version is None:version=p.get("version","")
    if (p.get("schema")!=1 or p.get("venue")!=venue or p.get("version")!=version
        or p.get("manifest")!=version+"/manifest.json" or not re.fullmatch(r"[a-f0-9]{64}",version)):
        raise ValueError("Public pointer differs from released version")
    raw=fetch_public(base+p["manifest"],65536)
    if hashlib.sha256(raw).hexdigest()!=p["manifest_sha256"]:raise ValueError("Public manifest hash")
    m=json.loads(raw)
    if m.get("venue")!=venue or m.get("datum")!="LAT" or m.get("version")!=version:raise ValueError("Public contract")
    for name in ("elevation.i16.gz","contours.json.gz"):
        data=fetch_public(base+version+"/"+name,16*1024*1024)
        entry=m["files"][name]
        if len(data)!=entry["bytes"] or hashlib.sha256(data).hexdigest()!=entry["sha256"]:
            raise ValueError("Public layer integrity")
    return version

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
                           check=True,timeout=330)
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
                row.update(status="published_readback",published=True,public_verified=False)
                try:
                    verify_public(venue,summary["version"])
                    row["public_verified"]=True
                    row["status"]="public_verified"
                except Exception as ex:
                    row.update(status="published_api_unverified",api_error=type(ex).__name__)
                    print(f"{venue}: R2 release succeeded; public API not yet verified",flush=True)
        except Exception as ex:
            row.update(status="failed",error=type(ex).__name__)
            print(f"{venue}: {type(ex).__name__}; no successful release claimed",flush=True)
        report.append(row)
        (output/"coverage.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))
    return report

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode",choices=("plan","build","audit"));p.add_argument("--venues",default="all")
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
    if a.mode=="audit":
        rows=[]
        for batch in matrix["include"]:
            for venue in batch["venues"].split():
                try:rows.append({"venue":venue,"status":"public_verified","version":verify_public(venue)})
                except Exception as ex:rows.append({"venue":venue,"status":"public_unverified","error":type(ex).__name__})
        a.out.mkdir(parents=True,exist_ok=True)
        (a.out/"public-coverage.json").write_text(json.dumps(rows,indent=2)+"\n")
        print(json.dumps(rows,indent=2))
        if any(r["status"]!="public_verified" for r in rows):sys.exit(1)
        return
    if a.venues=="all" or summary["selected"]>BATCH:raise ValueError("Build at most eight venues per batch")
    results=run_batch(a.venues.split(),a.out,a.publish)
    if any(x["status"] not in ("validated","public_verified") for x in results):sys.exit(1)

if __name__=="__main__":main()
