# Geometry-held-out inertance calibration

Research only. The existing 100 m two-cell closure advances signed
discharge and conservative storage but substantially underpredicted a
single synthetic notched-bank reference. This experiment tests whether
a geometry-derived acceleration length helps without selecting the
parameter on the test geometries.

The approximation uses L_eff = A_face * integral(dx/A(x)), where
the cross-sections use the lower initial water stage. It follows from
a lumped inertance approximation with a common section discharge.
This is not a full momentum closure: section velocities and pressure
fields vary dynamically, lateral acceleration and separation are not
resolved, and resistance and inertance need not share a length scale.
The current coarse equation also uses this length in its optional
minor-loss term (set to zero in this experiment).

The synthetic bed is a 100 x 200 m closed patch at 2 m resolution with
a centred straight notch between flat reservoirs. Eight geometries
vary notch width (10–100 m), bank length (4–28 m) and depth (0.7–2 m).
Four different signed head/duration/roughness combinations per geometry
produce 32 fine-reference experiments. These factors are combined,
not a factorial sweep. The coarse timestep is 0.25 s. Four entire
geometries (16 cases) are used for selecting one rule from eight
candidates (100 m baseline, 10/20 m fixed lengths, five geometric
windows). Four different geometries (16 cases) are held out for
evaluation of the chosen rule and the baseline. A half-timestep
check is reported for the selected rule on every held-out case.
The selection metric is mean absolute relative integrated-transfer
error. The 10% target is exploratory, not a release threshold.

Run:
```sh
python data/hydro_inertance_benchmark.py --out out/hydro/inertance.json
```
The JSON includes per-case predictions, reference transfers, errors,
effective length and volume residual. CI regression checks numerical
conservation, split isolation and known cross-section geometry; they
do not assert that the 10% accuracy target is met. This holdout is
synthetic and is not independent field validation. Once inspected,
it must not be reused as an unseen test for subsequent tuning.

No raw survey files or observations have been added. Real Solent and
Brightlingsea comparisons, dynamic multi-region storage, verified
common-datum tidal boundary forcing and measured current validation
remain outstanding. No operational use.


## Measured synthetic results, 12 December 2026

[Hydro CI run 48986808952](https://github.com/ockingy/ProjectOne/actions/runs/48986808952)
passed 47 dedicated tests (17 solver, 6 face-flow, 10 connectivity,
14 subcell/coarse). Other conditional jobs were skipped. The selected
rule was geom100, chosen solely on training mean absolute relative
transfer error.

| Split / rule | Mean absolute relative error | Median | Maximum | Within 10% |
|---|---:|---:|---:|---:|
| Training centre100 | 68.32% | 71.26% | 86.80% | 0/16 |
| Training geom100 | 28.74% | 27.41% | 72.68% | 5/16 |
| Holdout centre100 | 67.32% | 69.47% | 84.96% | 0/16 |
| Holdout geom100 | 43.16% | 45.78% | 84.01% | 3/16 |

Mean holdout error fell by about 35.9% relative to baseline; the
10% target is not met. Wide/open channels and short-duration cases
remain problematic. The largest relative difference between dt and
half-dt predictions in the holdout is below 2.5% (relative to the
dt prediction). The discrepancy is therefore not explained by this
coarse timestep refinement. This is evidence for further closure
development, not adoption of geom100 as a validated universal rule.

Next investigate initial transients and local pressure/flux
representation with time series and fine-grid convergence, independent
variation of forcing duration/head/roughness, and fresh holdout geometries.
No new real-survey results or independent field validation.
