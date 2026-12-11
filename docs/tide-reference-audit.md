# Tide reference and stream phase audit

This focused PR targets main independently of the unfinished high-resolution
Hydro solver. No UI or production deployment changes. No licensed tide-table
rows or ADMIRALTY data are committed.

## Historical check, 1 August 2026 UTC

Archived Copernicus parent data from the earlier Hydro pilots: 97 native
15-minute zos samples and 25 hourly depth-averaged ubar/vbar samples per
venue. SSH and current latitude/longitude axes matched exactly; both cover
00:00 UTC 1 August to 00:00 UTC 2 August. These are archived research
barotropic currents, NOT the app's live surface uo/vo feed.

The existing nearest-wet reference logic selected the following cells:

| Requested reference | SSH proxy lat/lon | Distance from configured reference |
| --- | --- | ---: |
| Portsmouth | 50.79730, -1.12121 | 963 m |
| Brightlingsea | 51.79730, 1.00000 | 1063 m |
| Harwich | 51.94595, 1.30303 | 899 m |

The Brightlingsea published table's stated position (51°48'N, 1°00'E)
selects the same proxy cell as the existing venue config. Its distance
to the cell is approximately 300 m. The table and Harwich table are GMT;
Port Solent's marina table uses local time (BST on the test day). Port
Solent is NOT the configured Portsmouth reference station; do not treat
a comparison between these two as a calibration.

Brightlingsea: four matched predicted events on this day, raw model
timing MAE 12.5 min; configured +17 min HW/+6 min LW timing MAE 7.5 min.
The corrections improve average timing in this limited sample but worsen
both low-water events. The second high water at the central Solent
sample occurs 31 minutes later than the Portsmouth proxy in the parent
SSH data. Spatial phase is real; one venue-wide time warp is a heuristic,
not validated current physics. High/low water does not imply slack water.
Do not adjust current vectors from tide height alone.

## Changes

- Explicit additive tideReference metadata: requested position, actual SSH
  proxy, dataset, distance, separate borrowed-port height reference,
  published timing station identifier if used, model-geoid height datum,
  UTC, and unvalidated phase mode. Existing client fields kept.
- Report's current check uses the same clock-to-model warp as the app
  (nearest hourly sample at the indicated cell, not spatially blended
  app output). Previously report indexed corrected clock directly.
- Native 15-minute SSH refinement must resolve to the same reference cell.
- Optional ADMIRALTY height selection requires unique normalised name
  or reviewed explicit admHeightStationId plus distance <=5 km;
  reject borrowed-port venues pending reviewed phase mapping. This is
  deliberately conservative; it can exclude venues formerly using
  proximity-only matches. Distance alone is not proof of hydraulic
  connection. No API call or subscription required by tests.
- Existing fixed warps and IMI timing behaviour are not changed in this
  PR; their provenance is labelled unverified. Cork configured Cobh
  versus IMI Ringaskiddy deserves specific review before trusting timing
  alignment. Client also needs to consume new provenance and gate
  ADMIRALTY warp before the optional provider is enabled.

## Release/validation

Review the station IDs and coordinates with Claude; keep the optional
provider disabled until licensing and phase validation are established.
Compare full-resolution live surface streams against actual current
measurements and chart predictions at their own coordinates and reference
ports. Do not infer independent current accuracy from water-level
agreement or the 24-hour barotropic study. Do not convert geoid heights
to chart datum without reviewed transformations. For future phase
calibration use multiple spring/neap cycles, and independent observations
held out from the fitting procedure. No purchase or production release.
