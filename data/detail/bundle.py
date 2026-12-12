"""Bundle British National Grid 50 m ODN cells in 20 km pages."""
import base64, collections, hashlib, json, zlib, re
from math import sin, cos, tan, atan2, sqrt, radians, degrees, hypot
from pathlib import Path
import numpy as np

def geographic(E,N):
    # Inverse British National Grid (Airy), then OSGB36 -> WGS84 Helmert.
    a,b,F=6377563.396,6356256.909,.9996012717
    e=1-(b/a)**2
    n=(a-b)/(a+b)
    p0=radians(49)
    p=p0
    M=0
    for _ in range(8):
        p+=(N+100000-M)/(a*F)
        u,v=p-p0,p+p0
        M=b*F*((1+n+5/4*n*n*(1+n))*u-3*n*(1+n+7/8*n*n)*sin(u)*cos(v)
               +15/8*n*n*(1+n)*sin(2*u)*cos(2*v)-35/24*n**3*sin(3*u)*cos(3*v))
    q=1-e*sin(p)**2
    nu=a*F/sqrt(q)
    rho=nu*(1-e)/q
    eta=nu/rho-1
    t=tan(p)
    d=(E-400000)/nu
    lat=p-t*nu/rho*(d*d/2-(5+3*t*t+eta-9*t*t*eta)*d**4/24+(61+90*t*t+45*t**4)*d**6/720)
    lon=radians(-2)+(d-(nu/rho+2*t*t)*d**3/6+(5+28*t*t+24*t**4)*d**5/120
                     -(61+662*t*t+1320*t**4+720*t**6)*d**7/5040)/cos(p)
    r=a/sqrt(1-e*sin(lat)**2)
    x,y,z=r*cos(lat)*cos(lon),r*cos(lat)*sin(lon),r*(1-e)*sin(lat)
    rx,ry,rz=[radians(k/3600) for k in (.1502,.247,.8421)]
    s=1-20.4894e-6
    X,Y,Z=446.448+s*x-rz*y+ry*z,-125.157+rz*x+s*y-rx*z,542.06-ry*x+rx*y+s*z
    e=.00669437999014
    for _ in range(5):
        lat=atan2(Z+e*6378137*sin(lat)/sqrt(1-e*sin(lat)**2),hypot(X,Y))
    return [round(degrees(atan2(Y,X)),7),round(degrees(lat),7)]

assert max(abs(a-b) for a,b in zip(geographic(651409.903,313177.270),[1.71605,52.65798]))<.00005
tiles={}
audit={}
for f in sorted(Path('grids').glob('*.json')):
    x,y,*meta=json.loads(f.read_text())
    a=np.frombuffer(zlib.decompress(f.with_suffix('.bin').read_bytes()),'<i2').reshape(100,100)
    assert (x,y) not in tiles
    tiles[x,y]=a.copy()
    audit[f.stem]=[x,y,*meta]
print('SurfZone',len(tiles),sum(v[3] for v in audit.values()),sum(v[4] for v in audit.values()))
best={}
for line in sorted(open('survey.jsonl')):
    name,digest,rows=json.loads(line)
    audit[name]=[digest,len(rows)]
    for x,y,v,file in rows:
        date=re.search(r'(\d{8})',file)
        key=(date[1] if date else name.split('-')[1]+'0000',file,name)
        if (x,y) not in best or key>best[x,y][0]:best[x,y]=(key,v)
assert len(audit)>len(tiles)
original={k:v.copy() for k,v in tiles.items()}
added=0
for (x,y),(key,v) in best.items():
    origin=x//5000*5000,y//5000*5000
    if origin not in tiles:tiles[origin]=np.full((100,100),-32768,'<i2')
    a=tiles[origin]
    i,j=99-y%5000//50,x%5000//50
    if a[i,j]==-32768:
        a[i,j]=v
        added+=1
print('multibeam',len(best),added,'total',len(tiles),sum(int((a!=-32768).sum()) for a in tiles.values()))
pages=collections.defaultdict(list)
for (x,y),a in sorted(tiles.items()):
    corners=[geographic(x+i,y+j) for i,j in [(0,5000),(5000,5000),(0,0),(5000,0)]]
    pages[x//20000,y//20000].append([corners,base64.b64encode(zlib.compress(a.tobytes(),9)).decode()])
out=Path('survey50')
out.mkdir(exist_ok=True)
index={}
for (i,j),items in pages.items():
    pts=np.array([p for corners,_ in items for p in corners])
    data=json.dumps(items,separators=(',',':'))
    name=f'{i}_{j}_'+hashlib.sha256(data.encode()).hexdigest()[:16]
    index[name]=[*pts.min(0),*pts.max(0)]
    (out/(name+'.json')).write_text(data)
Path('survey-index.js').write_text("window.SURVEY_INDEX = "+json.dumps(index,separators=(',',':'))+";\n")
Path('sources.json').write_text(json.dumps(audit,indent=1))

venues=json.load(open(Path(__file__).resolve().parents[1]/'venues.json', encoding='utf-8'))['venues']
report=[]
for venue in venues:
    w,s,e,n=venue['bbox']
    known=below=extra=0
    for (x,y),a in tiles.items():
        lon,lat=geographic(x,y+5000)
        if lon>e+.12 or lon<w-.12 or lat>n+.1 or lat<s-.1: continue
        u,v=geographic(x+5000,y+5000)
        l,m=geographic(x,y)
        j,i=np.mgrid[.5:100,.5:100]/100
        X=lon+(u-lon)*i+(l-lon)*j
        Y=lat+(v-lat)*i+(m-lat)*j
        mask=(X>=w)&(X<=e)&(Y>=s)&(Y<=n)&(a!=-32768)
        known+=int(mask.sum())
        below+=int((mask&(a<0)).sum())
        extra+=int((mask&(original.get((x,y),-32768)==-32768)).sum())
    if known:report.append([venue['id'],known,below,extra])
print('venues',len(report),[i for i in report if i[0] in ('dart','solent','thames','lowerthames','brightlingsea')])
Path('coverage.csv').write_text('venue,known_cells,below_ODN_cells,multibeam_fill_cells\n'+''.join(','.join(map(str,r))+'\n' for r in sorted(report)))
