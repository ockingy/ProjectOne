# Interim review of sparse interfaces and moving shorelines

PR72 research only, based on d10ea2c. No app dependencies or data access.
See [the original projection](hydro-grouped-momentum.md) and
[the reference](hydro-subcell-momentum.md). Two separate experiments
share an accounting loop. Only the fixed path is accelerated.

## Fixed interface update

For each connected 4-neighbour region inside each block, reconstruct
uniform free surface and vector velocity from sums of (h, hu, hv).
Compact wet pixel arrays still carry the reconstructed state. Evaluate
the existing hydrostatic Rusanov solver at block contacts, wet/dry banks
and reflected exterior walls. Reject changing masks and initial thin films.
A bank uses the actual dry bed with zero state, unlike a reflected ghost.

Subtract the pixel's physical flux from both opposing faces, which leaves
divergence unchanged. At an internal face both reconstructed depths are
eta - max(zL,zR) and velocities coincide. The dissipative jump vanishes.
The one-sided correction restores each pixel's own gh²/2 pressure.
The remaining flux relative to that pixel is
(z_pixel - max(zL,zR)) times normal velocity times (1,u,v).
Precompute its signed bed coefficient for each axis. This retains internal
advection over uneven beds even though regional internal mass flux cancels.
Apply the original semi-implicit Manning drag at each updated wet pixel
before aggregation. Reconstruct and check all three sums per group.
This still costs work proportional to wet area and uses a 2 m CFL step.
The compact kernel assumes projected states and a driver-selected timestep.

## Moving shoreline experiment

Start with fine pixels at rest. Advance the original dense conservative
step with closed walls. After each step, project only entire blocks with
bed range at most 0.25 m and minimum depth above 0.15 m both before and
after flattening the surface. Otherwise keep all 2 m states. These are
unvalidated heuristics. The projection checks depth and both momentum
sums locally. It can dissipate kinetic energy. Blocks never span a 100 m
face. Shared signed fluxes give an independent ledger at output times.
No projection across an intervening dry pixel, no mixing by component ID.
Refinement retains the last reconstructed profile and cannot recover lost
sub-block variation. Full arrays remain allocated throughout.

Relabel four-connected water on each mask change and detect multiple
overlapping predecessors or successors. These are diagnostic mergers
and splits, not persistent graph identities or instantaneous redistribution.
The solver keeps sub-threshold volume. Momentum is zeroed at depth
<= 1e-6 m by the existing source step. A larger diagnostic shoreline
threshold does not stop numerical exchange through shallow water.
Film leakage, sensitivity to cutoffs and physical exposure times remain
open. This is not a reduced moving graph or an accelerated tidal run.

## Reproduction and evidence

From repo root with NumPy and SciPy, no network or credentials required

    python -m unittest discover -s tests -p test_hydro_subcell_momentum.py -v
    python data/hydro_interface_benchmark.py --repeats 5

Local Python 3.12.16, NumPy 2.3.5, SciPy 1.17.0, AMD EPYC 9V74.
31 tests passed in that module including six new tests. They compare
one-step (h,hu,hv) at every wet pixel with nonzero velocities, random
bed, walls, four block sizes and drag (absolute tolerance 2e-13), both
axes over time, exact fine limit within 1e-13, fixed-path rejection,
disconnected rest, dry domain, film, input guards and threshold invariance.
A 20-pixel bridge drained below 1 cm from 2 cm in 10 s and registered
one split. A separate near-cutoff test crossed 1e-6 m from 1.01e-6 m.
Both retained positive residual storage. Saddle flooding joined two
components and wetted 55 pixels in 12 s. The foreshore gained 108.
Maximum absolute final global residual across the benchmark was below
7e-11 m³. Conservation by itself gives no bound on velocity error.

[Raw timings and vectors](hydro-interface-results.jsonl) include setup,
integration and each method's diagnostics, one untimed warm-up per method
then five rotating-order runs. Ratios divide median fine wall time by
median method time. Shared host noise and unequal diagnostics limit
interpretation. All cases are 100 by 100 pixels, four 100 m cells,
12 s, Manning n=0.025, artificial initial heads. Output every 2.5 s plus
the endpoint. Error is relative L2 against the 2 m reference over the
four signed internal face volumes at the end, or over all interval mean
discharges (each interval weighted equally). The final interval is 2 s.
The dogleg was added after seeing oblique errors, alongside the 4 m
sensitivity runs. No field observations or calibrated parameter search.

| Case | Method and block | Volume error | Discharge error | Median seconds | Fine / method |
|---|---|---:|---:|---:|---:|
| Oblique island | Sparse 10 m | 20.51% | 22.62% | 0.100 | 3.80 |
| Oblique island | Adaptive 10 m | 10.72% | 13.30% | 0.403 | 0.95 |
| Oblique island | Sparse 4 m | 8.04% | 9.27% | 0.152 | 2.51 |
| Oblique island | Adaptive 4 m | 4.86% | 6.75% | 0.499 | 0.76 |
| Basin | Sparse 10 m | 0.20% | 1.02% | 0.260 | 1.31 |
| Basin | Adaptive 10 m | 0.20% | 1.02% | 0.398 | 0.86 |
| Saddle | Adaptive 10 m | 2.04% | 3.32% | 0.366 | 0.85 |
| Foreshore | Adaptive 10 m | 6.44% | 18.22% | 0.636 | 0.52 |
| Dogleg | Sparse 10 m | 8.61% | 12.63% | 0.089 | 4.16 |
| Dogleg | Adaptive 10 m | 4.39% | 8.05% | 0.433 | 0.86 |
| Dogleg | Sparse 4 m | 2.35% | 4.82% | 0.155 | 2.40 |
| Dogleg | Adaptive 4 m | 2.25% | 4.87% | 0.537 | 0.69 |

Sparse 10 m evaluates 1114, 4200 and 898 of 20200 faces per step on
oblique, basin and dogleg. Maximum sampled transfer difference from
full grouped projection was below 2.3e-13 m³. Matching that algorithm
reproduces its errors too. The 10% volume target fails on the oblique
case at 10 m. No 100x speedup. Adaptive runs were slower than fine.

## Decision still required

Review projection, shoreline physics, energy and reference convergence
before coupling. Further work needs long cycles, independent wet/dry
benchmarks, sparse moving contacts, regional memory and runtime tests,
original survey arrays and source indices, verified spatial datum
alignment, tidal boundaries and independent gauge and ADCP holdouts.
There is no evidence here for sailor-facing speed, direction or reversal
accuracy. No live forecast, deployment, licence or integration changes.
