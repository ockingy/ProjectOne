# Both-venue physics refinement — 11 December 2026

Research only; extends PR72, not production. All six historical 24 h simulations
in run 48793683036 succeeded. Reuse the same downloaded parent forcing and
bed, changing Coriolis and resolution. Wind-stress momentum and spatial Manning
support implemented and tested synthetically; not forced by real wind or
calibrated sediment roughness in these runs.

| Venue | Grid m | Coriolis | Active cells | Parent vector RMSE kn | Parent SSH RMSE m |
| --- | ---: | --- | ---: | ---: | ---: |
| Solent | 1500 | off | 721 | 0.50625 | 0.26429 |
| Solent | 1500 | on | 721 | 0.49255 | 0.24943 |
| Solent | 750 | on | 2880 | 0.45412 | 0.21822 |
| Brightlingsea | 1500 | off | 587 | 0.38750 | 0.11337 |
| Brightlingsea | 1500 | on | 587 | 0.37383 | 0.12152 |
| Brightlingsea | 750 | on | 2342 | 0.38188 | 0.15805 |

Parent error uses 24 hourly interior-domain snapshots excluding initial state;
the mask and interior sample locations change with resolution, so this is not
a rigorous convergence test. All cases conserved volume with absolute final
mass residual < 0.000025 m³. 750 m runtime 31.68 s Solent, 37.51 s Brightlingsea.
No new physical detail in interpolated parent bed. Not a 750 m validated forecast.
Artifacts: Solent 16527022157, Brightlingsea 16526592552.

## Survey-only storage and shared faces

Local real data runs of hydro_face_geometry.py used previously calculated
2 m sampled storage grids and all 25 original numerical survey ZIPs.
Solent uses the baseline geographic mask, removing 460 eligible outside
venue cells. Brightlingsea storage already has the venue-only mask.
All 36,924 eligible storage curves satisfy the discrete derivative bounds
within 0.15 m² tolerance for float32 volumes. Both cells adjacent to a
face must have 2500 known samples; 50 paired strip positions are sampled
1 m each side using exact shared inverse CRS transform; keep only complete
faces. Use the greater of paired elevations as approximate sill, calculate
wet width, area and integral depth^(5/3) ds at 17 ODN levels (-4 to +4 m).

| Metric | Solent | Brightlingsea |
| --- | ---: | ---: |
| Eligible storage curves in venue | 15798 | 21126 |
| Fully sampled eligible cells | 15609 | 20638 |
| Complete east faces | 15283 | 20107 |
| Complete north faces | 15344 | 20027 |
| Positive opening faces at -2 m ODN | 15819 | 6083 |
| Positive opening faces at 0 m ODN | 17406 | 11284 |
| Positive opening faces at +2 m ODN | 18621 | 21710 |
| Partially open faces at 0 m ODN | 621 | 2475 |

Complete adjacent pairs are not proof of hydraulic connectivity within cells.
The strip factor is not calibrated conveyance/discharge. The data remains
ODN, separate from LAT and geoid. No coupling to operational solver.
Raw surveys and scientific face archives remain local. Command:
python data/hydro_face_geometry.py --subgrid /local/subgrid-ODN.npz --archives /local/tiles/*.zip --out /local/face
For Solent also provide --baseline /local/sailhack_surfzone_100m_ODN.npz
to reproduce the venue-only selection.

## First measured tide-gauge anomaly comparison

Run 48794421115 acquired 97 ODN 15-minute mean observations each from
Portsmouth and Harwich for 1–2 August 2026 UTC, via two dated Environment
Agency daily archive CSVs. Source raw, not BODC quality-controlled.
Artifact 16527745067. EA attribution: This uses Environment Agency tide gauge
data from the real-time data API (Beta).
Documentation: https://environment.data.gov.uk/flood-monitoring/doc/tidegauge

Local hydro_gauge_compare.py uses nearest active cell within 5 km and domain;
24 exact matched hourly timestamps after initialization. Compare demeaned
series only, not absolute heights, since geoid and ODN differ.

| Gauge | Grid m | Coriolis | Proxy distance km | Centred RMSE m | Correlation |
| --- | ---: | --- | ---: | ---: | ---: |
| Portsmouth | 1500 | off | 4.633 | 0.225 | 0.9936 |
| Portsmouth | 1500 | on | 4.633 | 0.282 | 0.9903 |
| Portsmouth | 750 | on | 4.216 | 0.242 | 0.9936 |
| Harwich | 1500 | off | 1.308 | 0.117 | 0.9948 |
| Harwich | 1500 | on | 1.308 | 0.196 | 0.9857 |
| Harwich | 750 | on | 1.358 | 0.209 | 0.9830 |

Results show preliminary tidal signal agreement but the added physics/refined
grid do not consistently improve gauge anomaly comparisons. No calibrated
or held-out accuracy, harbour collocation, absolute datum or current validation.
Do not tune against this single day then claim it as holdout. Harwich is not
Brightlingsea harbour. Need QC gauges, spring-neap periods, spatially matched
fine grid, ADCP measurements and known datum transformations.
Reproduce by extracting three GitHub artifacts into root/parent-solent,
root/parent-brightlingsea and root/gauges, then:
python data/hydro_gauge_compare.py --root /local/root --out /local/gauge-comparison.json

No spending authorised, no live updates. Next scientific gate is connected
subgrid volume and momentum closure, common datum and real open boundaries
for the survey-based 100 m domain. Parent-grid interpolation alone cannot
improve real bathymetry resolution.
