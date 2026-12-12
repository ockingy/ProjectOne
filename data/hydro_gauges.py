"""Archived EA observations, preliminary not BODC quality-controlled data."""
import argparse,csv,hashlib,io,json
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import urlencode
from urllib.error import HTTPError,URLError
import numpy as np

ROOT="https://environment.data.gov.uk/flood-monitoring"
STATIONS=("Portsmouth","Harwich")
DATES=("2026-08-01","2026-08-02")
CREDIT="This uses Environment Agency tide gauge data from the real-time data API (Beta)"
MAX=64*1024*1024

def get(url,limit):
    with urlopen(Request(url,headers={"User-Agent":"SailHack scientific research (sailhack.com)"}),timeout=90) as r:
        data=r.read(limit+1)
    if len(data)>limit:raise ValueError("Archive response exceeds bound")
    return data

def parse_archive(raw,measures):
    reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
    if not {"dateTime","measure","value"}<=set(reader.fieldnames or []):
        raise ValueError("Unexpected daily archive headers: "+repr(reader.fieldnames))
    found={k:{} for k in measures}
    for row in reader:
        key=row["measure"].rstrip("/").rsplit("/",1)[-1]
        if key not in found:continue
        t=row["dateTime"]
        if not t.endswith("Z"):raise ValueError("Expected UTC timestamp")
        try:v=float(row["value"])
        except (ValueError,TypeError):continue
        if not np.isfinite(v):continue
        if t in found[key] and found[key][t]!=v:raise ValueError("Conflicting duplicate gauge record")
        found[key][t]=v
    return found

def acquire(out):
    out.mkdir(parents=True,exist_ok=True)
    report={"status":"preliminary independent gauge acquisition; raw EA archive, not BODC QC",
            "source":ROOT,"credit":CREDIT,
            "licence":"https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
            "stations":{},"archives":[]}
    measures={}
    try:
        for name in STATIONS:
            url=ROOT+"/id/stations?"+urlencode({"type":"TideGauge","unitName":"mAOD","search":name})
            doc=json.loads(get(url,2*1024*1024))
            candidates=[s for s in doc["items"] if s.get("label")==name]
            if len(candidates)!=1:raise ValueError("Cannot uniquely identify "+name)
            station=candidates[0]
            m=station["measures"]
            if isinstance(m,dict):m=[m]
            matches=[a for a in m if a.get("unitName")=="mAOD" and a.get("period")==900 and a.get("parameter")=="level"]
            if len(matches)!=1:raise ValueError("Missing unique 15 minute ODN level "+name)
            measure=matches[0]["@id"].rsplit("/",1)[-1]
            measures[measure]=name
            report["stations"][name]={"measure":measure,"latitude":station["lat"],"longitude":station["long"],"datum":"ODN","readings":0}
        data={k:{} for k in measures}
        for date in DATES:
            url=ROOT+"/archive/readings-"+date+".csv"
            raw=get(url,MAX)
            found=parse_archive(raw,measures)
            report["archives"].append({"url":url,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()})
            for key,rows in found.items():data[key].update(rows)
        for key,rows in data.items():
            name=measures[key]
            selected={k:v for k,v in rows.items() if "2026-08-01T00:00:00Z"<=k<="2026-08-02T00:00:00Z"}
            report["stations"][name]["readings"]=len(selected)
            with (out/(name.lower()+".csv")).open("w") as f:
                w=csv.writer(f);w.writerow(["time_utc","sea_level_ODN_m"]);w.writerows(sorted(selected.items()))
    except (HTTPError,URLError,TimeoutError) as e:
        report["status"]="Provider access blocked or unavailable; no validation claim"
        report["error"]=str(e)
    (out/"gauges-report.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--out",type=Path,default=Path("out/hydro-gauges"))
    acquire(p.parse_args().out)
