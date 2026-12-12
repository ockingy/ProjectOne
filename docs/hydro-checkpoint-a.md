# Checkpoint A • Brightlingsea • 12 December 2026

Interim review requested. Hold geographical forcing. PR85 started at 267e017ab4cef15964031e00d9ef53c8d19fbb96 on PR72. Frozen solver defects and experiments remain in hydro-colne-pilot.md. No app or CI changes.

## Reproduce in Ubuntu

Ubuntu 26.04.1 WSL, 16 logical CPUs, 7.4 GiB RAM, about 76 GiB host free at start.
Verified v5.11.0 points to 4d350e49481c625002ee2bf7d7fca32777f53c65. Only source diff is CMP0017 OLD to NEW in src/CMakeLists.txt. CMake 4.2.3, GNU Fortran 15.2.0, NetCDF-Fortran 4.6.2, openmpi-bin 5.0.10-1 (mpirun --version lacks a help file). Python alias present in original build procedure. Cache verified against hydro-schism-bootstrap-evidence.md. Existing binary SHA256 ffb4cd34001716a3d76e72af3adeff18f5d8ed36b93fa0f83ee9873b93776f37. For a fresh checkout with that policy edit, equivalent configuration is

    cmake -S ~/schism/src -B ~/schism/build -DCMAKE_BUILD_TYPE=Release -DOLDIO=ON -DTVD_LIM=VL -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_Fortran_FLAGS=-fallow-argument-mismatch
    cmake --build ~/schism/build --target pschism -j4

Reused the binary and original outputs. SVN revisions 5373 QuarterAnnulus_v5.11.0 and 5317 Test_ParaBowl_v511 confirmed locally. Original URLs, failed newer case and MPI commands in bootstrap evidence. From fresh case directories with outputs/ use mpirun -np 2 or -np 4 respectively with ~/schism/build/bin/pschism_OLDIO_TVD-VL. Keep existing runs intact. Compare all input digests in [metrics](hydro-checkpoint-a.json) before interpreting any rerun.

From repo root, use NumPy 2.3.5, Rasterio 1.5.0, SciPy 1.16.3, pyproj 3.7.2, Shapely 2.1.2, netCDF4 1.7.4. Missing Python packages extracted privately via apt download and dpkg-deb -x. A NumPy binary size warning appeared on import during unittest discovery. Repeat in a pinned clean environment before acceptance.

    d=~/sailhack-hydro
    export PYTHONPATH=$d/deps85/usr/lib/python3/dist-packages:data OPENBLAS_NUM_THREADS=1
    b=$d/Test_ParaBowl_v511
    # Only for new directories
    bash data/hydro_bowl_run.sh "$b" "$d/qa85-lake" lake
    bash data/hydro_bowl_run.sh "$b" "$d/qa85-halfdt" halfdt
    python3 data/hydro_schism_check.py annulus "$d/QuarterAnnulus_v5.11.0"
    python3 data/hydro_schism_check.py lake "$d/qa85-lake"
    python3 data/hydro_schism_check.py bowl "$b"
    python3 data/hydro_schism_check.py bowl "$b" --every 5
    python3 data/hydro_schism_check.py bowl "$d/qa85-halfdt"
    p=/mnt/c/Users/olive/Documents
    python3 data/hydro_colne_checkpoint.py "$p/sailhack-tile-inventory.txt" "$p/sailhack-colne-audit.zip" ../ColneQA2
    python3 -m unittest discover -s tests -p 'test_hydro*.py' -v

## Engine findings

OLDIO first populated stack only. Global node coverage, partition overlap, time, completion and fatal checks included. Equal node-time RMS, depth-averaged horizontal vector norm. Synthetic cases have no surface-current interpretation.

* Annulus, 130 nodes, 108 quads. Fit the linear radial shallow-water response for depth kr, k=1.67/10160. Solve Z''+2Z'/r+ω²Z/(gkr)=0 with zero derivative at 60960 m and 0.3048 m elevation amplitude at 152400 m, ω=0.0001405257 rad/s. Velocity amplitude −gZ'/ω in sine quadrature. Outer 0.13472 m/s agrees approximately with imposed components. Score days 4–5 of 480 outputs, allowing ramp and transient decay. Elevation RMSE 7.91 mm, vector 0.00378 m/s, largest fitted amplitude error 4.82 mm, absolute phase offset 372 s. Linear comparator only. Nonlinearity, spin-up, open-boundary flux closure and reflection remain unquantified.
* Closed bowl, 58,141 nodes, 115,600 triangles, g=9.81. Every node agrees with d=1−(r/1500)² and initial η=0.25−0.5625(r/1500)² within 5.34e−9 and 5.54e−10 m respectively. Zero drag and Coriolis. Discard COMP.m geometry. Radial dilation B=b²=1.025−0.225 cos(√(8g)t/1500) gives H=1/B−(r/1500)²/B² and u=x B'/(2B) for position vector x. Compare elevation on common wet support, velocity on union with dry side zero, analytical wet H>0.001 m. Wet duration MAE uses analytically switching nodes and sampled occupancy. Max area disagreement uses triangle thirds. Volume uses these same weights with clipped wet nodal depths relative to the initial clipped field. Mechanical energy uses nodal depth, bed potential relative to zero stage and depth-mean kinetic energy. These are independent reconstructions. Reconcile with native element/flux ledgers before attributing drift to the solver.
* Lake uses the same dry banks with zero initial elevation, 600 s, 100 records. Maximum wet elevation 6.87e−15 m, peak speed 8.67e−13 m/s, maximum fractional volume deviation 1.11e−15, no wet disagreement. Short equilibrium control only.

| Moving bowl, 5280 s | η RMSE mm | vector RMSE m/s | wet duration MAE s | peak absolute ΔV % | final ΔV % | final energy / initial |
|---|---:|---:|---:|---:|---:|---:|
| 3 s, every 6 s | 8.425 | 0.08783 | 85.0 | 1.156 | +0.988 | 0.891 |
| 3 s, every 30 s | 8.429 | 0.08797 | 90.6 | 1.155 | +0.988 | 0.891 |
| 1.5 s, every 30 s | 10.137 | 0.10734 | 144.7 | 0.480 | +0.175 | 0.809 |

Halving dt improved reconstructed volume but worsened other diagnostics. Peak wet area mismatch rose from 278345 to 400239 m² at matched cadence. No demonstrated convergence. Next separate shoreline and interior velocity errors, inspect wet/dry fronts, compare native volume and energy budgets, refine space and time independently. Retain compound and frictional channel tests.

| Case | wall s | CPU % | GNU time max RSS KiB | output directory bytes |
|---|---:|---:|---:|---:|
| Annulus | 1.563 | unknown | unknown | 3439954 |
| Original bowl | 238.655 | unknown | unknown | 2720444807 |
| Lake | 18.15 | 394 | 228168 | 346284361 |
| Half dt | 461.45 | 399 | 312064 | 577828332 |

Original times from mirror logs. GNU time on MPI launch is not aggregate concurrent memory. No regional cost extrapolation.

## Survey and mesh

Rechecked 37500 unique native cells and 55351066 valid pixels. [EA catalogue and attribution](https://environment.data.gov.uk/dataset/77e6f743-d708-4909-a80f-9510b7dbaa16) gives Newlyn heights here, OSGM15, feathered overlap and bilinear gap filling. [Index definitions](https://environment.data.gov.uk/KB6uNVj5ZcJr7jUP/ArcGIS/rest/services/SurfZone_DEM_2019_Extents/FeatureServer/0). OGL listed. © Environment Agency copyright and/or database right 2019. All rights reserved. Check applicable regional statements, source rights and derived distribution before publishing. GPKGs have years, no exact acquisition dates or per-pixel uncertainty. 1985 features across 15 tiles include 532 EA multibeam (2011–13 and 2018), 461 EA LiDAR (2016–18), 992 void fill (year 0, blank provider). Counts are not area. Keep maps, metadata, meshes and raw inputs private.

PR73 1f5cac1d09b32d668ac9ffada6e84dff6201a474 registration from docs/hydro-brightlingsea.md. Inverse UTM 31N to BNG used OSGB36 to WGS84 (6) inverse locally. Check OSTN15 sensitivity before precision work. Source areas use transformed corners, independent polygon unions. Overlaps possible. All five rectangles have finite 2 m target centres. Inspect approaches.svg, colne.svg, creek.svg, sonar-bank.svg, bank-bank.svg and qa.json in local output.

* Sonar window row 124 col 239, 3×4 cells, SW 362800 E 5740300 N. 30000 centres, 2012 EA multibeam index across footprint, no indexed fill. 336 nodes, 600 triangles at 20 m. Channel window 123/238 has some fill despite complete samples.
* Bank window 124/238, 4×7 cells, 70000 centres, about 2661 m² indexed fill and 1.37 m² outside polygons. Geometry stress test only. 10 m strips wherever a 20 m strip reaches −1 m, otherwise 20 m. 1640 nodes and 3120 triangles, minimum angle ≥26.56°. One matching component at each of −1,0,+1 m ODN. Peak absolute storage errors at 20/adaptive/10 m are 0.201/0.162/0.042%. Worst section area errors 0.715/0.327/0.108% across four east-west centre rows and three stages. Survey vs adaptive stage band area 18144 vs 18336 m². Lowest S–N four-connected path crest −11.172 vs −11.146 m. These are sampled diagnostics, with edge replication and a single diagonal orientation. They cannot exclude local shortcuts or certify hydraulic control.
* West 124/237 and bend 130/235 lose wet components at −1 m. All three spacings rejected. Keep these regression cases. The selected patch is outside parts of the race area. No venue-wide coverage claim.

## Offshore proposal and decision

Discard rectangular cuts for dynamics. Extend both estuaries through shared approaches, close on surveyed high ground and place upstream flow sections above tidal influence with measured discharge. Screen two nested seaward arcs across open Essex coastal water beyond the mouths, separated by at least two parent cells. Exclude shoals, mixed land stencils and unverified depth joins. Require continuous wet support at low water, compatible offshore bathymetry, along-arc resolution 100–300 m and gauge-derived spatial MSL above ODN. No specific arc approved. Compare SCHISM-native time histories for elevation and normal transport with true EN rotation, radiation and sponge sensitivity. Test incident/reflected energy for ≥3 cycles (<1%), section transport, sources and storage closure. No mean-only shortcut or constant LAT correction.

Hold G2–G5. No calibrated friction, held-out gauges or three spring/neap ADCP sites, Copernicus skill comparison, harmonic delivery or surface conversion. Production and ADMIRALTY remain unchanged. Request independent review before geographical dynamics.
