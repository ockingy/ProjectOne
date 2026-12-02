import type { Car, ForecastRow } from './types';

export const MILEAGE_BAND = 10_000;
export const DEFAULT_MIN_SAMPLE_SIZE = 200;

export function bandStart(mileage: number): number {
  return Math.floor(mileage / MILEAGE_BAND) * MILEAGE_BAND;
}

/**
 * Rows for this car's make, model, engine and mileage band, biggest share first.
 * Rows from too few tests are hidden.
 */
export function forecastForCar(
  rows: ForecastRow[],
  car: Pick<Car, 'make' | 'model' | 'engine' | 'mileage'>,
  minSampleSize = DEFAULT_MIN_SAMPLE_SIZE,
): ForecastRow[] {
  if (car.mileage === null) return [];
  const band = bandStart(car.mileage);
  return rows
    .filter(
      (r) =>
        r.make === car.make &&
        r.model === car.model &&
        r.engine === car.engine &&
        r.bandStart === band &&
        r.sampleSize >= minSampleSize,
    )
    .sort((a, b) => b.pct - a.pct);
}

export const FORECAST_DISCLAIMER = 'Averages from MOT results for this model. Not a diagnosis.';
