# Reduced axial section momentum reference

Research PR72 only. The earlier two-cell inertance model had 43.16%
mean absolute relative transfer error on its original held-out suite.
Rather than tune a new length against those cases, this prototype
retains the 2 m along-channel coordinate and evolves one water stage
and axial momentum per transverse section. A 100 x 200 m patch has
100 section states instead of 5,000 fine spatial states. This is an
intermediate reduced reference, not a 100 m network or a 50x runtime claim.

## Numerical method

Each section stores sum(h) and sum(hu) over the underlying 2 m strips
(physical cross-sectional area and discharge multiply by strip width).
Invert the exact piecewise-linear storage relation using sorted bed
heights; reconstruct strip depths at a uniform transverse stage and
velocity. Aggregate the same hydrostatic Rusanov strip flux and
one-sided pressure corrections as the fine solver. Update axial
momentum and volume conservatively with the shared mass flux; apply
strip-local Manning drag and reaggregate momentum. Reflect at the two
outer axial faces, use the existing CFL bound, check the integrated
section volume ledger at every output. Dry or transversely disconnected
sections are rejected; lateral momentum, lateral stage variation,
separate regions, transverse flows, changing wet topology and
open tidal boundaries are not validated by this model. The existing
fine reference now also reports cumulative coarse-face transfers
at each output time (no change to stepping).

## Fresh synthetic comparison

Four new geometry tuples (width, bank length, depth): (24,12,1.3),
(48,24,0.8), (90,8,1.6), (100,12,1.2) in metres. Each has three
head/duration/Manning combinations: (+0.15,5,0.02),
(+0.4,15,0.02), (-0.35,10,0.035). No parameter fitting on these cases.
Centred straight notches, closed walls, initially resting, same 2 m
bed and 2.5 s output interval for both reduced and fine models.
Compare the prior geom100 closure on exactly the same cases.
A full-width uniform channel is an expected axial symmetry check,
not a challenging lateral-flow validation.

[CI run 48987746348](https://github.com/ockingy/ProjectOne/actions/runs/48987746348):
51/51 hydrodynamic tests (17 solver, 6 face flow, 10 connectivity,
18 subcell/coarse/section). Four new tests check rest, uniform channel
agreement, disconnected-section rejection and fresh benchmark mass
ledgers and timestamps. Other conditional jobs skipped.

| Measure (12 cases) | Two-cell geom100 | Reduced sections |
|---|---:|---:|
| Mean absolute relative final transfer error | 52.42% | 3.05% |
| Cases within 10% | 0/12 | 12/12 |
| Maximum relative error, reduced | — | 9.67% |
| Mean absolute relative error excluding full-width channel | — | 4.07% |

Mean wall times in this small CI run: fine 0.17305 s, sections
0.07220 s, about 2.4x faster; this is not a regional speed benchmark.
The method still evaluates 2 m strip geometry each step.
The test prints cumulative transfer time series in SECTION_BENCHMARK
in the CI log. Endpoint accuracy is not a guarantee of accurate
instantaneous currents or phase, and the numerical reference itself
requires resolution convergence and physical validation. These
geometries have now been inspected and cannot serve as unseen tests
for a subsequent tuned model.

## Next gate

Test offset, curved, branching and multi-region channels and survey
patches, independent head/duration/friction variation, longer
transients, fine-grid convergence and time-resolved current/flux
errors. Develop a compressed directional subgrid closure or sparse
network capable of preserving the important local momentum states,
rather than running a dense section model across every 100 m cell.
Real survey arrays remain local and were not rerun. No verified common
datum, operational tidal boundary integration or measured-current
validation in this milestone. No production change.
