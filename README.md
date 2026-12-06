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
- **Tide stream (Pro, in progress):** `.github/workflows/stream.yml` runs `data/stream.py` daily against the Copernicus Marine NW Shelf model (secrets `CMEMS_USERNAME`, `CMEMS_PASSWORD`), writes a model-check report to the run's Summary tab, and uploads files to the R2 bucket `sailhack-data` when the R2 secrets are set. The Worker serves them at `api.sailhack.com/data/stream/...` to Pro licence holders.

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
