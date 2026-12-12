"""Rebuild a two-cell east/west survey benchmark locally; no downloads or uploads."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

import numpy as np
from hydro_connectivity import analyse, sample_cells
from hydro_subcell_momentum import run


def benchmark(grid,archives,row,col,out,*,low_west=0.,low_east=-.01,
              high_west=2.2,high_east=2.,duration=30.):
    grid=Path(grid);out=Path(out)
    with np.load(grid,allow_pickle=False) as a:
        shape=a["count"].shape if "count" in a else a["complete_mask"].shape
        epsg,x0,y0,step=(int(a[k]) for k in ("epsg","x0","y0","step_m"))
    if step!=100 or len(shape)!=2 or not (0<=row<shape[0] and 0<=col<shape[1]-1):
        raise ValueError("Patch outside aligned 100 m grid")
    with tempfile.TemporaryDirectory() as tmp:
        sub=Path(tmp)/"grid.npz"
        np.savez(sub,count=np.zeros((1,2),np.uint16),epsg=epsg,
                 x0=x0+100*col,y0=y0+100*row,step_m=100)
        cells,shape,info=sample_cells(archives,sub)
    if set(cells)!={(0,0),(0,1)}:raise ValueError("Both cells require complete survey coverage")
    z=np.concatenate((cells[0,0],cells[0,1]),axis=1)
    sill=float(np.min(np.maximum(z[:,49],z[:,50])))
    if not all(np.isfinite([low_west,low_east,high_west,high_east])) or not (
        low_east<low_west<=sill<high_east<high_west):
        raise ValueError("Choose distinct stages below and above the known sampled shared sill")
    static_low,_=analyse(cells,shape,0.)
    static_high,_=analyse(cells,shape,2.)
    report={"status":"research closed walls, hypothetical ODN stages; no navigation",
            "full_grid_row_col":[row,col],"epsg":epsg,"x0":info["x0"],"y0":info["y0"],
            "grid_sha256":hashlib.sha256(grid.read_bytes()).hexdigest(),
            "min_paired_face_sill_ODN_m":sill,"source_tile_hashes":info["tiles"],
            "static_0m":static_low,"static_2m":static_high,"runs":{}}
    out.mkdir(parents=True,exist_ok=True)
    for name,west,east in (("low_rest",0.,0.),("low_head",low_west,low_east),
                           ("high_head",high_west,high_east)):
        eta=np.full(z.shape,east);eta[:,:50]=west
        result,arrays=run(z,eta,duration,output_interval=5.)
        transfer=float(arrays["coarse_east_transfer_m3"][0,1])
        result.update(initial_eta_west_ODN_m=west,initial_eta_east_ODN_m=east,
                      internal_east_transfer_m3=transfer,
                      initial_cell_volume_m3=arrays["initial_cell_volume_m3"].tolist(),
                      final_cell_volume_m3=arrays["final_cell_volume_m3"].tolist())
        if name=="low_head" and abs(transfer)>1e-7:
            raise ValueError("Unexpected transfer below the sampled shared sill")
        if name=="high_head" and transfer<=0:
            raise ValueError("Expected net transfer from higher west stage in benchmark")
        report["runs"][name]=result
        np.savez_compressed(out/(name+".npz"),**arrays)
    (out/"report.json").write_text(json.dumps(report,indent=2)+"\n")
    return report


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--grid",type=Path,required=True)
    p.add_argument("--archives",type=Path,nargs="+",required=True)
    p.add_argument("--row",type=int,required=True)
    p.add_argument("--col",type=int,required=True)
    p.add_argument("--out",type=Path,required=True)
    p.add_argument("--low-west",type=float,default=0.)
    p.add_argument("--low-east",type=float,default=-.01)
    p.add_argument("--high-west",type=float,default=2.2)
    p.add_argument("--high-east",type=float,default=2.)
    p.add_argument("--duration",type=float,default=30.)
    a=p.parse_args()
    report=benchmark(a.grid,a.archives,a.row,a.col,a.out,low_west=a.low_west,
                     low_east=a.low_east,high_west=a.high_west,high_east=a.high_east,duration=a.duration)
    print(json.dumps(report,indent=2))


if __name__=="__main__":main()
