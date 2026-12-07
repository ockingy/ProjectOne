# SailHack – sailing start line PWA

Single-page Progressive Web App for timing and distance to a sailing start line. Vanilla HTML/CSS/JS, no build step, works fully offline once loaded.

| File | Purpose |
|---|---|
| `index.html` | All UI, GPS logic, timers, voice and vibration alerts, QR code |
| `sw.js` | Service worker: caches the app so it runs offshore with no signal |
| `manifest.json` + `icon*.png/svg` | "Add to Home Screen" full-screen app mode |

## Screens
1. **Race** – the map, from the 5-minute gun to the finish. Timer bar on top (START/PAUSE, SYNC; ⋯ opens presets 10/5/4/3/1, ±1m, rolling start, RESET, leg buttons, tack buttons and map layers). Before the gun the map is framed on the start line and your boat, with mark 1 as an arrow on the edge (tap to peek at the whole course); tiles show distance to the line from the bow, time to burn and SOG, and PING PIN / PING BOAT appear until the line is set. Four setup chips under the timer (LINE, WIND, MARK 1, TACKS) stay amber until each step is done; tap one to go to it. On small phones held sideways they fold into one SETUP chip (e.g. SETUP 2/4) that opens them. Once the line is set, PORT TACK / STBD TACK buttons appear until both tack headings are set (sail close-hauled on each tack and tap), and the two headings fill in the wind. Tapping MARK 1 (or the M1 arrow) opens a sheet over the map: saved marks nearest first, then bearing and distance from the committee boat. From the gun the map turns wind-up and shows the whole beat: laylines, your track coloured by lift (blue) and header (orange), tack markers, mean and current wind arrows, a wind ladder, a shift strip and a light grid that rescales with the zoom. Mark 1 shows as a grey placeholder until entered. Downwind it frames the next mark.
2. **Course** – start line (ping, ±2 m nudge, ⇄ swap, lock, LOAD CLUB LINE), wind direction, line bias, mark 1 (ping, or bearing and distance from the committee boat in nm/m/km/mi), tide.
3. **Settings** – boat and crew positions, phone mounting, heading source, magnetic variation, header threshold, units, club start lines (fixed or transit, shareable by link), saved club marks, tide table, on-the-water options, race map layers, share link + QR code. Saved in `localStorage`.

## Venue maps and tide data
- **Venue maps (free):** `.github/workflows/venues.yml` builds `venues/<id>.json` weekly from OpenStreetMap (land polygons + OpenSeaMap seamark buoys) for the venues in `data/venues.json`, and commits them so GitHub Pages serves them next to the app. COURSE → Venue map → SAVE FOR OFFLINE keeps the file in the `sailhack-data` cache, which app updates never delete. The race map draws the shoreline and buoys under everything else; tap a buoy to use it as Mark 1 or save it as a club mark. Layers: SETTINGS → Map layers.
- **Coast maps anywhere (free):** `.github/workflows/coast.yml` runs `data/build_coast.py` weekly: the UK and Ireland coast cut into 0.1° × 0.15° squares (about 11 × 10 km) with OSM land and seamark buoys, uploaded to R2 under `coast/` and served free at `api.sailhack.com/data/coast/`. COURSE → Venue map → SAVE MAP FOR HERE saves the 3 × 3 squares around you for offline use; with signal, the square you sail into is saved too (newest 400 kept). About 1,700 squares, 14 MB in all. The inland sailing waters in `data/lakes.json` are added to the same squares.
- **Venue preview (free):** COURSE → CHANGE OR PREVIEW A VENUE → PREVIEW, or the banner on first launch: the venue's shore, buoys, a sample start line and Mark 1 at its open-water spot (`demo` in the venue file), and the tidal stream (live for Pro; one sample hour from the public `stream/<venue>/preview.json` otherwise).
- **Tide AUTO (Pro):** `.github/workflows/stream.yml` runs `data/stream.py` daily against the Copernicus Marine NW Shelf model (secrets `CMEMS_USERNAME`, `CMEMS_PASSWORD`), writes a model-check report to the run's Summary tab, and uploads `stream/<venue>/latest.json` to the R2 bucket `sailhack-data`. The Worker serves it at `api.sailhack.com/data/stream/...` to Pro licence holders. High and low water come from the model's 15-minute sea level and are corrected to the tide tables per venue (Dublin and Cork take their times straight from the Marine Institute's open CC BY 4.0 predictions for Dublin Port and Ringaskiddy, falling back to `fix` if that fetch fails) (`fix` in `data/venues.json`: Brightlingsea HW +17 / LW +6 min, Medway HW +21 / LW −6 min, from Nov–Dec 2026 tables); the stream is stretched in time between them (`warp`). Poole times its stream from HW Portsmouth (`hwFrom`). In the app, COURSE → Tide → tap the mode button to MANUAL → TABLE → AUTO: the stream at your position and the clock, laylines use the stream averaged along the leg to the mark, the race map shows stream arrows (layer "Tidal stream arrows"), and it falls back to MANUAL if the forecast runs out or you leave the model area. All tide data is UTC; times show in the phone's clock, so BST is automatic.
- **Better local stream (on top of the model):** three layers, each beating the model where it exists. (1) *Chart diamonds*: SETTINGS → Chart diamonds, or tap the tide map / venue preview: name, position and the 13-hour table copied from the club's own chart (none are bundled), or a quick fill from flood and ebb directions and rates for a spot you know. DRAW A CHANNEL (tide map or venue preview): tap along a channel from the sea end up the river and give the spring rate; the flood follows the line, the ebb runs back down it, covering ~500 m either side (`channelDiamonds`). A diamond counts fully at its position and fades back to the model 1.5 km away; springs/neaps come from the moon. SHARE WITH CLUB sends a `#dm=` link. (2) *Learned on the phone*: each tack with steady headings either side gives a stream reading from GPS alone (same speed through the water on both tacks), kept per ~500 m square and hour from HW in `sl.learn`; a square is used once it has 8 readings from 3 days that agree within 0.3 kn, blended in as readings build up. (3) *Model gaps*: water squares the 1.5 km model treats as land are drawn from their neighbours.
- **Data sources and credits:** SETTINGS → Data → DATA SOURCES AND CREDITS lists every source and its licence. Add any new source there.
- **Pro test codes:** until checkout is live, put a code in the `PRO_TEST_CODE` repository secret and run Actions → Add Pro test code. The AUTO unlock sheet takes an email and that code.
- **Tests:** `TZ=Europe/London node --test tests/*.mjs` (tide maths, including the March BST change) and `python -m unittest discover tests` (stream corrections); `.github/workflows/tests.yml` runs both on every push.
- **Model check:** Actions → Tide time check prints model high/low water around each port (15-minute data, weather removed) for comparing with tide tables.

## Test locally (Termux)
```sh
cd ProjectOne
python -m http.server 8000
# open http://localhost:8000 in Chrome on the same phone
```
GPS, wake lock and the service worker need `https://` or `localhost`, so open it on the phone running the server.

## Deploy (GitHub Pages)
Settings → Pages → Deploy from a branch → `main` / root. The `CNAME` file serves the app at https://sailhack.com (the old `https://ockingy.github.io/ProjectOne/` link forwards there). The app uses relative paths, so it works at either address.

When you change any file, bump `CACHE` in `sw.js` (e.g. `sailhack-v1.6.1`) so phones pick up the new version on their next online load.

## Notes
- Pin = port end, Boat = starboard end (looking upwind from behind the line). If you ping them the wrong way round, tap ⇄ to swap.
- In HELM mode the offset is projected ahead of the phone along your GPS course (or compass when slow), so distance is to the bow.
- Phone GPS is typically ±3–5 m: treat the last few metres as a guide, not a judge.
