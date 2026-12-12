"""Survey-only ODN storage and face geometry; not connected hydraulics or flow."""
import argparse,json,tempfile
from contextlib import ExitStack
from pathlib import Path
import numpy as np
import rasterio
from pyproj import Transformer
from hydro_subgrid import prepare

def face_curves(left,right,levels):
    """50 paired 2 m strips. Unknown pair stays unknown; sill uses max bed."""
    if left.shape!=right.shape or left.ndim!=2 or left.shape[1]!=50:
        raise ValueError('Expected paired face strips')
    valid=np.isfinite(left)&np.isfinite(right)
    sill=np.where(valid,np.maximum(left,right),np.nan)
    depth=np.maximum(np.asarray(levels)[:,None,None]-sill[None,:,:],0.)
    width=(depth>0).sum(axis=2)*2.
    area=np.nansum(depth,axis=2)*2.
    # Wide-strip Manning conveyance factor before roughness; not a flux.
    conveyance=np.nansum(depth**(5/3),axis=2)*2.
    return valid.sum(axis=1),width,area,conveyance

def audit_storage(levels,count,wet,volume,eligible):
    """Check dV/deta bracketed by sampled wet areas at each pair of knots."""
    if not np.any(eligible) or not np.all(np.diff(levels)>0):
        raise ValueError('Empty or unordered storage curves')
    w=wet[:,eligible].astype(float)*4
    v=volume[:,eligible].astype(float)
    slope=np.diff(v,axis=0)/np.diff(levels)[:,None]
    tol=.15
    if (not np.isfinite(v).all() or np.any(v<0) or np.any(w<0)
        or np.any(w>count[eligible]*4) or np.any(np.diff(w,axis=0)<0)
        or np.any(slope<w[:-1]-tol) or np.any(slope>w[1:]+tol)):
        raise ValueError('Inconsistent storage curve')
    return int(eligible.sum())

def build(subgrid,archives,out,baseline=None):
    out.mkdir(parents=True,exist_ok=True)
    with np.load(subgrid,allow_pickle=False) as a:
        levels=a['levels_ODN'];count=a['count'];wet=a['wet_count'];volume=a['volume_m3'];eligible=a['eligible']
        epsg,x0,y0,step=[int(a[k]) for k in ('epsg','x0','y0','step_m')]
    if epsg not in (32630,32631) or step!=100 or count.ndim!=2:
        raise ValueError('Unsupported grid')
    if baseline is not None:
        with np.load(baseline,allow_pickle=False) as b:
            if any(int(b[k])!=v for k,v in zip(('epsg','x0','y0','step_m'),(epsg,x0,y0,step))):
                raise ValueError('Baseline grid differs')
            eligible=eligible&(b['coastal_context']!=0)
    storage_cells=audit_storage(levels,count,wet,volume,eligible)
    complete=eligible&(count==2500)
    arrays={'levels_ODN':levels,'epsg':epsg,'x0':x0,'y0':y0,'step_m':step}
    report={'datum':'ODN','status':'survey-only geometric face properties, not flow or connected inundation',
            'storage_curves_checked':storage_cells,'complete_cells':int(complete.sum()),'directions':{}}
    transform=Transformer.from_crs(epsg,27700,always_xy=True)
    with tempfile.TemporaryDirectory() as tmp,ExitStack() as stack:
        tiles=prepare(archives,Path(tmp));sources=[]
        for path,meta in tiles:
            src=stack.enter_context(rasterio.open(path))
            sources.append((src.bounds,src.read(1,masked=True).filled(np.nan)))
        def sample(x,y):
            bx,by=transform.transform(x,y)
            result=np.full(x.shape,np.nan,np.float32);owned=np.zeros(x.shape,bool)
            for b,a in sources:
                ix=np.floor((bx-b.left)/2).astype(np.int32);iy=np.floor((b.top-by)/2).astype(np.int32)
                m=(ix>=0)&(ix<a.shape[1])&(iy>=0)&(iy<a.shape[0])
                if np.any(m&owned):raise ValueError('Overlapping survey tiles')
                owned|=m;result[m]=a[iy[m],ix[m]]
            return result
        for name,paired in [('east',complete[:,:-1]&complete[:,1:]),('north',complete[:-1,:]&complete[1:,:])]:
            r,c=np.where(paired);n=len(r);known=np.zeros(n,np.uint8)
            width=np.empty((len(levels),n),np.float32);area=width.copy();k=width.copy()
            t=(np.arange(50)+.5)*2
            for start in range(0,n,512):
                sl=slice(start,min(start+512,n));xx=x0+c[sl,None]*100;yy=y0+r[sl,None]*100
                if name=='east':
                    y=yy+t;x=np.broadcast_to(xx+100,y.shape);a=sample(x-1,y);b=sample(x+1,y)
                else:
                    x=xx+t;y=np.broadcast_to(yy+100,x.shape);a=sample(x,y-1);b=sample(x,y+1)
                known[sl],width[:,sl],area[:,sl],k[:,sl]=face_curves(a,b,levels)
            keep=known==50
            for key,val in [('row',r[keep]),('col',c[keep]),('width_m',width[:,keep]),('area_m2',area[:,keep]),('strip_factor',k[:,keep])]:
                arrays[name+'_'+key]=val
            report['directions'][name]={'candidate_faces':n,'complete_faces':int(keep.sum()),
                'excluded_incomplete_faces':int((~keep).sum()),'levels':[{'m_ODN':float(h),
                'positive_area_faces':int((area[i,keep]>0).sum()),'partially_open_faces':int(((width[i,keep]>0)&(width[i,keep]<100)).sum())} for i,h in enumerate(levels)]}
        report['tiles']=[m for _,m in tiles]
    report['limitations']=['Face samples 1 m either side of each projected edge; max paired elevation is an approximate sill.',
        'Complete face coverage required; no bridge over unknown cells. Only pairs of fully sampled eligible cells.',
        'No within-cell hydraulic connectivity, momentum closure, calibrated friction, or datum reconciliation.',
        'Sampled strip factor integral depth^(5/3) ds; not discharge or a calibrated conveyance.',
        'Native survey provenance includes interpolated areas; not all samples are direct measurements.']
    np.savez_compressed(out/'face-geometry-ODN.npz',**arrays)
    (out/'face-report.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='tiles'},indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--subgrid',type=Path,required=True)
    p.add_argument('--archives',type=Path,nargs='+',required=True);p.add_argument('--out',type=Path,required=True)
    p.add_argument('--baseline',type=Path);a=p.parse_args();build(a.subgrid,a.archives,a.out,a.baseline)
