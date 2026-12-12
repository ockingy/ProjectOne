"""Preliminary gauge anomaly comparison; no absolute datum transform or field-validation claim."""
import argparse,csv,json
from pathlib import Path
import numpy as np
from pyproj import Transformer

def anomaly_metrics(obs,pred):
    obs=np.asarray(obs,float);pred=np.asarray(pred,float)
    if obs.shape!=pred.shape or obs.ndim!=1 or len(obs)<12 or not np.isfinite(obs).all() or not np.isfinite(pred).all():
        raise ValueError('Insufficient finite matched data')
    o=obs-obs.mean();p=pred-pred.mean()
    return {'pairs':len(o),'centred_rmse_m':float(np.sqrt(np.mean((p-o)**2))),
            'observed_range_m':float(np.ptp(obs)),'model_range_m':float(np.ptp(pred)),
            'correlation':float(np.corrcoef(o,p)[0,1]) if np.std(o)>0 and np.std(p)>0 else None}

def compare(root,out):
    meta=json.loads((root/'gauges/gauges-report.json').read_text())
    result={'status':'preliminary observed water-level anomaly check only; not absolute height or independent current validation',
            'credit':meta['credit'],'source':meta['source'],'venues':{},'limitations':[
                'Raw Environment Agency archive; no BODC quality flags reviewed or field holdout established.',
                'Nearest active cell may be kilometres from the gauge; connectivity to harbour is not established.',
                'ODN observations and model-geoid output are demeaned separately over identical matched times; no datum offset inferred.',
                'Hourly model snapshots versus 15-minute mean observations at exact UTC timestamps; exclude initialization hour.',
                'Coarse parent bathymetry, one day only, no calibrated friction, wind or river discharge.']}
    for venue,station in [('solent','Portsmouth'),('brightlingsea','Harwich')]:
        g=meta['stations'][station];folder=root/f'parent-{venue}'
        if g['datum']!='ODN':raise ValueError('Unexpected gauge reference')
        with (root/'gauges'/f'{station.lower()}.csv').open() as f:
            rows=list(csv.DictReader(f))
        by_time={}
        for row in rows:
            key=row['time_utc'];v=float(row['sea_level_ODN_m'])
            if not key.endswith('Z') or key in by_time or not np.isfinite(v):raise ValueError('Invalid gauge record')
            by_time[key]=v
        start=np.datetime64('2026-08-01T00:00:00','s')
        records=[]
        for path in sorted(folder.glob('parent-pilot*.npz')):
            with np.load(path,allow_pickle=False) as a:
                x,y=Transformer.from_crs(4326,int(a['epsg']),always_xy=True).transform(g['longitude'],g['latitude'])
                dx=float(np.diff(a['x'])[0]);X,Y=np.meshgrid(a['x'],a['y'])
                inside=(a['x'][0]-dx/2<=x<=a['x'][-1]+dx/2 and a['y'][0]-dx/2<=y<=a['y'][-1]+dx/2)
                dist=np.where(a['active'],np.hypot(X-x,Y-y),np.inf)
                ij=np.unravel_index(np.argmin(dist),dist.shape);distance=float(dist[ij])
                if not inside or distance>5000:
                    records.append({'run':path.stem,'status':'no proxy cell within permitted search radius'});continue
                t=(start+np.rint(a['hours']*3600).astype('timedelta64[s]')).astype(str)
                times=[str(k)+'Z' for k in t];pred=a['states'][:,0,ij[0],ij[1]]+a['bed_geoid'][ij]
                take=np.array([k in by_time and k!=str(start)+'Z' for k in times])
                obs=np.array([by_time[k] for k,yes in zip(times,take) if yes]);model=pred[take]
                lo,la=Transformer.from_crs(int(a['epsg']),4326,always_xy=True).transform(float(X[ij]),float(Y[ij]))
                m=anomaly_metrics(obs,model)
                records.append({'run':path.stem,'proxy_distance_m':distance,'proxy_lon':lo,'proxy_lat':la,'grid_m':dx,
                    'proxy_edge':bool(ij[0] in (0,X.shape[0]-1) or ij[1] in (0,X.shape[1]-1)),
                    'metrics':m,'time_utc':[k for k,yes in zip(times,take) if yes],
                    'observed_anomaly_m':(obs-obs.mean()).tolist(),'model_anomaly_m':(model-model.mean()).tolist()})
        result['venues'][venue]={'station':station,'archive_readings':len(by_time),'runs':records}
    out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({v:{'station':r['station'],'runs':[{k:x[k] for k in ('run','proxy_distance_m','metrics') if k in x} for x in r['runs']]} for v,r in result['venues'].items()},indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();compare(a.root,a.out)
