import { formatDate, formatNumber } from './format';
import type { Car, IsoDate, MotTest } from './types';

/**
 * The mileage rule.
 * - Mileage always carries the date it comes from.
 * - The floor is the latest MOT odometer reading. Manual entries can't go below it.
 * - A new MOT reading replaces stored mileage only if higher; it raises the floor either way.
 * - Readings without an odometer value are ignored.
 * - The user may override the floor once ("Report a wrong reading").
 */
export type MileageState = Pick<
  Car,
  'mileage' | 'mileageAsOf' | 'mileageSource' | 'motFloor' | 'motFloorDate' | 'floorOverrideUsed'
>;

export type MileageResult = { ok: true; state: MileageState } | { ok: false; error: string };

export type MotReading = Pick<
  MotTest,
  'testDate' | 'odometerValue' | 'odometerUnit' | 'odometerResultType'
>;

const MAX_MILEAGE = 999_999;
const KM_TO_MILES = 0.621371;

function validate(value: number): string | null {
  if (!Number.isInteger(value) || value < 0) return 'Enter a whole number of miles.';
  if (value > MAX_MILEAGE) return 'That mileage looks too high.';
  return null;
}

export function floorMessage(floor: number, floorDate: IsoDate): string {
  return `Mileage can't be lower than the MOT reading of ${formatNumber(floor)} (${formatDate(floorDate)}).`;
}

export function setManualMileage(
  state: MileageState,
  value: number,
  today: IsoDate,
): MileageResult {
  const invalid = validate(value);
  if (invalid) return { ok: false, error: invalid };
  if (state.motFloor !== null && value < state.motFloor) {
    return { ok: false, error: floorMessage(state.motFloor, state.motFloorDate ?? today) };
  }
  return {
    ok: true,
    state: { ...state, mileage: value, mileageAsOf: today, mileageSource: 'user' },
  };
}

export function readingInMiles(reading: MotReading): number | null {
  if (reading.odometerResultType !== 'READ' || reading.odometerValue === null) return null;
  return reading.odometerUnit === 'KM'
    ? Math.round(reading.odometerValue * KM_TO_MILES)
    : reading.odometerValue;
}

export function applyMotReading(state: MileageState, reading: MotReading): MileageState {
  const miles = readingInMiles(reading);
  if (miles === null) return state;

  let next = state;
  if (next.motFloor === null || miles > next.motFloor) {
    next = { ...next, motFloor: miles, motFloorDate: reading.testDate };
  }
  if (next.mileage === null || miles > next.mileage) {
    next = { ...next, mileage: miles, mileageAsOf: reading.testDate, mileageSource: 'mot' };
  }
  return next;
}

/** Apply a whole MOT history, oldest first. */
export function applyMotHistory(state: MileageState, tests: MotReading[]): MileageState {
  return [...tests]
    .sort((a, b) => a.testDate.localeCompare(b.testDate))
    .reduce(applyMotReading, state);
}

/**
 * A mileage recorded on a job or fill-up (already checked against the floor) raises the
 * car's mileage if it is higher, dated by the entry.
 */
export function applyEntryMileage(
  state: MileageState,
  value: number | null,
  date: IsoDate,
): MileageState {
  if (value === null || (state.mileage !== null && value <= state.mileage)) return state;
  return { ...state, mileage: value, mileageAsOf: date, mileageSource: 'user' };
}

export function overrideFloor(state: MileageState, value: number, today: IsoDate): MileageResult {
  const invalid = validate(value);
  if (invalid) return { ok: false, error: invalid };
  if (state.floorOverrideUsed) {
    return { ok: false, error: 'The MOT reading can only be corrected once.' };
  }
  return {
    ok: true,
    state: {
      mileage: value,
      mileageAsOf: today,
      mileageSource: 'user',
      motFloor: value,
      motFloorDate: today,
      floorOverrideUsed: true,
    },
  };
}
