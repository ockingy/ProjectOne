# Fixed-topology grouped directional momentum

Research only, PR72. The previous axial section solver is accurate on
straight channels but ignores lateral momentum. CI run
[48988591401](https://github.com/ockingy/ProjectOne/actions/runs/48988591401)
passed 54 tests. For a synthetic 28 m wide channel over 15 s, the mean
endpoint error (opposite signed 0.25 m heads) was approximately zero
for a straight channel, 11.74% for a 16 m sinusoidal lateral amplitude,
and 25.32% for a 32 m amplitude. A separate branching test transferred
208.23 m³ in the fine reference and was correctly rejected by the
single-section model. Fine axis rotation also passed.

## Directional grouped prototype

`data/hydro_grouped_momentum.py` partitions each square block into
four-neighbour connected initially wet regions. Each region retains
depth sum and both momentum components. Reconstruct uniform stage and
velocity within each region, apply the existing 2 m hydrostatic
finite-volume update including friction, then aggregate the new
volume and momentum. Blocks divide the 100 m accounting mesh.
Projection checks both momentum and volume; the coarse face ledger
checks cell volume. Wetting, drying and initial thin films are
explicitly rejected. The full fine-grid stencil is still evaluated
on every step; fewer persistent region states do not imply improved
runtime. This is a fixed-topology projection experiment, not an
operational solver or a dynamic wet-region graph.

## Numerical results

[CI run 48988747483](https://github.com/ockingy/ProjectOne/actions/runs/48988747483)
passed 58 tests (17 solver, 6 face flow, 10 connectivity, 25
subcell/coarse/section/grouped). Six conditional data jobs intentionally
skipped. New tests cover separate wet regions, rest, fine-grid limit,
wetting rejection, and directional transfer across three synthetic
100 x 100 pixel (200 x 200 m) geometries with hypothetical initial
heads, closed walls and 15 s duration. Error is the L2 norm of the
four internal 100 m face integrated-transfer errors divided by
the L2 norm of the fine-reference transfers. It is not an observed
current-vector error.

| Geometry | 4 m blocks | 10 m blocks | 20 m blocks |
|---|---:|---:|---:|
| Curved | 2.74% | 7.30% | 10.48% |
| Branch | 2.95% | 7.98% | 12.18% |
| Parallel channels | 0.03% | 0.17% | 0.76% |

At 10 m, evolving wet-region counts are 79/109/140 respectively,
versus 1400/1961/2600 wet pixels in the reference. This is a reduction
of approximately 94% in persistent spatial states, not a measured
speedup. All three 10 m cases meet the exploratory 10% integrated
face-transfer target; no field accuracy or general resolution
selection claim. The 20 m result fails the target on curved and
branched geometry. These are three inspected synthetic geometries,
not a broad independent validation set.

Next: evaluate only interfaces between different regions, retaining
one-sided hydrostatic pressure and wall forces and the conservative
shared mass flux; verify equivalence to full projected updates and
measure actual runtime. Then test adaptive resolution and changing
wet regions without deleting storage or artificially mixing pools.
Need real survey arrays, common vertical datum, validated tidal
boundary conditions, independent current observations and review
before deployment. No operational changes.
