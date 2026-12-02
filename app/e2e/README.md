# End-to-end flows (Maestro)

Run on an Android emulator or a USB phone with the **preview APK** installed (app id `uk.carcare.app`):

```bash
maestro test e2e/
```

Each flow starts with `clearState`, so the app reseeds the demo garage.
Android dialogs are matched with `(?i)` so it doesn't matter whether buttons are shown in capitals.

These flows have not been run in the cloud sandbox, which has no emulator. Run them locally before trusting them.
