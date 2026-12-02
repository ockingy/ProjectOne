import { addDays } from './format';
import type { Cost, IsoDate } from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface MonthTotal {
  month: string; // "2026-11"
  label: string; // "Nov"
  total: number;
}

/** Totals for the last `count` calendar months, oldest first, ending with this month. */
export function monthlyTotals(
  costs: Pick<Cost, 'date' | 'amount'>[],
  today: IsoDate,
  count = 6,
): MonthTotal[] {
  let y = Number(today.slice(0, 4));
  let m = Number(today.slice(5, 7));
  const months: MonthTotal[] = [];
  for (let i = 0; i < count; i++) {
    months.unshift({ month: `${y}-${String(m).padStart(2, '0')}`, label: MONTHS[m - 1], total: 0 });
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  const byMonth = new Map(months.map((mt) => [mt.month, mt]));
  for (const c of costs) {
    const mt = byMonth.get(c.date.slice(0, 7));
    if (mt) mt.total = Math.round((mt.total + c.amount) * 100) / 100;
  }
  return months;
}

/**
 * Pence per mile over the last 365 days: everything spent in that window divided by the
 * miles between the lowest and highest mileage recorded on entries in the window.
 * Null when there are not two different readings to measure from.
 */
export function costPerMile(
  costs: Pick<Cost, 'date' | 'amount' | 'mileage'>[],
  today: IsoDate,
): number | null {
  const from = addDays(today, -365);
  const inWindow = costs.filter((c) => c.date > from && c.date <= today);
  const readings = inWindow.map((c) => c.mileage).filter((m): m is number => m !== null);
  if (readings.length < 2) return null;
  const miles = Math.max(...readings) - Math.min(...readings);
  if (miles < 1) return null;
  const spent = inWindow.reduce((sum, c) => sum + c.amount, 0);
  return (spent * 100) / miles;
}

/** 24.65 -> "24.7p per mile"; 123.4 -> "£1.23 per mile" */
export function formatCostPerMile(pence: number): string {
  return pence < 100 ? `${pence.toFixed(1)}p per mile` : `£${(pence / 100).toFixed(2)} per mile`;
}
