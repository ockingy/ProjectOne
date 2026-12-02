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

## Stage 1

- **A lower MOT reading never lowers the floor.** The brief says the floor is "the latest MOT reading" and that a new reading "still raises the floor". I read that as: the floor only goes up. A lower reading (a typo at the test centre, say) changes nothing, and the user can correct it once with "Report a wrong reading".
- **`UNREADABLE` readings are ignored as well as `NO_ODOMETER`**, because neither has a usable value. Kilometre readings are converted to miles. `TODO(confirm)`: DVSA's exact unit values.
- **"Report a wrong reading" sets both the mileage and the floor** to the corrected value, dated today. It works once per car.
- **Job and fill-up mileages are checked against the floor, and raise the car's mileage if higher**, dated by the entry (decided by the owner after Stage 5). They never move the floor. The demo's seeded fill-ups count too, so the Astra opens at 77,690 mi as of 24 Nov 2026, with the MOT floor still 74,000 from 14 Mar 2026. That differs from the brief's checklist, which said 74,000.
- **To-dos are due 14 days before MOT expiry, or today** if that date has passed (as on the demo Fiesta, whose MOT has expired).
- **Same-day fail and retest:** the pass counts as the latest test.
- **Deleting the account in demo mode empties the garage**, and "Reset demo data" brings the three cars back. This is also how the E2E "add ET14 UNJ" flow starts from an empty garage.
- **Errors carry messages that are safe to show the user** (`DataError` with a code). Screens show the message as-is.

## Stage 2

- **The Jobs, Costs and Guides tabs show the main car.** Starring a car switches what they show. This keeps the tab screens simple.
- **A car's detail screen is where mileage is updated** (checklist step 2, "Tap the car"). The garage card shows the mileage and its date.
- **Mileage typed on the Add car screen is checked against the MOT reading** before anything is saved.
- **Added `expo-font` and `expo-asset`**, the peer dependencies of `@expo/vector-icons`. All three are in Expo Go.
- **Maestro flows target the preview APK** (`uk.carcare.app`), not Expo Go.

## Stage 3

- **Seller and guide links open with `Linking.openURL`**, which sends a plain Android browser intent. `expo-web-browser` was removed because nothing needs an in-app browser.
- **Seller search URLs are guesses** (`TODO(confirm)` in `app/src/domain/affiliate.ts`). A configured template must be `https://` and contain `{q}`, or the plain search link is used instead. The search term is the car's make and model plus the part's search term.
- **The guide screen adds one fixed safety line:** "Follow the guide's own steps and torque settings. If you're not sure, use a garage." It gives no steps or settings of its own.
- **Forecast bars are scaled to the largest share on the screen**, so the top row fills the bar (as in the wireframe). The percentage is always printed next to the bar.
- **Tapping an advisory's text opens its guide** when one exists for that part. Tapping the box ticks it.

## Stage 4

- **Cost per mile** is everything spent on the car in the last 365 days, divided by the miles between the lowest and highest mileage recorded on cost entries in that window. It is blank until there are two different readings. The demo Astra starts at 24.7p per mile.
- **Logged jobs are filed as repairs** in costs. The demo's seeded services are filed as services. Choosing a kind when logging a job can come later if you want it.
- **The Log a job part picker** offers the parts from open advisories, any part passed in from a guide, and "Other". A full 30-part picker felt too heavy for the demo.
- **Dates are typed day/month/year** (for example 02/12/2026) and cannot be in the future. No date-picker library, to stay inside Expo Go with nothing extra.
- **A fill-up is always dated today**, as a quick add should be.
- **Receipt scanning is not shown** in this version. It is planned for Stage 10, and it must not block the demo.

## Stage 5

- **Added `react-native-web`, `react-dom` and `@expo/metro-runtime`** so the app also renders on the web. This was used to screenshot every screen in a headless browser, because the sandbox has no Android emulator. They don't affect Expo Go or the APK, and they give a head start on the web version.
- **`docs/screens/` holds web renders, not emulator screenshots**, and says so in its README.
