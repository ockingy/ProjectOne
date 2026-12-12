# Hydro phase 4: solver pilot (development only)

Stacked on PR70; independent of PR71. No production app, R2, stream or
layline changes. All source survey rasters and derived local arrays remain
outside the public repository. No new subscription.

## 1. Channel sections — actual uploaded surveys

Run python data/hydro_sections.py /path/to/extracted/SurfZone /path/to/output
on original 2 m SurfZone 2019 numerical GeoTIFFs. Three BNG north/south
transects selected within observed coverage. All 10,753 sample positions
valid; 21.5 km total transect length. Linear depth crossing within adjacent
samples; no bridging missing segments. Datum ODN. Not hydraulic conveyance:
profiles may cross disjoint wetted areas and are not calibrated flow faces.

| Transect | BNG easting | Northing interval | Area at -2 m ODN | 0 m | +2 m |
| --- | ---: | --- | ---: | ---: | ---: |
| Bramble western | 452000 | 94500–102000 | 60144.81 | 72018.60 | 83933.59 |
| Central Solent | 456000 | 94500–102000 | 61629.11 | 73999.27 | 86436.13 |
| Eastern Solent | 459000 | 94500–101000 | 63034.64 | 71487.96 | 79971.68 |

Areas in m². Actual local source-derived results, not observed water levels.
Develop per-face subgrid hydraulics (connected wet width, storage, conveyance)
before coupling to an operational solver.

## 2. Vertical datum audit — conversion not yet verified

Run python data/hydro_datum_audit.py --subgrid /path/to/subgrid-ODN.npz
--baseline /path/to/sailhack_surfzone_100m_ODN.npz --out /path/to/audit.json
(on one command line). The actual 2 m sample comparison has 7,407 paired
known submerged cells, median ODN minus LAT -2.81749 m, centred RMSE
1.56314 m. Fifth/95th percentiles -5.2304/-0.9201 m. Medians over successive
5 km easting bands -2.6907, -2.8114, -2.9133, -2.9868 m. Differences include
different survey resolution, ages, lineage and vertical references; NOT a
spatial correction grid. NTSLF chart datum point values are checks only.
Source references:
- https://ntslf.org/tides/datum
- https://docs.ogc.org/dp/24-064.html
- https://www.admiralty.co.uk/access-data/seabed-mapping
- https://www.emodnet-bathymetry.eu/data-products/which-information-layers

Use a reviewed vertical reference transformation with documented spatial
coverage, sign, reference frame, epoch, error budget, and commercial rights.
VORF is a potential licensed option, no purchase authorised. EMODnet MSL
product is an alternative input, not automatically equivalent to ODN or the
Copernicus model geoid. align_vertical in hydro_forcing.py accepts a
provided offset grid; it does not validate the scientific provenance itself.

## 3. Parent forcing — actual data obtained

GitHub run 48771855724, artifact 16516331923. Aug 1 00:00 to Aug 2 00:00
2026 UTC, 1.5 km product NWSHELF_ANALYSISFORECAST_PHY_004_013,
bbox -1.9,50.4,-0.7,51.0. Actual native time intervals:
- 97 x 45 x 39 sea level zos, 15 min, above model geoid.
- 25 x 45 x 39 ubar and vbar, hourly, depth-averaged m/s.
The 15-minute current dataset contains uo/vo, NOT the confirmed barotropic
standard names. Use the hourly 3D dataset's barotropic variables instead.
Original raw NetCDF files preserve time, metadata, masks and packed values.
Local boundary mapping used 133 candidate offshore cut points, 125 accepted
(west 26, east 28, south 71); eight excluded. Bilinear four-neighbour wet
coverage, time interpolation hourly currents to 15 min, grid-normal
rotation. No extrapolation, no applied datum adjustment. Candidate cuts
are not actual solver boundary faces. Reproducible code hydro_boundary.py;
its local equivalent ran successfully. The CI rerun of mapping in #6 was
cancelled by a later commit, not a failed numeric test.
Copernicus product DOI 10.48670/moi-00054.

## 4. Physical solver — numerical prototype tested

hydro_solver.py: explicit 2D first-order finite volume, hydrostatic
reconstruction, Rusanov flux, CFL timestep, nonnegative depth check,
Manning friction, wet/dry handling and simple characteristic ghost stage.
Eight unit tests passed (runs 48771682625, 48771855724, 48772463303).
Synthetic 30-minute open channel: 912 steps, initial volume 24 million m³,
net outward flux 123522.599 m³, residual -1.40e-9 m³.
Actual Solent bed smoke test, run 48772463303: 32393 active 100 m cells,
60 s rest, 73 steps, peak artificial speed 6.19e-15 m/s, volume residual 0.
120 s artificial initial Gaussian displacement: 146 steps, mass residual
-4.77e-7 m³. These are numerical tests only, not tide accuracy. Artificial
reflecting walls exclude uncertain cells. No calibrated friction, Coriolis,
wind, true offshore boundaries, verified datum, velocity surface correction,
or subgrid storage/conveyance coupling. First-order Python prototype is
not a production forecasting engine; assess a mature compiled solver
(TELEMAC-2D or equivalent) and convergence/runtime before release.

## 5. Independent observations — validation software, no field validation

hydro_validate.py calculates held-out collocated depth-averaged east/north
vector RMSE, speed error, component biases and direction errors. It checks
declared provenance and units, not the truth of those declarations.
EMODnet Physics live catalogue search in the expanded bounding box returned
one candidate, IF000150 / WOCE BUOY SHOM 64341, a drifting buoy in 2006
(50.5966,-1.3298). Not compatible with 2026 test period/depth-averaged
current. No suitable matching ADCP data obtained. Catalogue absence does
not prove observations do not exist.
- https://www.bodc.ac.uk/data/bodc_database/currents/
- https://www.bodc.ac.uk/data/hosted_data_systems/sea_level/uk_tide_gauge_network/
- https://www.admiralty.co.uk/news/New-S-104-S-111-trial-data-sets
BODC registered download / licence may be required. Seek independent ADCP
time series for Hurst, central Solent, eastern Solent and Southampton Water
including spring/neap, aligned to a parent-model hindcast. S111 forecast
is a separate model comparison, not observed truth; check use rights.
Use tide gauges separately for sea-level phase and amplitude. Depth-averaged
model vs depth-averaged measurements, surface correction for sailor needs.
Hold out stations/time periods from calibration. Targets aspirational
vector RMSE 0.3 kn, median direction error 25 degrees, reversal 20 min;
also verify water level and mass budget, uncertainty, improvement over
existing Copernicus. No release gate passed merely by synthetic tests.
