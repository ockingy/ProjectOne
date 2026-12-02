import { daysBetween } from './format';
import type { Car, IsoDate } from './types';

/** Main car first, then by next MOT date (soonest first, unknown last), then by reg. */
export function sortGarage<T extends Pick<Car, 'isMain' | 'motExpiry' | 'reg'>>(cars: T[]): T[] {
  return [...cars].sort((a, b) => {
    if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
    if (a.motExpiry !== b.motExpiry) {
      if (a.motExpiry === null) return 1;
      if (b.motExpiry === null) return -1;
      return a.motExpiry.localeCompare(b.motExpiry);
    }
    return a.reg.localeCompare(b.reg);
  });
}

export type MotStatus = 'ok' | 'soon' | 'expired' | 'unknown';

/** "Soon" means within 30 days. */
export function motCountdown(
  motExpiry: IsoDate | null,
  today: IsoDate,
): { status: MotStatus; label: string } {
  if (motExpiry === null) return { status: 'unknown', label: 'No MOT date' };
  const days = daysBetween(today, motExpiry);
  if (days < 0) {
    const ago = -days;
    return { status: 'expired', label: `MOT expired ${ago} ${ago === 1 ? 'day' : 'days'} ago` };
  }
  if (days === 0) return { status: 'soon', label: 'MOT due today' };
  return {
    status: days <= 30 ? 'soon' : 'ok',
    label: `MOT in ${days} ${days === 1 ? 'day' : 'days'}`,
  };
}
