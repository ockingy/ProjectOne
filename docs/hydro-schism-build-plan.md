# SailHack Hydro — SCHISM build programme

Status: draft execution plan. Owner: SailHack. Independent reviewer: Claude.
Pilot: Brightlingsea Creek / River Colne / Blackwater approaches.
Baseline: PR72 at 739a31099921126fcdfc3d8f44d0dcb572b40eed.
Decision: D (Claude independent review of 7c88513, 12 December 2026).
No production approval, purchases, automatic data downloads or merging.

## Architecture

2 m survey archives + reviewed datum / licence register + parent forcing
and gauges -> connected wet-domain and unstructured mesh -> SCHISM
depth-averaged hydro -> historical QA and independent observations ->
conservative 100 m reporting grid -> tidal harmonic coefficients ->
versioned, attributed, default-off preview pack with Copernicus fallback.

100 m is the reporting resolution, not the numerical mesh. Start with
15–30 m channel elements, refine to 5–15 m where survey support and
convergence warrant it, 30–100 m in open racing water and 100–300 m
offshore. These are proposed scales, not a validated mesh recipe.
No fabricated coverage or one vector shared between disconnected channels.
The original grouped / sparse / section solvers are frozen as evidence.
Keep ingestion, storage, topology, datum discipline, mass ledgers and
reference tests. Do not try to rescue the custom solver through tuning.

## Work packages and exit gates

Mark a gate complete only with a reproducible commit, input provenance,
commands, run log, metrics, and reviewer-visible evidence. A passing unit
test is not a physical validation. Record failed and excluded cases.
Dependency order is mandatory; independent data discovery can run in parallel.

| ID | Work package | Deliverables | Exit gate | Initial state |
|---|---|---|---|---|
| G0 | Freeze baseline | Archive review decisions, convergence results, manual-only workflows and locks | Confirm baseline SHA and no live changes | Baseline recorded; existing tests reported, not rerun |
| G1 | Engine bootstrap | Pin SCHISM release and source SHA, compiler/MPI/NetCDF environment, build/run scripts and official benchmark inputs with hashes | Actual local executable runs lake-at-rest and a documented wet/dry benchmark; record runtime and build provenance | Not run |
| G2 | Source audit | Inventory original 2 m Colne archives, valid wet and dry samples, metadata, licences, datum chain; parent and gauge availability; observation inventory | Approved source register; measured coverage of intended domain; gaps explicitly masked or covered by verified compatible sources | Blocked on local inputs and source checks |
| G3 | Mesh | Extend existing hydro_colne_mesh preflight to real shoreline/open boundaries; variable mesh, bathymetric interpolation, CRS and ODN checks | Mesh passes quality, connectivity, cross-section, storage and sill checks; inspect maps; refine independently | Synthetic preflight only |
| G4 | Analytic and synthetic dynamics | Engine lake-at-rest, Thacker moving shoreline, steady compound channel, frictional tidal channel; mesh/time refinement; reflection test | Stable runs, explicit water and boundary ledgers, documented analytic errors/order, resolved tidal phase; at least 3 tidal cycles and <1% reflected energy in controlled boundary test | Not run |
| G5 | Parent boundary coupling | Verified SCHISM-native elevation/transport/radiation option, wet-only interpolation, true EN/grid rotation, MSL above ODN, sponge and sensitivity | Demonstrate real forcing on test domain; validate parent anomalies and boundary locations; no arbitrary LAT offsets | Diagnostic code only |
| G6 | Regional hindcast | Spin-up plus 30–60 days of 2-D barotropic flow on approved Colne mesh; training-gauge friction calibration; record resource use | Bounded stable run, mass closure and sensitivity ensemble; independent gauge checks; repeatable inputs and outputs | Not run |
| G7 | Field validation | Held-out ADCP across spring/neap, gauge elevations, creek directional checks, identical Copernicus baseline | Meet targets below, confidence intervals and no material regression; otherwise document failure and iterate G2–G6 | No field data supplied |
| G8 | Reporting and harmonics | Conservative spatial aggregation, wet/ambiguity masks, constituent selection, nodal treatment, held-out reconstruction and forecast horizon | Compare harmonic reconstruction to held-out model and observations; data-pack schema/version/license; no unsupported cells | Synthetic fit only |
| G9 | Preview and shadow | Claude handles app integration; default-off preview, uncertainty, offline cache, Copernicus fallback and rollback | At least four weeks shadow comparison; final independent review and explicit owner approval | Not authorised |
| G10 | Scale | Solent next, then Medway and Chichester, then venue batches | Repeat each regional gate; never extrapolate pilot validation to other venues | Deferred |

## Implementation sequence / suggested commits

1. G1: add an offline engine preflight and reproducible native Linux or
   WSL build instructions. Pin release and dependencies after checking
   upstream documentation. No unverified Docker tags or paid compute.
   Run a small synthetic closed-domain case first. Save numerical logs
   separately from large outputs. No success claim until SCHISM executes.
2. G2–G3: use existing data/hydro_colne_mesh.py and
   data/hydro_colne_qa.py, extending rather than duplicating. Inventory
   local tiles without redownloading. Select surveyed creek and offshore
   cuts after inspection; no arbitrary south cut for real tides. Keep
   raw data and large simulation files out of Git.
3. G4: run converged analytic benchmarks on the installed engine and
   capture numerical/reference errors, velocity/energy diagnostics and
   wet/dry exposure timing. Retain previous custom convergence evidence.
4. G5: implement verified engine-native boundary files, offline replay,
   datum/provenance guard, wet-only collocation and transport checks.
   The existing Flather/sponge helper is diagnostic, not an implemented
   SCHISM coupling. Do not write time series into mean-only options.
5. G6–G7: short real pilot, then bounded hindcast with documented spin-up,
   calibration and predeclared held-out validation. Stop if required
   coverage, datum or measurements are unavailable.
6. G8–G9: test offline harmonic packs, then hand over to Claude for
   isolated preview integration. No change to the production layer.

## Scientific acceptance (provisional, adopted from the review)

- Numerical: 100 m vector RMSE against a converged comparator no greater
  than max(0.05 m/s, 10% of comparator RMS speed). Report per-face
  absolute/relative errors (near-zero denominator policy), energy,
  time-resolved discharge and mesh/time uncertainty. For reduced-model
  claims require reference uncertainty below half the claimed error.
- Water levels: held-out gauge M2, S2 and M4 amplitude within 5%, phase
  within 10 minutes. Report weak constituents separately.
- Currents: depth-averaged vector RMSE <=0.25 kn median site and
  <=0.4 kn 90th percentile across at least 3 independent sites/region
  covering spring and neap. Direction error target <=15 degrees
  during observed speeds >=0.5 kn; specify statistic before scoring
  (propose median absolute circular error, also report 90th percentile).
- Reversal: principal-axis zero-crossing error <=15 minutes where
  observed slope >=1 kn/h; report misses, conditioning and other
  reversals separately. Report wrong-way/stalled and cross-channel
  errors for independently registered creek windows.
- Report per-site vector bias, RMSE, complex correlation, Willmott skill,
  constituent ellipse amplitude/phase/inclination and block-bootstrap
  95% confidence intervals. Use upper confidence bounds for error
  acceptance. Hold out sites and independent dates before calibration.
- Compare against existing Copernicus at matched times/locations;
  preserve observations and exclusions; no forced seaward rules.
- A surface-current correction for sailors is a separate validated
  product. Do not label depth-average as observed surface flow.
- Harmonic predictions are astronomical tides only, with stated
  uncertainty/valid horizon. Wind, surge and rivers are separate
  residuals. Include shallow-water constituents when identifiable;
  do not assume a 30-day fit resolves all constituents.

## Input / commercial release controls

Use ODN surveys and a verified datum chain, local mean sea level above
ODN plus parent anomalies only after checking station provenance and
representativeness. No empirical ODN-LAT correction. Licensed datum
surfaces or UKHO products require explicit licence approval; ADMIRALTY
remains disabled. Document source, licence version, coverage, attribution
and derived-product redistribution rights separately for each input.
Observation rights must cover intended use; no licensed raw records
in public packs. No purchase or paid data/compute without owner approval.

Original Windows survey directory supplied by owner:
C:\Users\olive\Documents\Codex\2026-12-11\can-you-create-an-agent-to\sailhack-defra\tiles
Local path is not assumed accessible from cloud GitHub. Use explicit
local paths or a permitted read-only transfer, and check ZIP contents,
hashes and valid numerical samples before use. Presence is not coverage.
Do not download duplicates. No credentials, raw survey or observations
in Git; retain only lawful, bounded synthetic fixtures and QA summaries.

## Operations and review

Run native tests locally; manual-only bounded workflows where already
available. Record actual CPU, RAM, elapsed time, output size and any
cost assumptions. No regional hindcasts on hosted CI without approval.
No new hosting or services, deployment or app changes in this PR.
Do not merge research PRs 70–73; verify dependency order before review.
This PR is stacked on PR72 so the new diff stays isolated; rebase or
retarget only after explicit review of dependencies.

Checkpoint A: G1 and G4 small benchmark evidence plus G2/G3 coverage
and boundary design: ask Claude for interim scientific/engineering review.
Checkpoint B: G7/G8 passed with licensing, uncertainty, preview spec:
ask Claude for independent integration review. Checkpoint C: G9 shadow
complete, final review and owner approval: only then consider deployment.
If data/access blocks any gate, provide exact missing filenames,
metadata, measurement requirements and local commands. No silent
substitution or claim of validated performance.

Claude review packet: commit SHAs; frozen-solver defect disposition;
engine/version and numerical setup; inputs and licences; mesh maps and
coverage; analytic and convergence results; forcing/datum evidence;
mass, velocity, phase, runtime and failure logs; held-out observations
and Copernicus baseline; pack schema, preview and rollback. Ask for a
go/no-go decision at the specific gate, not blanket production approval.

## Existing implementation / references

- docs/hydro-colne-pilot.md — current preflight and limitations
- data/hydro_colne_mesh.py, data/hydro_colne_qa.py — offline tools
- docs/hydro-convergence.jsonl — frozen solver evidence
- PR70 survey, PR71 geometry, PR73 regional research; PR72 baseline.
- Claude review (12 December 2026, reviewed SHA 7c88513), sections 9–14.
  Review supplied privately by owner; not copied into the repository.
