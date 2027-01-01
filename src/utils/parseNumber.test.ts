import { describe, expect, it } from 'vitest';

import { parseNumber } from './parseNumber';

describe('parseNumber', () => {
  it.each([
    ['4.5', 4.5],
    ['4,5', 4.5],
    ['-6,92', -6.92],
    ['.5', 0.5],
    [' 12 ', 12],
    ['4,', 4], // the next digit is on its way
  ])('reads %j as %d', (typed, value) => {
    expect(parseNumber(typed)).toBe(value);
  });

  it.each(['', ' ', '-', ',', 'abc', '4x', '12 km', '$4', '4e3', '0x10', '4..5', '1,234.50', '1.234,50'])(
    'does not guess what %j means',
    (typed) => {
      expect(parseNumber(typed)).toBeNull();
    },
  );

  it('does not take a thousands separator for a decimal one', () => {
    expect(parseNumber('1.000', 2)).toBeNull();
    expect(parseNumber('1,000', 0)).toBeNull();

    expect(parseNumber('1000', 0)).toBe(1000);
    expect(parseNumber('12.50', 2)).toBe(12.5);
    expect(parseNumber('-6.9125')).toBe(-6.9125); // coordinates have more decimals
  });
});
