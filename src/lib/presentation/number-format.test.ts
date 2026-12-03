import { describe, expect, test } from 'bun:test';
import { formatDecimal, percentText } from './number-format';

describe('formatDecimal', () => {
  test('uses a comma in Turkish and a dot in English', () => {
    expect(formatDecimal(1.5, 'tr-TR')).toBe('1,5');
    expect(formatDecimal(1.5, 'en-US')).toBe('1.5');
  });

  test('drops the decimal for whole numbers and rounds to one place', () => {
    expect(formatDecimal(4, 'tr-TR')).toBe('4');
    expect(formatDecimal(2.349, 'tr-TR')).toBe('2,3');
    expect(formatDecimal(1250, 'en-US')).toBe('1250');
  });
});

describe('percentText', () => {
  test('puts the sign before the number in Turkish', () => {
    expect(percentText(22.4, 'tr')).toBe('%22');
    expect(percentText(22.6, 'en')).toBe('23%');
  });
});
