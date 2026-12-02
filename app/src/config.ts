/**
 * App-wide settings read from public env vars (EXPO_PUBLIC_*).
 * Nothing secret ever lives here: these values are bundled into the app.
 */
export function isDemoMode(value: string | undefined = process.env.EXPO_PUBLIC_DEMO_MODE): boolean {
  // Demo is the default so the app always runs with no setup.
  return value === undefined || value.trim().toLowerCase() !== 'false';
}
