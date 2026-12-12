from pathlib import Path
import io,sys,zipfile,sqlite3,zlib,json,collections,hashlib
import numpy as np
from PIL import Image
from contextlib import closing
REGIONS = {
    "Southeast Regional Coastal Monitoring Programme": "Data/image courtesy of the Channel Coastal Observatory. Data available under New Forest District Council.",
    "Northeast Regional Coastal Monitoring Programme": "Data/image courtesy of the Northeast Regional Coastal Monitoring Programme. Data available under Scarborough Borough Council.",
    "East Riding of Yorkshire Coastal Monitoring Programme": "Data/image courtesy of the East Riding of Yorkshire Coastal Monitoring Programme. Data available under East Riding of Yorkshire Council.",
    "Southwest Regional Coastal Monitoring Programme": "Data/image courtesy of the Southwest Regional Coastal Monitoring Programme. Data available under Teignbridge District Council.",
    "Northwest Regional Coastal Monitoring Programme": "Data/image courtesy of the Northwest Regional Coastal Monitoring Programme. Data available under Sefton Council.",
}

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



out=Path('grids')
out.mkdir(exist_ok=True)
stats=collections.Counter()
for p in sorted(Path(sys.argv[1]).glob('surf*.zip')):
    with zipfile.ZipFile(p) as z:
        name,=[i for i in z.namelist() if i.endswith('.tif')]
        tile=name.split('_')[3]
        raw=z.read(name)
        meta=z.read(name[:-4]+'_Metadata.gpkg')
    with closing(sqlite3.connect(':memory:')) as db:
        db.deserialize(meta)
        try: names=sorted({r[0].strip() for r in db.execute('select distinct SOURCE from survey_used_in_merging_process') if r[0] and r[0].strip()})
        except sqlite3.OperationalError:
            stats['missing metadata']+=1
            continue
    if not names or set(names)-REGIONS.keys()-{'Environment Agency'}:
        stats[str(names)]+=1
        continue
    im=Image.open(io.BytesIO(raw))
    t=im.tag_v2
    assert im.mode=='F' and t[33550][:2]==(2,2) and (3072,0,1,27700) in list(zip(*[iter(t[34735])]*4))
    x,y,x1,y1=tile_bounds(tile)
    left,top=t[33922][3:5]
    assert (left-x)%2==(y1-top)%2==0 and x<=left and top<=y1 and left+2*im.width<=x1 and top-2*im.height>=y
    a=np.full((2500,2500),np.nan,np.float32)
    i,j=int((y1-top)/2),int((left-x)/2)
    data=np.array(im)
    data[data==np.float32(t[42113])]=np.nan
    a[i:i+im.height,j:j+im.width]=data
    blocks=a.reshape(100,25,100,25)
    n=np.isfinite(blocks).sum((1,3))
    v=np.rint(np.nansum(blocks,(1,3),dtype='d')*10/np.maximum(n,1))
    good=(n>=563)&(v>-32768)&(v<=32767)
    if not good.any():
        stats['empty']+=1
        continue
    grid=np.where(good,v,-32768).astype('<i2')
    (out/(tile+'.bin')).write_bytes(zlib.compress(grid.tobytes(),9))
    (out/(tile+'.json')).write_text(json.dumps([x,y,names,int(good.sum()),int(((grid<0)&good).sum()),hashlib.sha256(raw).hexdigest(),hashlib.sha256(meta).hexdigest()]))
    stats['ok']+=1
    if stats['ok']%100==0: print(stats,flush=True)
print(stats)
