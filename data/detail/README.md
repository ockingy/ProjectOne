# Survey detail for SailHack

These are experimental terrain elevations, including dry land. Positive is up from Ordnance Datum Newlyn. They cannot give present water depth. Never use for navigation or as model inputs.

## December 2026 build (13 Dec rebuild)

Of 1,298 SurfZone ZIPs, 1,278 produced eligible cells, 19 lacked eligible samples and one lacked the survey source table. All 612 multibeam ZIPs (coastal and riverine) were processed and 473 had qualifying blocks. The parser discarded three malformed ASC entries whose cell count did not match the header (see excluded.log.txt). No incomplete rows were padded.

The 50 m grid contains 5,399,780 SurfZone cells and 54,892 additional multibeam cells in 1,340 tiles (195 pages). Counts in coverage.csv are for overlapping venue bounding boxes, including areas above ODN and inland boxes. They do not measure water coverage. The grid can also be viewed outside venue boundaries. Blank areas may include channels narrower than 50 m.

The rebuild reproduces the 12 Dec build exactly for every input it shared: 890 of 891 SurfZone tiles and all 264 multibeam ZIPs give identical audit records, and 897 of the 900 earlier tiles are byte-identical. Three tiles changed by a handful of cells because newer multibeam surveys now fill them. No earlier cell was lost.

multibeam.py is a Python port of multibeam.ps1 with the same block rules (100 x 100 half-metre cells, at least 9,000 known, mean rounded half to even). It gives identical rows to the PowerShell reader on all 264 earlier ZIPs. Either can be used.

overview.py then writes the 250 m overview (survey50/overview_<hash>.json and app/survey-overview.js) that the map shows when zoomed out across the UK. Rerun it after every bundle.

Use a fresh working directory with Python 3.12, Pillow, NumPy and PowerShell 7.5. Run surfzone.py with the source directory as its argument, run multibeam.ps1 with the same argument, then run bundle.py. Move survey50 into the site root, survey-index.js into app and the audit outputs here. Update the regression counts after review. The reference run used the PowerShell parser. Each ZIP is processed independently, so the order of exclusion messages can vary.

Each page covers up to 20 km square and groups 5 km tiles with WGS84 corners and deflated little-endian int16 decimetres, north row first. -32768 indicates missing data. The browser verifies the page hash prefix. Each 50 m block requires at least 90% valid input values. Multibeam only fills holes, preferring later dated surveys among overlapping multibeam blocks. The OSGB36 Helmert conversion and tile affine are approximate. Contours stop at missing samples, ambiguous saddles and tile edges. Existing venue packs remain the offline fallback. The browser fetches visible pages on demand. At broad scales it falls back to the venue view.

sources.json records grid origin, contributors, eligible count, negative count and TIFF and metadata SHA-256 for each SurfZone tile. Multibeam entries record ZIP SHA-256 and qualifying blocks before overlap removal.

## Credits

SailHack derivatives of [EA SurfZone 2019](https://environment.data.gov.uk/dataset/77e6f743-d708-4909-a80f-9510b7dbaa16) and [EA Multibeam Bathymetry](https://www.data.gov.uk/dataset/52b3a813-69c6-4b6f-8684-fd0bdc4aa71b/multibeam-bathymetry) under the [Open Government Licence v3](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

© Environment Agency copyright and/or database right 2019. All rights reserved.

Data/image courtesy of the Channel Coastal Observatory. Data available under New Forest District Council.

Data/image courtesy of the Northeast Regional Coastal Monitoring Programme. Data available under Scarborough Borough Council.

Data/image courtesy of the East Riding of Yorkshire Coastal Monitoring Programme. Data available under East Riding of Yorkshire Council.

Data/image courtesy of the Southwest Regional Coastal Monitoring Programme. Data available under Teignbridge District Council.

Data/image courtesy of the Northwest Regional Coastal Monitoring Programme. Data available under Sefton Council.
