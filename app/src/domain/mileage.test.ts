import {
  applyEntryMileage,
  applyMotReading,
  overrideFloor,
  setManualMileage,
  type MileageState,
} from './mileage';

const base: MileageState = {
  mileage: 74000,
  mileageAsOf: '2026-03-14',
  mileageSource: 'mot',
  motFloor: 74000,
  motFloorDate: '2026-03-14',
  floorOverrideUsed: false,
};
const TODAY = '2026-12-02';

describe('setManualMileage', () => {
  it.each([
    ['equal to the floor', 74000],
    ['above the floor', 75000],
  ])('accepts a value %s, dated today, source user', (_label, value) => {
    const result = setManualMileage(base, value, TODAY);
    expect(result).toEqual({
      ok: true,
      state: { ...base, mileage: value, mileageAsOf: TODAY, mileageSource: 'user' },
    });
  });

  it('rejects a value below the floor with the exact message', () => {
    expect(setManualMileage(base, 60000, TODAY)).toEqual({
      ok: false,
      error: "Mileage can't be lower than the MOT reading of 74,000 (14 Mar 2026).",
    });
  });

  it('rejects one mile below the floor', () => {
    expect(setManualMileage(base, 73999, TODAY).ok).toBe(false);
  });

  it('accepts any value when there is no MOT floor yet', () => {
    const noFloor = { ...base, motFloor: null, motFloorDate: null, mileage: null };
    expect(setManualMileage(noFloor, 10, TODAY).ok).toBe(true);
  });

  it.each([
    [-1, 'Enter a whole number of miles.'],
    [1.5, 'Enter a whole number of miles.'],
    [Number.NaN, 'Enter a whole number of miles.'],
    [1_000_000, 'That mileage looks too high.'],
  ])('rejects invalid input %p', (value, error) => {
    expect(setManualMileage(base, value, TODAY)).toEqual({ ok: false, error });
  });
});

describe('applyMotReading', () => {
  const reading = (
    odometerValue: number | null,
    extra: Partial<Parameters<typeof applyMotReading>[1]> = {},
  ) => ({
    testDate: '2027-03-10',
    odometerValue,
    odometerUnit: 'MI' as const,
    odometerResultType: 'READ' as const,
    ...extra,
  });

  it('replaces stored mileage when the MOT reading is higher, dated by the test', () => {
    expect(applyMotReading(base, reading(80000))).toEqual({
      ...base,
      mileage: 80000,
      mileageAsOf: '2027-03-10',
      mileageSource: 'mot',
      motFloor: 80000,
      motFloorDate: '2027-03-10',
    });
  });

  it('keeps a higher user value but still raises the floor', () => {
    const user = {
      ...base,
      mileage: 82000,
      mileageAsOf: '2027-01-01',
      mileageSource: 'user' as const,
    };
    expect(applyMotReading(user, reading(80000))).toEqual({
      ...user,
      motFloor: 80000,
      motFloorDate: '2027-03-10',
    });
  });

  it('keeps stored mileage when the reading equals it', () => {
    const user = {
      ...base,
      mileage: 80000,
      mileageAsOf: '2027-01-01',
      mileageSource: 'user' as const,
    };
    const next = applyMotReading(user, reading(80000));
    expect(next.mileageAsOf).toBe('2027-01-01');
    expect(next.mileageSource).toBe('user');
    expect(next.motFloor).toBe(80000);
  });

  it('does not lower the floor or mileage when an MOT reading is lower than stored', () => {
    expect(applyMotReading(base, reading(70000))).toEqual(base);
  });

  it.each(['NO_ODOMETER', 'UNREADABLE'] as const)('ignores %s', (odometerResultType) => {
    expect(applyMotReading(base, reading(90000, { odometerResultType }))).toEqual(base);
    expect(applyMotReading(base, reading(null, { odometerResultType }))).toEqual(base);
  });

  it('converts kilometres to miles', () => {
    const next = applyMotReading(base, reading(160934, { odometerUnit: 'KM' }));
    expect(next.mileage).toBe(100000);
  });

  it('sets mileage and floor on a car with none', () => {
    const empty: MileageState = {
      mileage: null,
      mileageAsOf: null,
      mileageSource: null,
      motFloor: null,
      motFloorDate: null,
      floorOverrideUsed: false,
    };
    expect(applyMotReading(empty, reading(21450))).toEqual({
      mileage: 21450,
      mileageAsOf: '2027-03-10',
      mileageSource: 'mot',
      motFloor: 21450,
      motFloorDate: '2027-03-10',
      floorOverrideUsed: false,
    });
  });
});

describe('overrideFloor', () => {
  it('lets the user go below the floor once', () => {
    const result = overrideFloor(base, 47000, TODAY);
    expect(result).toEqual({
      ok: true,
      state: {
        mileage: 47000,
        mileageAsOf: TODAY,
        mileageSource: 'user',
        motFloor: 47000,
        motFloorDate: TODAY,
        floorOverrideUsed: true,
      },
    });
  });

  it('refuses a second override', () => {
    const once = overrideFloor(base, 47000, TODAY);
    if (!once.ok) throw new Error('expected ok');
    expect(overrideFloor(once.state, 40000, TODAY)).toEqual({
      ok: false,
      error: 'The MOT reading can only be corrected once.',
    });
  });

  it('rejects invalid input', () => {
    expect(overrideFloor(base, -5, TODAY).ok).toBe(false);
  });
});

describe('applyEntryMileage', () => {
  it('raises the mileage to a higher job or fill-up reading, dated by the entry', () => {
    expect(applyEntryMileage(base, 77690, '2026-11-24')).toEqual({
      ...base,
      mileage: 77690,
      mileageAsOf: '2026-11-24',
      mileageSource: 'user',
    });
  });

  it.each([
    ['equal', 74000],
    ['lower', 73000],
    ['missing', null],
  ])('leaves mileage alone when the reading is %s', (_label, value) => {
    expect(applyEntryMileage(base, value, '2026-11-24')).toBe(base);
  });

  it('never changes the floor', () => {
    expect(applyEntryMileage(base, 90000, '2026-11-24').motFloor).toBe(74000);
  });
});
