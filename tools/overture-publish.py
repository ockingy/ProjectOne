"""Validate a locally built PMTiles archive; explicitly publish to SailHack R2.
No network calls in plan mode. Never overwrite a different content hash.
"""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess

def inspect(path):
    size = path.stat().st_size
    with path.open("rb") as f:
        h = f.read(127)
        if len(h) != 127 or h[:8] != b"PMTiles\x03":
            raise ValueError("PMTiles v3 required")
        root, rlen, meta, mlen, leaf, llen, data, dlen = struct.unpack_from("<8Q", h, 8)
        if root < 127 or root + rlen > 16384 or not rlen:
            raise ValueError("invalid root directory")
        if any(off + length > size for off, length in [(root,rlen),(meta,mlen),(leaf,llen),(data,dlen)]):
            raise ValueError("archive section outside file")
        if h[99] != 1 or h[97] not in (1,2) or h[98] not in (1,2) or h[100] > h[101] or h[101] > 22:
            raise ValueError("unsupported MVT compression or zoom")
        if not 0 < mlen <= 4*1024*1024:
            raise ValueError("metadata size")
        f.seek(meta)
        raw=f.read(mlen)
        if h[97] == 2:
            raw=gzip.decompress(raw)
        doc=json.loads(raw)
        if not {"land","water"} <= {l["id"] for l in doc.get("vector_layers",[])}:
            raise ValueError("land and water layers required")
    with path.open("rb") as f:
        sha=hashlib.file_digest(f,"sha256").hexdigest()
    return {"bytes":size,"sha256":sha,"minzoom":h[100],"maxzoom":h[101],"key":f"overture/{sha}/base.pmtiles"}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive",type=Path)
    p.add_argument("--publish",action="store_true",help="actually upload to R2")
    p.add_argument("--min-native-zoom",type=int,default=15)
    a=p.parse_args()
    info=inspect(a.archive)
    print(json.dumps(info,indent=2))
    print("https://api.sailhack.com/data/"+info["key"])
    if info["maxzoom"]<a.min_native_zoom:
        raise SystemExit("Native zoom below target; inspect before publishing.")
    if not a.publish:
        print("Plan only; no upload performed.")
        return
    env=dict(os.environ)
    env["AWS_ACCESS_KEY_ID"]=env["R2_ACCESS_KEY_ID"]
    env["AWS_SECRET_ACCESS_KEY"]=env["R2_SECRET_ACCESS_KEY"]
    env["AWS_DEFAULT_REGION"]="auto"
    endpoint=env["R2_ENDPOINT"]
    key=info["key"]
    base=["aws","--endpoint-url",endpoint]
    head=subprocess.run(base+["s3api","head-object","--bucket","sailhack-data","--key",key],env=env,capture_output=True,text=True)
    if head.returncode==0:
        existing=json.loads(head.stdout)
        if existing["ContentLength"]!=info["bytes"] or existing.get("Metadata",{}).get("sha256")!=info["sha256"]:
            raise SystemExit("Existing object differs; refusing overwrite.")
        print("Matching archive already present; no upload.")
        return
    if not any(s in head.stderr for s in ["(404)","Not Found","NoSuchKey"]):
        raise SystemExit("Cannot establish object absence: "+head.stderr)
    subprocess.run(base+["s3","cp",str(a.archive),"s3://sailhack-data/"+key,"--content-type","application/vnd.pmtiles","--metadata","sha256="+info["sha256"],"--only-show-errors"],env=env,check=True)
    verify=json.loads(subprocess.check_output(base+["s3api","head-object","--bucket","sailhack-data","--key",key],env=env,text=True))
    if verify["ContentLength"]!=info["bytes"] or verify.get("Metadata",{}).get("sha256")!=info["sha256"]:
        raise SystemExit("Post-upload object verification failed")
    print("Upload verified by length and recorded SHA; perform range/browser smoke checks before activation.")

if __name__=="__main__":
    main()
