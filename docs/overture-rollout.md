# SailHack worldwide mapping rollout

## Objective and guardrails
Use Overture land/water geometry as the display basemap for international racing. Keep the EA/DEFRA 50 m survey pages and EMODnet coverage independent, with their existing datum rules and credits. Do not replace legacy land masks used in tidal modelling, stream-hole generation, buoy lookup or course calculations. Never infer water depth from an Overture polygon.

## Phase 1: approved standalone preview
PR #102 is already merged. /app/overture-preview.html uses Overture's pinned exploration tiles with independent survey shading and contours.

## Phase 2: race-map beta (this PR)
- Enable SETTINGS → Map layers → Worldwide Overture map (beta; legacy fallback). It is opt-in until self-hosted data and mobile testing pass. The renderer uses the existing geographic-to-screen projection, including wind-up rotation, rather than a second map camera.
- Race, Explore, and venue preview use the world tiles when every visible tile is decoded. The old land geometry is still the fallback and is not changed in the tide calculations. Race tools, GPS, laylines, local marks and depth rendering stay in the existing app.
- COURSE → SAVE WORLD MAP FOR HERE (BETA) saves a bounded local multizoom area around GPS or the selected course/venue. The existing UK venue and coast save functions remain. Check the saved area in airplane mode before sailing; browser storage may be evicted. Survey prefetch is separate and is not a guarantee of complete seabed coverage.
- Overture tiles use their native zoom; overzoom does not add detail. The initial renderer falls back for unsupported polar/antimeridian views, malformed tiles and network failures. No new tide models or data are implied.
- Existing tide-specific sheets keep their old hydro-support basemap in this stage, so their display remains tied to the model geometry.

## Phase 3: build SailHack-controlled land/water archive
Overture specifically describes its hosted PMTiles as exploration tiles, not a reliable production basemap. See https://docs.overturemaps.org/examples/overture-tiles/ and https://docs.overturemaps.org/getting-data/cloud-sources/.

Run on a workstation or approved build machine with sufficient free disk and memory; measure first. Pin a reviewed overture-tiles checkout and Planetiler JAR version and SHA, then use Java 22+. Do not initiate a planetary cloud job or commit large datasets to GitHub.

Example Linux/Ubuntu commands for the pinned release (AWS CLI, no source credentials required):
```sh
RELEASE=2026-11-18.0
for TYPE in land water; do
  aws s3 ls "s3://overturemaps-us-west-2/release/$RELEASE/theme=base/type=$TYPE/" --recursive --human-readable --summarize --no-sign-request
done
# After reviewing disk and compute estimates:
for TYPE in land water; do
  aws s3 sync "s3://overturemaps-us-west-2/release/$RELEASE/theme=base/type=$TYPE/" "$PWD/overture/theme=base/type=$TYPE/" --no-sign-request
done
```

Copy tools/SailHackWater.java into the reviewed upstream overture-tiles checkout beside profiles/OvertureProfile.java. With absolute paths to the downloaded data and pinned Planetiler jar, from that checkout:
```sh
java -cp /absolute/path/planetiler.jar profiles/SailHackWater.java --data=/absolute/path/overture --maxzoom=15 --tile-format=mvt
```
Expected artifact from the upstream helper: data/base.pmtiles. First build a regional extract and check layer IDs, geometry, compression, tile sizes, native zoom and seam alignment. The profile targets zoom 15 and omits unrelated properties; actual build performance and geometry fidelity have not yet been measured. A regional extract must never be presented as worldwide coverage.

Validate the final global archive without writing to R2:
```sh
python tools/overture-publish.py /absolute/path/base.pmtiles
```
Run the same command with --publish only after coverage, licensing, size and cost have been approved and R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_ENDPOINT are set securely in the environment. It uses the existing sailhack-data bucket, an immutable SHA-256 object key, checks the local archive metadata and verifies remote object size and SHA metadata. Do not expose credentials or change the account signing key.

## Phase 4: production activation
1. Deploy the reviewed Worker range endpoint using the existing manual Deploy licence worker workflow, with new_signing_key left FALSE. Check the route returns 206 and Content-Range, ETag and CORS for sailhack.com. It intentionally rejects unbounded range requests and exposes only SHA-addressed Overture archives.
2. Run `node tools/overture-smoke.mjs https://api.sailhack.com/data/overture/<sha256>/base.pmtiles` on the published archive. Test additional world areas; monitor R2 request volume and latency. Public range serving may need edge caching/rate limiting before scale.
3. In app/overture-map-v14.js set CONFIG.url to the verified URL, CONFIG.release to the unique release+archive SHA identifier and CONFIG.production=true. Update the test expecting beta default and remove the external exploration endpoint from CSP in both the HTML and tools/csp.mjs if no longer required. Run node tools/csp.mjs, bump service-worker shell cache, update labels and repeat all tests.
4. New and existing users without an explicit preference get Overture by default. Users who manually disabled the layer retain their choice. Keep the old map available as rollback and preserve saved UK maps, model data and account state.
5. For each later release, build and validate in isolation, publish under a new immutable key, compare against the prior release, switch only after approval. Keep previous artifact for rollback; don't delete saved maps automatically. Review ODbL attribution and make the derived mapping database available under the applicable licence, independently of DEFRA and proprietary racing logic.

## Release acceptance
- Desktop and real iOS/Android PWA: zoom/pan/rotate, start line, GPS, countdown, tack/layline alignment, mark taps, day/night contrast.
- Brightlingsea/Flag Creek, Dart, Medina, Thames, Lake Garda, Sydney, San Francisco: compare geometry with standalone preview; check narrow waterways, islands, riverbanks and tile seams. Verify survey depth holes remain gaps, contours and credits remain visible, no model data changes.
- Airplane mode after an explicit save and restart; confirm saved areas, boundary behaviour, cache limits and unchanged legacy venue maps.
- Bad network, missing tiles, archive failure, low memory, older browsers and offline reload must leave racing controls and old basemap usable. Test speed and battery on a phone, not just Node.
- Ensure no Overture land mask becomes an input to hydro, tide or start-line calculations. Confirm map attribution and ODbL data access.

## Rollback
Switch off Worldwide Overture map in Settings. For a release-wide rollback restore CONFIG.production=false or the previous verified source and bump shell cache. Do not remove the old venue/coast pipeline until the replacement has demonstrated reliable offline and field operation.

## Known limitations
This PR contains a new small PMTiles/MVT reader, not the MapLibre renderer used in the standalone preview; actual rendered map alignment and device performance need independent review. Coverage is limited to the source geometry and native tile zoom. The beta cache is bounded; very large/high-zoom area downloads may be refused. The planetary build, R2 upload, Worker deployment, default flip and app-store packaging have not happened yet.

## Fast continental overview
The app uses the bundled Natural Earth outline directly for views at least 8 degrees wide or high, with no exploration archive requests at that scale. Zoom in for Overture detail. `app/overture-map-v14.js` is the active renderer; the original filename is retained temporarily for old cached HTML. When changing renderer filenames, update HTML, service-worker assets, smoke script, and tests together.
