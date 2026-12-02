# Decisions

Choices that deviate from the brief, or fill a gap in it, and why.

## Stage 0

- **No paywall, despite the wireframes.** The wireframes show "Pro" pills, a blurred Likely next card and a Go Pro screen. The brief says everything is unlocked with no Pro labels, so the brief wins. The service history PDF screen (wireframe 08) is not in this build's stages.
- **Seller links in v1, not v1.1.** The wireframes put parts links in v1.1, but the brief puts them in Stage 3.
- **Affiliate env var names carry an `EXPO_PUBLIC_` prefix** (`EXPO_PUBLIC_AFFILIATE_TEMPLATE_ECP`, `EXPO_PUBLIC_AFFILIATE_TEMPLATE_GSF`). Expo only passes prefixed vars into the app. They are public templates, not secrets.
- **Demo mode is the default** when `EXPO_PUBLIC_DEMO_MODE` is unset, so a fresh clone runs with no setup. Only the exact value `false` selects live mode.
- **Expo template licence removed.** `create-expo-app` added an MIT licence naming Expo's company. Choosing a licence is the owner's call.
- **Routes in `app/src/app/`**, following the Expo Router convention in the template's `AGENTS.md`. Screen tests live in `app/test/`, because Expo Router bundles every file under `src/app/` as a route.
- **Emulator and Maestro cannot run in the cloud sandbox** (no KVM), so E2E flows and emulator screenshots must be run on a local machine. The CI workflow covers lint, format, type-check, unit tests and the Android JS bundle export.
