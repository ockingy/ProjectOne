import type { Plan } from './types';

/**
 * The one place the app checks the plan. Every feature is unlocked in this version.
 * When billing is added, this is the only function that changes.
 */
export type Feature = 'forecasts' | 'receiptScanning' | 'unlimitedCars' | 'historyPdf';

export const DEFAULT_PLAN: Plan = 'pro';

export function hasFeature(_feature: Feature, _plan: Plan = DEFAULT_PLAN): boolean {
  return true;
}
