"""Separate wet-mask disagreements from common-water error on matched SCHISM outputs."""
from pathlib import Path
import sys

import numpy as np

from hydro_schism_check import bowl, frames, require


def breakdown(uv, wet, exact, target, permanent):
    both = target & wet
    cases = (permanent & both, ~permanent & both, wet & ~target, target & ~wet)
    delta = np.where(wet[:, None], uv, 0.) - np.where(target[:, None], exact, 0.)
    sq = np.sum(delta**2, axis=1)
    return np.array([(m.sum(), sq[m].sum()) for m in cases])


def analyse(root):
    cases = [root/"Test_ParaBowl_v511", root/"qa85-halfdt"]
    for name in ("hgrid.gr3", "elev.ic", "drag.gr3", "vgrid.in", "bctides.in"):
        require((cases[0]/name).read_bytes() == (cases[1]/name).read_bytes(), name)
    n = 58141
    xy = np.loadtxt(cases[0]/"hgrid.gr3", skiprows=2, max_rows=n)[:, 1:3]
    permanent = np.sum(xy**2, axis=1) < 1500**2*(.8-.001*.8**2)
    for case, step in zip(cases, [6, 30]):
        out = case/"outputs"
        require("Run completed successfully" in (out/"mirror.out").read_text()
                and not (out/"fatal.error").stat().st_size, "incomplete run")
        blocks = []
        for t, _, uv, wet in frames(out, n, np.arange(step, 5281, step), 4):
            if t % 30:
                continue
            h, vel = bowl(xy, t)
            blocks.append(breakdown(uv, wet, vel, h > .001, permanent))
        require(len(blocks) == 176, "unpaired times")
        totals = np.sum(blocks, axis=0)
        samples, squared = totals.sum(0)
        print(case.name, "union RMS", np.sqrt(squared/samples))
        for name, (count, err) in zip(("core", "fringe", "extra wet", "missing wet"), totals):
            print(name, int(count), "RMS", np.sqrt(err/count) if count else None,
                  "share of squared error", err/squared)
        for block in np.split(np.array(blocks), 4):
            count, err = block.sum(0)[0]
            print("1320 s core RMS", np.sqrt(err/count))


if __name__ == "__main__":
    analyse(Path(sys.argv[1]))
