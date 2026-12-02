import {
  addDays,
  daysBetween,
  displayReg,
  formatDate,
  formatNumber,
  formatPounds,
  normaliseReg,
  parseUkDate,
  toUkDateInput,
} from './format';

it.each([
  ['2026-03-14', '14 Mar 2026'],
  ['2027-01-01', '1 Jan 2027'],
])('formatDate %p', (iso, out) => expect(formatDate(iso)).toBe(out));

it.each([
  [0, '0'],
  [999, '999'],
  [74000, '74,000'],
  [1234567, '1,234,567'],
])('formatNumber %p', (n, out) => expect(formatNumber(n)).toBe(out));

it.each([
  [84.5, '£84.50'],
  [1234, '£1,234.00'],
  [0.186, '£0.19'],
])('formatPounds %p', (n, out) => expect(formatPounds(n)).toBe(out));

it.each([
  ['et14 unj', 'ET14UNJ', 'ET14 UNJ'],
  [' ET14-UNJ ', 'ET14UNJ', 'ET14 UNJ'],
  ['A1', 'A1', 'A1'],
])('reg %p', (input, norm, display) => {
  expect(normaliseReg(input)).toBe(norm);
  expect(displayReg(input)).toBe(display);
});

it('adds days across a month and a year', () => {
  expect(addDays('2027-03-13', -14)).toBe('2027-02-27');
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(daysBetween('2026-12-02', '2027-03-13')).toBe(101);
});

describe('parseUkDate', () => {
  it.each([
    ['2/12/2026', '2026-12-02'],
    ['02/12/26', '2026-12-02'],
    ['14-03-2026', '2026-03-14'],
    ['29/02/2028', '2028-02-29'],
    ['29/02/2027', null],
    ['31/04/2026', null],
    ['2026-12-02', null],
    ['', null],
  ])('%p -> %p', (input, expected) => expect(parseUkDate(input)).toBe(expected));

  it('round-trips with toUkDateInput', () => {
    expect(parseUkDate(toUkDateInput('2026-03-14'))).toBe('2026-03-14');
  });
});
