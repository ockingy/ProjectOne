import { costPerMile, formatCostPerMile, monthlyTotals } from './costs';

const c = (date: string, amount: number, mileage: number | null = null) => ({
  date,
  amount,
  mileage,
});

describe('monthlyTotals', () => {
  it('gives the last six months, oldest first, across a year boundary', () => {
    const totals = monthlyTotals(
      [c('2026-11-24', 47.8), c('2026-11-02', 10), c('2026-07-01', 5), c('2026-06-30', 99)],
      '2026-12-02',
    );
    expect(totals.map((t) => [t.label, t.total])).toEqual([
      ['Jul', 5],
      ['Aug', 0],
      ['Sep', 0],
      ['Oct', 0],
      ['Nov', 57.8],
      ['Dec', 0],
    ]);
    expect(monthlyTotals([], '2027-02-10', 3).map((t) => t.month)).toEqual([
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
  });

  it('avoids floating point drift', () => {
    const [only] = monthlyTotals([c('2026-12-01', 0.1), c('2026-12-02', 0.2)], '2026-12-02', 1);
    expect(only.total).toBe(0.3);
  });
});

describe('costPerMile', () => {
  it.each([
    ['no entries', [], null],
    ['one reading', [c('2026-11-01', 50, 74000)], null],
    ['two equal readings', [c('2026-11-01', 50, 74000), c('2026-11-20', 50, 74000)], null],
    [
      'spend over miles between readings',
      [c('2026-01-01', 50, 74000), c('2026-06-01', 150, 75000), c('2026-07-01', 100)],
      30,
    ],
    [
      'ignores entries older than a year',
      [c('2025-12-01', 1000, 60000), c('2026-01-01', 50, 74000), c('2026-06-01', 50, 75000)],
      10,
    ],
  ])('%s', (_label, costs, expected) => {
    expect(costPerMile(costs, '2026-12-02')).toBe(expected);
  });

  it('changes when a fill-up is added', () => {
    const base = [c('2026-01-01', 50, 74000), c('2026-06-01', 50, 75000)];
    const before = costPerMile(base, '2026-12-02');
    const after = costPerMile([...base, c('2026-12-02', 50, 76000)], '2026-12-02');
    expect(before).toBe(10);
    expect(after).toBe(7.5);
  });
});

it.each([
  [24.65, '24.6p per mile'],
  [7.5, '7.5p per mile'],
  [123.4, '£1.23 per mile'],
])('formatCostPerMile %p', (p, out) => expect(formatCostPerMile(p)).toBe(out));
