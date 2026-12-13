# Local SCHISM sensitivity runs · 13 December 2026

**Research only. Do not release as a forecast.** The owner requested continued work without waiting for Claude. The previous hold remains relevant to production. The local runs below test geographic response to observed stages on cut domains. No production code, raw data, outputs or published forecast were changed.

## Results and limitations

Both initial four-rank SCHISM v5.11 OLDIO cases completed a 1 h start check and a 40 h historical run. Start 11 December 2026 04:00 UTC, 30 s step, output every 900 s. Brightlingsea has 18,816 nodes and 35,170 triangles. The rejected original central/eastern Solent cut has 19,611 nodes and 38,288 triangles. The initial experiment uses 50 m square spacing with triangular faces in British National Grid and no variable refinement. At this spacing narrow channels and sills can be lost. Survey input uses complete 10 m blocks of original EA SurfZone elevations followed by a 20 m mean around each node. No elevations were added in gaps. Existing source infill and lidar limitations apply.

The Brightlingsea opening uses EA Clacton Pier E24861 recorded heights as a proxy across a southern cut. The Solent cuts use Cowes E15040 in the west and Portsmouth E71839 in the east. All feeds report mAOD, assumed consistent with the local ODN surveys. No chart datum offsets. Station locations differ from boundary positions. Observations include residuals, 15 minute means at Portsmouth and instantaneous samples elsewhere. Openings use the longest continuous section deeper than 2.25 m on each selected cut. Other edges are closed, including artificial upstream limits and survey gaps. No river discharge, wind forcing, verified offshore transports or calibration. Drag coefficient 0.0025 and constant Coriolis 0.000114 per second are trial assumptions. Smooth startup over two hours in addition to the engine ramp. Excluding 12 h does not establish spin-up convergence.

Brightlingsea export has 113 frames through 12 December 20:00 UTC. There were 4,384 distinct displayed cells, 1,627 to 4,379 per frame. Peak retained speed 5.01 m/s needs investigation. At the nearest mesh node deeper than 1 m to the Colne Barrier gauge E24323 (29 m away), the 113 paired levels had +1.64 m mean bias, 1.92 m RMS error and correlation −0.020. This failed check could involve disconnected wet areas, gauge representativeness and the artificial upstream closure. Investigate these separately. No current validation. No eligible cells within 300 m of the upper creek checks at 1.040/51.806, 1.055/51.810 and 1.064/51.815. Do not span these gaps with drawn currents.

SailHack-Local.html reuses the client map. Arrows show volume-weighted depth means from native SCHISM output. For each 50 m footprint require both wet elements, wet vertices deeper than 5 cm and four-neighbour connection to the opening through fully supported squares. Exclude mapped land centres, a 200 m strip at outer coordinate limits and 500 m near open nodes. Convert grid directions using geodesic grid north. Retain signed components to 1 mm/s and separate missing sentinel. The 100 m button subsamples 50 m centres. Zoom may thin further. The background shows bed relative to static zero ODN. Model level and mean depth appear on cell selection. The mocked canvas test checked 578,574 displayed speeds across four runs against the exported vectors. No claim of field accuracy or browser visual acceptance.

## Reproduction

From the parent workspace use the same pinned Ubuntu dependencies, private input paths, binary and baseline Test_ParaBowl_v511 namelist as in hydro-checkpoint-a.md. Keep all generated data private. Save the EA flood-monitoring API JSON responses in preview-check/STATION.json for each station above and E24323. Use the measure ending STATION-level-tidal_level-i-15_min-mAOD or replace i with Mean for E71839. Require a continuous UTC series covering 11 December 04:00 to 12 December 20:15 inclusive. The rolling API response changes with time. Preserve original acquisition files. See [EA API](https://environment.data.gov.uk/flood-monitoring/doc/reference) and the source and licensing notes in hydro-two-venue-review.md.

    export PYTHONPATH="$HOME/sailhack-hydro/deps85/usr/lib/python3/dist-packages:Hydro85/data:Hydro85/tools/hydro"
    export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
    python3 Hydro85/tools/hydro/pilot_survey.py ~/sailhack-hydro/pilot90
    python3 Hydro85/tools/hydro/pilot.py brightlingsea b40 --hours 40
    python3 Hydro85/tools/hydro/pilot.py brightlingsea bsmall --hours 40

Only for new cases, enter each generated folder under ~/sailhack-hydro/pilot90 and run the following. Existing output directories must be preserved.

    /usr/bin/time -v -o resources.txt mpirun -np 4 ~/schism/build/bin/pschism_OLDIO_TVD-VL > run.log 2>&1

Return to the workspace. Existing completed runs can be exported without re-running the model.

    python3 Hydro85/tools/hydro/pilot_export.py b40 preview-check/b40.json
    python3 Hydro85/tools/hydro/pilot_export.py bsmall preview-check/bsmall.json
    cd Hydro85
    node tools/hydro/build.mjs
    node tools/hydro/smoke.mjs ../SailHack-Local.html

The builder enables Solent only with the separate sx40 export described below. The --small switch selects 3–4 December inputs. Use bsmall as the Brightlingsea case and bsmall.json as the separate pack. No current-time or astronomical playback is supported. Resolve survey gaps, boundary selection, numerical convergence, native volume and transport checks, independent level and current errors, and regional rights before release.

## Smaller range and sensitivity tests

The 3–4 December Brightlingsea run used the identical mesh, 04:00 GMT start on 3 December, 40 h duration and 12 h discard. This requires the corresponding E24861 and E24323 inputs. The Clacton range in the retained interval is 3.385 m versus 3.806 m for 11–12 December. These are observed ranges including residuals. The date switch keeps clock time and does not synchronise tidal phase. There were 4,355 distinct eligible cells, 1,579 to 4,352 per frame, with a peak speed of 5.51 m/s. The comparison node at the Colne Barrier remained dry in the exported interval. The same three Flag Creek checks had zero support.

Run node tools/hydro/pilot-check.mjs ../preview-check/b40.json ../hydro-tides-local.json from the research checkout, and repeat with bsmall.json. This uses the nearest continuously supported cell within 75 m of each fixed test point. It locates water-level extrema inside a ±4-frame window around each printed event with an hour of context on both sides, rejecting edge peaks. At the lower Colne test point near 1.01 E, 51.80 N, the model was early by 22, 13, 22 and 18 minutes on 11–12 December, and by 10, 11, 20 and 2 minutes on 3–4 December. This is a timing diagnostic against predictions at another position. No timing corrections are applied. Current speed, direction, reversal and cross-channel gradients lack independent validation.

The initial Solent case s40 used the original cut and reached the velocity limit near its western endpoint. Exclude it from playback. A 4 h damped test sd4 (fully implicit elevation and viscosity coefficient 0.08) and a separate nodal averaging test sa4 also reached 10 m/s. A 3 h averaging case sa10 with a 10 s step peaked at 1.43 m/s. A revised cut across the strait (BNG easting 453000–461000, northing 91500–103500) moves the ends towards shallow banks. Case ss4 used averaging with 20 s steps for 4 h and reached 5.79 m/s at the western boundary. These comparisons change several variables and cannot establish convergence. Preserve all failed cases.

| Run | Wall seconds | CPU | GNU time peak RSS KiB | Output directory |
|---|---:|---:|---:|---:|
| b40 | 164.89 | 399% | 124744 | 143 MiB |
| bsmall | 186.50 | four ranks | 124432 | 137 MiB |
| s40 rejected | 291.07 | 399% | 129292 | 188 MiB |

## Solent result included in the replay

The revised 50 m case ss30 with a 15 s timestep, nodal averaging, viscosity and fully implicit elevation still reached the velocity threshold at 56,700 s, so the exporter rejected it. It took 528.30 s, 399% CPU and 130,300 KiB peak RSS. Neither rejected Solent run is loaded into the app.

The private Solent replay uses a **100 m** mesh on the revised cut. The sx4 four-hour startup test peaked at 0.81 m/s. The two 40 h experiments sx40 and sxsmall each have 6,235 nodes and 11,974 triangles, with a 20 s step, nodal averaging, fully implicit elevation and Laplacian viscosity coefficient 0.08. A trial drag increment of 0.06 times the squared fraction of the first kilometre remaining from the nearest open node damps boundary instabilities. Exclude centres within 1,100 m of these nodes. Damping can affect the entire solution. The Cowes and Portsmouth stage differences are proxies applied to artificial sections at other locations. No independent current observations, mass balance, reflection or convergence acceptance. Numerical survival is insufficient for racing predictions.

Both cases produced 113 frames on 3,916 unique cells each. The larger range case retained 3,670–3,916 cells per frame and reached 1.11 m/s, the smaller 3,706–3,916 and 1.07 m/s. Runtime 139.02 and 138.98 s respectively at 399% CPU. GNU time peak RSS 72,440 and 72,140 KiB. Each output directory used 64 MiB.

Use the same baseline environment as above with the two matching sets of EA gauge readings. Generate these two inputs and execute the solver as above from each new folder.

    python3 Hydro85/tools/hydro/pilot.py solent sx40 --hours 40 --step 100 --dt 20 --strait --average --damped --sponge
    python3 Hydro85/tools/hydro/pilot.py solent sxsmall --hours 40 --step 100 --dt 20 --strait --average --damped --sponge --small

After completion run from the parent workspace before building the HTML.

    python3 Hydro85/tools/hydro/pilot_export.py sx40 preview-check/sx40.json
    python3 Hydro85/tools/hydro/pilot_export.py sxsmall preview-check/sxsmall.json

The local review file is separate from SailHack-Target.html, which is still a design demonstration. The local replay contains no fictional vectors or coarse fallback. All 98 Ubuntu research tests passed. The app check used a mocked canvas and DOM. The in-app browser policy prevented direct visual verification of the file URL.

## Time-step sensitivity and race rehearsal

Repeated the larger-range historical cases for 40 hours each. Checked matching grid, drag, tide configuration, vertical grid and boundary heights byte for byte. Retained the original 15-minute output cadence and compared corresponding wet cell centres after the same 12-hour exclusion. Values are magnitudes of paired horizontal vector differences. Counts refer to cell and time pairs, which are correlated.

| Run | Seconds | Shared | Original only | Finer only | Median kn | P90 kn | Max kn | Above 0.4 kn | Stage RMS difference m |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Brightlingsea | 30 → 15 | 342006 | 481 | 18811 | 0.165 | 0.884 | 6.583 | 89319 | 0.141 |
| Solent | 20 → 10 | 432698 | 8 | 46 | 0.041 | 0.081 | 1.617 | 7 | 0.0022 |

The Colne comparison node touched an ocean-connected complete wet square in zero of 113 frames in each run. At 15 seconds the node was always dry. The original stage discrepancy remains a failed check. The display connectivity rule can exclude narrow partially wet elements. Examine the raw survey, channel cross sections and solver face connectivity before changing the grid or choosing any additional validation sites. Flag Creek has no support at the three upstream checks.

For reproduction rebuild the two original exports to record dt. Generate the following inputs, run the same solver command in each directory and then export and compare from the parent workspace.

    python3 Hydro85/tools/hydro/pilot.py brightlingsea b15check --hours 40 --step 50 --dt 15
    python3 Hydro85/tools/hydro/pilot.py solent sx10check --hours 40 --step 100 --dt 10 --strait --average --damped --sponge
    python3 Hydro85/tools/hydro/pilot_export.py b15check preview-check/b15check.json
    python3 Hydro85/tools/hydro/pilot_export.py sx10check preview-check/sx10check.json
    python3 Hydro85/tools/hydro/pilot_compare.py preview-check/b40.json preview-check/b15check.json preview-check/b40-delta.json
    python3 Hydro85/tools/hydro/pilot_compare.py preview-check/sx40.json preview-check/sx10check.json preview-check/sx40-delta.json

The builder checks the comparison against the SHA-256 digest of its base export. Delta readouts round up to hundredths of a knot and saturate at 2.54 kn. Amber arrows lack a pair or exceed 0.4 kn difference. Red arrows do not imply validation. Smaller-range cases remain unchecked. These comparisons cannot establish spatial convergence, mass balance, representative forcing or accuracy against independent measurements.

In SailHack-Local.html select a model cell A and a mark B. Adjust the sample GPS track, ground speed and assumed through-water tack speed under the chart. The rehearsal subtracts A's historical current for the water track and adds it once to each tack for projected laylines. This freezes the current across the leg and uses an illustrative 225° wind. No live position or forecast. The separate opt-in app preview in #91 uses existing AUTO estimates. All 99 Ubuntu tests and the four mocked canvas replay checks passed, including selected-cell direction and low-speed suppression. Live use remains blocked.
