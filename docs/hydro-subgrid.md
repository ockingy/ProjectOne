# Experimental SurfZone sub-grid storage (ODN)

The owner supplied ten original SurfZone 2019 ZIPs. Each contains a 2 m
EPSG:27700 elevation raster and source-index GeoPackage. Keep these local
and do not commit large source files or derived survey arrays to public GitHub
until attribution/licensing and redistribution review. Some source polygons
identify filled voids. The data is not a completely direct survey.

## Reproduce locally

Use the reviewed comparison archive sailhack_surfzone_100m_ODN.npz
created during the first survey audit (the baseline LAT values and OSM
coastal context are used only for coverage diagnostics; not combined with ODN).
Run from repo root with numpy, rasterio, pyproj, and the original ZIP files:

    python data/hydro_subgrid.py --baseline /path/to/sailhack_surfzone_100m_ODN.npz --archives /path/to/tiles/*.zip --out out/hydro-subgrid

Local actual run: numpy 2.3.5, rasterio 1.5.0, pyproj 3.7.2.
CI only runs synthetic tests; uploaded source archives are not in GitHub.
Output: subgrid-ODN.npz and subgrid-report.json. The latter contains source
archive and raster checksums and limitations. Source-index GeoPackages
remain in the original ZIPs.

## Geometry

Grid north, south-to-north rows, EPSG:32630, origin 598500/5614000,
429 x 222 cells, spacing 100 m. Each cell has 50 x 50 target sample centres.
A shared inverse transform into the 2 m native grid is approximated bilinearly
on 100 m corners, checked against the exact transform at four interior points
per cell (1 cm coordinate agreement at those checks, not survey accuracy).
Half-open native tile boundaries prevent double counting at seams.
The calculation is sampled, not exact area integration. No interpolation
across unknown elevations. Native pixel provenance and dates are not yet
filtered in the storage curves.

At 17 uniform hypothetical levels from -4 to +4 m ODN (0.5 m steps):
wet_count = count of valid samples with elevation < level;
volume_m3 = sum(max(level - elevation, 0) * 4 m²) over valid samples.
Neither quantity implies a connection to the sea. Missing samples add no
known area or volume and are not assumed dry or filled. Only cells with
>=2250 valid samples are eligible for summary statistics. No scaling to
100% coverage. A separate count array distinguishes absence from zero wet area.
For equal observed area, the coarse approximation uses the cell mean.

## Actual local results

Ten original tiles; 17,228 cells with any coverage; 16,258 with >=90% coverage
(16,058 with 100%). 460 eligible cells are in the projected rectangle outside
the geographic venue bounds; these storage totals are the surveyed footprint
within the rectangle, not a total for the Solent tidal basin. 255 formerly
missing LAT cells outside mapped land have >=90% ODN survey coverage.
At -2 m ODN: 79.771160 km² below level, 641 partially wet cells.
At 0 m ODN: 88.314636 km² below level, 805 partially wet cells; using only
mean elevations gives 87.622852 km² over the same eligible samples.
At +2 m ODN: 94.500976 km² below level, 1,326 partially wet cells.
Compressed scientific output 768,937 bytes in the local run.

Example complete cell row 112, column 229 (50.766290 N, 1.277779 W):
mean +2.6303 m ODN, but 1194/2500 samples below 0 m ODN, 4776 m²
and about 5871 m³ geometric storage at that level.
A single mean elevation incorrectly gives zero storage at that level.
This example illustrates storage geometry only: it is not evidence that
all portions of the cell will be connected to the sea.

## Release gates

ODN and LAT are not merged. Still need datum reconciliation, provenance
and survey-date checks, missing coastal tiles, hydraulically connected
wetting and drying, face cross sections / conveyance, wider model domain,
boundary forcing and independent hydrodynamic validation. No production
updates, customer publishing, navigation or safety claim.
