# DEFRA SurfZone preview — Solent and Brightlingsea

This is an optional **survey elevation** layer, not a replacement for the
EMODnet LAT seabed layer or a flow forecast. Native survey data are 2 m
EPSG:27700 ODN. Display packs use the mean of a 10 m sample lattice on
100 m UTM cells, accepting at least 90/100 valid samples; outside the
survey or venue is missing. This sampling is for visualisation only, not
subgrid hydraulics. The two datums are never merged, and no current
calculations, Copernicus feed or ADMIRALTY provider are changed.

Source: EA SurfZone 2019, OGL with regional attribution:
https://environment.data.gov.uk/dataset/77e6f743-d708-4909-a80f-9510b7dbaa16
The dataset includes historical surveys and interpolated gaps. Source
GeoPackage metadata is inspected and unknown regional attribution fails
closed. Native ZIPs remain local. Other formats (multibeam archives,
LiDAR point clouds) are not imported by this pilot. No promise that
all files downloaded by the owner's RPA are compatible.

## Build from Windows, in the repository checkout

Use Python 3.12+ in a virtual environment (rasterio, numpy, pyproj,
contourpy). The Windows folder is not accessible to the cloud chat; run
locally with Codex or PowerShell. No R2 key needed to build or transfer.

```powershell
py -3.12 -m venv .venv-survey
.\.venv-survey\Scripts\python.exe -m pip install numpy pyproj contourpy rasterio
$py = ".\.venv-survey\Scripts\python.exe"
$tiles = "C:\Users\olive\Documents\Codex\2026-12-11\can-you-create-an-agent-to\sailhack-defra\tiles"
& $py data/survey_preview.py --tiles $tiles --venues solent brightlingsea
& $py data/survey_preview_release.py
& $py data/survey_preview_transfer.py export --venue solent --payload out/solent-odn.txt
& $py data/survey_preview_transfer.py export --venue brightlingsea --payload out/brightlingsea-odn.txt
```

The recursive inventory accepts original SurfZone 2 m ZIPs containing the
matching numerical TIFF and metadata GeoPackage; verifies grid registration,
rejects conflicting duplicates and preserves hashes. Do not commit the raw
files or payloads. Generated packs stay out of Git until reviewed (see below). The output defaults to
out/survey-preview/bathymetry/<venue>-odn/. Use a different folder if
running a second independent build.

## Release after PR review and merge only

The existing Worker route from PR76 accepts these distinct venue IDs.
No Worker route change is needed if that Worker is already deployed.
Check both original EMODnet and Copernicus routes first. Manual workflow
"Release DEFRA survey preview" uses existing R2 secrets. GitHub CLI must
already be authenticated to the repo. First run with publish=false:
```powershell
gh workflow run survey-preview-release.yml --ref main -f venue=solent -F pack=@out/solent-odn.txt -f publish=false
gh workflow run survey-preview-release.yml --ref main -f venue=brightlingsea -F pack=@out/brightlingsea-odn.txt -f publish=false
```
Review both workflow results, then rerun with publish=true only when
approved. Input is one base64 ZIP of four derived files (60 kB max), no
raw tiles or secrets. Large packs fail export and must be reviewed via
the manual local publisher with existing authorized R2 credentials.
The workflow cannot publish from non-main refs. Each versioned object
is read back; latest.json written last, no deletion, original LAT paths
untouched. Release remains opt-in. No new bucket or subscription.

## Actual local pilot samples

25 original user-provided SurfZone ZIPs (10 Solent, 15 Brightlingsea)
were processed in the chat's local environment using equivalent sampling,
packing and contour routines. This is not a repeat of the owner's full
Windows inventory.

| Venue | Eligible 100 m cells | Pack bytes including pointer |
|---|---:|---:|
| Solent | 15,822 | 34,883 |
| Brightlingsea | 21,152 | 38,088 |

The 10 m sampling is distinct from the 2 m sampling in PR70. Missing
cells remain clear. The pack is a preview relative to ODN, not a chart
depth product. The original source surveys are retained for solver work.

## Claude acceptance checklist

- Review the source metadata, coordinates and attribution. Review the
  real sample packs, not just synthetic depth gradients.
- Pixel/iPhone mobile test: select Solent and Brightlingsea, open venue
  preview and race map, verify separate ODN switch defaults off, shading
  and contour labels explicitly say ODN, and holes remain unfilled.
- Toggle back to LAT, verify correct EMODnet credits and no overlap.
- Save venue offline, enable survey preview with signal, reload offline
  and switch between both saved layers. Check venue change/cache eviction,
  interrupted update, hash rejection and unavailable survey messaging.
- Verify public current sample is clearly labelled and live Pro forecast
  remains unchanged. Never use the sample as live input to laylines.
- Verify layout/contrast and app loading, run all CI tests. No claim of
  real mobile rendering until this has been performed.
- Leave PR70–73 in research, no vertical datum merge, no 100 m currents
  or ADMIRALTY activation. The live preview can remain on LAT when ODN
  is not selected. No publication without owner/Claude review.

## Claude review, 11 Dec 2026 (real packs)

Built here from the owner's 78 SurfZone ZIPs for the two venues (44 Solent, 34
Brightlingsea; 43 and 33 used), with the code in this PR unchanged:

| Venue | Eligible 100 m cells | Pack bytes including pointer |
|---|---:|---:|
| Solent | 48,065 | 99,463 |
| Brightlingsea | 31,873 | 55,851 |

- Both pass `survey_preview_release.objects()`. Registration checked on a
  Pixel 7 screen: the Colne channel and Solent shore contours sit on the
  OSM shoreline. ODN switch defaults off, labels say ODN, gaps stay clear,
  offline reload keeps both packs, and the LAT layer and credits return when
  it is switched off.
- The base64 route cannot carry these real packs: both exceed the 60 kB
  limit, and GitHub caps all dispatch inputs at 65,535 characters. The
  reviewed packs are therefore committed under `data/survey-packs/`
  (derived 100 m OGL data, about 160 KB, pinned by their manifest hashes;
  no raw tiles). The workflow uses them when `pack` is left empty.
  `tests/test_survey_packs.py` re-validates them on every run.
- Fixed: the venue preview credited EMODnet while showing the EA survey.
- Not changed: the dry land inside survey tiles is shaded as "above datum"
  in rectangular tile blocks. It is honest data, but it could be hidden
  above about +3 m ODN if it looks cluttered.

## Extension to 45 English venues, 12 Dec 2026

The reviewed venue list now lives in `data/survey-venues.json` (the app's
`SURVEY_VENUES` must match; `tests/seabed.test.mjs` checks it, and
`tests/test_survey_packs.py` checks every listed venue has a committed pack
that passes the release checks). The release check derives the UTM zone
from `data/venues.json` and requires the manifest bbox to match. The
workflow `venue` input is now a venue id or `all`.

Built here from the owner's 662 candidate SurfZone ZIPs (5.4 GB, staged
from the laptop; no raw tiles committed). 45 venues, 1.2 MB of derived
packs in total. Solent and Brightlingsea rebuilt byte-identical to their
released versions (b73c0fc3, ec996d44).

Pipeline changes found by the full build:
- `Northwest Regional Coastal Monitoring Programme` added to `REGIONS`,
  wording from the EA dataset page ("... Data available under Sefton
  Council."). Fylde needed it.
- Coastline tiles can be clipped to less than the 5 km square (Lowestoft
  TM59ne/se are 988 px wide). They are now accepted only if they sit on the
  square's 2 m grid and inside it; anything else still fails as
  "Unexpected raster registration".
- A tile whose metadata GeoPackage has no source table (Torridge SS53ne) is
  left out rather than credited without checking; `sample.skipped` lists it.

Left out: Barry and East Lothian (no eligible coverage), Solway (2 cells).

Registration check: each ODN pack was compared cell by cell with the live
EMODnet LAT pack on the same grid, below -2 m LAT. Correlation is above
0.9 at 28 venues (e.g. Poole 0.993, Tees 0.998, Deal 0.998) with a
plausible near-constant ODN-LAT offset. That offset is descriptive only, a
registration check, and must never be used as a datum conversion (use VORF
or tide-gauge datums for that). Low or negative agreement only
where the overlap is a few hundred intertidal cells, where EMODnet's
coarse data is weakest (Portishead 95 cells, Torridge 212, Dee 120,
Morecambe 108). Phone screenshots of Portishead, Fylde, Torridge, Lowestoft,
Tees and Whitstable show the 2 m ODN contour on the OSM shoreline, and
offline reload keeps the ODN pack (Tees, Torridge).

## ODN survey on by default, 12 Dec 2026 (v1.27.4)

At the owner's request the DEFRA survey switch now defaults on, in the race
map and the venue preview, at the 45 listed English venues. Every other venue
still shows EMODnet LAT. A sailor who turned the switch off keeps it off. The
two datums are still never combined, and the ODN−LAT offset stays descriptive
only, never a datum conversion.

## Extra SurfZone tiles, 12 Dec 2026

The owner's whole-English-coast download added 553 SurfZone tiles. Against the
45 venue boxes only 13 tiles are new, at 11 venues. Rebuilt with the code
unchanged, four packs gain eligible cells and are updated here: Camel (+2),
Coquet (+615), Fylde (+1,519) and North Norfolk (+1,252). No cell was lost, and
only 16 edge cells changed value (more samples reached the 90% rule). The other
seven venues gained tiles that add no eligible 100 m cell, so their packs are
left as released. Credits are unchanged. Barry, East Lothian and Solway still
have no usable SurfZone coverage (it covers England only).
