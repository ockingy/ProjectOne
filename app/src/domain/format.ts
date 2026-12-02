import type { IsoDate } from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseIso(date: IsoDate): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Not an ISO date: ${date}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** "2026-03-14" -> "14 Mar 2026" */
export function formatDate(date: IsoDate): string {
  const { y, m, d } = parseIso(date);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-03-14" -> "14 Mar" */
export function formatShortDate(date: IsoDate): string {
  const { m, d } = parseIso(date);
  return `${d} ${MONTHS[m - 1]}`;
}

/** 74000 -> "74,000". Done by hand so it does not depend on the phone's Intl data. */
export function formatNumber(n: number): string {
  const [whole, frac] = Math.abs(n).toString().split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${n < 0 ? '-' : ''}${grouped}${frac ? `.${frac}` : ''}`;
}

export function formatMiles(n: number): string {
  return `${formatNumber(Math.round(n))} mi`;
}

/** 84.5 -> "£84.50" */
export function formatPounds(n: number): string {
  const sign = n < 0 ? '-' : '';
  const [whole, frac] = Math.abs(n).toFixed(2).split('.');
  return `${sign}£${formatNumber(Number(whole))}.${frac}`;
}

/** "et14 unj" -> "ET14UNJ" */
export function normaliseReg(input: string): string {
  return input.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

/** "ET14UNJ" -> "ET14 UNJ" for current-style plates; other formats are returned as typed. */
export function displayReg(input: string): string {
  const reg = normaliseReg(input);
  return /^[A-Z]{2}\d{2}[A-Z]{3}$/.test(reg) ? `${reg.slice(0, 4)} ${reg.slice(4)}` : reg;
}

export function toIsoDate(date: Date): IsoDate {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toUtcMs(date: IsoDate): number {
  const { y, m, d } = parseIso(date);
  return Date.UTC(y, m - 1, d);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const ms = toUtcMs(date) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 86_400_000);
}

/**
 * Parses a UK date typed as "2/12/2026", "02/12/26" or "2-12-2026". Returns null if it is
 * not a real date.
 */
export function parseUkDate(input: string): IsoDate | null {
  const match = /^\s*(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{2}|\d{4})\s*$/.exec(input);
  if (!match) return null;
  const d = Number(match[1]);
  const m = Number(match[2]);
  const y = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

/** "2026-12-02" -> "02/12/2026" */
export function toUkDateInput(date: IsoDate): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}
