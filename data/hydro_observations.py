"""Search EMODnet Physics platform metadata, not measurements or validation."""
import argparse,csv,io,json
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import quote
from urllib.error import HTTPError

BASE="https://erddap.emodnet-physics.eu/erddap/tabledap/EP_PLATFORMS_METADATA_V2.csv0?"
COLS=["PLATFORMCODE","call_name","latitude","longitude","firstdateobservation",
      "lastdateobservation","platformtypedescription","dataownername","platformpagelink"]
QUERY=",".join(COLS)+"&latitude>=50.4&latitude<=51&longitude>=-1.9&longitude<=-0.7&p33_currents=1"

def discover(out,venue="solent"):
    out.mkdir(parents=True,exist_ok=True)
    query=QUERY if venue=="solent" else ",".join(COLS)+"&latitude>=51.45&latitude<=52.1&longitude>=0.45&longitude<=1.65&p33_currents=1"
    url=BASE+quote(query,safe=",=&")
    report={"status":"metadata candidates only; review coordinates, instrument, dates, licences and actual data",
            "source":url,"candidates":[]}
    try:
        with urlopen(Request(url,headers={"User-Agent":"SailHack Hydro research (sailhack.com)"}),timeout=60) as r:
            raw=r.read(2*1024*1024+1)
        if len(raw)>2*1024*1024:
            raise ValueError("Catalogue response exceeds bound")
        for row in csv.reader(io.StringIO(raw.decode("utf-8"))):
            if len(row)!=len(COLS):
                raise ValueError("Unexpected catalogue format")
            report["candidates"].append(dict(zip(COLS,row)))
    except HTTPError as e:
        report["status"]="Catalogue unavailable or no matching rows; not proof of absent observations"
        report["http_status"]=e.code
        report["response"]=e.read(1024).decode("utf-8",errors="replace")
    report["candidate_count"]=len(report["candidates"])
    (out/"observations-catalogue.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out",type=Path,default=Path("out/hydro-observations"))
    p.add_argument("--venue",choices=("solent","brightlingsea"),default="solent")
    a=p.parse_args();discover(a.out,a.venue)
