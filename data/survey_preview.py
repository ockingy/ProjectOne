"""Build a separate survey-only ODN preview; never merge with EMODnet LAT.
Local input ZIPs stay outside Git. No network or upload in this program.
"""
import argparse, gzip, hashlib, json, math, re, sqlite3, tempfile, zipfile
from pathlib import Path
import numpy as np
from pyproj import Transformer
import bathymetry as b
from bathymetry_pack import contours, json_bytes, sha

PATTERN = re.compile(r"SurfZone_DEM_2019_([A-Z]{2}\d{2}(?:ne|nw|se|sw))_2m\.tif")
SOURCE = "EA SurfZone DEM 2019"
URL = "https://environment.data.gov.uk/dataset/77e6f743-d708-4909-a80f-9510b7dbaa16"
LICENCE = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
EA = "© Environment Agency copyright and/or database right 2019. All rights reserved."
REGIONS = {
    "Southeast Regional Coastal Monitoring Programme": "Data/image courtesy of the Channel Coastal Observatory. Data available under New Forest District Council.",
    "Northeast Regional Coastal Monitoring Programme": "Data/image courtesy of the Northeast Regional Coastal Monitoring Programme. Data available under Scarborough Borough Council.",
    "East Riding of Yorkshire Coastal Monitoring Programme": "Data/image courtesy of the East Riding of Yorkshire Coastal Monitoring Programme. Data available under East Riding of Yorkshire Council.",
    "Southwest Regional Coastal Monitoring Programme": "Data/image courtesy of the Southwest Regional Coastal Monitoring Programme. Data available under Teignbridge District Council.",
    "Northwest Regional Coastal Monitoring Programme": "Data/image courtesy of the Northwest Regional Coastal Monitoring Programme. Data available under Sefton Council."
}
SUPPORTED = {"solent", "brightlingsea"}
NOTICE = "Survey elevation relative to ODN (Newlyn), not chart datum or present water depth. Experimental; not for navigation."
SAMPLE = 10
N = 100 // SAMPLE


def tile_bounds(tile):
    """5 km British National Grid square from official tile identifier."""
    a, c = (ord(x)-65-(x > 'I') for x in tile[:2])
    if any(x not in "ABCDEFGHJKLMNOPQRSTUVWXYZ" for x in tile[:2]):
        raise ValueError("Invalid National Grid square")
    e = ((a-2)%5)*5+c%5
    n = 19-(a//5)*5-c//5
    x = e*100000+int(tile[2])*10000+(5000 if tile[-1]=='e' else 0)
    y = n*100000+int(tile[3])*10000+(5000 if tile[-2]=='n' else 0)
    return (x,y,x+5000,y+5000)


def inventory(root):
    tiles={}; ignored=0
    for p in sorted(root.rglob("*")):
        if not p.is_file() or p.suffix.lower()!=".zip":
            continue
        try:
            with zipfile.ZipFile(p) as z:
                hits=[(i,PATTERN.fullmatch(Path(i.filename).name)) for i in z.infolist()]
                hits=[(i,m) for i,m in hits if m]
                if not hits:
                    if "surfzone" in p.name.lower(): raise ValueError("No numerical SurfZone raster: "+p.name)
                    ignored+=1;continue
                if len(hits)!=1: raise ValueError("Expected one raster: "+p.name)
                i,m=hits[0]; tile=m[1]; meta=Path(i.filename).stem+"_Metadata.gpkg"
                matches=[j for j in z.infolist() if Path(j.filename).name==meta]
                if len(matches)!=1 or max(i.file_size,matches[0].file_size)>64*1024*1024:
                    raise ValueError("Missing/oversize survey source metadata: "+p.name)
                if tile in tiles:
                    old=tiles[tile]
                    if old[3]!=(i.CRC,i.file_size,matches[0].CRC,matches[0].file_size):
                        raise ValueError("Conflicting duplicate tile: "+tile)
                    continue
                tiles[tile]=(p,i.filename,matches[0].filename,(i.CRC,i.file_size,matches[0].CRC,matches[0].file_size))
        except zipfile.BadZipFile:
            if "surfzone" in p.name.lower(): raise
            ignored+=1
    if not tiles: raise ValueError("No numerical SurfZone ZIPs found")
    return tiles,ignored


def aggregate(samples):
    """South-to-north 10 m sample grid; retain only >=90% known samples per 100 m cell."""
    if samples.ndim!=2 or any(s%N for s in samples.shape):
        raise ValueError("Invalid sample grid")
    a=samples.reshape(samples.shape[0]//N,N,samples.shape[1]//N,N)
    valid=np.isfinite(a); count=valid.sum(axis=(1,3))
    total=np.nansum(np.where(valid,a,np.nan),axis=(1,3),dtype=np.float64)
    mean=np.divide(total,count,out=np.full(count.shape,np.nan),where=count>=90)
    return mean,count


def geometry(bbox):
    w,s,e,n=bbox
    zone=int(((w+e)/2+180)//6)+1
    epsg=32600+zone
    f=Transformer.from_crs(4326,epsg,always_xy=True)
    l,bottom,r,t=f.transform_bounds(w,s,e,n,densify_pts=21)
    x0,y0=math.floor(l/100)*100,math.floor(bottom/100)*100
    nx,ny=math.ceil((r-x0)/100),math.ceil((t-y0)/100)
    if nx*ny>200000 or min(nx,ny)<2:raise ValueError("Venue grid exceeds local preview budget")
    return dict(epsg=epsg,x0=x0,y0=y0,nx=nx,ny=ny,step_m=100,
                row_order="south_to_north",registration="cell_center")


def credits(sources):
    names={str(s).strip() for s in sources if s is not None and str(s).strip()}
    unknown=names-{"Environment Agency"}-REGIONS.keys()
    if unknown:raise ValueError("Review regional attribution before building: "+repr(sorted(unknown)))
    return " ".join([EA]+[REGIONS[n] for n in sorted(names & REGIONS.keys())])


def sample(tiles,bbox,m):
    import rasterio
    from rasterio.io import MemoryFile
    x0,y0,nx,ny,epsg=(m[k] for k in ("x0","y0","nx","ny","epsg"))
    f=Transformer.from_crs(27700,epsg,always_xy=True)
    inv=Transformer.from_crs(epsg,27700,always_xy=True)
    geo=Transformer.from_crs(epsg,4326,always_xy=True)
    xx=x0+(np.arange(nx*N)+.5)*SAMPLE; yy=y0+(np.arange(ny*N)+.5)*SAMPLE
    a=np.full((len(yy),len(xx)),np.nan,np.float32)
    sources=set(); used=[]
    for tile,(p,tif,metadata,_) in sorted(tiles.items()):
        bounds=tile_bounds(tile)
        l,bot,r,t=f.transform_bounds(*bounds,densify_pts=21)
        i0,i1=np.searchsorted(xx,[l,r]); j0,j1=np.searchsorted(yy,[bot,t])
        if i0==i1 or j0==j1:continue
        with zipfile.ZipFile(p) as z:
            raw=z.read(tif); meta=z.read(metadata)
        with MemoryFile(raw) as mf, mf.open() as ds:
            if (ds.crs is None or ds.crs.to_epsg()!=27700 or ds.shape!=(2500,2500) or ds.count!=1
                or ds.dtypes[0]!="float32" or ds.nodata is None
                or not np.allclose(ds.bounds,bounds,atol=.01,rtol=0)
                or not np.allclose(tuple(ds.transform)[:6],[2,0,bounds[0],0,-2,bounds[3]],atol=1e-8,rtol=0)):
                raise ValueError("Unexpected raster registration: "+tile)
            X,Y=np.meshgrid(xx[i0:i1],yy[j0:j1]); bx,by=inv.transform(X,Y)
            ix=np.floor((bx-bounds[0])/2).astype(int); iy=np.floor((bounds[3]-by)/2).astype(int)
            inside=(ix>=0)&(ix<2500)&(iy>=0)&(iy<2500)
            data=ds.read(1,masked=True).filled(np.nan)
            val=np.full(X.shape,np.nan,np.float32)
            val[inside]=data[iy[inside],ix[inside]]
            val[~np.isfinite(val)]=np.nan
            dest=a[j0:j1,i0:i1]; known=np.isfinite(val)
            if np.any(known&np.isfinite(dest)):raise ValueError("Overlapping survey samples")
            if not known.any():continue
            dest[known]=val[known]
        with tempfile.TemporaryDirectory() as tmp:
            gp=Path(tmp)/"metadata.gpkg";gp.write_bytes(meta)
            with sqlite3.connect(gp) as db:
                names=[r[0] for r in db.execute("select distinct SOURCE from survey_used_in_merging_process")]
        sources.update(names)
        used.append({"tile":tile,"tiff_sha256":sha(raw),"metadata_sha256":sha(meta)})
    mean,count=aggregate(a)
    X,Y=np.meshgrid(x0+(np.arange(nx)+.5)*100,y0+(np.arange(ny)+.5)*100)
    lon,lat=geo.transform(X,Y);w,s,e,n=bbox
    mean[(lon<w)|(lon>e)|(lat<s)|(lat>n)]=np.nan
    if not np.isfinite(mean).any():raise ValueError("No eligible survey coverage in venue")
    return mean,count,used,credits(sources)


def stage(venue,bbox,m,mean,credit,used,out):
    if venue not in SUPPORTED:
        raise ValueError("Invalid venue ID")
    if mean.shape!=(m["ny"],m["nx"]) or not np.isfinite(mean).any():
        raise ValueError("Empty or mismatched survey grid")
    elev=b.pack(mean)
    if not np.any(elev!=b.NODATA):raise ValueError("No encodable elevations")
    c=contours(elev,100); c["level_unit"]="metres below ODN"
    blobs={"elevation.i16.gz":gzip.compress(elev.tobytes(),mtime=0),
           "contours.json.gz":gzip.compress(json_bytes(c),mtime=0)}
    id=venue+"-odn"
    doc=dict(m,schema=1,venue=id,base_venue=venue,bbox_wgs84=bbox,status="experimental",
        datum="ODN",positive="up",unit="m",scale_m=.1,nodata=-32768,
        elevation_encoding="int16_le",source=SOURCE,metadata_url=URL,credit=credit,
        licence=LICENCE,notice=NOTICE,validated_for_navigation=False,
        sample_spacing_m=SAMPLE,minimum_samples=90,survey_tiles=used,
        files={k:{"bytes":len(v),"sha256":sha(v)} for k,v in blobs.items()})
    version=sha(json_bytes(doc));doc["version"]=version
    root=out/"bathymetry"/id; folder=root/version;folder.mkdir(parents=True,exist_ok=True)
    for k,v in blobs.items():(folder/k).write_bytes(v)
    mb=json_bytes(doc);(folder/"manifest.json").write_bytes(mb)
    ptr=dict(schema=1,venue=id,version=version,manifest=version+"/manifest.json",
             manifest_sha256=sha(mb),status="experimental",notice=NOTICE)
    (root/"latest.json").write_bytes(json_bytes(ptr))
    return dict(venue=id,version=version,eligible_cells=int((elev!=b.NODATA).sum()),
                tiles=len(used),bytes=sum(len(v) for v in blobs.values())+len(mb)+len(json_bytes(ptr)))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--tiles",type=Path,required=True)
    p.add_argument("--venues",nargs="+",default=["solent","brightlingsea"])
    p.add_argument("--out",type=Path,default=Path("out/survey-preview"))
    a=p.parse_args()
    tiles,ignored=inventory(a.tiles)
    cfg={v["id"]:v for v in json.loads((b.ROOT/"data/venues.json").read_text())["venues"]}
    results=[]
    for id in a.venues:
        if id not in SUPPORTED:raise ValueError('Only reviewed Solent/Brightlingsea pilots are supported')
        v=cfg[id]
        if v.get("inland"):raise ValueError("Inland venue")
        box=v["bbox"];m=geometry(box)
        mean,count,used,credit=sample(tiles,box,m)
        results.append(stage(id,box,m,mean,credit,used,a.out))
    print(json.dumps({"inventory_tiles":len(tiles),"ignored_other_zips":ignored,"packs":results},indent=2))

if __name__=="__main__":main()
