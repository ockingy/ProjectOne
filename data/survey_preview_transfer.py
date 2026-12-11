"""Encode a derived pilot pack for GitHub workflow_dispatch; never send raw tiles.
One venue per dispatch, 60 kB base64 limit. Decode only exact expected keys.
"""
import argparse, base64, io, json, os, re, zipfile
from pathlib import Path
from survey_preview import SUPPORTED
from survey_preview_release import objects, LIMIT

MAX_PAYLOAD=60000

def export(stage,venue):
    files=objects(stage,venue)
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,"w",compression=zipfile.ZIP_DEFLATED) as z:
        for key,data,_ in files:z.writestr(key,data)
    payload=base64.b64encode(buf.getvalue()).decode("ascii")
    if len(payload)>MAX_PAYLOAD:raise ValueError("Pack exceeds manual input budget; use reviewed local release instead")
    return payload

def unpack(payload,stage,venue):
    if venue not in SUPPORTED or len(payload)>MAX_PAYLOAD:raise ValueError("Invalid venue or payload size")
    raw=base64.b64decode(payload,validate=True)
    prefix="bathymetry/"+venue+"-odn/"
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        members=z.infolist()
        if len(members)!=4 or len({i.filename for i in members})!=4 or any(i.file_size>LIMIT for i in members):
            raise ValueError("Unexpected pack archive")
        name=prefix+"latest.json"
        if name not in {i.filename for i in members}:raise ValueError("Archive does not match selected venue")
        p=json.loads(z.read(name))
        v=p.get("version","")
        if not re.fullmatch(r"[0-9a-f]{64}",v):raise ValueError("Invalid pack version")
        expected={name}|{prefix+v+"/"+f for f in ("manifest.json","elevation.i16.gz","contours.json.gz")}
        if {i.filename for i in members}!=expected:raise ValueError("Unexpected archive paths")
        for key in sorted(expected):
            dest=stage/key
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(z.read(key))
    return objects(stage,venue)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode",choices=("export","import"));p.add_argument("--venue",required=True,choices=sorted(SUPPORTED))
    p.add_argument("--stage",type=Path,default=Path("out/survey-preview"));p.add_argument("--payload",type=Path)
    a=p.parse_args()
    if a.mode=="export":
        if a.payload is None:p.error("--payload output required")
        text=export(a.stage,a.venue);a.payload.parent.mkdir(parents=True,exist_ok=True)
        a.payload.write_text(text,encoding="ascii");print("Derived pack payload bytes:",len(text))
    else:
        text=a.payload.read_text(encoding="ascii").strip() if a.payload else os.environ["SURVEY_PACK"]
        print("Validated files:",len(unpack(text,a.stage,a.venue)))

if __name__=="__main__":main()
