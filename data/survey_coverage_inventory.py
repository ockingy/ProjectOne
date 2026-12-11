"""Inventory potential SurfZone coverage, not surveyed wet-area coverage.
Only ZIP central directories are opened; no native files are uploaded.
Coordinates derived from the numerical raster's BNG tile name require
raster registration and source metadata validation before actual release.
"""
import argparse, json, re, zipfile
from pathlib import Path
from pyproj import Transformer
ROOT=Path(__file__).resolve().parents[1]
PATTERN=re.compile(r"SurfZone_DEM_2019_([A-Z]{2}\d{2}(?:ne|nw|se|sw))_2m\.tif")

def tile_bounds(tile):
    if not re.fullmatch(r"[A-HJ-Z]{2}\d{2}(ne|nw|se|sw)",tile):
        raise ValueError("Invalid BNG tile")
    a,c=(ord(x)-65-(x>'I') for x in tile[:2])
    e=((a-2)%5)*5+c%5; n=19-(a//5)*5-c//5
    x=e*100000+int(tile[2])*10000+(5000 if tile[-1]=='e' else 0)
    y=n*100000+int(tile[3])*10000+(5000 if tile[-2]=='n' else 0)
    if not (0<=x<700000 and 0<=y<1300000):raise ValueError("Outside BNG coverage")
    return x,y,x+5000,y+5000

def inventory(root):
    if not root.is_dir():raise ValueError("Local tiles folder not found")
    tiles={}; unsupported=0; errors=[]
    for p in sorted(root.rglob("*")):
        if not p.is_file() or p.suffix.lower()!=".zip":continue
        try:
            with zipfile.ZipFile(p) as z:
                hits=[(i,m) for i in z.infolist() if (m:=PATTERN.fullmatch(Path(i.filename).name))]
                if not hits:unsupported+=1;continue
                if len(hits)!=1:raise ValueError("Expected one numerical raster")
                i,m=hits[0];tile=m[1];tile_bounds(tile)
                meta=Path(i.filename).stem+"_Metadata.gpkg"
                g=[j for j in z.infolist() if Path(j.filename).name==meta]
                if len(g)!=1:raise ValueError("Missing or ambiguous metadata")
                sig=(i.CRC,i.file_size,g[0].CRC,g[0].file_size)
                tiles.setdefault(tile,set()).add(sig)
        except (OSError,ValueError,zipfile.BadZipFile) as ex:
            errors.append({"archive":p.name,"error":str(ex)})
    conflicts=sorted(k for k,v in tiles.items() if len(v)>1)
    return sorted(k for k,v in tiles.items() if len(v)==1), conflicts, unsupported, errors

def map_venues(tiles,venues):
    forward=Transformer.from_crs(27700,4326,always_xy=True)
    bounds={t:forward.transform_bounds(*tile_bounds(t),densify_pts=21) for t in tiles}
    out=[]
    for v in venues:
        if v.get("inland"):
            out.append({"venue":v["id"],"baseline":"inland_survey_required","candidate_tiles":[]});continue
        w,s,e,n=v["bbox"]
        hits=[t for t,(l,b,r,top) in bounds.items() if l<e and r>w and b<n and top>s]
        out.append({"venue":v["id"],"baseline":"EMODnet_candidate","candidate_tiles":hits})
    return out

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--tiles",type=Path,required=True)
    p.add_argument("--out",type=Path,default=Path("out/survey-coverage-inventory.json"))
    a=p.parse_args()
    tiles,conflicts,unsupported,errors=inventory(a.tiles)
    venues=json.loads((ROOT/"data/venues.json").read_text())["venues"]
    rows=map_venues(tiles,venues)
    report={"usable_tile_names":len(tiles),"conflicting_tiles":conflicts,"other_zip_formats":unsupported,
            "archive_errors":errors,"coastal_venues_with_candidate_tiles":sum(bool(v["candidate_tiles"]) for v in rows),
            "venues":rows,"note":"Footprint overlap only. Not actual raster coverage, provenance, accuracy or licence approval."}
    a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k!="venues"},indent=2))
    print("Report:",a.out)
if __name__=="__main__":main()
