"""Private survey preprocessing for experimental SCHISM sensitivity studies."""
from pathlib import Path
import sys
import zipfile
import numpy as np
from rasterio.io import MemoryFile
from hydro_solent_checkpoint import sources


def raster(out, venue):
    inv = Path("/mnt/c/Users/olive/Documents/sailhack-tile-inventory.txt")
    paths = [Path(x.strip()) for x in inv.read_text().splitlines() if x.strip().endswith(".zip")]
    tiles = paths[0].parent
    if venue == "brightlingsea":
        x, y, w, h = 585000, 200000, 30000, 25000
        paths += list(tiles.glob("surfzone*-TM1015-*.zip"))
    else:
        x, y, w, h = 425000, 85000, 50000, 25000
        paths = list(sources(tiles)[0].values())
    bed = np.full((h//10, w//10), np.nan, np.float32)
    for path in paths:
        with zipfile.ZipFile(path) as z:
            name, = [i for i in z.infolist() if i.filename.endswith(".tif")]
            if name.file_size > 64*1024**2:
                raise ValueError("tile")
            with MemoryFile(z.read(name)) as mem, mem.open() as src:
                assert src.crs.to_epsg() == 27700 and src.shape == (2500, 2500)
                assert tuple(src.transform)[:6] == (2, 0, src.bounds.left, 0, -2, src.bounds.top)
                i, j = (int(src.bounds.bottom)-y)//10, (int(src.bounds.left)-x)//10
                a = src.read(1, masked=True).filled(np.nan)[::-1].reshape(500, 5, 500, 5)
                bed[i:i+500, j:j+500] = a.mean((1, 3))
    np.savez(out/(venue+".npz"), bed=bed, x=x, y=y)
    print(venue, x, y)
    for i in range(h//10-50, -1, -50):
        print((y+10*i)//100, "".join(" " if np.isnan(v) else "X" if v>2 else "." if v>0 else "~" if v>-3 else "#" for v in bed[i+25, 25::50]))


if __name__ == "__main__":
    root = Path(sys.argv[1])
    root.mkdir(exist_ok=True)
    for name in ("brightlingsea", "solent"):
        raster(root, name)
