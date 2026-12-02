import { motCountdown, sortGarage } from './garage';

const car = (reg: string, motExpiry: string | null, isMain = false) => ({ reg, motExpiry, isMain });

describe('sortGarage', () => {
  it('puts the main car first even if its MOT is furthest away', () => {
    const sorted = sortGarage([
      car('AA11 AAA', '2026-12-20'),
      car('ET14 UNJ', '2027-03-13', true),
      car('BB22 BBB', '2026-10-20'),
    ]);
    expect(sorted.map((c) => c.reg)).toEqual(['ET14 UNJ', 'BB22 BBB', 'AA11 AAA']);
  });

  it('orders two cars with the same MOT date by reg', () => {
    const sorted = sortGarage([car('ZZ11 ZZZ', '2027-01-01'), car('AA11 AAA', '2027-01-01')]);
    expect(sorted.map((c) => c.reg)).toEqual(['AA11 AAA', 'ZZ11 ZZZ']);
  });

  it('puts cars with no MOT date last', () => {
    const sorted = sortGarage([car('AA11 AAA', null), car('BB22 BBB', '2027-01-01')]);
    expect(sorted.map((c) => c.reg)).toEqual(['BB22 BBB', 'AA11 AAA']);
  });

  it('does not mutate the input', () => {
    const input = [car('B', '2027-01-01'), car('A', '2026-01-01')];
    sortGarage(input);
    expect(input[0].reg).toBe('B');
  });
});

describe('motCountdown', () => {
  it.each([
    ['2027-03-13', { status: 'ok', label: 'MOT in 101 days' }],
    ['2026-12-20', { status: 'soon', label: 'MOT in 18 days' }],
    ['2026-12-03', { status: 'soon', label: 'MOT in 1 day' }],
    ['2026-12-02', { status: 'soon', label: 'MOT due today' }],
    ['2026-12-01', { status: 'expired', label: 'MOT expired 1 day ago' }],
    ['2026-10-20', { status: 'expired', label: 'MOT expired 43 days ago' }],
    [null, { status: 'unknown', label: 'No MOT date' }],
  ])('%p', (expiry, expected) => {
    expect(motCountdown(expiry, '2026-12-02')).toEqual(expected);
  });
});
