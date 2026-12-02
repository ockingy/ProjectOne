import { clock } from '../src/clock';
import { CONTRACT_TODAY } from '../src/data/contract';
import { setDataSource } from '../src/data';
import { createDemoSource, memoryStore } from '../src/data/demoSource';
import type { DataSource } from '../src/data/DataSource';

import RootLayout from '../src/app/_layout';
import TabsLayout from '../src/app/(tabs)/_layout';
import GarageScreen from '../src/app/(tabs)/index';
import JobsScreen from '../src/app/(tabs)/jobs';
import CostsScreen from '../src/app/(tabs)/costs';
import GuidesScreen from '../src/app/(tabs)/guides';
import AddCarScreen from '../src/app/add-car';
import CarScreen from '../src/app/car/[id]';
import SettingsScreen from '../src/app/settings';
import MotHistoryScreen from '../src/app/mot/[carId]';
import LikelyNextScreen from '../src/app/likely-next/[carId]';
import GuideScreen from '../src/app/guide/[id]';
import LogJobScreen from '../src/app/log-job';
import AddFuelScreen from '../src/app/add-fuel';

export const TODAY = CONTRACT_TODAY;

/** Fresh demo data for each test, with "today" pinned to 2 Dec 2026. */
export function freshDemo(): DataSource {
  clock.today = () => TODAY;
  const ds = createDemoSource({ store: memoryStore(), today: () => TODAY });
  setDataSource(ds);
  return ds;
}

export const routes = {
  _layout: RootLayout,
  '(tabs)/_layout': TabsLayout,
  '(tabs)/index': GarageScreen,
  '(tabs)/jobs': JobsScreen,
  '(tabs)/costs': CostsScreen,
  '(tabs)/guides': GuidesScreen,
  'add-car': AddCarScreen,
  'car/[id]': CarScreen,
  settings: SettingsScreen,
  'mot/[carId]': MotHistoryScreen,
  'likely-next/[carId]': LikelyNextScreen,
  'guide/[id]': GuideScreen,
  'log-job': LogJobScreen,
  'add-fuel': AddFuelScreen,
};
