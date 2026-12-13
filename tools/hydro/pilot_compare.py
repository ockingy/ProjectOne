"""Pair SCHISM replays without filling dry cells or borrowing nearby velocities."""
import argparse
import base64
import json
import hashlib
from pathlib import Path
import numpy as np


def compare(a, b):
    if any(a[k] != b[k] for k in ("venue", "step", "seconds", "start", "levels")) or (
            len(a["data"]) != len(b["data"]) or len(a["levels"]) != len(a["data"])):
        raise ValueError("Run metadata, forcing or times differ")

    def unpack(run):
        ids = list(map(tuple, run["points"]))
        if not ids or len(set(ids)) != len(ids):
            raise ValueError("Invalid cell IDs")
        frames = np.stack([np.frombuffer(base64.b64decode(s, validate=True), "<i2").reshape(len(ids), 4)
                           for s in run["data"]])
        wet = frames[:, :, 0] != -32768
        if not np.array_equal((frames != -32768).all(2), wet) or (frames[~wet] != -32768).any():
            raise ValueError("Partial dry cell")
        return ids, frames.astype(float), wet

    ids, x, wx = unpack(a)
    other, y, wy = unpack(b)
    lookup = dict(zip(other, range(len(other))))
    ix = np.array([i for i, p in enumerate(ids) if p in lookup], dtype=int)
    iy = np.array([lookup[ids[i]] for i in ix], dtype=int)
    valid = wx[:, ix] & wy[:, iy]
    n = int(valid.sum())
    if not n:
        raise ValueError("No shared wet cells")
    u, v = x[:, ix][valid], y[:, iy][valid]
    error = np.linalg.norm(u[:, :2]-v[:, :2], axis=1)*3.6/1852
    depth_error = (u[:, 2]-v[:, 2])/1000
    stats = dict(common=n, base_only=int(wx.sum())-n, refined_only=int(wy.sum())-n,
                 median_kn=float(np.median(error)), p90_kn=float(np.percentile(error, 90)),
                 peak_kn=float(error.max()), above_04=int((error > .4).sum()),
                 stage_rms_m=float(np.sqrt(np.mean(depth_error**2))))
    # One byte per base cell. 255 = no comparison, 254 saturates at 2.54 knots.
    delta = np.full(wx.shape, 255, dtype=np.uint8)
    t, j = np.where(valid)
    delta[t, ix[j]] = np.minimum(254, np.ceil(100*error))
    return stats, [base64.b64encode(row).decode() for row in delta]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("base", type=Path)
    parser.add_argument("refined", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    base, refined = [json.loads(p.read_text()) for p in (args.base, args.refined)]
    if not (0 < refined["dt"]*2 == base["dt"]):
        raise ValueError("Expected half the original time step")
    stats, delta = compare(base, refined)
    print(base["venue"], base["start"], stats)
    args.output.write_text(json.dumps(dict(sha256=hashlib.sha256(args.base.read_bytes()).hexdigest(),
                                           base=base["dt"], refined=refined["dt"], stats=stats,
                                           start=base["start"], venue=base["venue"], delta=delta)))
