# Local Colne survey coverage audit

PR85 adds data/hydro_colne_audit.py. Run it with Python 3, NumPy and
Rasterio using the existing 15-path inventory. It reads one bounded ZIP
and raster at a time without modifying original files or extracting them
to disk. Output must be a new path.

    python data/hydro_colne_audit.py /path/to/sailhack-tile-inventory.txt /path/to/sailhack-colne-audit.zip

The small ZIP contains coverage.json (tile-level statistics and limits)
and coverage_100m_bng.csv (37500 native 100 m cell records, including
unknown and partial cells, raw elevation bounds and sample counts below
-1, 0 and +1 m). It validates native EPSG:27700 horizontal registration,
2 m pixels, 2500x2500 float32 rasters with declared no-data, and unique
target names and spatial origins. A missing metadata companion is
reported; presence does not establish datum, source quality or rights.

Local synthetic checks in the development environment (NumPy 2.3.5,
Rasterio 1.5.0): masked four-block fixture passed; end-to-end fixture of
15 generated raster ZIPs passed, including 37500 CSV rows, 15 fully
unknown cells and 37485 complete cells. Synthetic metadata entries
were placeholders, not validated GPKGs. The real archive has not been
read here and GitHub CI was not dispatched.

Next inspect the owner's compact coverage report. Native BNG cells are
not the UTM 31N reporting grid; do not feed their indices directly to
hydro_colne_mesh.py. Choose a candidate patch with good native support,
then use the registered UTM sampler and actual metadata, connectivity
and cross-section QA. Unknown is not land or dry. Do not approve ODN,
licensing, tidal forcing, or a geographical model from this audit alone.
No changes to the app or deployment.

## Owner's completed local audit — 12 December 2026
The uploaded sailhack-colne-audit.zip contains coverage.json and
coverage_100m_bng.csv. Inspected the returned summaries and verified
37500 CSV rows with unique native BNG cell coordinates and a valid
pixel sum of 55351066 matching the JSON totals. All 15 rasters passed
the audit's registration checks and each had one metadata companion.
Of 93750000 possible native 2 m samples, 55351066 are valid (59.04%).
There are 21093 complete, 1724 partial and 14683 empty 100 m blocks.
The native sampled area is about 221.40 km², not necessarily water.
Near the pilot area, TM01ne has 96.96% valid samples, TM01se 65.23%,
and TM00ne 7.29%. This demonstrates substantial spatial variation;
no whole-domain completeness claim. The raw-elevation summaries do
not certify ODN, source provenance, wet connectivity or licensing.
Next run locally: inspect GPKG metadata, use the CSV to select candidate
fully surveyed patches in the Colne near Brightlingsea, verify in UTM
31N with the existing registered sampler, and review topology and
cross sections before choosing actual boundaries. Separately verify
the historical analytic benchmark using the real input dimensions.
The audit ZIP and raw survey data remain local. No production change.
