"""Native 2 m sample transects; integrate only known segments, ODN."""
from pathlib import Path
import json
import numpy as np
import rasterio
from contextlib import ExitStack

SECTIONS={"Bramble western":(452000,94500,452000,102000),
          "Central Solent":(456000,94500,456000,102000),
          "Eastern Solent":(459000,94500,459000,101000)}
BRIGHTLINGSEA_SECTIONS={"Colne near Brightlingsea":(606403,214793,609896,215033),
                      "Lower Colne":(606505,213296,609998,213536),
                      "Inner Blackwater":(596076,204559,595734,209549)}
LEVELS=[-2.,0.,2.]

def area(z,spacing,level):
    a=level-z[:-1]; b=level-z[1:]
    good=np.isfinite(a)&np.isfinite(b)
    both=good&(a>0)&(b>0)
    cross=good&((a>0)^(b>0))
    positive=np.maximum(a,b)
    width=np.zeros(a.shape); crossarea=np.zeros(a.shape)
    width[both]=spacing
    crossarea[both]=spacing*(a[both]+b[both])/2
    frac=positive[cross]/np.abs(a[cross]-b[cross])
    width[cross]=spacing*frac
    crossarea[cross]=width[cross]*positive[cross]/2
    return {"known_length_m":float(good.sum()*spacing),"wet_width_m":float(width.sum()),
            "section_area_m2":float(crossarea.sum())}

def run(directory,out,sections=None):
    sections=SECTIONS if sections is None else sections
    out.mkdir(parents=True,exist_ok=True)
    result={}
    with ExitStack() as stack:
        tiles=[stack.enter_context(rasterio.open(p)) for p in sorted(directory.glob("SurfZone*2m.tif"))]
        if not tiles:
            raise ValueError("No source rasters")
        for src in tiles:
            if src.crs.to_epsg()!=27700 or src.nodata is None or src.count!=1 or not np.allclose(src.res,[2,2]):
                raise ValueError("Invalid SurfZone raster")
        for name,(x0,y0,x1,y1) in sections.items():
            length=np.hypot(x1-x0,y1-y0)
            n=int(np.ceil(length/2)); d=np.linspace(0,length,n+1); t=d/length
            x=x0+t*(x1-x0); y=y0+t*(y1-y0); z=np.full(x.shape,np.nan)
            for src in tiles:
                b=src.bounds
                mask=(x>=b.left)&(x<b.right)&(y>b.bottom)&(y<=b.top)
                vals=np.array([v[0] for v in src.sample(zip(x[mask],y[mask]),masked=True)],dtype=float)
                vals[(vals==src.nodata)|~np.isfinite(vals)]=np.nan
                if np.any(np.isfinite(z[mask])&np.isfinite(vals)):
                    raise ValueError("Overlapping native rasters")
                z[mask]=vals
            result[name]={"endpoints_EPSG27700":[x0,y0,x1,y1],"length_m":float(length),
                "valid_sample_count":int(np.isfinite(z).sum()),
                "levels_ODN":{str(h):area(z,length/n,h) for h in LEVELS}}
            np.savetxt(out/(name.lower().replace(" ","-")+".csv"),np.column_stack((d,x,y,z)),
                delimiter=",",header="distance_m,easting_BNG,northing_BNG,bed_ODN_m",comments="")
    (out/"sections.json").write_text(json.dumps({"datum":"ODN","status":"known segments only; no flux or hydraulic connectivity","sections":result},indent=2)+"\n")
    return result

if __name__=="__main__":
    import argparse
    p=argparse.ArgumentParser()
    p.add_argument("directory",type=Path)
    p.add_argument("out",type=Path)
    p.add_argument('--venue',choices=('solent','brightlingsea'),default='solent')
    a=p.parse_args()
    print(json.dumps(run(a.directory,a.out,BRIGHTLINGSEA_SECTIONS if a.venue=='brightlingsea' else SECTIONS),indent=2))
