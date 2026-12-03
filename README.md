# StartLine – sailing start line PWA

Single-page Progressive Web App for timing and distance to a sailing start line. Vanilla HTML/CSS/JS, no build step, works fully offline once loaded.

| File | Purpose |
|---|---|
| `index.html` | All UI, GPS logic, timers, voice and vibration alerts, QR code |
| `sw.js` | Service worker: caches the app so it runs offshore with no signal |
| `manifest.json` + `icon*.png/svg` | "Add to Home Screen" full-screen app mode |

## Screens
1. **Start** – countdown (10/5/4/3/1 presets, START/PAUSE, RESET, SYNC to nearest minute, ±1m, rolling start), PING PIN / PING BOAT with ±2 m nudge, BOW/HELM role, distance to line (m + boat lengths, red when OCS), time to burn, SOG, voice callouts and vibration.
2. **Wind** – wind direction (PING WIND via compass, or slider), line bias (PIN/BOAT favoured in degrees and metres), lift/header against port and starboard references, windward mark bearing/distance/VMG with saved club marks.
3. **Setup** – boat length (default 6 m), helm-to-bow offset (default 2 m), units, wake lock, sunlight high-contrast, voice, vibration, auto water-lock, share link + QR code. Saved in `localStorage`.

## Test locally (Termux)
```sh
cd ProjectOne
python -m http.server 8000
# open http://localhost:8000 in Chrome on the same phone
```
GPS, wake lock and the service worker need `https://` or `localhost`, so open it on the phone running the server.

## Deploy (GitHub Pages)
Settings → Pages → Deploy from a branch → `main` / root. The app uses relative paths so it works at `https://<user>.github.io/ProjectOne/`.

When you change any file, bump `CACHE` in `sw.js` (e.g. `startline-v1.0.1`) so phones pick up the new version on their next online load.

## Notes
- Pin = port end, Boat = starboard end (looking upwind from behind the line). If you ping them the wrong way round, tap ⇄ to swap.
- In HELM mode the offset is projected ahead of the phone along your GPS course (or compass when slow), so distance is to the bow.
- Phone GPS is typically ±3–5 m: treat the last few metres as a guide, not a judge.
