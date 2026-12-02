import { parsePounds } from './money';

it.each([
  ['84.50', 84.5],
  ['£84.5', 84.5],
  [' 1,084 ', 1084],
  ['0', 0],
  ['84.505', null],
  ['-5', null],
  ['abc', null],
  ['', null],
])('parsePounds %p -> %p', (input, expected) => expect(parsePounds(input)).toBe(expected));
