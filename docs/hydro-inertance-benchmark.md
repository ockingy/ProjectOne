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
