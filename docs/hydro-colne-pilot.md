# Brightlingsea Creek and Colne pilot decision, 12 December 2026

**Decision D.** Freeze the grouped, section and sparse closures at 7c88513.
Retain them for regression evidence only. Use SCHISM for the first
framework evaluation. Keep survey processing, connectivity, conservation
ledgers and validation infrastructure. The 100 m grid is a reporting grid.
This change delivers offline preflight tools. No SCHISM simulation has run.

## Reproduce the review checks

Use CPython 3.12 on Linux x86_64 from the repository root.

    python -m pip install --only-binary=:all: --require-hashes -r requirements/hydro.txt
    python -m unittest discover -s tests -p 'test_hydro*.py' -v
    python data/hydro_convergence.py

The manual solver workflow includes the eight new review tests. The full
ladder runs locally only. Local dedicated solver suite passed 72 tests
with NumPy 2.2.6 and SciPy 1.15.3. The four hydro research workflows now
use manual dispatch only. GitHub requires the workflow on the default
branch for dispatch. No merge is implied. Test locally until available.
The default task is offline. Solver data jobs require the research ref,
successful tests and explicit task selection. The parent task runs two
venues. Forcing requests are limited to 24 h each, with no automatic
batching. Validation input is capped at 32 MiB and 100,000 rows.
The two new wheel locks passed pip hash resolution separately. Existing
credential-dependent stream jobs have not been run.

## Reference discretisation and archived failures

[Full ladder](hydro-convergence.jsonl). Resample continuous closed 200 m
square cases at pixel centres with original index x = X_metres/2 - 0.5
(and likewise y), preserving the 2 m benchmark. Heads break at 100 m.
Run 12 s with adaptive CFL and 2.5 s reporting plus final 2 s. Spatial
sampling changes the stair-step banks as well as numerical diffusion.
These values differ from Claude's uncommitted experiments. The exact
cause is unknown. No observational claim follows from either study.

| Case | dx m | Transfer L2 vs 0.5 m | Worst face | 100 m vector RMSE m/s | Kinetic ratio |
|---|---:|---:|---:|---:|---:|
| Oblique | 4 | 18.64% | 74.01% | 0.05116 | 0.535 |
| Oblique | 2 | 13.43% | 57.84% | 0.03469 | 0.655 |
| Oblique | 1 | 4.90% | 20.47% | 0.01138 | 0.857 |
| Dogleg | 4 | 15.61% | 17.96% | 0.01801 | 0.716 |
| Dogleg | 2 | 5.92% | 6.79% | 0.00873 | 0.870 |
| Dogleg | 1 | 1.31% | 2.25% | 0.00243 | 0.960 |

Velocity uses summed momentum divided by summed depth at matched pixel
and 100 m scales. Include the union of wet supports with zero velocity
on the dry side. Energy uses native pixels, 0.5 times depth times squared
speed times area, with constant density cancelling. Face order is east
(south, north), north (west, east). Absolute errors include all faces.
Relative maxima exclude reference magnitudes <= 1e-8 m³ and report counts.
Discharge uses interval differences divided by actual interval length.

For each face with monotone shrinking changes on 2, 1 and 0.5 m grids,
estimate p = log2(previous change / last change) and fine GCI =
1.25 times absolute last relative change divided by (2^p - 1).
Null denotes unsupported estimates. Oblique estimates range from 5.76%
to 30.96%, with one unsupported face. Asymptotic behaviour is unverified.
The smooth linear standing wave at quarter period has normalized velocity
RMSE 0.05506, 0.02805, 0.01417 and 0.00712, roughly first order.
The 0.5 m run is a comparator, not truth.

Regression tests reproduce the oblique 10 m maximum face error of 213.53%.
At 100 m the frozen oblique and dogleg closures have 36.08% and 72.24%
transfer error relative to 2 m and retain 31.41% and 34.57% of energy.
These snapshots guard the evidence. Passing them confers no physical
approval. Sparse timing includes dry-area skipping and still has 2 m CFL.

## Mesh preflight

Use the original SurfZone 2019 numerical 2 m ZIPs with metadata GPKGs
and PR70's registered Brightlingsea subgrid-ODN.npz. Use only approved
ODN surveys. Metadata presence does not verify a source's datum, age,
licence or infill classification. Review these separately. Never apply
an empirical ODN minus LAT offset. The grid supplies registration only.
The previous Colne transects have gaps. Do not infer full coverage.

    python data/hydro_colne_mesh.py --help

Provide --grid, --archives, --window ROW COL NY NX (100 m cells from
southwest), --south FIRST LAST (inclusive 20 m node indices), and a new
private --out directory. Limit to 400 cells and 20 bounded archives.
The window must be fully surveyed in UTM 31N. Missing pixels fail.
Nodes sample adjacent centres with edge replication. Counterclockwise
triangles have edges 20, 20 and 28.28 m. The output uses positive depth
below ODN. Reconstruct the linear triangles on the original centres and
require one-to-one component overlap at -1, 0 and +1 m ODN. Review area
and storage differences in qa.json. These checks can miss local cross-section
changes, shifted links and shortcuts within one component. The artificial
south cut and three closed sides are for mesh testing only. Design real
offshore cuts, rivers and intertidal boundaries separately.

A synthetic 200 m patch read through the raster sampler produced 121
nodes and 200 triangles. PySCHISM 0.1.15's standalone grd parser read
the file with 11 open nodes. A missing adjacent tile and an unresolved
synthetic sill were rejected. This checks file structure only.

## Boundary and harmonic work

hydro_colne_qa.external requires pre-collocated wet ocean nodes, reviewed
gauge MSL for each node in ODN with provenance, UTC times and true EN
outward normals. Check all parent interpolation supports against land.
It subtracts each node's full-window mean geoid height before adding
MSL. Hourly depth-mean vectors use cubic splines without extrapolation.
Check overshoot, season and mean-window bias against held-out gauges.
Do not concatenate individually demeaned daily windows.

The Flather diagnostic uses outward u = external u + sqrt(g/H) times
(interior minus external elevation), with positive reference depth.
A separate quadratic sponge rate goes to zero at the inner edge.
Neither is connected to SCHISM. The documented SCHISM -1 option takes
mean inputs with elevation type 0. Do not write time-varying forcing
as those means. Evaluate the time-history relaxation alternative or
a verified radiation implementation before choosing the coupling.
Require at least three cycles with measured reflection below 1% of
incident energy, closed mass ledgers and sensitivity to boundary distance.
Verify moving shoreline benchmarks and mesh/time convergence first.

fit_cells takes 2,880 quarter-hour depth-averaged EN pairs per eligible
100 m cell, maximum 512 cells per batch. It fits mean, cosine and sine
coefficients at fixed speeds using elapsed hours from the UTC epoch.
It excludes gaps and caller-flagged dry or ambiguous cells. Exclude
disconnected channels sharing a cell unless separately resolved.
A synthetic 30-day signal tests reconstruction only. This is a short
window fit with no nodal corrections, constituent inference, residual
weather model or validated forecast horizon. Fit residual is in-sample.
No pack has been published or connected to the app.

## Field gates

Calibrate friction on training gauges alone. Reserve stations and dates
for independent checks. After verified forcing and spin-up, run 30 days,
check M2, S2 and M4 elevation amplitude and phase, then compare velocity,
direction and principal-axis reversals against held-out depth-mean ADCP
across springs and neaps. Keep licensed diamonds private for secondary
checks only. Require distinct observations for surface-current claims.

Named cases are Brightlingsea Creek first, then Medway creeks and
Chichester Harbour entrance. Register exact branches, true EN seaward
tangents, times and independent local ebb windows before scoring.
At observed speed >=0.5 kn report wrong-way or stalled predictions,
cross-channel RMSE and undefined direction counts. Preserve observed
exceptions. Never force vectors seaward by rule. Compare against the
same inputs and timestamps in Copernicus. No field records were supplied.

Only Claude handles the eventual default-off preview and Copernicus
fallback. Require four weeks or more of shadow comparison, independent
review and Oliver's explicit approval before release. ADMIRALTY stays
disabled. No raw survey, observation or credential belongs in git.

## Technical references

- [SCHISM horizontal grid](https://schism-dev.github.io/schism/v5.10/input-output/hgrid.html)
- [SCHISM boundary options](https://schism-dev.github.io/schism/v5.13/input-output/bctides.html)
- [NOAA constituent speeds](https://tidesandcurrents.noaa.gov/harcon.html?id=8410864)
- [GitHub manual dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
