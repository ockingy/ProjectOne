# 2 m survey connectivity inside 100 m cells

Research-only extension to PR72. No app, R2, Copernicus, ADMIRALTY,
or full momentum solver changes. Input is the original SurfZone DEM
2019 numerical 2 m TIFFs and required source-index GeoPackages
(ODN, BNG). The prior subgrid NPZ supplies registration and shape,
not the averaged elevations. ODN never combined with LAT or geoid.

## Method

Sample 50 x 50 native-nearest elevations per 100 m UTM cell. The
bilinear inverse CRS transform is checked at four interior points per
cell to within 1 cm (coordinate check, not survey accuracy). Reject
overlapping tiles, wrong native raster format, orientation or grid
registration. Only cells with 2500 finite samples enter the graph.
Incomplete cells are unknown and excluded, never assumed dry.

At each supplied uniform ODN level, label four-neighbour wet regions
(elevation strictly below level). A local wet region is a node, with
known sampled area and volume. Record the component identity at every
edge strip, and interior labels for partially wet cells. A shared
edge opens only when matching 2 m samples on both sides are wet.
Group the strips by component pair; sum width, cross-sectional area
using the higher of the paired beds as the sill, and wide-strip
conveyance integral depth^(5/3) ds (before roughness). No diagonal
connections, no invented passage between nonoverlapping wet ports.

Join nodes across shared faces; distinguish regions fully enclosed
in known samples from components touching excluded/unsampled cells
or domain edge. The latter are **unknown-contact**, not confirmed
open sea. Local interior pools touch no cell edges. A west/east or
south/north path does not imply any minimum width or depth.

Between rising uniform stages, every lower wet component must map
to exactly one higher component; track local and domain merges and
new regions. The reverse mapping indicates potential geometric
splits as water falls, not actual timing or water redistribution.
Node IDs are level-specific, never interpolated.

## Real-data run, 12 December 2026

Ran the exact code at Git blob 99c294dac94027f43670b42a68d3a1eb5e6d0a7b
locally with Python, NumPy 2.3.5, SciPy 1.17.0, rasterio 1.5.0,
pyproj 3.7.2. Used ten original Solent and fifteen original
Brightlingsea ZIPs from the owner, not the full later Windows
collection. The projected rectangles include areas outside venue
bounds and terrestrial depressions. These are geometric wet
candidates, not actual inundation or navigability.

| Venue | Complete cells | Partial excluded | Unsampled excluded |
| --- | ---: | ---: | ---: |
| Solent | 16,058 | 1,170 | 78,010 |
| Brightlingsea | 20,893 | 1,959 | 75,932 |

| Venue / uniform ODN stage (m) | Multi-region cells | Interior pool components | Nonmatching wet shared faces | Component links |
| --- | ---: | ---: | ---: | ---: |
| Solent -2 | 264 | 848 | 0 | 16,230 |
| Solent 0 | 195 | 1,035 | 4 | 17,789 |
| Solent +2 | 422 | 664 | 0 | 19,334 |
| Brightlingsea -2 | 523 | 2,942 | 18 | 6,464 |
| Brightlingsea 0 | 1,157 | 6,458 | 65 | 11,840 |
| Brightlingsea +2 | 4,069 | 29,767 | 131 | 28,502 |

Many small one/few-pixel components can result from survey noise or
terrain depressions; do not interpret component counts as distinct
real tidal pools. At 0 m ODN the interior-region areas are 19,748 m²
(Solent) and 78,420 m² (Brightlingsea). The upper local components
with two or more lower components number 264 and 523 from -2 to 0 m,
and 193 and 1,148 from 0 to +2 m. Corresponding domain merge counts
are 3 and 9, then 25 and 41. These are counts of destination regions,
not counts of individual channels opening.

Cross-check: original storage-run complete-cell masks and all wet
sample counts at all three stages match exactly for both venues.
Total sampled volume relative differences are below 5e-10
(float32 rounding in previous storage arrays); all graph links
positive width <=100 m and positive area, with endpoints in the
same domain component.

## Reproduce

From repository root with NumPy, SciPy, rasterio and pyproj:
```
python data/hydro_connectivity.py --grid out/hydro-subgrid/subgrid-ODN.npz --archives <original ZIP paths> --out out/connectivity --levels -2 0 2
```
Grid file must come from the same venue registration; output archive
inventory identifies actual source inputs by SHA-256. The grid file
is not used to assume coverage. More finely spaced levels are
possible (up to 33 per run); three are sufficient for this first audit.

Each connectivity-NN.npz contains complete_mask, wet_count,
component_count, cell_rc, cell_node_start, partial_cell_index,
partial_labels, ports, node_cell_index, node_wet_samples,
node_volume_m3, node_edge_touch, node_global_component,
global_touches_unknown and edge_nodes/width/area/strip_factor.
Ports are W E S N, local label zero=dry, positive labels 1-based.
Global port ID is 1-based (zero=no wet strip); edge_nodes and
node_cell_index are 0-based. A partial cell label maps to zero-based
node index via cell_node_start + label - 1. Fully wet cells have one
node. Incomplete cells have complete_mask=false. Each lineage file
contains lower_node_to_upper_node and lower_to_upper_domain_pairs,
all indices zero-based. JSON report records the levels, transitions
and source lineage. Keep scientific arrays local and retain original
metadata; do not release these as customer data before licence review.
Source: Environment Agency SurfZone DEM 2019,
https://environment.data.gov.uk/dataset/77e6f743-d708-4909-a80f-9510b7dbaa16
(OGL and regional credits apply; see PR78/80 attribution work).

## Remaining physical gates

Resolve spatial vertical datum, confirmed sea-connected boundaries,
survey age and gap-fill provenance; choose component cutoffs and
uncertainty treatment based on evidence. Implement conservative
wetting/drying and mass partition through splits/merges, integrate
momentum and time-varying forcing, validate against independent
water levels and current observations. Uniform static topology alone
is neither a flow forecast nor a navigable-channel chart.
