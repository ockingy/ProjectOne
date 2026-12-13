# Local SCHISM sensitivity runs · 13 December 2026

**Research only. Do not release as a forecast.** The owner requested continued work without waiting for Claude. The previous hold remains relevant to production. The local runs below test geographic response to observed stages on cut domains. No production code, raw data, outputs or published forecast were changed.

## Results and limitations

Both four-rank SCHISM v5.11 OLDIO cases completed a 1 h start check and a 40 h historical run. Start 11 December 2026 04:00 UTC, 30 s step, output every 900 s. Brightlingsea has 18,816 nodes and 35,170 triangles. The central/eastern Solent cut has 19,611 nodes and 38,288 triangles. This experiment uses 50 m square spacing with triangular faces in British National Grid and no variable refinement. At this spacing narrow channels and sills can be lost. Survey input uses complete 10 m blocks of original EA SurfZone elevations followed by a 20 m mean around each node. No elevations were added in gaps. Existing source infill and lidar limitations apply.

The Brightlingsea opening uses EA Clacton Pier E24861 recorded heights as a proxy across a southern cut. The Solent cuts use Cowes E15040 in the west and Portsmouth E71839 in the east. All feeds report mAOD, assumed consistent with the local ODN surveys. No chart datum offsets. Station locations differ from boundary positions. Observations include residuals, 15 minute means at Portsmouth and instantaneous samples elsewhere. Openings use the longest continuous section deeper than 2.25 m on each selected cut. Other edges are closed, including artificial upstream limits and survey gaps. No river discharge, wind forcing, verified offshore transports or calibration. Drag coefficient 0.0025 and constant Coriolis 0.000114 per second are trial assumptions. Smooth startup over two hours in addition to the engine ramp. Excluding 12 h does not establish spin-up convergence.

Brightlingsea export has 113 frames through 12 December 20:00 UTC. There were 4,384 distinct displayed cells, 1,627 to 4,379 per frame. Peak retained speed 5.01 m/s needs investigation. At the nearest mesh node deeper than 1 m to the Colne Barrier gauge E24323 (29 m away), the 113 paired levels had +1.64 m mean bias, 1.92 m RMS error and correlation −0.020. This failed check could involve disconnected wet areas, gauge representativeness and the artificial upstream closure. Investigate these separately. No current validation. No eligible cells within 300 m of the upper creek checks at 1.040/51.806, 1.055/51.810 and 1.064/51.815. Do not span these gaps with drawn currents.

SailHack-Local.html reuses the client map. Arrows show volume-weighted depth means from native SCHISM output. For each 50 m footprint require both wet elements, wet vertices deeper than 5 cm and four-neighbour connection to the opening through fully supported squares. Exclude mapped land centres, a 200 m strip at outer coordinate limits and 500 m near open nodes. Convert grid directions using geodesic grid north. Retain signed components to 1 mm/s and separate missing sentinel. The 100 m button subsamples 50 m centres. Zoom may thin further. The background shows bed relative to static zero ODN. Model level and mean depth appear on cell selection. The mocked canvas test checked 44,656 displayed speeds across all Brightlingsea frames against the exported vectors. No claim of field accuracy or browser visual acceptance.

## Reproduction

From the parent workspace use the same pinned Ubuntu dependencies, private input paths, binary and baseline Test_ParaBowl_v511 namelist as in hydro-checkpoint-a.md. Keep all generated data private. Save the EA flood-monitoring API JSON responses in preview-check/STATION.json for each station above and E24323. Use the measure ending STATION-level-tidal_level-i-15_min-mAOD or replace i with Mean for E71839. Require a continuous UTC series covering 11 December 04:00 to 12 December 20:15 inclusive. The rolling API response changes with time. Preserve original acquisition files. See [EA API](https://environment.data.gov.uk/flood-monitoring/doc/reference) and the source and licensing notes in hydro-two-venue-review.md.

    export PYTHONPATH="$HOME/sailhack-hydro/deps85/usr/lib/python3/dist-packages:Hydro85/data:Hydro85/tools/hydro"
    export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
    python3 Hydro85/tools/hydro/pilot_survey.py ~/sailhack-hydro/pilot90
    python3 Hydro85/tools/hydro/pilot.py brightlingsea b40 --hours 40
    python3 Hydro85/tools/hydro/pilot.py solent s40 --hours 40

Only for new cases, enter each generated folder under ~/sailhack-hydro/pilot90 and run the following. Existing output directories must be preserved.

    /usr/bin/time -v -o resources.txt mpirun -np 4 ~/schism/build/bin/pschism_OLDIO_TVD-VL > run.log 2>&1

Return to the workspace. Existing completed runs can be exported without re-running the model.

    python3 Hydro85/tools/hydro/pilot_export.py b40 preview-check/b40.json
    python3 Hydro85/tools/hydro/pilot_export.py s40 preview-check/s40.json
    cd Hydro85
    node tools/hydro/build.mjs
    node tools/hydro/smoke.mjs ../SailHack-Local.html

The builder enables Solent only if the separate export exists. The optional --small switch prepares 3–4 December sensitivity inputs. Those runs have not been verified. No current-time or astronomical playback is supported. Resolve survey gaps, boundary selection, numerical convergence, native volume and transport checks, independent level and current errors, and regional rights before release.
