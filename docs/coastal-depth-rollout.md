# All coastal venues: depth preview rollout

The registry currently has 191 venues: 92 coastal and 99 inland. This
PR builds on merged PR76 and is independent of PR78. No app or current
model changes. The existing app requests EMODnet LAT packs for any coastal
venue, so no per-venue app release is needed after the data is published.
These are unvalidated visual previews, not navigation or clearance data.

## Review and release

1. Review this PR with Claude, including the source terms, mobile preview
   rendering, and the actual Worker deployment. Merge only once satisfied.
2. In GitHub Actions select **Coastal depth rollout** and run on main,
   initially with venues "solent brightlingsea" and publish=false.
   This builds and validates actual EMODnet packs without R2 credentials.
3. Confirm the existing app Worker is deployed (PR76), then run the same
   two venues with publish=true. Verify real data on the mobile preview
   and saved race map, including offline use.
4. Run the same workflow with venues "all" and publish=true when approved.
   It creates up to eight venues per job, sequentially, continues despite
   an individual failure, and records per-venue coverage, version and
   compressed byte count. It uses existing R2 credentials and bucket.
   No scheduled downloads, no new bucket or paid API. A full rollout
   consumes GitHub Actions minutes; confirm budget before running.
5. Download coverage artifacts. Only public_verified means R2 readback
   plus successful public pointer, manifest, layer hash and CORS check.
   A cached earlier version can temporarily cause published_api_unverified.
   An unavailable source or failed check does not invent depths.
   Retry only failed venues. Read-only recheck from the repo root:
   python data/bathymetry_rollout.py audit --venues all
   This checks the currently served pack, not its scientific accuracy.
   Compare reported versions with release artifacts as appropriate.

All 92 coastal venues are candidates, not guaranteed coverage. Source
elevation gaps remain missing, and a venue with no submerged samples fails.
The 99 inland venues need suitable separately licensed lake surveys with
documented vertical references; do not use marine LAT depths there.

## User's DEFRA files

After merge, run the inventory on the owner's Windows PC in the repository:
```powershell
py -3.12 -m pip install pyproj
py -3.12 data/survey_coverage_inventory.py --tiles "C:\Users\olive\Documents\Codex\2026-12-11\can-you-create-an-agent-to\sailhack-defra\tiles"
```
Share only out/survey-coverage-inventory.json for review. The scanner
uses ZIP member names, metadata presence and BNG tile footprints to
identify candidate overlaps for all coastal venues. It reports duplicate
conflicts, other archive formats and errors. No raw archives are uploaded.
Footprint intersection does not establish valid sounding coverage or
permission to release. Source metadata, native raster registration,
coverage and regional attribution must be checked before building a
survey pack for each new venue.

PR78 remains the separate ODN layer for the two pilot venues; expand it
only after real-data review and local inventory. Do not merge LAT and ODN
or use either preview for the unvalidated 100 m current solver. No changes
to existing Copernicus or ADMIRALTY.
