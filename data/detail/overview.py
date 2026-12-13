"""Coarse 250 m overview of the 50 m survey pages, so DEFRA depths show when the map is zoomed out.

Reads survey50/*.json (named in app/survey-index.js) and writes survey50/overview_<hash>.json plus
app/survey-overview.js. Each 5 km tile keeps its WGS84 corners; its 100x100 grid of 50 m cells becomes 20x20
cells of 250 m, each the mean of the 5x5 block when at least 13 of the 25 cells are known (else -32768).
Deflated little-endian int16 decimetres, north row first, the same encoding as the 50 m pages.
Run from the repository root: python data/detail/overview.py
"""
import base64, hashlib, json, re, zlib
from pathlib import Path
import numpy as np

NODATA = -32768
F = 5            # 50 m -> 250 m
MIN_KNOWN = 13   # majority of the 25 cells


def coarse(grid):
    g = grid.reshape(100 // F, F, 100 // F, F).transpose(0, 2, 1, 3).reshape(100 // F, 100 // F, F * F)
    known = g != NODATA
    n = known.sum(-1)
    total = np.where(known, g.astype(np.int64), 0).sum(-1)
    out = np.full(n.shape, NODATA, '<i2')
    ok = n >= MIN_KNOWN
    out[ok] = np.round(total[ok] / n[ok]).astype('<i2')
    return out


def build(root=Path('.')):
    text = (root / 'app/survey-index.js').read_text()
    index = json.loads(re.fullmatch(r'window\.SURVEY_INDEX = (\{.*\});\s*', text, re.S)[1])
    tiles = []
    for name in sorted(index):
        raw = (root / 'survey50' / (name + '.json')).read_bytes()
        if not hashlib.sha256(raw).hexdigest().startswith(name.split('_')[2]):
            raise ValueError('survey page hash mismatch: ' + name)
        for corners, data in json.loads(raw):
            grid = np.frombuffer(zlib.decompress(base64.b64decode(data)), '<i2')
            if grid.size != 10000:
                raise ValueError('survey tile size: ' + name)
            c = coarse(grid.reshape(100, 100))
            if (c != NODATA).any():
                tiles.append([corners, base64.b64encode(zlib.compress(c.tobytes(), 9)).decode()])
    data = json.dumps(tiles, separators=(',', ':'))
    name = 'overview_' + hashlib.sha256(data.encode()).hexdigest()[:16]
    for old in (root / 'survey50').glob('overview_*.json'):
        old.unlink()
    (root / 'survey50' / (name + '.json')).write_text(data)
    (root / 'app/survey-overview.js').write_text('window.SURVEY_OVERVIEW = ' + json.dumps(name) + ';\n')
    return name, len(tiles), len(data)


if __name__ == '__main__':
    print(*build())
