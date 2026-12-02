import AsyncStorage from '@react-native-async-storage/async-storage';

import { isDemoMode } from '../config';
import { toIsoDate } from '../domain/format';
import type { DataSource } from './DataSource';
import { createDemoSource } from './demoSource';

let instance: DataSource | null = null;

/** The single data source for the app, picked by EXPO_PUBLIC_DEMO_MODE. */
export function getDataSource(): DataSource {
  if (instance) return instance;
  if (!isDemoMode()) {
    // supabaseSource arrives in Stage 9.
    throw new Error('Live mode is not built yet. Set EXPO_PUBLIC_DEMO_MODE=true.');
  }
  instance = createDemoSource({ store: AsyncStorage, today: () => toIsoDate(new Date()) });
  return instance;
}

/** For tests: swap in another source. */
export function setDataSource(ds: DataSource | null): void {
  instance = ds;
}

export * from './DataSource';
