# Brightlingsea research solver pilot

Extends PR72's shared research tools to the Brightlingsea / Colne / Blackwater
venue (regional seabed and survey coverage in PR73, shared subgrid processing
in PR70). No production update or live forecast release.

## Actual cross sections

Native EA SurfZone 2019 2 m rasters from the owner's 15 ZIPs. Use
python data/hydro_sections.py /path/to/extracted/rasters /path/to/output --venue brightlingsea.
Transects selected for survey coverage and visible channel geometry. They
are illustrative cuts, not surveyed hydraulic control sections or solver faces.
All heights ODN; missing segments excluded, not filled.

| Transect | Length m | Known length m | Area at -2 m ODN | Area at 0 m ODN | Area at +2 m ODN |
|---|---:|---:|---:|---:|---:|
| Colne near Brightlingsea | 3501.24 | 3271.29 | 2011.90 | 4384.80 | 7933.87 |
| Lower Colne | 3501.24 | 3465.24 | 3289.73 | 8118.03 | 13560.47 |
| Inner Blackwater | 5001.71 | 5001.71 | 5056.61 | 8942.89 | 14078.96 |

Areas in m², 5877 valid sample positions total. Integrate adjacent valid
segments only; no connection to sea or actual tidal stage implied.
Raw local profiles and datum diagnostic retained outside public GitHub.

## Datum

2834 paired submerged cells, median ODN minus LAT -2.36967 m,
centred RMSE 1.29245 m. 5th and 95th percentiles -3.70662/+0.34696 m.
Large spatial variation, differing data resolution and provenance.
Do not apply a constant correction or borrow a Solent correction.
A reviewed spatial transformation to a common vertical datum is required.

## Successful forcing and numerical workflow

Run https://github.com/ockingy/ProjectOne/actions/runs/48779935290:
tests, Brightlingsea bed, and forcing all succeeded. Earlier run
48779757469 failed boundary mapping because pyproj was absent; fixed
with pinned pyproj 3.7.1 in both forcing jobs.

Copernicus NWSHELF_ANALYSISFORECAST_PHY_004_013, Aug 1–2 2026 UTC,
bbox 0.45,51.45,1.65,52.10; 48 x 40 source grid, 97 native 15-minute
zos timestamps, 25 hourly barotropic ubar/vbar timestamps.
Candidate cuts in UTM zone 31N, 1 km spacing:
west 1/52, east 52/52, south 55/63, north 6/63 accepted.
114/230 candidates accepted, 116 excluded due to missing/land neighbours.
Hourly currents interpolated to 15-minute timestamps, not native 15-minute
barotropic data. Raw sea surface reference is model geoid.
Candidate cuts are not yet final open boundary faces; northern/western
coverage highlights need for a wider, wet-domain mesh design.
Artifact 16521405835 (raw NetCDF and candidate boundary arrays).

Actual EMODnet LAT seabed smoke test: 33,709 active cells; 60 s resting
equilibrium mass residual zero, peak spurious velocity 5.03e-15 m/s.
120 s artificial disturbance, 89 steps, residual -4.77e-7 m³.
Reflecting artificial walls and cell representative elevations only;
no real boundary forcing or subgrid hydraulic coupling. No tide accuracy
claim. Artifact 16521325006.

## Independent observation search and benchmark lead

EMODnet Physics returned zero matching platform records in the expanded
bbox (HTTP 404 with explicit no matching rows). This does not prove
measurements are absent elsewhere. No independent current validation.

Useful model-design reference: MTS-CFD, Blackwater and Colne Estuaries -
Hydrodynamics Model Validation:
https://claws-scot.github.io/docs/validation_reports/Blackwater_and_Colne_Estuaries_Hydrodynamics_Model_Validation.pdf
Describes a TELEMAC-3D model over a wider Essex coastal region with
freshwater and weather forcing. Its 9–23 June 2023 comparisons use UKHO
Admiralty Total Tide harmonic/model predictions, not raw independent ADCP
measurements. Treat as a potential model-to-model benchmark only. Check
data and software rights; no licensed data copied. BODC current meter
archive and MEDIN discovery remain possible routes for field records.
No paid data or accounts authorised.

## Next gates for both venues

Common datum, connected subgrid storage and face conveyance, wider model
domain and actual open faces, real forcing with spin-up and calibration,
independent depth-averaged current and water-level data, surface-current
assessment and production performance. Keep existing predictions unchanged.
