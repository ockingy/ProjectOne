# Coarse two-cell inertial comparison (experimental)

The 2 m solver remains the numerical reference. The new
`data/hydro_coarse_momentum.py` advances a single signed face discharge
Q (m³/s) between two 100 m cells, rather than diagnosing a quasi-steady
diffusive exchange. All exterior boundaries are closed.

Each cell uses exact surveyed storage V(eta) = 4 sum(max(eta-z,0)).
A sorted bed and cumulative elevation sum invert that relation.
Across the shared face, use the higher of the two adjacent pixel bed
elevations per strip as the sill. At the lower cell stage the common
wet depth d gives A = sum(2d) and K = sum(2d^(5/3)).
The lumped inertial equation is

    dQ/dt = g A (eta_w-eta_e)/L
            - (g A n²/K² + xi/(2 L A)) Q |Q|.

L defaults to 100 m (centre spacing); xi is an optional dimensionless
minor-loss coefficient, default zero. Both n and xi are uncalibrated.
The friction term reproduces the strip Manning steady discharge for
fixed geometry and zero minor loss. This is not the full conservative
shallow-water momentum equation: advective momentum, pressure variation
inside cells, variable-area momentum terms and directional states are
not modelled. Explicit pressure and lagged semi-implicit drag advance
Q, then the very same Q dt leaves one cell and enters the other.
The step checks positive storage and the final volume ledger. There
is no universal stability guarantee; repeat with half the timestep.

## Scope and failure modes

- A fully closed bank at both stages transfers zero; internal isolated
  pools are not evolved in this case.
- An open face requires a connected wet region in each coarse cell.
  Disconnected regions are rejected, not combined into a fictitious pool.
- Strip cross-section uses only common wet depth. One-sided strips are
  omitted, not resolved as overtopping flows; if there is no common
  opening but the higher stage exceeds the sill, the run rejects.
  Full face closure during motion and dry storage are unsupported.
- Fine pixel connectivity is checked at each coarse step, so timings
  are only exploratory; not a scalable solver yet.
- The coarse face-average velocity is not the same diagnostic as peak
  local fine-grid velocity. Compare integrated transfer and conservation
  first. No accuracy threshold has been established.

## Synthetic comparison

Five regression methods extend the existing subcell-momentum test
suite. They check exact stage/volume inversion, rest and blocked
bank, matched notch reference and timestep sensitivity, opposite head
sign and drag sensitivity, and rejection of unsupported topology.
The notch case prints the comparison report (including final
transfer error, half-step difference and timings). Passing those tests
does not mean the closure reproduces fine-model fluxes.

## Reproduce on the two prior real patches

Use the local high_head.npz/low_head.npz outputs produced by the
existing hydro_subcell_benchmark.py. The new CLI reads the exact
bed_ODN array, recreates the initially resting stage field, reruns
the 2 m reference, and compares the coarse result at dt and dt/2.
For the high-stage Solent example:

```sh
python data/hydro_coarse_momentum.py --patch out/subcell-momentum/solent/high_head.npz --west 2.2 --east 2 --duration 30 --out out/coarse/solent-high.json
```

Repeat for Brightlingsea high_head.npz with the same stages. The
low-head cases use west/east 0/-0.01 (Solent) and 0.01/-0.01
(Brightlingsea). The prior fine reference transfers were 1246.150334
and 1312.755291 m³ in the high-head cases and zero in the blocked
cases. These are previous results, not new coarse-model results.
The survey NPZs are not committed; actual coarse comparisons have not
been run in this session. Unsupported topology must be recorded as a
rejection, not a successful or zero-transfer comparison.

Next: compare transfer time series on held-out geometry and heads,
select/validate length and resistance against independent fine cases,
implement multi-region storage/face momentum with conservative
merge/split, then verified common-datum open forcing and field
current validation. No live app, R2, forecasts or production settings
are changed.

## First measured synthetic comparison (12 December 2026)

[Hydro CI run 48982688252](https://github.com/ockingy/ProjectOne/actions/runs/48982688252)
passed all 45 tests (17 solver, 6 face flow, 10 connectivity, 12
subcell/coarse). Other conditional pilot jobs skipped.

Identical synthetic notched-bank bed, stages 0.5/0 m, 10 seconds,
Manning n=0.025, no minor loss:

| Metric | Value |
|---|---:|
| Fine transfer | 295.128554 m³ |
| Coarse transfer, dt=0.25 s | 49.895022 m³ |
| Coarse transfer, dt=0.125 s | 49.290753 m³ |
| Signed transfer error (coarse - fine) | -245.233532 m³ |
| Relative transfer error | -83.0938% |
| Coarse timestep difference | 0.604270 m³ |
| Coarse max per-cell residual | 1.727e-12 m³ |
| Coarse closed total residual | 0 m³ |
| Single-run coarse/fine wall time | 0.00613 / 0.08561 s |

The roughly 14x timing ratio is a single small synthetic run, not a
domain-wide performance result. The relatively small timestep sensitivity
does not explain the large model discrepancy. The 100 m centre spacing
and common-depth approximation may underrepresent early acceleration and
localized hydraulic gradients; the fine reference also includes numerical
diffusion. Do not tune an effective length to this one case and call it
validated. Use multiple heads, durations, notch widths/lengths and roughness
settings, held-out patches and time-series flux diagnostics to discriminate
closure error, fine discretisation error and transient effects. The five
tests pass numerical and rejection checks, not an accuracy gate.
