import { bandStart, forecastForCar } from './forecast';
import type { ForecastRow } from './types';

const row = (
  partCode: string,
  pct: number,
  sampleSize: number,
  extra: Partial<ForecastRow> = {},
): ForecastRow => ({
  make: 'VAUXHALL',
  model: 'ASTRA GTC',
  engine: '1.6 Turbo',
  bandStart: 70000,
  partCode,
  pct,
  typicalFrom: 70000,
  typicalTo: 90000,
  sampleSize,
  ...extra,
});
const astra = { make: 'VAUXHALL', model: 'ASTRA GTC', engine: '1.6 Turbo', mileage: 74000 };

describe('bandStart', () => {
  it.each([
    [0, 0],
    [9999, 0],
    [10000, 10000],
    [74000, 70000],
  ])('%p -> %p', (m, b) => expect(bandStart(m)).toBe(b));
});

describe('forecastForCar', () => {
  const rows = [
    row('water_pump', 12, 1840),
    row('suspension_arm_front', 14, 1840),
    row('rare_part', 30, 199),
    row('edge_part', 5, 200),
    row('other_band', 50, 5000, { bandStart: 60000 }),
    row('other_engine', 50, 5000, { engine: '1.4 Turbo' }),
  ];

  it('keeps matching rows sorted by share and hides rows under the sample size', () => {
    expect(forecastForCar(rows, astra).map((r) => r.partCode)).toEqual([
      'suspension_arm_front',
      'water_pump',
      'edge_part',
    ]);
  });

  it('uses a configurable minimum', () => {
    expect(forecastForCar(rows, astra, 100).map((r) => r.partCode)).toContain('rare_part');
  });

  it('returns nothing when mileage is unknown', () => {
    expect(forecastForCar(rows, { ...astra, mileage: null })).toEqual([]);
  });
});
