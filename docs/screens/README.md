# Screens

**These are web renders, not emulator screenshots.** The cloud sandbox has no Android emulator,
so each screen was rendered with react-native-web in Chromium at phone sizes, on fresh demo data:

- `01`–`15`: 390 × 844, the size of a typical modern phone.
- `16`–`17`: 320 × 568, the smallest screen checked.

Android-specific rendering (fonts, the system "large text" setting, native dialogs) still needs
checking on an emulator or a real phone. See `docs/DEMO.md`.

To regenerate (from `app/`):

```bash
EXPO_OFFLINE=1 npx expo export --platform web --output-dir dist-web
node scripts/serve-web.js "$PWD/dist-web" &   # serves on :8099 with SPA fallback
node scripts/web-screenshots.js ../docs/screens
```
