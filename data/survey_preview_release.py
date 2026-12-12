"""Dry-run validator and optional manual release of reviewed ODN survey packs.

Never writes the original LAT paths. No publish unless --upload AND
SURVEY_PREVIEW_UPLOAD=YES. No deletions; pointer last; existing R2 secrets.
"""
import argparse, gzip, io, json, os, re
from pathlib import Path
import numpy as np
from survey_preview import SUPPORTED, SOURCE, EA, LICENCE, NOTICE, geometry
import bathymetry as b
from bathymetry_pack import sha, json_bytes, LEVELS

VENUES={v["id"]:v for v in json.loads((b.ROOT/"data/venues.json").read_text())["venues"]}
HEX=re.compile(r"[0-9a-f]{64}")
LIMIT=16*1024*1024

def bounded(path,limit):
    if path.stat().st_size>limit:raise ValueError("Oversized file: "+path.name)
    return path.read_bytes()

def unzip(data,maximum):
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as f:
        raw=f.read(maximum+1)
    if len(raw)>maximum:raise ValueError("Oversized uncompressed layer")
    return raw

def objects(stage,venue):
    if venue not in SUPPORTED:raise ValueError("Only reviewed survey pilot venues")
    key="bathymetry/"+venue+"-odn";root=stage/key
    pb=bounded(root/"latest.json",4096);p=json.loads(pb)
    v=p.get("version","")
    if (p.get("schema")!=1 or p.get("venue")!=venue+"-odn" or p.get("status")!="experimental"
        or not HEX.fullmatch(v) or p.get("manifest")!=v+"/manifest.json"):
        raise ValueError("Invalid pointer")
    d=root/v;mb=bounded(d/"manifest.json",LIMIT);m=json.loads(mb)
    if sha(mb)!=p.get("manifest_sha256") or m.get("version")!=v or sha(json_bytes({k:x for k,x in m.items() if k!="version"}))!=v:
        raise ValueError("Manifest integrity failed")
    fixed={"schema":1,"venue":venue+"-odn","base_venue":venue,"status":"experimental","datum":"ODN","positive":"up",
           "unit":"m","source":SOURCE,"licence":LICENCE,"notice":NOTICE,"validated_for_navigation":False,"step_m":100,
           "row_order":"south_to_north","registration":"cell_center","elevation_encoding":"int16_le","scale_m":.1,
           "nodata":-32768,"sample_spacing_m":10,"minimum_samples":90}
    if any(m.get(k)!=val for k,val in fixed.items()) or not str(m.get("credit","")).startswith(EA):
        raise ValueError("Unexpected survey contract")
    if (m.get("epsg")!=geometry(VENUES[venue]["bbox"])["epsg"] or m.get("bbox_wgs84")!=VENUES[venue]["bbox"]
        or any(type(m.get(k)) is not int for k in ("nx","ny","x0","y0"))
        or min(m["nx"],m["ny"])<2 or m["nx"]*m["ny"]>200000):
        raise ValueError("Invalid grid")
    layers={}
    if set(m.get("files",{}))!={"elevation.i16.gz","contours.json.gz"}:
        raise ValueError("Invalid layer set")
    for name,e in m["files"].items():
        raw=bounded(d/name,LIMIT)
        if len(raw)!=e["bytes"] or sha(raw)!=e["sha256"]:raise ValueError("Layer integrity failed")
        layers[name]=raw
    n=m["nx"]*m["ny"]
    z=np.frombuffer(unzip(layers["elevation.i16.gz"],2*n),dtype="<i2")
    if z.size!=n or not np.any(z!=-32768):raise ValueError("Invalid elevation layer")
    c=json.loads(unzip(layers["contours.json.gz"],LIMIT))
    if c.get("schema")!=1 or c.get("level_unit")!="metres below ODN" or set(c.get("levels",{}))!={str(x) for x in LEVELS}:
        raise ValueError("Invalid contour datum/levels")
    for lines in c["levels"].values():
        for line in lines:
            if len(line)<2:raise ValueError("Invalid contour line")
            for x,y in line:
                if type(x) is not int or type(y) is not int or not (0<=x<=100*m["nx"] and 0<=y<=100*m["ny"]):
                    raise ValueError("Invalid contour coordinate")
    return [(key+"/"+v+"/manifest.json",mb,"application/json")]+[
        (key+"/"+v+"/"+k,data,"application/octet-stream") for k,data in layers.items()]+[(key+"/latest.json",pb,"application/json")]

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--stage",type=Path,default=Path("out/survey-preview"))
    p.add_argument("--venues",nargs="+",required=True,help="venue ids, or all");p.add_argument("--upload",action="store_true")
    a=p.parse_args();venues=sorted(SUPPORTED) if a.venues==["all"] else a.venues
    items=[x for v in venues for x in objects(a.stage,v)]
    print(json.dumps([{"key":k,"bytes":len(d),"sha256":sha(d)} for k,d,_ in items],indent=2))
    if not a.upload:return
    if os.environ.get("SURVEY_PREVIEW_UPLOAD")!="YES":raise SystemExit("Explicit reviewed release required")
    import boto3
    s=boto3.client("s3",endpoint_url=os.environ["R2_ENDPOINT"],aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                   aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],region_name="auto")
    bucket=os.environ.get("R2_BUCKET","sailhack-data")
    for k,d,t in items:
        cache="public, max-age=300" if k.endswith("/latest.json") else "public, max-age=31536000, immutable"
        s.put_object(Bucket=bucket,Key=k,Body=d,ContentType=t,CacheControl=cache)
        if s.get_object(Bucket=bucket,Key=k)["Body"].read()!=d:raise ValueError("Readback mismatch "+k)
        print("uploaded",k)

if __name__=="__main__":main()
