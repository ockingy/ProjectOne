# CarCare: UK car maintenance app

An Android-first Expo app for UK car owners. You enter a registration, the app fetches the car's details and MOT history, turns advisories into to-dos, forecasts likely next faults from MOT data, and logs jobs, costs and fuel.

## Layout

- `app/`: Expo (React Native, TypeScript). Routes are in `app/src/app/` (Expo Router: every file there is a screen, so keep tests and helpers out of it). Pure rules go in `app/src/domain/`, data sources in `app/src/data/`, fixtures in `app/src/fixtures/`, shared UI in `app/src/ui/`. Tests sit next to the code (`*.test.ts`); screen tests live in `app/test/`. Maestro flows are in `app/e2e/`.
- `supabase/`: migrations, RLS tests and Deno edge functions (live track, Stage 6 onwards).
- `pipeline/`: the Python 3 forecast builder, tested with pytest.
- `docs/`: `DEMO.md`, `DECISIONS.md` and `screens/`.

## Commands

```bash
cd app
npm run check          # lint + format check + type-check + unit tests (run before every commit)
npm run lint
npm run typecheck
npm test
npx expo start         # dev server (Expo Go)
EXPO_OFFLINE=1 npx expo export --platform android   # build the JS bundle
EXPO_OFFLINE=1 npx expo install <pkg>               # add an SDK-compatible package
                                                     # (EXPO_OFFLINE is needed in the cloud sandbox: api.expo.dev is blocked)
maestro test e2e/      # E2E on an Android emulator with the preview APK (not runnable in the cloud sandbox)
# Web-rendered screenshots into docs/screens: see docs/screens/README.md

cd pipeline && python3 -m pytest -q
```

## Rules

1. **No paywall in this version.** Every feature is unlocked. No billing SDKs, paywall screens, prices or "Pro" labels. The only seam is `plan` (`free` | `pro` | `family`, default `pro`), `hasFeature(feature)` in the app and `assertFeature(userId, feature)` in the backend, both returning true. Pro-style features (forecasts, receipt scanning, unlimited cars, service history PDF) call them, and nothing else checks the plan.
2. **Android first**, via Expo. The demo path uses only modules that work in Expo Go: no Google sign-in, text recognition or push.
3. **No secrets in the app.** Keys live only in edge functions or the pipeline, read from environment variables. Commit `.env.example`, never real values. Only `EXPO_PUBLIC_*` vars reach the app, and they are public.
4. **UK English, pounds, miles.** Dates look like "14 Mar 2026".
5. **Keep it small.** No speculative abstractions or extra features. Ask before adding any paid service.
6. **Safety.** Never generate torque settings or repair steps. Guides are links with a review date. Forecast screens say "Averages from MOT results for this model. Not a diagnosis."
7. **Honest checks.** Never claim a test passes without running it. After a failure, re-run only the failing tests until they pass, then the full suite once.
8. **Mark guesses.** Unsure API details sit behind one adapter and are marked `TODO(confirm)`.
9. Screens talk only to the `DataSource` interface. `EXPO_PUBLIC_DEMO_MODE` picks `demoSource` or `supabaseSource`, and both must pass the same contract tests.
10. Commit after each stage. Record deviations from the brief in `docs/DECISIONS.md`.

## Stages

Demo track 0–5 is done; the owner is trying it on their phone (`docs/DEMO.md`). Next comes the live track, 6–10: Supabase and RLS, auth, the DVLA/DVSA edge functions with mock mode, the forecast pipeline with `supabaseSource` passing `app/src/data/contract.ts`, then receipts, push and hardening.

## Testing notes

- The DataSource contract suite is `app/src/data/contract.ts`. Any new source must pass it.
- Screen tests use `renderRouter` from `expo-router/testing-library` with the route map in `app/test/setup.tsx`. RNTL 14's `fireEvent` is async, so always `await` it.
- `clock.today` and the demo source are pinned to 2 Dec 2026 in tests.
