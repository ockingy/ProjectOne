# Solent geometry follow-up • 12 December 2026

Owner requested a second regional preflight after Brightlingsea. Shared engine evidence and numerical holds in [Checkpoint A](hydro-checkpoint-a.md) apply to both. No geographical forcing, client changes or data release.

## Reproduction

Use the Checkpoint A Ubuntu environment. Set TILES to the owner's existing local SurfZone archive directory. Run from the research checkout.

    python3 data/hydro_solent_checkpoint.py "$TILES" ../SolentQA
    python3 -m unittest discover -s tests -p 'test_hydro*.py' -v

UTM 30N grid from hydro-subgrid.md, 429×222, 100 m, SW 598500 E 5614000 N. Candidate windows are zero-based row, column, height, width from SW. Names identify exploratory windows near the historical transects or Calshot, not certified race or channel boundaries. Read matching archives one at a time for coverage, then sample only intersecting tiles. Elapsed 16.70 s, peak RSS 275308 KiB. Local outputs include solent.svg, coverage.zip, qa.json, meshes and three mesh SVGs. No raw data in Git.

44 of 50 bounding-box tiles found. Missing SZ29ne, SU20se, SU20ne, SU30sw, SU30nw, SZ78nw. These include possible inland and edge tiles. Across the full 44 native tiles, 156089219 of 275000000 raster pixels valid. 59221 complete, 5836 partial and 44943 empty native blocks. Neither water area nor a percentage of the clipped UTM venue. GPKG counts include 402 Southeast Regional Coastal Monitoring Programme multibeam features (2010, 2011, 2013, 2017), 478 EA LiDAR (2017–18) and 994 unspecified-source void fills.

[EA catalogue](https://environment.data.gov.uk/dataset/77e6f743-d708-4909-a80f-9510b7dbaa16) lists Newlyn heights, OGL and separate credits. © Environment Agency copyright and/or database right 2019. All rights reserved. Data/image courtesy of the Channel Coastal Observatory. Data available under New Forest District Council. Verify applicable source conditions before distribution. Survey years alone cannot establish current seabed accuracy.

## Diagnostics

| Window | Complete UTM cells | Index support | Result |
|---|---:|---|---|
| bramble 124/235/6/8 | 48/48 | 2011 multibeam | 1271 nodes, 2400 faces |
| central 140/230/5/6 | 30/30 | 2011 multibeam | 806 nodes, 1500 faces |
| spit 154/194/3/3 | 9/9 | 2018 LiDAR | 961 nodes, 1800 faces at 10 m, hydraulic hold |
| calshot 157/199/3/3 | 7/9 | incomplete | rejected |
| gap 142/210/4/5 | 6/20 | incomplete | rejected |

Both deep rectangles stay below −1 m and use 20 m strips in adaptive mode. At −1, 0 and +1 m ODN, worst absolute storage differences 0.0163% and 0.0275%, worst section differences 0.326% and 0.248%. South–north sill proxy −21.193 vs −21.197 m and −4.480 vs −4.491 m respectively. Uniform 10 m reduces worst section errors to 0.055% and 0.131%. These are geometry comparisons on the same input.

At the spit all strips refine. Band area 6400 m² vs 6472 m², peak storage error 2.04% at 20 m and 0.38% at 10 m. Wet component matching alone misses a failure. At −1 m, the northern section has just 0.061 m² in the samples, zero at 20 m and about 0.002 m² at 10 m. The high relative error involves a tiny absolute area. S–N path crest +3.335 m is above every test stage. Never interpret this window as a through channel. Review oblique sections, inundation paths and recent source data.

Screen separate western and eastern offshore arcs beyond the Needles and eastern approaches, retaining Isle of Wight connectivity and Southampton Water exchanges. Obtain verified offshore coverage, spatial MSL, measured river flows and compatible wet parent stencils. Check phase and net transport through both entrances with independent observations and nested boundary sensitivity. Neither artificial cut is usable.

## Display handoff for Claude

Keep the live Copernicus layer unchanged. A later opt-in preview should identify depth-averaged tidal predictions, forecast time, units and source. Keep race marks, start line, laylines and wind visible above subdued arrows. Thin arrows by zoom without averaging across channels. Suppress unverified, dry, disconnected or ambiguous vectors. A missing value must never appear as slack water. Use a clearly identified Copernicus fallback where valid, otherwise show unavailable. Keep ODN survey height distinct from chart depth and tidal height. Test offline expiry, source changes, ambiguous cells, low zoom and daylight contrast on phone screens before rollout.

Final WSL regression run passed all 84 tests in 30.227 s. The original seven dependency skips were resolved with a private Ubuntu contourpy package. Colne regenerated with identical qa.json and mesh files after sharing the regional code. XML parsing checked all ten local SVG files. Unit tests do not resolve the numerical hold.
