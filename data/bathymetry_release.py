"""Release a validated, staged seabed pack to the app's data bucket (sailhack-data, prefix bathymetry/).

Reuses bathymetry_publish.validate() unchanged, so only a pack that passes every check is released.
Run by .github/workflows/seabed-release.yml (manual only). Without the R2 secrets it is a dry run.
Served read-only by the Worker at api.sailhack.com/data/bathymetry/<venue>/... and shown in the app
as an unvalidated preview. Versioned files first, latest.json last; nothing is ever deleted.
"""
import argparse
import json
import os
from pathlib import Path

from bathymetry_publish import PREFIX, sha, validate

RELEASE = "bathymetry"
ONLY = ("latest.json", "manifest.json", "elevation.i16.gz", "contours.json.gz")   # the app needs no more

def release_objects(stage, venue):
    out = []
    for key, data, typ in validate(stage, venue):
        if not key.startswith(PREFIX + "/") or not key.endswith(ONLY):
            continue
        key = RELEASE + key[len(PREFIX):]
        cache = "public, max-age=300" if key.endswith("/latest.json") else "public, max-age=31536000, immutable"
        out.append((key, data, typ, cache))
    if not out or not out[-1][0].endswith("/latest.json"):
        raise ValueError("latest.json must be written last")
    return out

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stage", type=Path, default=Path("out/bathymetry-stage"))
    p.add_argument("--venue", required=True)
    args = p.parse_args()
    objects = release_objects(args.stage, args.venue)
    print(json.dumps([{"key": k, "bytes": len(d), "sha256": sha(d)} for k, d, _, _ in objects], indent=2))
    need = ("R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_ENDPOINT")
    if not all(os.environ.get(k) for k in need):
        print("R2 secrets not set: dry run, nothing uploaded")
        return
    import boto3
    s3 = boto3.client("s3", endpoint_url=os.environ["R2_ENDPOINT"], aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                      aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"], region_name="auto")
    bucket = os.environ.get("R2_BUCKET") or "sailhack-data"
    for key, data, typ, cache in objects:
        s3.put_object(Bucket=bucket, Key=key, Body=data, ContentType=typ, CacheControl=cache)
        got = s3.get_object(Bucket=bucket, Key=key)["Body"].read()
        if got != data:
            raise ValueError("R2 readback mismatch: " + key)
        print("uploaded", key)

if __name__ == "__main__":
    main()
