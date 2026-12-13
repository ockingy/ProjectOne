"""Export private historical 50 m SCHISM cells. No spatial velocity extrapolation."""
import argparse
import base64
import json
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
import shapely as sh
from pyproj import Geod, Transformer

from hydro_bowl_grid import groups
from hydro_schism_check import frames, require
from pilot import PILOT, START, gauge


def projection(xy):
    transform = Transformer.from_crs(27700, 4326, always_xy=True)
    lon, lat = transform.transform(*xy.T, errcheck=True)
    north = transform.transform(xy[:, 0], xy[:, 1]+1, errcheck=True)
    heading, _, _ = Geod(ellps="WGS84").inv(lon, lat, *north)
    a = np.radians(heading)
    return np.column_stack((lon,lat)), np.cos(a), np.sin(a)


def connected(mask, ij, seeds):
    raster = np.zeros(ij.max(0)+1, bool)
    raster[tuple(ij.T)] = mask
    labels, _ = ndimage.label(raster)
    values = labels[tuple(ij.T)]
    return mask & np.isin(values, values[seeds])


def export(folder, client, target, src):
    out = folder/"outputs"
    require("Run completed successfully" in (out/"mirror.out").read_text()
            and not (out/"fatal.error").stat().st_size, "incomplete run")
    g = np.load(folder/"grid.npz")
    start = g["start"][()] if "start" in g else START
    nodes, faces = g["nodes"], g["faces"]
    step, venue, hours = int(g["step"]), str(g["venue"]), int(g["hours"])
    require(step in (50,100) and hours >= 24, "requires spinup and playback")
    times = np.arange(900, hours*3600+1, 900)
    centres, idx, ci, wt, complete, fi, nf = groups(nodes[:, :2], faces, step)
    require(nf == len(faces) and np.all(np.bincount(ci,minlength=len(complete))[complete]==2), "square mesh")
    ij = np.rint((centres-centres.min(0))/step).astype(int)
    distance = cKDTree(nodes[g["open_nodes"],:2]).query(centres)[0]
    seeds = distance < .8*step
    require(seeds.any(), "no opening")
    ll, c, s = projection(centres)
    doc = json.loads((client/"venues"/(venue+".json")).read_text())
    water = np.ones(len(centres), bool)
    for polygon in doc["land"]:
        p = sh.make_valid(sh.Polygon(polygon[0], polygon[1:]))
        sh.prepare(p)
        water &= ~sh.intersects_xy(p,*ll.T)
    interior = (centres > nodes[:,:2].min(0)+200).all(1) & (centres < nodes[:,:2].max(0)-200).all(1)
    eligible = complete & water & interior & (distance>(1100 if "sponge" in g and g["sponge"] else 500))
    def mean(a):
        return np.bincount(ci,(a[idx]*wt).sum(1),minlength=len(ij))/step**2
    frames_out, checks, peaks, extent = [], [], [], []
    connected_checks = []
    used = np.zeros(len(centres), bool)
    obs_xy = np.array([604179,221250])
    if venue=="brightlingsea":
        obs = gauge(src,"E24323",hours,start)
        candidates = np.where(nodes[:,2]>1.0)[0]
        compare = candidates[np.argmin(np.linalg.norm(nodes[candidates,:2]-obs_xy,axis=1))]
        adjacent = np.unique(ci[(idx == compare).any(1)])
        print("Colne comparison node",nodes[compare], "distance", np.linalg.norm(nodes[compare,:2]-obs_xy))
    boundary = np.loadtxt(folder/"elev.th")
    for t, eta, uv, wet, fw in frames(out,len(nodes),times,4,elements=nf):
        require(np.max(abs(eta[wet]))<6 and np.max(np.linalg.norm(uv[wet],axis=1))<9.99,
                f"unstable output at {t} s")
        if t < 12*3600:
            continue
        if venue=="brightlingsea" and wet[compare]:
            checks.append([eta[compare],obs[int(t//900)]])
        h = nodes[:,2]+eta
        ok = complete.copy()
        ok[ci[~fw[fi] | ~(wet & (h>.05))[idx].all(1)]] = False
        ocean = connected(ok,ij,seeds)
        if venue=="brightlingsea" and wet[compare] and ocean[adjacent].any():
            connected_checks.append([eta[compare],obs[int(t//900)]])
        use = eligible & ocean
        require(use.any(),"no connected water")
        used |= use
        depth = mean(h)[use]
        u,v = (mean(h*component)[use]/depth for component in uv.T)
        east,north = c[use]*u+s[use]*v,c[use]*v-s[use]*u
        z = mean(eta)[use]
        values = np.column_stack([east,north,z,depth])
        require(np.isfinite(values).all() and depth.min()>0 and depth.max()<100,"invalid cell")
        peaks.append(np.linalg.norm(values[:,:2],axis=1).max())
        extent.append([z.min(),z.max(),use.sum()])
        buf = np.full((len(centres),4),-32768,dtype="<i2")
        buf[use] = np.rint(values*[1000,1000,1000,100])
        frames_out.append(buf)
    print(venue, "frames",len(frames_out),"unique cells",used.sum(),"peak m/s",max(peaks))
    print("mins and maxes for stage bounds and count",np.min(extent,0),np.max(extent,0))
    if checks:
        a,b = np.array(checks).T
        print("stage n, bias, rmse, corr",len(a),np.mean(a-b),np.sqrt(np.mean((a-b)**2)),np.corrcoef(a,b)[0,1])
    elif venue=="brightlingsea":
        print("No wet comparison samples at Colne Barrier")
    if venue=="brightlingsea":
        print("Comparison node touches an ocean-connected complete wet square in",
              len(connected_checks), "of", len(frames_out), "frames")
    for lo,la in [(1.01,51.8),(1.04,51.806),(1.055,51.81),(1.064,51.815),(.984,51.82)] if venue=="brightlingsea" else [(-1.207,50.77),(-1.235,50.784),(-1.165,50.755)]:
        nearby = used & (np.hypot((ll[:,0]-lo)*.62,ll[:,1]-la)*111195<300)
        counts = [(b[nearby,0]!=-32768).sum() for b in frames_out]
        print(lo,la,"300m range",min(counts),max(counts))
    k = np.where(used)[0]
    require(len(k)>0 and len(k)<100000,"point count")
    packed = [base64.b64encode(b[k].tobytes()).decode() for b in frames_out]
    result = dict(venue=venue,step=step,dt=int(g["dt"]),start=str(start+np.timedelta64(12,"h"))+"Z",seconds=900,
                  points=np.column_stack([ll[k].round(7),ij[k]]).tolist(),data=packed,
                  levels=boundary[48:-1,1:].tolist())
    target.write_text(json.dumps(result,allow_nan=False,separators=(",",":")))


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("name")
    p.add_argument("target",type=Path)
    p.add_argument("--client",type=Path,default=Path("HydroApp"))
    p.add_argument("--src",type=Path,default=Path("preview-check"))
    args=p.parse_args()
    export(PILOT/args.name,args.client,args.target,args.src)
