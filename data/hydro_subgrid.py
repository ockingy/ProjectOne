"""Experimental ODN sub-grid storage curves, no datum conversion or flow prediction."""
import argparse
from contextlib import ExitStack
import hashlib
import json
from pathlib import Path
import re
import tempfile
import zipfile
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.warp import transform_bounds
from rasterio.transform import from_origin
from rasterio.windows import Window

LEVELS=np.arange(-4.,4.01,.5)
N=50
MAX_TILE=64*1024*1024
PATTERN=re.compile(r'SurfZone_DEM_2019_([A-Z]{2}\d{2}(?:ne|nw|se|sw))_2m\.tif')

def sha(data):
    return hashlib.sha256(data).hexdigest()

def prepare(archives,directory):
    tiles=[]; seen=set()
    for path in sorted(archives):
        with zipfile.ZipFile(path) as z:
            matches=[(e,PATTERN.fullmatch(Path(e.filename).name)) for e in z.infolist()]
            matches=[(e,m) for e,m in matches if m]
            if len(matches)!=1:
                raise ValueError('Expected one numerical SurfZone tile: '+path.name)
            e,m=matches[0]; tile=m[1]
            if tile in seen or e.file_size>MAX_TILE:
                raise ValueError('Duplicate or oversized tile: '+tile)
            seen.add(tile)
            meta=Path(e.filename).stem+'_Metadata.gpkg'
            if meta not in [Path(i.filename).name for i in z.infolist()]:
                raise ValueError('Missing source metadata: '+tile)
            dest=directory/(tile+'.tif')
            dest.write_bytes(z.read(e))
        with rasterio.open(dest) as src:
            if (src.crs is None or src.crs.to_epsg()!=27700 or src.count!=1 or src.nodata is None
                or src.shape!=(2500,2500) or not np.allclose(src.res,[2,2]) or src.dtypes[0]!='float32'):
                raise ValueError('Unexpected raster: '+tile)
        tiles.append((dest,{'tile':tile,'archive':path.name,'sha256':sha(path.read_bytes()),
                            'tiff_sha256':sha(dest.read_bytes()),'source_index':meta}))
    if not tiles:
        raise ValueError('No tiles')
    return tiles

def curves(values,levels=LEVELS):
    """Input (rows,50,columns,50), south-to-north; NaN is unsampled."""
    valid=np.isfinite(values)
    count=valid.sum(axis=(1,3))
    mean=np.divide(np.nansum(values,axis=(1,3),dtype=np.float64),count,
                   out=np.full(count.shape,np.nan),where=count>0)
    wet=np.stack([(valid&(values<h)).sum(axis=(1,3)) for h in levels]).astype(np.uint16)
    volume=np.stack([np.nansum(np.maximum(h-values,0),axis=(1,3),dtype=np.float64)*4
                     for h in levels]).astype(np.float32)
    return count.astype(np.uint16),mean.astype(np.float32),wet,volume

def build(archives,baseline,out,venue_only=False):
    out.mkdir(parents=True,exist_ok=True)
    with np.load(baseline,allow_pickle=False) as b:
        lat=b['baseline_LAT_m']; context=b['coastal_context']
        epsg=int(b['epsg']); x0=int(b['x0']); y0=int(b['y0']); step=int(b['step_m'])
    ny,nx=lat.shape
    if step!=100 or context.shape!=lat.shape or nx*ny>200000 or epsg not in (32630,32631):
        raise ValueError('Unexpected pilot grid')
    count=np.zeros((ny,nx),np.uint16)
    mean=np.full((ny,nx),np.nan,np.float32)
    wet=np.zeros((len(LEVELS),ny,nx),np.uint16)
    volume=np.zeros(wet.shape,np.float32)
    transform=from_origin(x0,y0+ny*step,2,2)
    crs='EPSG:'+str(epsg)
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
        tiles=prepare(archives,Path(tmp))
        sources=[]
        for path,meta in tiles:
            src=stack.enter_context(rasterio.open(path))
            bounds=transform_bounds(src.crs,crs,*src.bounds,densify_pts=21)
            sources.append((src,bounds,src.read(1,masked=True).filled(np.nan)))
        inverse=Transformer.from_crs(epsg,27700,always_xy=True)
        for r in range(0,ny,20):
            nr=min(20,ny-r)
            for c in range(0,nx,20):
                nc=min(20,nx-c)
                window=Window(c*N,(ny-r-nr)*N,nc*N,nr*N)
                l,bot,rt,top=rasterio.windows.bounds(window,transform)
                a=np.full((nr*N,nc*N),np.nan,np.float32)
                relevant=[(src,arr) for src,(sl,sb,sr,st),arr in sources if sl<rt and sr>l and sb<top and st>bot]
                if not relevant:
                    continue
                # Bilinear transform on 100 m grid corners, checked at four
                # interior points per cell against the same CRS transformation.
                gx,gy=np.meshgrid(l+np.arange(nc+1)*100,top-np.arange(nr+1)*100)
                cx,cy=inverse.transform(gx,gy)
                def interpolate(z,f):
                    f=np.asarray(f)
                    u=f[None,None,None,:]; v=f[None,:,None,None]
                    return ((1-v)*((1-u)*z[:-1,:-1][:,None,:,None]+u*z[:-1,1:][:,None,:,None])+
                            v*((1-u)*z[1:,:-1][:,None,:,None]+u*z[1:,1:][:,None,:,None]))
                f=np.array([.25,.75])
                qx=l+(np.arange(nc)[:,None]+f).ravel()*100
                qy=top-(np.arange(nr)[:,None]+f).ravel()*100
                xx,yy=np.meshgrid(qx,qy)
                ex,ey=inverse.transform(xx,yy)
                if max(np.max(np.abs(interpolate(cx,f).reshape(ex.shape)-ex)),
                       np.max(np.abs(interpolate(cy,f).reshape(ey.shape)-ey)))>.01:
                    raise ValueError('Coordinate approximation exceeds 1 cm at check points')
                f=(np.arange(N)+.5)/N
                bx=interpolate(cx,f).reshape(a.shape)
                by=interpolate(cy,f).reshape(a.shape)
                for src,arr in relevant:
                    sb=src.bounds
                    # Half-open source pixels and shared inverse transform
                    # prevent separately warped tile-edge double counting.
                    ix=np.floor((bx-sb.left)/2).astype(np.int32)
                    iy=np.floor((sb.top-by)/2).astype(np.int32)
                    inside=(ix>=0)&(ix<src.width)&(iy>=0)&(iy<src.height)
                    v=arr[iy[inside],ix[inside]]
                    if np.any(np.isfinite(a[inside])&np.isfinite(v)):
                        raise ValueError('Overlapping source tile extents')
                    a[inside]=v
                if not np.isfinite(a).any():
                    continue
                counts,means,wets,vols=curves(a[::-1].reshape(nr,N,nc,N))
                count[r:r+nr,c:c+nc]=counts
                mean[r:r+nr,c:c+nc]=means
                wet[:,r:r+nr,c:c+nc]=wets
                volume[:,r:r+nr,c:c+nc]=vols
        inventory=[meta for _,meta in tiles]
    eligible=count>=2250
    if venue_only:
        eligible &= context!=0
    if not eligible.any():
        raise ValueError('No cells with 90% coverage')
    stats=[]
    for i,h in enumerate(LEVELS):
        coarse=np.where(eligible&(mean<h),count,0)
        coarse_volume=np.where(eligible,np.maximum(h-mean,0)*count*4,0)
        partial=eligible&(wet[i]>0)&(wet[i]<count)
        stats.append({'level_m_ODN':float(h),'partially_wet_cells':int(partial.sum()),
            'sampled_wet_area_km2':float(wet[i][eligible].sum()*4/1e6),
            'mean_cell_wet_area_km2':float(coarse.sum()*4/1e6),
            'sampled_water_volume_m3':float(volume[i][eligible].sum(dtype=np.float64)),
            'mean_cell_volume_m3':float(coarse_volume.sum(dtype=np.float64))})
    if np.any(np.diff(wet.astype(np.int32),axis=0)<0) or np.any(np.diff(volume,axis=0)<-.01):
        raise ValueError('Nonmonotone curves')
    report={'status':'experimental ODN storage only; no tide prediction or LAT merge',
        'source':'EA SurfZone DEM 2019 (2 m), uploaded archives','datum':'ODN',
        'epsg':epsg,'x0':x0,'y0':y0,'shape':[ny,nx],'row_order':'south_to_north',
        'step_m':step,'sample_spacing_m':2,'samples_per_full_cell':2500,
        'minimum_eligible_samples':2250,'tiles':inventory,
        'venue_only':venue_only,
        'any_coverage_cells_in_venue':int(((count>0)&(context!=0)).sum()),
        'complete_cells_in_venue':int(((count==2500)&(context!=0)).sum()),
        'eligible_cells_outside_venue_excluded':int(((count>=2250)&(context==0)).sum()) if venue_only else 0,
        'any_coverage_cells':int((count>0).sum()),'eligible_cells':int(eligible.sum()),
        'complete_cells':int((count==2500).sum()),
        'eligible_outside_geographic_venue_cells':int((eligible&(context==0)).sum()),
        'eligible_missing_LAT_outside_mapped_land':int((eligible&(context==6)&~np.isfinite(lat)).sum()),
        'eligible_submerged_LAT_cells':int((eligible&(context==4)).sum()),'levels':stats,
        'limitations':['Nearest-neighbour 2 m UTM sampling is not exact native area integration; bilinear CRS transform checked at four interior points per cell to 1 cm.',
          'Areas and volumes cover observed samples in eligible cells with at least 90% coverage. With --venue-only, exclude cells outside geographic venue; unknown area is not scaled up.',
          'SurfZone includes filled gaps and mixed survey dates; source polygons retained in original archives, not filtered here.',
          'Hypothetical uniform ODN levels are not actual tidal elevations. No LAT conversion.',
          'No hydraulic connectivity, inundation paths, face conveyance, currents or navigational prediction.']}
    np.savez_compressed(out/'subgrid-ODN.npz',levels_ODN=LEVELS,count=count,mean_ODN=mean,
        wet_count=wet,volume_m3=volume,eligible=eligible,epsg=epsg,x0=x0,y0=y0,step_m=step)
    (out/'subgrid-report.json').write_text(json.dumps(report,indent=2)+'\n')
    return report

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--baseline',type=Path,required=True)
    p.add_argument('--archives',type=Path,nargs='+',required=True)
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--venue-only',action='store_true',help='Restrict eligible summaries to original venue mask')
    a=p.parse_args()
    print(json.dumps(build(a.archives,a.baseline,a.out,a.venue_only),indent=2))

if __name__=='__main__':
    main()
