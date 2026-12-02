import { toIsoDate } from './domain/format';
import type { IsoDate } from './domain/types';

/** The app's idea of "today". Tests replace `clock.today` to pin the date. */
export const clock = {
  today: (): IsoDate => toIsoDate(new Date()),
};
