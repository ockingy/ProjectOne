# SCHISM bootstrap evidence — 12 December 2026

G1 partial milestone: owner supplied terminal screenshots from Ubuntu/WSL
showing successful compilation and an official tagged Quarter Annulus
smoke run. These are screenshot observations, not an independently
reproduced run or numerical accuracy certification.

- Source checkout requested: v5.11.0. Earlier screenshot reports
  commit 4d350e49481c625002ee2bf7d7fca32777f53c65.
- GNU Fortran 15.2.0; MPI wrapper reported same compiler; NetCDF-Fortran
  4.6.2. Exact OS, MPI and CMake versions pending.
- Local compatibility change: src/CMakeLists.txt CMP0017 OLD -> NEW.
  Installed python-is-python3 for version-generation build step.
- CMake configuration: Release, OLDIO=ON, TVD_LIM=VL,
  CMAKE_POLICY_VERSION_MINIMUM=3.5,
  CMAKE_Fortran_FLAGS=-fallow-argument-mismatch.
- Built target pschism, executable pschism_OLDIO_TVD-VL (3.4 MB).
  MPI rank-mismatch compiler warnings observed; runtime verification
  required. The flags and source edit must be retained in build provenance.
- Official case requested via SVN:
  https://columbia.vims.edu/schism/schism_verification_tests/Tags/QuarterAnnulus_v5.11.0
  SVN revision not yet collected.
- Run command supplied: mpirun -np 2 ~/schism/build/bin/pschism_OLDIO_TVD-VL
- Final screenshot: TIME STEP=1440; TIME=432000 seconds (5 simulated days);
  "Run completed successfully"; fatal.error zero bytes; two rank-local
  NetCDF output sets; outputs directory approximately 3.4 MB.
  Both nonfatal logs are nonempty (111 bytes each), contents unreviewed.
  Wall-clock runtime not measured from screenshot.

Next collect nonfatal messages, total.out, run log and input provenance;
inspect NetCDF variables and time coverage, compare the elevation and
velocity solution with the documented benchmark reference, and run
separate lake-at-rest and wetting/drying benchmarks. G1 is not yet
closed; G4 analytical/physical QA remains open. No regional forecast,
new data download by CI, application integration, or deployment.

## Follow-up diagnostics (owner screenshot, 21:59 UK time)
Both rank-local nonfatal files report maximum Kriging point count 3 and
maximum Kriging matrix inversion error 0. No additional warning text
is visible. total.out contains only the column header (time, volume,
mass, potential and kinetic energy, total energy, friction loss and
energy leak); it cannot establish mass or energy conservation. No
numerical validation claim. Next inspect NetCDF headers and time
coordinates, collect SVN revision and build provenance. Separate
lake-at-rest and moving-shoreline benchmarks still required.

## Moving shoreline smoke run (owner screenshots, 22:13 UK time)
Quarter Annulus rank-zero first NetCDF stack time coordinate shown
through 432000 s, with 900 s increments in the displayed tail.
The current Test_ParaBowl checkout failed on unsupported namelist
entries nbins_veg_vert and nmarsh_types. Instead, an unmodified
historical checkout was requested using SVN date 2023-08-15:
https://columbia.vims.edu/schism/schism_verification_tests/Test_ParaBowl
SVN reported revision 5317, local folder Test_ParaBowl_v511.
Run command supplied: mpirun -np 4 ~/schism/build/bin/pschism_OLDIO_TVD-VL.
Configuration screenshot shows rnday=6.111111111e-2 (88 min), dt=3 s.
Final screenshot shows step 1760, time 5280 s, and "Run completed
successfully" at 20261212, 221128.092. This establishes runtime
completion, not analytic wet/dry accuracy. Fatal/nonfatal logs,
output variables, reference comparison and conservation remain to
be checked; do not mark G1/G4 acceptance gates complete yet.
No production changes or data purchases.

## Parabolic basin follow-up (owner screenshot, 22:15 UK time)
No text visible from fatal.error; all four nonfatal logs report max
Kriging points 3 and matrix inversion error zero. Four rank-local first
NetCDF stacks are approximately 646, 639, 628 and 645 MiB; each second
stack is 3.6 KiB. The README only identifies a historical test source
path, not analytic acceptance criteria. Keep outputs local (about
2.5 GiB); inspect variable headers and the bundled COMP.m comparison
script before deciding how to evaluate the benchmark quantitatively.
No conservation or analytic accuracy claim yet.

## Uploaded diagnostic report
Owner-provided sailhack-report.txt confirms 1760 steps / 5280 s and
completion. Rank 0 first output stack has 880 time records, 14905 local
nodes, 29102 local faces and 2 vertical layers. Variables include
wetdry_node, wetdry_elem, wetdry_side, elev, dahv (depth-averaged
horizontal vector), zcor and hvel. This is not a global mesh count;
rank partitions can overlap. No numeric solution arrays were supplied.
The bundled COMP.m references ../RUN04a/ and a different setup
(h0=50 m, eta0=2 m, L=430 km, dt=300 s; analytic period approximately
12 h, comparison to 5 periods). The current run uses dt=3 s and lasts
88 minutes. Do not use these constants directly or claim analytic
agreement: inspect actual hgrid.gr3, elev.ic, initial condition,
friction and settings to determine the correct analytical scale.
The survey folder is accessible in WSL and contains 1444 ZIP files
in total, not 1444 validated seabed tiles. Inventory the fifteen
Colne SurfZone 2019 2 m candidates, their metadata, duplicate names
and registration grids before any mesh creation. No raw data copied
or downloaded. Both smoke runs completed; numerical and field gates
remain open.

## Stage 2 report
The filename-only Colne ZIP search returned no matches. This does not
establish missing tiles: inspect ZIP central directories for original
SurfZone_DEM_2019_<tile>_2m.tif and companion metadata GPKG entries.
The actual historical basin mesh header reports 115600 elements and
58141 nodes. Near-origin bed and elevation samples are consistent with
an analytic paraboloid of central depth 1 m, radius scale 1500 m and
initial centre elevation 0.25 m (inferred from rounded samples, not yet
verified throughout mesh). Do not reuse COMP.m's 50 m / 430 km values.
Cold start, Cartesian, no Coriolis, dt=3 s, output every 2 steps, wet/dry
threshold 0.001 m. Drag is read from drag.gr3; verify its values and
other physics switches before analytic comparison. No mesh or field
validation claim. Next inventory internal ZIP names and inspect full
benchmark input consistency, then extract model series for comparison.

## Colne archive discovery (owner-provided tile inventory)
The internal ZIP member scan checked 1532 archives and found one match
for each of the 15 expected SurfZone 2019 numerical 2 m TIFF names:
TL80ne, TL90ne, TL90nw, TL90se, TL90sw, TL91ne, TL91se, TM00ne,
TM01ne, TM01nw, TM01se, TM01sw, TM02se, TM02sw, TM11sw.
The outer archive names encode 5 km numeric grid references (e.g.
TL8505 rather than TL80ne), explaining the earlier empty search.
No duplicate target matches were reported. This removes the archive
location blocker, not the coverage/datum/licence gate. The next local
audit must inspect metadata companions, raster CRS, spacing, native
registration, masks, elevations and usable wet-area coverage. No raw
archives or private local filenames are copied into this commit.
