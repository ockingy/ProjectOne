# Subcell momentum reference on real survey patches

Research only, PR72. This is the existing hydrostatic-reconstruction,
first-order Rusanov shallow-water solver operated at 2 m on bounded
fully sampled patches. It is not an operational fine-grid coastal model
or a new customer forecast. The 100 m grid is retained as a flux and
storage accounting mesh; it is not yet advancing momentum itself with
these subgrid closures.

## Conservative accounting

The solver's optional mass_fluxes output supplies signed numerical
face transfers integrated over the accepted timestep (m³). The
hydrostatic pressure corrections only affect momentum, so both sides
of each internal face use identical depth flux. Aggregate every 50 fine
strips at a 100 m edge. A coarse cell's volume change must equal summed
net face influx. Test closed-domain boundary and total budgets as well
as each coarse cell's residual at output times. The original default
step interface and app code are unchanged.

Wet component IDs are diagnostic labels derived from the evolving
2 m depth state, not uniform-stage geometry; volume remains on the
pixels as regions connect and separate. The local component mass
partition includes a separate volume ledger for thin films at or below
the diagnostic threshold (default 1e-6 m). No water is artificially
deleted, reassigned by overlap or drained when a label changes.
Spatial overlap between snapshots detects candidate merges/splits,
appearance/disappearance; this is not water parcel tracing, and events
between snapshots can be missed. Threshold sensitivity and numerical
diffusion must be studied before interpreting connection timing.

## Synthetic tests (GitHub)

[Solver CI](https://github.com/ockingy/ProjectOne/actions/runs/48980469757):
40 tests passed (17 existing solver, 6 face-flow, 10 connectivity, 7
new momentum). Includes rest over variable topography, no transfer
through a dry bank under a head gradient, positive transfer through a
notched bank, opening a wet connection, component volume partition
including films, signed flux aggregation, and input rejection.

The synthetic notch case transfers 295.128554 m³ in 10 s, with
maximum final coarse-cell mass residual 2.615e-12 m³. In the synthetic
flood test, two wet components at t=0 have merged at the first 1 s
snapshot. The split test exercises the volume partition and diagnostic
labels on explicitly supplied depth states, not a simulated ebb tide.
General PR tests and secret scan also passed.

## Real survey tests (local, 12 December 2026)

Ran the committed solver (Git blob b60e8751c6f60edb4157590af644dee568cda8f1),
momentum reference (e5ff4b176a3dafa66893fd290f22dcffab202bb5),
connectivity sampler (99c294dac94027f43670b42a68d3a1eb5e6d0a7b)
and benchmark CLI (cca8f6f5c9775b23b8b61067e12554aaf81529d8).
Their local Git hashes match. The local hydro_subgrid helper used the
same prepare procedure with formatting differences (local blob
87b060c774b3c1bbad6ebffe0b4f9cb0cf2b2379); no changes to the
survey sample selection. NumPy 2.3.5, SciPy 1.17.0, rasterio 1.5.0,
pyproj 3.7.2. Input sets: ten original Solent and fifteen original
Brightlingsea archives, supplied by the owner, as in the connectivity
audit. No new source requests. Selected one two-cell east/west patch
per venue where the prior graph has a disjoint shared opening at 0 m
ODN and a joined opening at +2 m ODN. These are shallow geometric
benchmarks selected for the contrast, not representative racecourses.

| Patch | Full grid row, col (zero-based) | EPSG | UTM southwest x/y (m) | Lowest paired face sill ODN (m) |
|---|---:|---:|---|---:|
| Solent | 32, 345 | 32630 | 633000 / 5617200 | 0 |
| Brightlingsea | 33, 61 | 32631 | 345000 / 5731200 | 0.025 |

Each patch is 100 m x 200 m (5,000 fine samples). Walls are artificial
on every outer edge. Initial momentum zero, uniform Manning n=0.025
(un calibrated), no atmospheric or parent tide forcing. Each run 30 s,
5 s snapshots. Levels below are hypothetical ODN stages, not measured
water levels. Real refers only to the sampled seabed.

| Venue / scenario | Initial west/east stage (m ODN) | Net eastward transfer (m³) | Peak fine-grid speed (m/s) | Max final cell volume residual (m³) |
|---|---|---:|---:|---:|
| Solent rest | 0 / 0 | 0 | 2.70e-16 | 0 |
| Solent blocked | 0 / -0.01 | 0 | 2.82e-16 | 0 |
| Solent open | 2.2 / 2 | 1246.150334 | 0.281437 | 4.09e-12 |
| Brightlingsea rest | 0 / 0 | 0 | 6.65e-16 | 0 |
| Brightlingsea blocked | 0.01 / -0.01 | 0 | 9.03e-16 | 0 |
| Brightlingsea open | 2.2 / 2 | 1312.755291 | 0.226776 | 4.32e-12 |

Closed total mass residual was exactly zero in all six floating-point
reports; this measures numerical bookkeeping, not predictive accuracy.
The below-sill runs had 16 and 46 wet connected regions respectively
throughout sampled times (including tiny depressions); the higher
runs each had a single connected region. Those are separate
initial-condition experiments, not a simulated rising or falling tide.
At high stage the initial volumes were 36,379.0101 and 39,618.9300
m³, with 358 and 362 accepted timesteps respectively.

## Reproduction

Run locally using the original survey archives and an existing
subgrid-ODN.npz or connectivity-01.npz from the same registered venue:

```
python data/hydro_subcell_benchmark.py --grid <solent-grid.npz> --archives <Solent original ZIP paths> --row 32 --col 345 --out out/subcell-momentum/solent
python data/hydro_subcell_benchmark.py --grid <brightlingsea-grid.npz> --archives <Brightlingsea original ZIP paths> --row 33 --col 61 --low-west .01 --out out/subcell-momentum/brightlingsea
```

Both commands were exercised locally with the above inputs. Output
report.json includes grid hash, archive and TIFF hashes, stage
conditions, integrated transfer, volumes, numerical checks and
snapshot topology. Each scenario's NPZ contains fine state and bed,
coarse edge transfer and per-cell residuals, final local and global
component labels and volumes. Keep raw inputs and scientific arrays
local. Source attribution as in hydro-connectivity.md (EA SurfZone
2019, OGL and regional credits); no new distribution authorised.

## Next gates

Use these reference tests to compare a coarse 100 m momentum closure
against fine-grid fluxes over more stage differences, durations,
friction choices, orientations and real channel patches. Need
conservative storage/face pressure closure and momentum states for
multiple regions per 100 m cell; this reference does not supply that
yet. Add an independently prescribed open-boundary experiment only
after selecting defensible ocean boundary locations and reconciling
geoid, LAT and ODN. Require grid/time convergence, roughness
calibration, verified survey provenance and independent validation of
water levels and current vectors. Nothing here changes the live app,
laylines, Copernicus currents, ADMIRALTY or R2.
