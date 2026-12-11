"""Validate a staged EMODnet pack, optionally publish ONLY to a private preview prefix.

Default dry-run requires no credentials. Explicit --upload-preview is intended
for a developer-controlled bucket/credential; no live API or CI deployment.
"""
import argparse
import gzip
import hashlib
import json
import os
import re
from pathlib import Path

PREFIX = "hydro-preview/bathymetry"
FILES = {"elevation.i16.gz", "quality.u8.gz", "contours.json.gz"}
MAX_FILE = 16 * 1024 * 1024

def sha(data):
    return hashlib.sha256(data).hexdigest()

def canonical(doc):
    return (json.dumps(doc,sort_keys=True,separators=(",",":"),allow_nan=False)+"\n").encode()

def validate(root, venue):
    if not re.fullmatch(r"[a-z0-9_-]+",venue):
        raise ValueError("Invalid venue")
    base = root / "bathymetry" / venue
    pointer = (base/"latest.json").read_bytes()
    p = json.loads(pointer)
    v = p["version"]
    if not isinstance(v,str) or not re.fullmatch(r"[a-f0-9]{64}",v):
        raise ValueError("Invalid version")
    if p["schema"]!=1 or p["venue"]!=venue or p["status"]!="experimental" or p["manifest"]!=v+"/manifest.json":
        raise ValueError("Unexpected pointer contract")
    manifest = (base/v/"manifest.json").read_bytes()
    if sha(manifest)!=p["manifest_sha256"]:
        raise ValueError("Manifest hash mismatch")
    m=json.loads(manifest)
    if (m["version"]!=v or sha(canonical({k:x for k,x in m.items() if k!="version"}))!=v
            or m["venue"]!=venue or m["schema"]!=1 or m["status"]!="experimental"
            or m["validated_for_navigation"] is not False or m["datum"]!="LAT"
            or m["source"]!="EMODnet DTM 2024" or m["licence"]!="https://creativecommons.org/licenses/by/4.0/"
            or m["positive"]!="up" or m["step_m"]!=100 or m["row_order"]!="south_to_north"
            or m["registration"]!="cell_center" or m["elevation_encoding"]!="int16_le"
            or m["quality_encoding"]!="uint8" or m["scale_m"]!=.1 or m["nodata"]!=-32768):
        raise ValueError("Unsupported or modified manifest")
    nx,ny=m["nx"],m["ny"]
    if type(nx)!=int or type(ny)!=int or min(nx,ny)<2 or nx*ny>2_000_000:
        raise ValueError("Invalid grid dimensions")
    if set(m["files"])!=FILES:
        raise ValueError("Unexpected files; scientific archives and OSM layers are not publishable here")
    objects=[]
    for name in sorted(FILES):
        data=(base/v/name).read_bytes()
        f=m["files"][name]
        if len(data)>MAX_FILE or len(data)!=f["bytes"] or sha(data)!=f["sha256"]:
            raise ValueError("File hash or length mismatch: "+name)
        # Bound decompression even when a staged file is corrupt.
        from io import BytesIO
        limit=nx*ny*(2 if name=="elevation.i16.gz" else 1) if name!="contours.json.gz" else MAX_FILE
        with gzip.GzipFile(fileobj=BytesIO(data)) as gz:
            raw=gz.read(limit+1)
        if name!="contours.json.gz":
            if len(raw)!=limit:
                raise ValueError("Decoded grid length mismatch")
        else:
            if len(raw)>limit:
                raise ValueError("Contour document too large")
            c=json.loads(raw)
            if c["schema"]!=1 or set(c["levels"])!={str(x) for x in m["contour_levels_m"]}:
                raise ValueError("Contour schema mismatch")
            for lines in c["levels"].values():
                for line in lines:
                    if len(line)<2:
                        raise ValueError("Invalid contour line")
                    for x,y in line:
                        if type(x)!=int or type(y)!=int or not (0<=x<=nx*100 and 0<=y<=ny*100):
                            raise ValueError("Contour coordinate outside grid")
        objects.append((f"{PREFIX}/{venue}/{v}/{name}",data,"application/octet-stream"))
    objects.append((f"{PREFIX}/{venue}/{v}/manifest.json",manifest,"application/json"))
    objects.append((f"{PREFIX}/{venue}/latest.json",pointer,"application/json"))
    return objects

def publish_preview(s3,bucket,objects):
    """Upload and verify versioned data first, then the mutable pointer.
    Run only one publisher per venue. No deletion of any old objects.
    """
    if not bucket:
        raise ValueError("Missing bucket")
    if not objects or any(not k.startswith(PREFIX+"/") for k,_,_ in objects) or not objects[-1][0].endswith("/latest.json"):
        raise ValueError("Refusing non-preview or unordered upload")
    for key,data,typ in objects:
        # gzip files are stored as opaque compressed bytes, not HTTP Content-Encoding.
        s3.put_object(Bucket=bucket,Key=key,Body=data,ContentType=typ,
                      CacheControl="private, no-store",
                      Metadata={"sha256":sha(data)})
        body=s3.get_object(Bucket=bucket,Key=key)["Body"]
        try:
            got=body.read(len(data)+1)
        finally:
            body.close()
        if got!=data:
            raise ValueError("R2 readback mismatch: "+key)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stage",type=Path,default=Path("out/bathymetry-stage"))
    p.add_argument("--venue",default="solent")
    p.add_argument("--upload-preview",action="store_true")
    args=p.parse_args()
    objects=validate(args.stage,args.venue)
    print(json.dumps({"mode":"preview upload" if args.upload_preview else "dry-run",
        "objects":[{"key":k,"bytes":len(d),"sha256":sha(d)} for k,d,_ in objects],
        "total_bytes":sum(len(d) for _,d,_ in objects)},indent=2))
    if args.upload_preview:
        if os.getenv("HYDRO_PREVIEW_UPLOAD")!="YES":
            p.error("Preview upload requires HYDRO_PREVIEW_UPLOAD=YES")
        # Deliberately separate credentials/bucket from existing SailHack production.
        import boto3
        endpoint=os.environ["HYDRO_R2_ENDPOINT"]
        if not endpoint.startswith("https://"):
            p.error("HTTPS endpoint required")
        s3=boto3.client("s3",endpoint_url=endpoint,
                        aws_access_key_id=os.environ["HYDRO_R2_ACCESS_KEY_ID"],
                        aws_secret_access_key=os.environ["HYDRO_R2_SECRET_ACCESS_KEY"],region_name="auto")
        publish_preview(s3,os.environ["HYDRO_R2_BUCKET"],objects)
        print("Preview objects uploaded and read back; no production API enabled.")

if __name__=="__main__":
    main()
