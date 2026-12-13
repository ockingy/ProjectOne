# One depth datum on the map (chart datum)

Owner decision, 13 Dec 2026: "the displayed depth should be consistent but can be derived from different sources".
Every depth the app draws is now below chart datum.

- **EA survey (SurfZone + multibeam, 50 m pages and the 250 m overview)** is ODN. The app converts each 5 km tile
  to chart datum by subtracting the chart-datum offset at the tile centre. The offset is interpolated from the
  official port values (NTSLF, `data/datum/ports.json`): inverse-distance weighting of the 3 nearest ports, power 2.
  The same rule lives in `data/datum/build.py` and `cdOff()` in the app (tests check they agree).
- **EMODnet** packs (LAT) are drawn underneath, only where the survey has no data.
- **EMODnet check.** `data/datum/build.py` compares each reviewed survey venue's EMODnet pack with its EA pack on wet
  cells. With a strong overlap (at least 500 cells, correlation at least 0.9), the median gap must match the
  interpolated port offset within 0.6 m, or EMODnet is hidden at that venue (`failed`). 13 Dec result: 22 checked,
  2 failed (Brighton and Bridlington, where EMODnet is about 3 m too deep, effectively near mean sea level), and 21
  unchecked (weak overlap; EMODnet shown and labelled as not cross-checked). Venues outside England are unchecked.
- The ODN venue packs (`-odn`) are no longer drawn. Saving a venue now also caches its EA survey pages for offline use.

What this is not: a survey-grade datum conversion. Chart datum between ports is interpolated, so converted depths
can be out by tens of centimetres (more in estuaries with large ranges, such as the Severn). Labels say
"chart datum, derived, not for navigation". VORF (UKHO) would be the rigorous model, but it needs a licence.

Rebuild after new ports or packs: `python data/datum/build.py` (needs api.sailhack.com), then run the tests.
