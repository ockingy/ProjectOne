"""Bounded historical sensitivity runs. Survey cuts are NOT offshore forecast boundaries."""
import argparse
import json
from pathlib import Path
import re
import shutil
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
from hydro_schism_check import require

ROOT = Path.home()/"sailhack-hydro"
PILOT = ROOT/"pilot90"
START = np.datetime64("2026-12-11T04:00:00")
BOX = {"brightlingsea": (601000, 213000, 612500, 223000),
       "solent": (450000, 96500, 462000, 102000)}


def gauge(src, station, hours, start=START):
    items = json.loads((src/(station+".json")).read_text())["items"]
    freq = "Mean" if station == "E71839" else "i"
    key = station+"-level-tidal_level-"+freq+"-15_min-mAOD"
    readings = {}
    for row in items:
        require(row["measure"].endswith("/"+key) and row["dateTime"].endswith("Z"), "gauge units")
        offset = int((np.datetime64(row["dateTime"][:-1])-start)/np.timedelta64(1, "s"))
        if 0 <= offset <= hours*3600+900:
            require(offset not in readings and abs(float(row["value"])) < 5, "bad gauge")
            readings[offset] = float(row["value"])
    return np.array([readings[i] for i in range(0, hours*3600+901, 900)])


def largest(mask):
    labels, n = ndimage.label(mask)
    require(n > 0, "empty mask")
    return labels == 1+np.argmax(np.bincount(labels.ravel())[1:])


def mesh(venue, step, strait=False):
    g = np.load(PILOT/(venue+".npz"))
    l, b, r, t = (453000, 91500, 461000, 103500) if strait else BOX[venue]
    xs, ys = np.arange(l, r+1, step), np.arange(b, t+1, step)
    x, y = np.meshgrid(xs, ys)
    i, j = (y-int(g["y"]))//10, (x-int(g["x"]))//10
    bed = g["bed"]
    # Average complete 20 m footprints around nodes, preserving dry high ground.
    z = sum(bed[i+di, j+dj] for di in (-1, 0) for dj in (-1, 0))/4
    ok = np.isfinite(z)
    active = ndimage.binary_dilation(largest(ok & (z < 2.9)), iterations=2)
    good = active & ok
    squares = largest(good[:-1, :-1] & good[1:, :-1] & good[:-1, 1:] & good[1:, 1:])
    # Resolve corner-only contacts by removing rather than filling unsupported cells.
    for _ in range(30):
        a, d = squares[:-1, :-1], squares[1:, 1:]
        c, e = squares[1:, :-1], squares[:-1, 1:]
        pinch = (a & d & ~c & ~e) | (c & e & ~a & ~d)
        if not pinch.any():
            break
        a[pinch] = False
        e[pinch] = False
        squares = largest(squares)
    jj, ii = np.where(squares)
    idx = np.arange(x.size).reshape(x.shape)
    sw, se, nw, ne = (idx[jj+dj, ii+di] for dj, di in [(0,0),(0,1),(1,0),(1,1)])
    tri = np.vstack([np.column_stack((sw,se,ne)), np.column_stack((sw,ne,nw))])
    used, inv = np.unique(tri.ravel(), return_inverse=True)
    nodes = np.column_stack([a.ravel()[used] for a in (x,y,-z)])
    return nodes, inv.reshape(-1,3)


def borders(nodes, tri, venue):
    edges = set()
    for a,b,c in tri.tolist():
        for pair in ((a,b),(b,c),(c,a)):
            if pair[::-1] in edges:
                edges.remove(pair[::-1])
            else:
                edges.add(pair)
    nxt = dict(edges)
    require(len(nxt)==len(edges)==len(set(nxt.values())), "non-manifold")
    loops = []
    while nxt:
        first = min(nxt)
        loop = [first]
        while True:
            k = nxt.pop(loop[-1])
            if k == first:
                break
            loop.append(k)
        loops.append(np.array(loop))
    def area(loop):
        x,y = nodes[loop,:2].T
        return x@np.roll(y,-1)-y@np.roll(x,-1)
    loops.sort(key=area, reverse=True)
    require(area(loops[0])>0 and all(area(p)<0 for p in loops[1:]), "orientation")
    rim = loops[0]
    x,y,d = nodes[rim].T
    if venue == "brightlingsea":
        masks = [("E24861", (y==213000)&(x>606000)&(x<609600))]
    else:
        masks = [("E15040",x==x.min()), ("E71839",x==x.max())]
    openings = {}
    for station, mask in masks:
        valid = mask & (d>2.25)
        spans = []
        for i in np.flatnonzero(valid & ~np.roll(valid,1)):
            n = 1
            while valid[(i+n)%len(rim)]:
                n += 1
            spans.append((n,i))
        n,i = max(spans)
        require(n>=5, "short opening")
        openings[i] = (station, rim.take(np.arange(i,i+n), mode="wrap"))
    land = []
    starts = sorted(openings)
    for i,j in zip(starts, starts[1:]+[starts[0]+len(rim)]):
        land.append((0,rim.take(np.arange(i+len(openings[i][1])-1,j+1),mode="wrap")))
    land.extend((1,p) for p in loops[1:])
    return [openings[i] for i in starts], land


def build(args):
    folder = PILOT/args.name
    require(folder.parent==PILOT and not folder.exists(), "new run directory required")
    require(not args.strait or args.venue=="solent", "strait only for Solent")
    nodes, faces = mesh(args.venue, args.step, args.strait)
    ocean, land = borders(nodes, faces, args.venue)
    start = START-np.timedelta64(8 if args.small else 0,"D")
    day = 3 if args.small else 11
    series = np.array([gauge(args.src, s, args.hours,start) for s,_ in ocean]).T
    n, ne = len(nodes), len(faces)
    print(args.name, n, ne, "land loops",len(land), "depth range", nodes[:,2].min(), nodes[:,2].max())
    for station, ids in ocean:
        print(station, len(ids), nodes[ids[[0,-1]]])
    dt = args.dt
    require(900%dt==0 and args.hours<=43 and args.hours>0, "time step")
    folder.mkdir()
    (folder/"outputs").mkdir()
    template = ROOT/"Test_ParaBowl_v511"
    shutil.copyfile(template/"vgrid.in", folder/"vgrid.in")
    steps = args.hours*3600//dt
    param = (template/"param.nml").read_text()
    for key,val in dict(start_year=2026,start_month=12,start_day=day,start_hour=4,utc_start=0,
                        rnday=args.hours/24,dt=dt,nspool=900//dt,ihfskip=steps,ic_elev=0,
                        dramp=.08,h0=.05,dtb_max=dt,dtb_min=1,ishapiro=int(not args.average),indvel=int(args.average),
                        thetai=1.0 if args.damped else .55,ihorcon=1 if args.damped else 0,hvis_coef0=.08 if args.damped else .025,coricoef=.000114,rtol0=1e-9).items():
        param, count = re.subn(r"(?m)^  "+key+r" *=.*", f"  {key} = {val}", param)
        require(count==1,key)
    (folder/"param.nml").write_text(param)
    drag = np.full(n,.0025)
    if args.sponge:
        distance = cKDTree(nodes[np.concatenate([p for _,p in ocean]),:2]).query(nodes[:,:2])[0]
        drag += .06*np.maximum(0,1-distance/1000)**2
    for name, z in [("hgrid",nodes[:,2]),("drag",drag)]:
        with (folder/(name+".gr3")).open("w") as f:
            print("Experimental BNG ODN",file=f)
            print(ne,n,file=f)
            np.savetxt(f,np.column_stack((np.arange(1,n+1),nodes[:,:2],z)),fmt="%d %d %d %.6f")
            np.savetxt(f,np.column_stack((np.arange(1,ne+1),np.full(ne,3),faces+1)),fmt="%d")
            if name=="hgrid":
                for group in [ocean,land]:
                    print(len(group),file=f)
                    print(sum(len(p) for _,p in group),file=f)
                    for code,p in group:
                        print(len(p),code if group is land else "",file=f)
                        np.savetxt(f,p+1,fmt="%d")
    with (folder/"bctides.in").open("w") as f:
        print(f"12/{day:02}/2026 04:00:00 UTC\n0 40.\n0\n"+str(len(ocean)),file=f)
        for _,p in ocean:
            print(len(p),1,0,0,0,file=f)
    sec = np.arange(len(series))*900
    # Smooth start from rest over the first two hours only.
    series *= np.sin(np.minimum(sec/7200,1)*np.pi/2)[:,None]**2
    np.savetxt(folder/"elev.th",np.column_stack((sec,series)),fmt="%.6f")
    np.savez(folder/"grid.npz",nodes=nodes,faces=faces,venue=args.venue,step=args.step,
             hours=args.hours,dt=dt,start=start,sponge=args.sponge,
             open_nodes=np.concatenate([p for _,p in ocean]))


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("venue",choices=BOX)
    p.add_argument("name")
    p.add_argument("--src",type=Path,default=Path("preview-check"))
    p.add_argument("--hours",type=int,default=1)
    p.add_argument("--step",type=int,choices=[50,100],default=50)
    p.add_argument("--dt",type=int,default=30)
    p.add_argument("--small",action="store_true")
    p.add_argument("--damped",action="store_true")
    p.add_argument("--average",action="store_true")
    p.add_argument("--sponge",action="store_true")
    p.add_argument("--strait",action="store_true")
    build(p.parse_args())
