# Tide predictions, observations and offline use

Development only. Keep source tide-table PDFs and licensed predictions out
of public GitHub. Predicted tide heights/events are not observations and
not current measurements. The user-supplied tables include a 2026 Port
Solent marina table (local time, chart datum), a 2026 Harwich table (UTC,
Harwich Haven Authority predictions) and a Brightlingsea table labelled
2027 internally. Do not confuse time zones, years, stations or datums.

The Harwich table documents chart datum 2.02 m below ODN, a station-specific
reference. Four predicted events on 1 Aug 2026 were checked locally against
the already acquired EA Harwich gauge 15-minute mean samples. Exploratory
height MAE 0.110 m, time MAE 4.75 min relative to sampled extrema. This is
not a UKHO API performance test, a continuous-time timing accuracy estimate,
or a model validation. Station collocation and quality flags need review.
Do not extend this datum offset to neighbouring survey cells or the whole
estuary. Port Solent is not the Portsmouth EA gauge. Brightlingsea 2027
cannot validate Aug 2026. The PDFs are not redistribution licences.

data/hydro_tide_events.py adds a reusable event comparison requiring explicit
timezone, station metadata, source reference and point offset. No licensed
predictions committed. Actual exploratory comparison performed locally.

## Data strategy

- EA tide gauges, 15-minute observations: open under OGL; attribution:
  This uses Environment Agency tide gauge data from the real-time data API (Beta).
  https://environment.data.gov.uk/flood-monitoring/doc/tidegauge
- Copernicus: existing regional numerical forcing and baseline forecasts.
- ADMIRALTY: optional point predictions and stream benchmarks, not a 100 m
  current field or independently observed truth. No new spend authorised.
  Official catalogue lists Foundation £120 ex VAT/year, 14 days and
  20,000 calls/month, Premium £300 ex VAT/year, historical and current plus
  one year, 100,000 calls/month, stream events and rates.
  https://www.api.gov.uk/ukho/tidal-api-foundation/
  https://www.api.gov.uk/ukho/tidal-api-premium/
- UKHO terms 5.2 restrict derivative works unless expressly permitted;
  5.3 temporary caching per product Module; 5.7 end-user cache max 24 hours
  in general terms. Obtain written confirmation of applicable Module,
  commercial app distribution, R2/server caching, offline device cache,
  derived model calibration and retention, end-user terms, and whether
  Solent/Colne stream points are available before paying or enabling.
  https://developer.admiralty.co.uk/TandC
  Do not treat paid subscription as unrestricted database rights.
  Keep existing optional provider disabled. Independent forecast validation
  uses observations, not the paid prediction source.

## Subgrid storage interface

data/hydro_storage.py adds piecewise-linear stage-volume inversion over
existing surveyed ODN curve knots, no extrapolation, dry stages undefined,
and conservative limited internal volume transfers supplied externally.
No momentum or flow law, no coupling to existing momentum solver yet.
Local test on actual 100 m survey face arrays, only complete sampled cells
incident to positive shared openings at hypothetical 0 m ODN. Initialize
0.25 m ODN and apply deliberately synthetic alternating signed 1 m³/s
requests for 60 seconds. Solent 8,990 cells, 17,406 faces; Brightlingsea
6,620 cells, 11,284 faces. Both: volume residual 0 at float64 reporting
precision and wet stage round-trip error 0 at tested stages. 24 and 90
faces limited respectively. These are prescribed test transfers, not
computed tides or currents; no claim of hydraulic connection within cells.
Continue developing a physically consistent momentum closure, common
datum, actual offshore boundary faces and field validation before release.
