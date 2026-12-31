"""Static geometry scenarios from the validated-file EMODnet pack, not a tidal simulation.

Water levels are hypothetical, uniform heights above LAT. The OSM context is
used only as a conservative screening mask; it is not a solver boundary.
No missing cells are filled. No flow, navigation or clearance is predicted.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import label
from bathymetry import NODATA
from bathymetry_pack import read_layer

HEIGHTS = (0.,1.,2.,3.,4.)
FOUR = np.array([[0,1,0],[1,1,1],[0,1,0]],dtype=np.uint8)

def scenario(elev, context, height, step=100):
    if elev.shape != context.shape or elev.ndim != 2:
        raise ValueError("Geometry shapes differ")
    if not np.isfinite(height) or not np.isfinite(step) or step<=0:
        raise ValueError("Invalid scenario level or spacing")
    # 4 and 5 are known elevations outside mapped land, not verified water.
    eligible=np.isfinite(elev)&np.isin(context,[4,5])
    h=np.where(eligible,np.maximum(height-elev,0),0.)
    wet=eligible&(h>0)
    ids,n=label(wet,structure=FOUR)
    sizes=np.bincount(ids.ravel(),minlength=n+1)[1:]
    biggest=int(np.argmax(sizes)+1) if n else 0
    largest=wet&(ids==biggest)
    # Shared edge aperture based on the higher adjacent bed, a diagnostic only.
    # This is NOT a flux law, calibrated sill or true channel cross section.
    east=np.where(wet[:,:-1]&wet[:,1:],np.minimum(h[:,:-1],h[:,1:])*step,0.)
    north=np.where(wet[:-1,:]&wet[1:,:],np.minimum(h[:-1,:],h[1:,:])*step,0.)
    stats={"level_m_above_LAT":height,"candidate_wet_cells":int(wet.sum()),
           "candidate_area_km2":float(wet.sum()*step**2/1e6),
           "candidate_water_volume_m3":float(h.sum()*step**2),
           "connected_components":int(n),"largest_component_cells":int(largest.sum()),
           "largest_component_fraction":float(largest.sum()/wet.sum()) if wet.any() else None,
           "east_open_faces":int((east>0).sum()),"north_open_faces":int((north>0).sum()),
           "newly_covered_at_or_above_LAT_cells":int((wet&(elev>=0)).sum())}
    return stats,wet,largest,east,north

def build(pack,out):
    out.mkdir(parents=True,exist_ok=True)
    m=json.loads((pack/"manifest.json").read_text())
    q=json.loads((pack/"quality-report.json").read_text())
    if m["datum"]!="LAT" or m["positive"]!="up" or m["step_m"]!=100 or m["row_order"]!="south_to_north":
        raise ValueError("Unexpected baseline grid")
    shape=(m["ny"],m["nx"])
    raw=read_layer(pack,m["elevation"],"<i2",shape)
    elev=np.where(raw==NODATA,np.nan,raw.astype(float)*m["scale_m"])
    context=read_layer(pack,q["context"],"u1",shape)
    if not np.isin(context,np.arange(7)).all():
        raise ValueError("Unknown coastal context code")
    if not np.array_equal(np.isfinite(elev),np.isin(context,[2,3,4,5])):
        raise ValueError("Coastal context and elevations disagree")
    reports=[]
    arrays={"elevation_LAT":elev,"context":context,"levels_LAT":np.asarray(HEIGHTS)}
    panels=[]
    for i,h in enumerate(HEIGHTS):
        stats,wet,largest,east,north=scenario(elev,context,h,m["step_m"])
        reports.append(stats)
        arrays[f"wet_{i}"]=wet
        arrays[f"largest_{i}"]=largest
        arrays[f"east_aperture_{i}"]=east.astype(np.float32)
        arrays[f"north_aperture_{i}"]=north.astype(np.float32)
        colors=np.where(context==0,0,np.where(np.isin(context,[1,2,3]),1,
              np.where(context==6,2,np.where(wet,np.where(largest,4,5),3)))).astype(np.uint8)
        panels.append(colors)
    np.savez_compressed(out/"geometry-scenarios.npz",**arrays)
    report={"status":"experimental static geometry only; not a hydrodynamic simulation",
            "venue":m["venue"],"epsg":m["epsg"],"x0":m["x0"],"y0":m["y0"],
            "nx":m["nx"],"ny":m["ny"],"step_m":100,"datum":"LAT",
            "elevation_sha256":m["elevation"]["sha256"],"context_sha256":q["context"]["sha256"],
            "unknown_outside_mapped_land_cells":int((context==6).sum()),
            "mapped_land_depth_conflicts":int((context==3).sum()),
            "scenarios":reports,
            "limitations":["Uniform LAT levels are illustrative, not actual sea levels or forecasts.",
              "OSM shoreline is not a permanent land boundary and can exclude real intertidal areas.",
              "Unknown cells are excluded and may artificially disconnect channels.",
              "Four-neighbour topology omits sub-grid channels and diagonal connectivity.",
              "Face apertures are approximate geometric diagnostics, not measured cross sections or fluxes.",
              "No velocity, open boundary assignment, vertical transformation or calibration.",
              "Scientific development only; no redistribution of OSM-derived grids until licence review."]}
    (out/"geometry-report.json").write_text(json.dumps(report,indent=2)+"\n")
    preview(out/"geometry-preview.html",panels,report,m["credit"])
    print(json.dumps(report,indent=2))

def preview(path,panels,report,credit):
    from html import escape
    colors=["#34404a","#a5a496","#d6af60","#b3d2bd","#286b8c","#956bc0"]
    names=["Outside venue","Mapped land / shore","Missing elevation","Candidate dry cell",
           "Largest wet component","Other wet component"]
    sections=[]
    for a,r in zip(panels,report["scenarios"]):
        ny,nx=a.shape
        paths=[[] for _ in colors]
        for y,row in enumerate(a[::-1]):
            ends=np.r_[0,np.flatnonzero(row[1:]!=row[:-1])+1,nx]
            for i,j in zip(ends[:-1],ends[1:]):
                paths[int(row[i])].append(f"M{i} {y}h{j-i}v1H{i}z")
        svg="".join(f'<path fill="{c}" d="{"".join(p)}"/>' for c,p in zip(colors,paths))
        sections.append(f'<h2>Uniform LAT + {r["level_m_above_LAT"]:.0f} m</h2><p>{r["candidate_area_km2"]:.2f} km² candidate wet area · {r["connected_components"]} components</p><svg role="img" aria-label="Static candidate wet geometry" viewBox="0 0 {nx} {ny}" style="width:100%;height:auto">{svg}</svg>')
    legend="".join(f'<span style="display:inline-block;margin:4px"><i style="display:inline-block;background:{c};width:14px;height:14px"></i> {n}</span>' for c,n in zip(colors,names))
    path.write_text('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Solent geometry scenarios</title><body style="background:#102536;color:#e8f3f9;font:16px system-ui;margin:20px;max-width:1000px"><h1>Experimental static Solent geometry</h1><p>Hypothetical uniform LAT heights, not water-level forecasts, navigation or safe routes. Grid north up.</p>'+legend+"".join(sections)+"<p>"+escape(credit)+" · © OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright).</p></body></html>",encoding="utf-8")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pack",type=Path,default=Path("out/bathymetry/solent"))
    p.add_argument("--out",type=Path,default=Path("out/hydro-geometry"))
    args=p.parse_args()
    build(args.pack,args.out)

if __name__=="__main__":
    main()
