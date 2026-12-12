# Hydro survey pilot — Calshot (development only)

This branch is stacked on PR69. The working 100 m EMODnet LAT customer pack
is unchanged. No app, R2, production tide or licence changes.

## Actual acquisition results

- WCS GetCapabilities and DescribeCoverage identified numerical elevation
  coverage 77e6f743-d708-4909-a80f-9510b7dbaa16__SurfZone_DEM_Elevation_2019.
- WCS GetCoverage returned HTTP 429 on run 48762337929. Do not repeatedly retry.
- The Defra survey tile catalogue search around longitude -1.32, latitude
  50.82 returned the 2019 2 m SurfZone tile **SU40se**. Its advertised ZIP
  download returned HTTP 404 on run 48763203431. This does not prove the tile
  is unavailable to a browser or that the data itself is invalid.
- Six synthetic tests passed in run 48763203431, including raster
  orientation, explicit nodata, coverage threshold and datum safeguards.
  No real 2 m raster or absolute validation result was produced.

## Manual download fallback (one tile only)

1. Open https://environment.data.gov.uk/survey (Defra survey download).
2. Search for Calshot, Hampshire. Open Download; draw a small polygon around
   Calshot at approximately 50.82 N, 1.32 W; choose Get available tiles.
3. Choose the numerical SurfZone DEM product, year 2019, resolution 2 m,
   grid tile SU40se. Download that tile only; preserve the original ZIP and
   accompanying metadata. Do not select hillshade or a screenshot.
4. Save the corresponding source-index metadata if available; it identifies
   source survey dates, LiDAR/sonar/interpolation and region attribution.
5. Share the ZIP with the scientific development workspace, not the public
   GitHub repository. Inspect metadata and licences before redistribution.

Source: https://environment.data.gov.uk/dataset/77e6f743-d708-4909-a80f-9510b7dbaa16
Survey index: https://environment.data.gov.uk/explore/9f0fa3fc-a860-4729-adc9-47fe53f658d0?download=true
The official source is a 2 m EPSG:27700 DEM in metres relative to ODN, with
regional acknowledgements required under the Open Government Licence.
A 2019 composite may contain older or interpolated survey values. A
positive contributing count or newer resolution is not independent validation.

## Running the code

Install numpy, pyproj, contourpy and rasterio using the workflow versions.
Normal development pushes run tests only; they do not call either provider.
One deliberate live test can be invoked on the development branch using the
explicit commit-message marker [survey-download] (do not use on routine
commits). Manual workflow dispatch is subject to GitHub's default-branch
workflow availability. Live mode uses the tile catalogue and one tile.
Run from repository root:
```sh
python -m unittest discover -s tests -p test_hydro_survey.py -v
python data/bathymetry.py --venue solent
python data/hydro_survey.py --source tile
```
The separate WCS route is retained for later use but should not be retried
while rate limited. Local import avoids the network for the survey file:
```sh
python data/hydro_survey.py --source local --raster /path/to/tile.tif --metadata /path/to/reviewed-survey.json
```
The developer supplies the reviewed metadata JSON after examining the archive;
required fields: source exactly "EA SurfZone DEM 2019", vertical_datum ODN,
positive up, units m, licence https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/,
credit, url and sha256 of the actual TIFF. Never invent or assume those fields
for an unidentified raster. Keep original bytes, survey index and metadata.

## Interpretation and release gates

The comparison samples at 10 m onto the existing 100 m grid; it is approximate,
not an area-weighted 2 m calculation. It reports coverage and relative shape,
excluding cells with less than 90% survey samples. Centred differences can
still include spatial datum variation. No absolute depth error is calculated
without an independently reviewed spatial datum offset; no such offset is
currently supplied to the CLI. ODN, LAT, chart datum and local MSL differ.
Check for shared input survey lineage before claiming independent validation.
UKHO VORF is a candidate transformation; NTSLF port offsets alone are not a
valid spatial transformation. A separate UKHO recent survey with an explicit
LAT reference is another candidate for absolute comparison.
No merge of these elevations into the customer pack or solver until the
datum, lineage, licence and accuracy gates are passed.
