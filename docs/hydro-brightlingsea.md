# Brightlingsea Hydro (development only)

Brightlingsea is an existing SailHack venue (Colne and Blackwater).
The 100 m regional EMODnet LAT pack was successfully generated in
https://github.com/ockingy/ProjectOne/actions/runs/48775707390 (nine baseline
tests passed, 61,397 bytes including pointer and contours). No publishing.
EPSG:32631; x0=338900, y0=5727900, 441 x 224 grid, south-to-north.
Bounds 0.67,51.69,1.30,51.88. 28,352 below-LAT cells outside mapped land,
5,357 possible intertidal cells, 2,440 unknown cells outside mapped land.
OSM mapped shoreline is not a verified solver land boundary.

## Uploaded SurfZone files — actual local results

15 original numerical 2019 2 m SurfZone ZIPs: TL80ne, TL90ne, TL90nw,
TL90se, TL90sw, TL91ne, TL91se, TM00ne, TM01ne, TM01nw, TM01se,
TM01sw, TM02se, TM02sw, TM11sw.
Every archive contains a 2500 x 2500 elevation TIFF and GeoPackage
source index. Native British National Grid EPSG:27700, ODN vertical datum
per published product. 55,351,066 valid native pixels (221.404264 km²
nominal coverage, including land); elevation range -16.1025 to +40.21 m.
1,985 source metadata features, not a measure of independent survey quality.
Source metadata includes sonar, survey years and merged/void-filled areas.
Keep original archives and indices locally; review source-specific
attribution, lineage and use rights before redistribution.

On the Brightlingsea UTM grid, sampled at 2 m using the checked shared
inverse transform (see PR70), 22,566 cells in the venue have some coverage,
21,126 have >=90%, 20,638 have 100%. 257 otherwise eligible cells outside
the geographic venue are excluded from the summaries. 1,505 of 2,440
previously unknown cells outside mapped land now have >=90% ODN samples;
they have NOT been merged into LAT. 2,834 submerged baseline cells compared:
median ODN minus LAT -2.36967 m, median-centred RMSE 1.29245 m. This is
a descriptive cross-source comparison, not a datum conversion or
independent accuracy assessment.

| Hypothetical level m ODN | Sampled area below level km² | Partially wet cells |
| --- | ---: | ---: |
| -2 | 28.034784 | 1435 |
| 0 | 52.185884 | 2859 |
| +2 | 96.753580 | 6000 |

Only observed samples in eligible cells within venue are summed.
Missing area not scaled up. No hydraulic connectivity assumed. Some
survey cells are land and some disconnected from the sea. These are not
actual inundation forecasts or whole-estuary water volumes.
The upload footprint is particularly useful for the inner Colne and
Blackwater; detailed outer estuary/offshore geometry remains incomplete.
Separate 2024 LiDAR point-cloud archives are not merged by this process.

## Reproduce after combining approved development branches

The shared processor and baseline helper are on PR70 (no duplicated code).
From a checkout including PR70 and this branch's venue workflow, install
numpy, pyproj, rasterio per hydro-survey workflow; build venue baseline:

    python data/bathymetry.py --venue brightlingsea
    python data/bathymetry_quality.py --venue brightlingsea
    python data/hydro_subgrid_baseline.py --pack out/bathymetry/brightlingsea --out out/brightlingsea/baseline.npz
    python data/hydro_subgrid.py --baseline out/brightlingsea/baseline.npz --archives /local/brightlingsea/tiles/*.zip --out out/brightlingsea/subgrid --venue-only

Raw user-provided surveys are not in GitHub, so CI checks synthetic inputs;
the real survey run was local. Keep the venue grid CRS in manifests.
Do not apply the Solent datum correction (none verified), or reuse Solent
Copernicus bounds for Brightlingsea. Need local datum transformation,
sub-grid hydraulic coupling, parent forcing on wider Thames-estuary domain,
independent field observations and model calibration before forecasting.
No live app or R2 changes.
