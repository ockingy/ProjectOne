# Two-venue app review • research only

Build a standalone offline test of the SailHack Venue Preview component. It reuses the app's projection, shoreline, OSM details, buoy rendering, pinch and zoom, and demonstration course. It contains no account flow, production route, real-time feed or service worker. No changes to app/index.html. Claude retains production preview integration. Local inputs and generated HTML must stay outside Git.

## Offline maps and hourly playback

Open SailHack-UK.html to search by club, town or venue. UK shows the national outline with tappable dots. Land detail toggles the app's OpenStreetMap roads, settlements and points of interest. All 191 indexed venues include detail packs. The race component inspected here only draws detail for the active venue when the places layer is on. The overview uses Natural Earth. Grey outside a selected map means no detailed coverage. For production, select packs by viewport, cache by version and deduplicate labels at joins. Continuous UK-wide detail between venues requires further data.

For the optional atlas copy venues/ and app/uk-outline.json from app revision 92174130a9f889485508d2638d8664d3612403fc to WORK/preview-check/atlas/ before building. No forecasts enter the atlas. Run node tools/hydro/smoke.mjs with each generated HTML path. Mocked canvas tests exercised all 191 maps and the river. Desktop Edge screenshots covered Brightlingsea, the overview, the river and the model page. Mobile interactions and live racing remain untested.

SailHack-Thames.html opens at Kingston and Hampton Court. Use Python and Shapely 2 with python3 tools/hydro/river.py "$WORK/preview-check" "$WORK/hydro-river.json". In preview-check place lowerthames, thames and medway venue JSON from the atlas with corresponding detail files renamed ID-detail.json. Supply OpenStreetMap Overpass JSON river-osm.json and east-osm.json using out geom for water=river ways and relations, waterway=riverbank ways and named Thames river centrelines in boxes (51.36,-0.49,51.53,0.09) and (51.43,0.248,51.515,0.515). Centreline ways are excluded from polygon construction. Keep extracts private and preserve OpenStreetMap attribution and ODbL terms.

The main water polygon reaches from west of Walton to the estuary. Seven fixed water checks passed. Of 3,174 sampled River Thames centreline vertices including repeats, 19 fall on rendered land. Inspect locks and side arms around Walton, Teddington, Richmond and Chelsea. Upstream additions show riverbanks, islands and selected names only. No new stream or depth estimates. See the [PLA tide booklet](https://pla.co.uk/sites/default/files/2024-12/PLA-Tide-Booklet-2025.pdf#page=6) for Teddington.

Open SailHack-Model.html for native Copernicus surface currents. Optionally provide authorised archived stream latest.json files as WORK/preview-check/forecast/ID-NUMBER.json per venue and run. Without these the public sample stays fixed. Seven runs dated 6–12 December 2026 cover 312 hourly times per venue through 18 December 23:00 GMT. Now follows the device clock within 2026. The offline archive does not refresh. Playback uses the latest covering model start without reconstructing publication times. Interpolate components within one run only. Missing data can be encoded as zero so exact zero pairs are suppressed, including possible slack.

Neap and Spring compare the smallest and largest available ranges at the same fractional rising or falling water phase. The archive may miss astronomical extrema. Brightlingsea uses the supplied table. Solent uses unadjusted Portsmouth model extrema for relative ranges only. Never infer current reversals from high or low water.

In the 12 December Brightlingsea archive, zero-based points 123, 124, 130, 131 and 136 had identical velocity series for all 168 hours. Point 136 was flagged low quality. There is no resolved upper Flag Creek current. The model height cell was 1,063 m from the target. Pairing like extrema within two hours against the supplied table gave mean absolute timing differences of 13.5 minutes for 14 highs and 16.5 minutes for 13 lows. Existing +17/+6 minute corrections reduced the high error to 6.9 minutes but increased the low error to 21.4 minutes. These compare two predictions. No shift was applied to velocity. The 1.5–2 km grid cannot resolve local bends or cross-channel gradients.

## Reproduce

Use the WSL Python environment in hydro-checkpoint-a.md. Set RESEARCH to this checkout, CLIENT to a trusted separate app checkout at 35ad53b94c331be99e9a4bd638d9fd70631e67df, WORK to a new private directory outside Git, TILES to the existing EA archives, INVENTORY to the original Colne inventory. CLIENT needs app/index.html, tools/csp.mjs and both venues' JSON and detail files. Use the two public one-hour snapshots the existing app offers. Never use a paid feed or credentials. The preview endpoint rotates. The local run used Brightlingsea 2026-12-12 04:00 UTC and Solent 01:00 UTC.

    cd "$RESEARCH"
    export PYTHONPATH="$RESEARCH/data:$HOME/sailhack-hydro/deps85/usr/lib/python3/dist-packages"
    python3 tools/hydro/prepare.py "$INVENTORY" "$TILES" "$CLIENT" "$WORK"
    python3 tools/hydro/channel_check.py "$TILES" "$WORK/hydro-wide-channels.json"
    for v in brightlingsea solent; do
      curl -fsS "https://api.sailhack.com/data/stream/$v/preview.json" -o "$WORK/hydro-$v-sample.json"
    done
    node tools/hydro/build.mjs "$WORK" "$CLIENT"
    node tools/hydro/test-preview.mjs "$WORK/SailHack-Hydro-App.html"
    python3 -m unittest discover -s tests -p 'test_hydro*.py' -v

The builder extracts named sections of the pinned app and recalculates script hashes. Recheck anchors and appearance on client updates. Test by opening the HTML locally. Select a venue, inspect A and B, vary the manual level, enable the sample course, then try 50 m and 100 m Channel check. A grid selection pauses arrows. Switching back to Off restores the overview. Verification included Chrome on Windows and 87 local research tests. No phone or live network integration tests.

## What each layer means

### Offshore backdrop and common venue display

The owner selected full-water arrows with length tied to speed, compact one-decimal knot labels, tap bearings, A/B comparison, a whole-venue fit and a seaward view as the visual target for SailHack venues. Apply this consistently where sources support it. Use the original vector spacing and time where only coarse currents exist. Show unknown coverage explicitly. Do not copy demonstration values into the app. Review each venue's coverage, attribution, clock and current skill separately. This private build still covers only Brightlingsea and the Solent.

Optional preparation uses the app's public bathymetry packs. For each venue id, verify the versioned manifest against manifest_sha256 from https://api.sailhack.com/data/bathymetry/{id}/latest.json. Save the manifest and its matching elevation file as {id}-manifest.json and {id}-elevation.i16.gz under a private PACKS directory. Before building, run `python3 tools/hydro/offshore.py "$PACKS" "$WORK/hydro-offshore.json"` with NumPy and pyproj. The script checks the elevation checksum, registration and projection midpoints.

The Offshore depths switch adds a separate EMODnet DTM 2024 layer within the existing venue bounds. It only supplies negative elevations relative to LAT where the ODN display has no value. This includes gaps inside the survey footprint. Depth bands, tap units and the source are separate. Static LAT cells may host fictional display symbols only. They never change with the test level or enter solver inputs, channel checks or current estimates. No per-cell quality claims are made. The public Brightlingsea quality URL returned 404. Check source interpolation and shoreline uncertainty before further uses. Compare Colne offshore, Western Solent and Eastern approaches with the switch on and off.

In the offline Brightlingsea harness, start with the upstream guide. Switch Map area between Colne & harbour, Upper Colne, Harbour entrance and Flag Creek. Select 50 or 100 m beside Arrow layer. Change to downstream to reverse the diagram, or Model currents to see native vectors. Channel check is separate and pauses both layers.

These chevrons are orientation graphics only. The three polylines are approximate hand traces of the local survey display and mapped channels. They cover part of the Colne, the harbour towards the Flag Creek bend and the southern arm. The [Tendring reference for Flag Creek](https://tdcdemocracy.tendringdc.gov.uk/documents/g2409/Public%20reports%20pack%2028th-Jan-2025%20Community%20Leadership%20Overview%20and%20Scrutiny%20Committee.pdf#page=131) is a location cross-check only. The schematic is neither a surveyed centreline nor a route. Nominal spacing follows distance along each polyline. Mapped land and known exposed points are suppressed, and marker wings shrink or disappear at banks. White means one or more depth samples are missing. Gold indicates the sampled points are below the selected level. This cannot establish wet connectivity or flow. No speeds are assigned and the tide tables do not select direction.

### Specification check

Open SailHack-Arrow-Demo.html for a visual density test. Both venues have a Whole venue option. A geographically anchored display grid covers the viewport at multiples of the selected 50 or 100 m interval to prevent label overlap. The source panel reports the displayed interval. Additional guide samples can capture narrow bends. Screen edges, symbol collisions, exposed banks, mapped land and missing survey can still leave gaps. Blank areas are unknown. Every red arrow carries a small knot label. Tap two to compare the speed difference and shortest angular separation.

Three fictional speeds depend only on distance to hand-drawn lines. The nearest sketch segment supplies orientation and may be across a bank, in another channel or far from the sample. The graphic tests layout only. Never use it to infer flow, connectivity, navigation, racing advantage or model skill.

### Optional private time control

Before building, run `python tools/hydro/tide_table.py /path/to/BRIGHTLINGSEA_TIDES_2026.pdf "$WORK/hydro-tides-local.json"` in an environment with pypdfium2. This extractor targets only that edition and page geometry. Do not commit or distribute the input, derived table or generated builds. Without the file the clock requires model events. The Solent has no local tide table in this build.

The PDF uses GMT. Europe/London formatting includes both UK clock changes. Each of the 1,411 events is selectable on its UK day. Now selects the device clock when in 2026. Between predicted extrema a half-cosine provides an illustrative water level. No extrapolation beyond the first and last events. No weather correction or current inference. The map link is opt-in because the supplied table does not explicitly identify the height datum. Assuming local chart datum, subtract 2.44 m per [Peel Ports 2026 table, printed page 93](https://www.peelports.com/media/xhakmqc5/tide-tables-book-2026.pdf#page=95). Keep the resulting level uniform for the map display only. Manual Brightlingsea range is −2.60 to +3.20 m ODN. Original 21 channel-check frames use the nearest 0.2 m within ±2 m ODN and are hidden outside that range.

* Local graphics review only. Tests cover both spacings, reversal, masks and unknown depth. Neither the schematic nor the synthetic vectors feed the regional solver or scoring.
* G3–G8 remain open. Require verified channel geometry, convergence, forcing, datum alignment and independent comparisons across tidal stages before reporting 100 m currents. A 50 m display interval supplies no evidence for 50 m predictive skill.
* No G9 integration, release or production change. Review the research harness separately from Checkpoint A scientific approval.

The two archived samples have roughly 2 km spacing. Map taps report approximate straight-line distance to the nearest eligible point, even across banks. This is a coverage diagnostic only. Zoom extends to 128× in this local harness. Arrow centres retain their positions down to a six-pixel separation, with labels suppressed separately. At 71 pixels per 500 m, the renderer test checks 50 m and 100 m synthetic rows and rejects mapped land, exposed bed and poor quality. Those rows never enter the preview. This checks rendering capacity only.

* Purple arrows show the app's archived Copernicus preview at original point positions, filtering low quality and mapped land. Labels show speed in knots and direction towards in degrees true. Below 0.05 kn there is no bearing. Overlapping symbols are thinned. A manual stage can hide arrows over exposed banks but cannot change the archived vector. A missing point is unknown. The public sample can repeat vectors near shore. It gives no evidence of local dynamics or comparison skill.
* The survey layer averages complete 10 m or 20 m blocks in BNG for display. The manual offset from ODN changes colour only. Display lookup uses WGS84 to BNG interpolation over a 64×32 control grid with midpoint checks. OSM land and place names provide orientation. The original source limitations, OGL and regional credit review from the two checkpoint documents apply. TM11nw is additional to the 15-tile Colne audit. Its local GPKG lists EA 2017 LiDAR only. No claim of underwater coverage.
* The independent grid diagnostic uses registered UTM 31N (364300,5740800) over 3 km square for the Flag Creek vicinity and UTM 30N (617000,5629200) over 2 km square for Calshot. The Flag Creek window covers the [upper tidal limit reference](https://www.geograph.org.uk/photo/6091819) and the approaches. It includes other nearby channels. It is not a delineation of the creek. The original 2 m sampler excludes incomplete 100 m parents, including all four 50 m children. For 21 uniform stages from −2 to +2 m ODN, count four-neighbour connected patches strictly below each stage per cell. Pink means multiple patches. Amber means excluded. Green means a single wet patch, which could still be an isolated pool. These are geometry flags only. Map averages can conceal fine features.

| Area at 0 m ODN | Grid | Single | Multiple | Dry | Excluded |
|---|---:|---:|---:|---:|---:|
| Flag Creek vicinity | 100 m | 51 | 30 | 750 | 69 |
| Flag Creek vicinity | 50 m | 130 | 43 | 3151 | 276 |
| Calshot | 100 m | 69 | 13 | 243 | 75 |
| Calshot | 50 m | 246 | 22 | 1032 | 300 |

## Conditions for future current playback

Adopt 100 m reporting, 50 m only where mesh refinement and independent skill support it. Resolve bends and sills with finer computational elements. Reject cross-bank averaging, disconnected or dry support and unsupported source joins. Require verified channel sections, locally reviewed seaward axes, and measured times of both reversals. Do not derive flow direction from sea-level change.

The new cycle_check diagnostic groups paired held-out true east/north depth-mean vectors by observed flood, slack after flood, ebb and slack after ebb across neap, building, spring and declining ranges. Missing strata and wrong/stalled established flow are explicit. Synthetic tests exercise labels, reversal and slack handling only. No observations were supplied. For release, require the full field, uncertainty, conservation and Copernicus comparison gates in hydro-schism-build-plan.md. Resolve Checkpoint A numerical findings, offshore boundaries, vertical reference and independent review before regional simulation. No local SCHISM vectors, harmonic playback, all-tide forecast or verified local surface-current claim.

## Target view and separate SCHISM benchmark

SailHack-Target.html opens the Brightlingsea estuary design. The 50 m and 100 m buttons zoom for individual example labels. At wider scales the toolbar states the actual display interval. Flag Creek opens a bend. The red arrows are the existing fictional illustration and independent of the clock. Switch to Model currents for the coarse archive. Do not infer local movement from example arrows.

For the separate solver view run the following in the Checkpoint A Ubuntu environment before building the pages.

    python3 data/hydro_bowl_grid.py "$HOME/sailhack-hydro/Test_ParaBowl_v511" "$WORK/preview-check/bowl-grid.json"
    node tools/hydro/build.mjs "$WORK" "$CLIENT"
    node tools/hydro/smoke.mjs "$WORK/SailHack-Target.html"

Open SailHack-SCHISM.html. This uses existing depth-averaged model output from the synthetic radial basin only. Clip original triangles to each reporting square. Integrate piecewise-linear nodal transport and depth at intersection centroids and divide the totals. Reject partial footprints or any contributing triangle with a dry node or node depth at most 0.001 m. The exporter also checks native wetdry_elem flags across all ranks. It assumes the known conforming benchmark mesh. Arbitrary meshes need topology checks and confirmed geographic vector conventions. Narrow channels can lack any full square.

18 samples at 60 s intervals through 1080 s gave 2,180–3,324 accepted squares at 50 m and 524–804 at 100 m. Largest per-frame RMS vector differences against the analytical basin velocity at square centres were 0.02435 and 0.02298 m/s respectively. These include representation differences between a volume-weighted value and a point. They do not measure convergence, confirm real tidal skill or resolve Checkpoint A. Keep the geographic hold.

## Geographic readiness check · 13 December 2026

The geographical hold remains. No regional velocities were generated. Reproduce the following checks in the Checkpoint A Ubuntu environment with PYTHONPATH including data and the private dependency directory.

    python3 data/hydro_grid_support.py ../ColneQA3 ../SolentQA
    python3 data/hydro_bowl_errors.py "$HOME/sailhack-hydro"
    python3 -m unittest discover -s tests -p 'test_hydro*.py'

At uniform 0 m ODN, count complete squares whose contributing triangles have all nodal depths above 1 mm. This checks geometry only. Counts overlap between windows and cannot be summed for venue area. The support script also checks stages −2, −1, +1 and +2 m. It makes no claims about water connectivity, exposure history, local currents or source quality.

| Candidate | 50 m possible / full | 100 m possible / full |
|---|---:|---:|
| Colne bank | 107 / 112 | 26 / 28 |
| Colne channel | 120 / 120 | 30 / 30 |
| Colne sonar | 48 / 48 | 12 / 12 |
| Solent Bramble | 192 / 192 | 48 / 48 |
| Solent central | 120 / 120 | 30 / 30 |
| Solent spit | 9 / 36 | 1 / 9 |

The benchmark exporter now rejects any square touching a positive-area dry element even if every node is wet. Enabling wetdry_elem produced byte-identical 18-frame test output. The reporting tests also compare UTM vector rotation with one-metre geodesic displacements in both zones. Confirm the native component convention before using that rotation.

For the radial benchmark, partition the 176 matched frames by analytical permanent wet area, other jointly wet points and two directions of mask disagreement. Permanent means analytical depth exceeds 0.001 m throughout the continuous cycle. Only include jointly wet velocities in the first two groups. Use zero for the dry side in the other groups, solely for the benchmark norm.

| Step | Permanent RMS m/s | Other jointly wet RMS m/s | Extra wet samples | Missing wet samples | Mask disagreement share of squared error |
|---|---:|---:|---:|---:|---:|
| 3 s | 0.04167 | 0.07976 | 47,661 | 50,635 | 65.36% |
| 1.5 s | 0.05544 | 0.10009 | 48,039 | 91,314 | 61.50% |

Interior error increases in each of the four consecutive 1,320 s windows with the shorter step. Dry mask disagreement alone cannot account for the regression. This comparison does not isolate the physical or numerical cause. Review native energy and volume ledgers and a mesh/time refinement ladder before interpreting the result.

### Missing regional inputs

Each region needs a reviewed connected hgrid.gr3 including verified bathymetry on the selected open arcs and in the channels, compatible vgrid.in, param.nml, drag.gr3 and bctides.in, native elevation and velocity forcing (elev2D.th.nc and uv3D.th.nc if the time-history option is approved), measured upstream discharge, and the documented spatial MSL-to-ODN transformation. Confirm UTC sampling, true vector axes, units, validity masks, datum and source checksums. The local app surface archive lacks the full offshore transport forcing. For verification, collect independent gauge time series and spring/neap current measurements at three sites per region with coordinates, depth support, uncertainty and UTC dates. Retain separate calibration and evaluation windows. No geographical OLDIO schout files exist in the current Ubuntu run directories. The benchmark is excluded from both venue maps.
