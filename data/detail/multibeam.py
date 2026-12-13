"""Python port of data/detail/multibeam.ps1: 50 m block means of EA multibeam ASC grids -> survey.jsonl."""
import sys, zipfile, hashlib, json
from pathlib import Path
from multiprocessing import Pool
import numpy as np

def read_grid(z, info):
    a = z.read(info)
    lines = a.split(b'\n', 6)
    hdr = {}
    for key, line in zip(('ncols','nrows','xllcorner','yllcorner','cellsize','nodata_value'), lines[:6]):
        f = line.split()
        if f[0].decode().lower() != key: raise ValueError(key)
        hdr[key] = float(f[1])
    w, h = int(hdr['ncols']), int(hdr['nrows']); x, y = int(hdr['xllcorner']), int(hdr['yllcorner'])
    if x % 50 or y % 50 or hdr['cellsize'] != .5 or hdr['nodata_value'] != -9999: raise ValueError('header')
    body = lines[6] if len(lines) > 6 else b''
    tok = body.split()
    if len(tok) != w*h: raise ValueError('cells %d != %d' % (len(tok), w*h))
    v = np.array(tok, dtype=np.float64).reshape(h, w)   # row 0 = top
    nod = v == -9999
    v = v.astype(np.float32).astype(np.float64)
    rows = []
    nb = h // 100
    for k in range(nb):        # blocks counted from the bottom: i = k*100 is the block's bottom row index
        top = h - (k+1)*100
        blk = v[top:top+100]; nd = nod[top:top+100]
        for j in range(w // 100):
            s = blk[:, j*100:(j+1)*100]; m = ~nd[:, j*100:(j+1)*100]
            c = int(m.sum())
            if c < 9000: continue
            val = np.rint(10*s[m].sum()/c)
            if abs(val) < 32768: rows.append([x + j*50, y + k*50, int(val), info.filename])
    return rows

def one(path):
    rows = []; bad = []
    with zipfile.ZipFile(path) as z:
        for info in z.infolist():
            try: rows += read_grid(z, info)
            except (ValueError, IndexError) as e: bad.append(f"{Path(path).name} {info.filename} {e}")
    d = hashlib.sha256(Path(path).read_bytes()).hexdigest()
    return Path(path).name, d, rows, bad

if __name__ == '__main__':
    files = sorted(str(p) for p in Path(sys.argv[1]).glob('bathymetry*.zip'))
    with Pool(int(sys.argv[2]) if len(sys.argv) > 2 else 3) as pool, open('survey.jsonl', 'w') as out, open('excluded.log', 'w') as log:
        for n, (name, d, rows, bad) in enumerate(pool.imap_unordered(one, files), 1):
            out.write(json.dumps([name, d, rows], separators=(',', ':')) + '\n'); out.flush()
            for b in bad: log.write(b + '\n')
            if n % 25 == 0: print(n, len(files), flush=True)
    print('done', len(files))
