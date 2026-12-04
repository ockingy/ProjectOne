# SailHack – sailing start line PWA

Single-page Progressive Web App for timing and distance to a sailing start line. Vanilla HTML/CSS/JS, no build step, works fully offline once loaded.

| File | Purpose |
|---|---|
| `index.html` | All UI, GPS logic, timers, voice and vibration alerts, QR code |
| `sw.js` | Service worker: caches the app so it runs offshore with no signal |
| `manifest.json` + `icon*.png/svg` | "Add to Home Screen" full-screen app mode |

## Screens
1. **Start** – line first: PING PIN / PING BOAT with ±2 m nudge, ⇄ swap, or LOAD CLUB LINE; once locked it folds into a one-line summary. Countdown (10/5/4/3/1 presets, START/PAUSE, RESET, SYNC, ±1m, rolling start), distance to line from the bow (m + boat lengths, red when OCS), time to burn, SOG, voice callouts and vibration.
2. **Race** – plan view of the line, boat, mark 1 and laylines; switches here at the gun. Pre-start: time and distance to the line on your heading. Upwind: lift/header, mark 1, layline, wind trace and tack buttons. Downwind: mark distance, bearing, VMG and time to mark.
3. **Course** – wind direction, line bias, mark 1 (ping, or bearing and distance from the committee boat in nm/m/km/mi), tide.
4. **Setup** – boat and crew positions, phone mounting, heading source, magnetic variation, header threshold, units, club start lines (fixed or transit, shareable by link), saved club marks, tide table, on-the-water options, share link + QR code. Saved in `localStorage`.

## Test locally (Termux)
```sh
cd ProjectOne
python -m http.server 8000
# open http://localhost:8000 in Chrome on the same phone
```
GPS, wake lock and the service worker need `https://` or `localhost`, so open it on the phone running the server.

## Deploy (GitHub Pages)
Settings → Pages → Deploy from a branch → `main` / root. The app uses relative paths so it works at `https://<user>.github.io/ProjectOne/`.

When you change any file, bump `CACHE` in `sw.js` (e.g. `sailhack-v1.6.1`) so phones pick up the new version on their next online load.

## Notes
- Pin = port end, Boat = starboard end (looking upwind from behind the line). If you ping them the wrong way round, tap ⇄ to swap.
- In HELM mode the offset is projected ahead of the phone along your GPS course (or compass when slow), so distance is to the bow.
- Phone GPS is typically ±3–5 m: treat the last few metres as a guide, not a judge.
