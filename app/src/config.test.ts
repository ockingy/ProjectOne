import { isDemoMode } from './config';

describe('isDemoMode', () => {
  it.each([
    [undefined, true],
    ['true', true],
    ['', true],
    ['false', false],
    [' FALSE ', false],
  ])('%p -> %p', (value, expected) => {
    expect(isDemoMode(value)).toBe(expected);
  });
});
