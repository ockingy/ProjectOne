# Hydro depth layer: integration handoff

PR69 is development-only. No changes to app/index.html, sw.js, Worker or live
R2 objects. Experimental depth shading is for broad seabed awareness, not
navigation, clearance, safe routing or grounding warnings.

## Data contract and release gates

GitHub Actions run 48757323757 generated Solent grid 429 x 222 at 100 m,
EPSG:32630, x0=598500, y0=5614000. Its staged pack is 80,605 bytes
(38,648 bytes compressed grid, 40,198 contours, 1,759 manifest).
The measured grid contains gaps; depth and provenance accuracy are not
independently validated. See the audit report and original preview artifact.

A preview upload tool exists in data/bathymetry_publish.py. Default is dry-run:
```sh
python data/bathymetry_publish.py --stage out/bathymetry-stage --venue solent
```
No credentials needed. An explicit --upload-preview plus HYDRO_PREVIEW_UPLOAD=YES
requires separate HYDRO_R2_ENDPOINT, HYDRO_R2_BUCKET, HYDRO_R2_ACCESS_KEY_ID and
HYDRO_R2_SECRET_ACCESS_KEY. Use a private developer-controlled bucket with
restricted credentials. No new bucket, credentials or paid service should be
created without the owner's approval. Never provide secrets in chat or commit.
No upload is included in CI. The tool writes hydro-preview/bathymetry only,
reads back every object and writes latest.json last. Keep a single publisher
per venue. No deletes. Do not expose this prefix via the production Worker.
The prefix itself does not enforce privacy: bucket configuration and access
permissions must be checked separately.

## Proposed production API (not implemented)

After independent depth checks, licence review, review of the client decoder
and explicit release approval, agree a public read-only route analogous to
the existing /data/coast/ route:
```
GET /data/bathymetry/<venue>/latest.json
GET /data/bathymetry/<venue>/<64hex-version>/manifest.json
GET /data/bathymetry/<venue>/<64hex-version>/elevation.i16.gz
GET /data/bathymetry/<venue>/<64hex-version>/quality.u8.gz
GET /data/bathymetry/<venue>/<64hex-version>/contours.json.gz
```
Match exact allowlisted names; no arbitrary object keys or directory listing.
Use correct CORS for the app, JSON content type for pointers/manifests and
application/octet-stream for gzip blobs. Do NOT set HTTP Content-Encoding:gzip
on these files: client verifies compressed bytes and then decompresses once.
Set short cache lifetime for latest.json and immutable caching for versioned
objects. Versioned URLs must never be overwritten with different content.
Do not change any existing coast, stream or ADMIRALTY paths/authentication.

## Client loading and offline storage

- Follow the existing COURSE > Venue map > SAVE FOR OFFLINE flow. Add seabed
  shading as an optional extra and a separate optional contour download.
- Validate venue, schema, experimental status, version syntax and manifest hash.
  Reject unexpected schema, CRS, datum, dimensions or coordinate order.
- Check declared compressed byte lengths and SHA-256 via Web Crypto before
  decompression. Bound decompressed lengths; reject malformed data. Decode
  with DataView little-endian int16 (not native-endian assumptions); multiply
  by 0.1 metres, with -32768 meaning missing. Quality is a byte per cell;
  flag 255 unknown, 0 not flagged interpolated, 1 flagged interpolated.
- The rows run south to north, columns west to east. Grid centre coordinate
  is (x0 + (col+0.5)*100, y0 + (row+0.5)*100). Use an approved WGS84 to UTM
  conversion matching the manifest EPSG. Solent is zone 30N; do not assume
  all UK/Ireland venues share this CRS. Project grid vertices and contour
  polylines correctly to the current map. Contours are integer metres east
  and north of grid origin, not latitude/longitude. Do not bridge missing cells.
- Keep the previous complete cached pack until the next one is validated.
  Save versioned blobs in existing persistent data cache or IndexedDB; commit
  local pointer last. Verify a complete pack before showing "offline ready".
  If no pack or corrupt pack, hide the layer, don't break the race screen.
  Re-download only when version changes. Allow deletion/eviction.
- Shade by depth below LAT: 0–2, 2–5, 5–10, 10–20, 20+ m. Render valid
  above-LAT data distinctly from missing cells; don't infer a dry/wet state.
  Existing shoreline and marks go above seabed raster; contours optional,
  subtle and zoom-filtered. Laylines, startline and wind retain highest
  priority. Render raster offscreen, cache per venue; no per-cell draw loop
  each GPS tick. Decode in a worker if performance testing requires it.
- Label tap readings "Indicative seabed depth below LAT" (or elevation above
  LAT); show unknown where missing, and do not show false decimal precision.
  Do not add live tide heights until vertical datums have been reconciled.
  Show manifest attribution and CC BY 4.0 link in data sources and on map.
  Existing OSM attribution stays. Do not distribute the separate derived
  OSM classification until ODbL redistribution requirements are reviewed.
- No change to tidal speed, current correction, automatic learning or
  layline calculations from depth alone. No paid feature decision assumed.

## Acceptance tests for Claude

Projection and registration at known corners/centres; correct north/south
orientation; matching shoreline at multiple zooms; missing-data handling;
hash and length failures; offline reload without network; interrupted update
preserves previous version; unsupported CRS fails safely; older iOS/Android
decompression support; daylight contrast; map redraw performance; no
regressions to existing race/timer/GPS/tide paths. Compare representative
depths against independently licensed survey data before release.

## Next scientific work

Investigate UKHO/CCO high-resolution surveys and intertidal topography.
Retain native archives and reconcile vertical datums before constructing
wet/dry geometry or a hydrodynamic model. OSM is a mapped shoreline, not a
permanent land or instantaneous water boundary.

## Status: app integration (Dec 2026, Oliver asked for it before validation)

- Worker: `GET /data/bathymetry/<venue>/latest.json` and `/<64hex>/(manifest.json|elevation.i16.gz|contours.json.gz)`,
  free, exact names only, reading the production bucket's `bathymetry/` prefix (not `hydro-preview/`).
- Release: `.github/workflows/seabed-release.yml`, manual only. Builds with this pipeline, runs
  `bathymetry_publish.validate()` unchanged, then `data/bathymetry_release.py` uploads versioned files first and
  `latest.json` last, with no deletes. The quality grid is not released: the app doesn't use it yet.
- App (v1.27.0): shading and contours on the race map and venue preview, labelled PREVIEW and not for navigation,
  with two map layer switches. Hash and length checks before unpacking, the contract above, little-endian decode,
  UTM to lat/lon in JS (tested against pyproj), saved with the venue map, and the old pack kept until a new one passes.
  No depth feeds any calculation. Not done yet: tap readings, quality flags and a decoder worker.
