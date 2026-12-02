import { hasFeature, type Feature } from './features';

it.each<Feature>(['forecasts', 'receiptScanning', 'unlimitedCars', 'historyPdf'])(
  'unlocks %s on every plan',
  (feature) => {
    expect(hasFeature(feature, 'free')).toBe(true);
    expect(hasFeature(feature)).toBe(true);
  },
);
