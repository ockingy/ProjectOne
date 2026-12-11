# SailHack Hydro: seabed geometry prototype

This is a development-only pack generator. No live application, service worker,
Cloudflare Worker or tide algorithm changes are included.

## Run
From the repository root in a Python virtual environment:
```sh
python -m pip install numpy pyproj
python -m unittest discover -s tests -p test_bathymetry.py
python data/bathymetry.py --venue solent
```
Open out/bathymetry/solent/preview.html locally after successful generation.
Verify the ERDDAP variable names, coordinate ordering, flag definitions,
source licence and datum against the provider metadata before publishing.
Live retrieval has not been tested by the author of this prototype.

## Contract
manifest.json defines the projected grid, row ordering, source, attribution,
datum, quantisation and compressed file hashes. Elevation is signed metres
relative to LAT (positive up), encoded in little-endian signed int16 at 0.1 m.
-32768 is unknown, not zero. Quality is uint8, with 255 unknown.
Rows are south to north, columns west to east. Cell centres are at origin
plus (index + 0.5) * 100 m. Gzip files are independently downloadable.
A nearest-source resample does not create new measured detail.

## Next integration
- Verify real source and compare against independent surveys. Keep source-native
  data for scientific modelling; preserve provenance and native resolution.
- Add higher-resolution openly licensed UKHO/CCO surveys after datum harmonisation.
- Keep permanent land, intertidal areas and unknown data distinct.
- Publish static, versioned packs to R2 only after validation; use atomic manifest
  updates and checksums. Add a separate depth toggle to existing race-map layers.
- Render indicative LAT depth bands, not live depth or clearance. No grounding
  advice, safe-route claims or tactical inference from depth alone.
- Keep the existing tide engine unchanged until a separate hydrodynamic model
  with compatible boundary elevations, wetting/drying, and independent current
  validation demonstrates improvement. Do not multiply velocity by a depth ratio.

## Licence
EMODnet published DTM: CC BY 4.0, attribution and modifications in manifest.
Not for navigation or safety at sea. Verify terms and source metadata before release.
https://emodnet.ec.europa.eu/en/bathymetry
https://creativecommons.org/licenses/by/4.0/
