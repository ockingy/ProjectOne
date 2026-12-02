# Running the demo on your phone

The demo runs entirely on the phone: three cars, their MOT histories, forecasts, jobs and costs, all invented and all stored locally. It needs no accounts, keys or internet once loaded. Settings shows "Demo mode", and the forecasts carry a "Demo data" tag.

You need:

- a computer with **Node.js 20 or newer** and Git;
- an **Android phone**;
- for Route A, the phone and computer **on the same Wi-Fi**.

First, on the computer:

```bash
git clone <this repo>
cd ProjectOne/app
npm install
```

---

## Route A: Expo Go (fastest, about 5 minutes)

1. On the phone, install **Expo Go** from the Play Store.
2. On the computer, in `ProjectOne/app`:
   ```bash
   npx expo start
   ```
   A QR code appears in the terminal.
3. In Expo Go, tap **Scan QR code** and scan it. The app builds (the first time takes a minute) and opens on the garage.

This project uses **Expo SDK 58**. The Play Store's Expo Go supports one SDK version at a time. If Expo Go says the project is incompatible, update Expo Go from the Play Store.

### If the phone can't connect

- Check the phone and computer are on the same Wi-Fi network, not a guest network.
- Use a tunnel instead (works across networks; it may offer to install `@expo/ngrok` the first time):
  ```bash
  npx expo start --tunnel
  ```
- Allow Node.js through the computer's firewall (Windows asks on the first run; on a Mac see System Settings, Network, Firewall). Port 8081 must be reachable.
- On a work network that blocks device-to-device traffic, use `--tunnel`, or Route B.

---

## Route B: installable APK (the one to show other people)

This builds a real Android app in Expo's cloud. It needs a free Expo account.

1. Create an account at expo.dev.
2. In `ProjectOne/app`:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init          # first time only: links the project and adds its id to app.json
   npx eas-cli@latest build --platform android --profile preview
   ```
   Say yes when it offers to create an Android keystore. The free tier queues builds, so expect 10–30 minutes.
3. When it finishes, it prints a link and a QR code. Open the link on the phone and tap **Install**.
4. Android asks to allow installs from that source (the browser). Allow it, install, then open **CarCare**.

The `preview` profile builds an APK with demo mode on. Commit the change `eas init` makes to `app.json`.

---

## Five-minute demo script

1. **Garage** (30 s). "This is my Astra, ET14 UNJ. It's the main car, so it's first. The MOT countdown and tax date come from the government record."
2. **Mileage** (45 s). Tap the car. "Mileage always shows where it came from: 77,690, as of my last fill-up on 24 Nov 2026." Type 60,000 and save: it's refused because it's below the MOT reading of 74,000. Type 80,000 and save: it's accepted and dated today.
3. **To-dos** (30 s). Back to the garage. "The three advisories from my last MOT became a checklist, due two weeks before the next test."
4. **Likely next** (60 s). Tap the Likely next card. "This is the part nobody else has: what usually goes wrong next on this model at this mileage, from MOT results, with how many tests it's based on." Point at the disclaimer and the Demo data tag.
5. **Guide and parts** (45 s). Back, then tap the brake disc advisory. "Difficulty, time, tools, a reviewed guide, and the part at UK sellers." Tap Euro Car Parts; the browser opens. Come back.
6. **Log the job** (45 s). Tap **Log this job**, enter £84.50, save. "The advisory ticks itself off." Open the Costs tab: the job is there.
7. **Fuel** (30 s). Tap **Add fuel fill-up**: 33.5 litres, £50.25, 78,400 miles. "Cost per mile updates."
8. **Two more cars** (15 s). Garage: star the Golf, and it becomes the main car.
9. **Reset** (15 s). Settings, then Reset demo data, so it's ready for the next person.

---

## Manual test checklist

Run these in order, starting from fresh demo data (Settings, then **Reset demo data**). Dates and countdowns depend on today's date; the numbers in brackets are what you'd see on 2 Dec 2026.

| # | Do this | Expected result |
|---|---|---|
| 1 | Open the app. | The garage shows **ET14 UNJ** (Vauxhall Astra GTC) first, tagged **★ Main car**, with an MOT countdown pill (on 2 Dec 2026: "MOT in 101 days"). Further down, "Other cars" lists the Ford Fiesta (red "MOT expired…" pill) then the VW Golf ("MOT in … days"). |
| 2 | Tap the Astra card. | The car screen shows **77,690 mi** with "as of 24 Nov 2026" underneath (the latest fill-up). The hint under the box says "Minimum 74,000, the MOT reading on 14 Mar 2026." |
| 3 | Type 60000 in "Update mileage" and tap Save mileage. Then type 80000 and save. | First: red error "Mileage can't be lower than the MOT reading of 74,000 (14 Mar 2026)." and a "Report a wrong reading" link. Then: **80,000 mi**, "as of" today's date. |
| 4 | Go back to the garage and look at "To do before the MOT". | Three advisories (front brake discs, rear tyre, wiper blade), each "Advisory · do by 27 Feb". The count pill shows 3. |
| 5 | Tap the Likely next card. | Six parts with bars and percentages, front suspension arm 14% first, each showing "Most often …k–…k mi · from 1,840 MOT results". The **Demo data** tag is top right, and the disclaimer "Averages from MOT results for this model. Not a diagnosis." is at the bottom. |
| 6 | Back, then tap the brake disc advisory's text (not the box). Tap **Euro Car Parts**. | The guide shows **Medium**, "about 2 hrs", the tools (jack, axle stands, socket set, torque wrench) and "reviewed 4 Nov 2026". The browser opens a Euro Car Parts search for "Vauxhall Astra GTC front brake discs". (The search URL format is unconfirmed, so the seller's page may not show results yet.) |
| 7 | Come back to the app, tap **Log this job**, enter cost 84.50, tap Save job. | You return to the garage, and the brake disc advisory is ticked and struck through. The count drops to 2. The Costs tab shows £84.50 for this month, and "Front brake discs" tops the list. |
| 8 | Costs tab: tap **Add fuel fill-up**, enter 33.5 litres, £50.25, 78400 miles, and save. | The cost per mile pill changes (on 2 Dec 2026, after step 7: 26.5p becomes 23.9p), and "Fuel, 33.5 L" appears in the list. The garage now shows the Astra at 80,000 mi still, because 78,400 is lower than the 80,000 you entered in step 3. (Skip step 3 and it would show 78,400, dated today.) |
| 9 | Garage: tap the star next to the VW Golf. | The Golf moves to the top as the main car. The Astra moves into "Other cars" with an empty star. |
| 10 | Settings: tap **Reset demo data**, then Reset. | You land on the garage with ET14 UNJ as the main car again, 77,690 mi as of 24 Nov 2026, three open advisories. |

Also worth trying:

- Add car, then type any other registration, such as AB12 CDE: "Demo mode has three cars. Switch to live mode for real lookups."
- Settings, then **Delete account and data**: the garage empties. Add car, then ET14 UNJ: it comes back as the main car, at 74,000 mi "as of 14 Mar 2026, from MOT" (no fill-ups yet).
- Android Settings, then Display, then Font size at the largest: check that nothing is cut off. (Not yet checked on a real device.)

---

## What has and hasn't been checked

Checked in the cloud sandbox:

- lint, formatting, type-check, and 148 unit, contract and component tests;
- the Android JS bundle builds (`expo export`);
- the dev server serves an Expo Go manifest for SDK 58 and compiles the Android bundle;
- every screen renders on the web at 390 px and 320 px wide (`docs/screens/`).

**Not** checked, because the sandbox has no Android emulator:

- the app running on Android (Expo Go or APK);
- the Maestro flows in `app/e2e/`;
- the large text setting;
- native dialogs (Reset, Delete, Report a wrong reading);
- the seller sites' real search pages.

Please run the checklist above on your phone and tell me what differs.
