import { describe, expect, test } from 'bun:test';
import { clampFocusDuration, formatTimerClock } from './focus-timer';

describe('clampFocusDuration', () => {
  test('rounds elapsed seconds to minutes with a minimum of 1', () => {
    expect(clampFocusDuration(0, 25)).toBe(1);
    expect(clampFocusDuration(29, 25)).toBe(1);
    expect(clampFocusDuration(30, 25)).toBe(1);
    expect(clampFocusDuration(90, 25)).toBe(2);
    expect(clampFocusDuration(1500, 25)).toBe(25);
  });

  test('clamps forgotten timers to planned + 60 minutes', () => {
    expect(clampFocusDuration(10_000, 25)).toBe(85);
    expect(clampFocusDuration(85 * 60, 25)).toBe(85);
    expect(clampFocusDuration(86 * 60, 25)).toBe(85);
  });

  test('respects the absolute 1440 minute ceiling', () => {
    expect(clampFocusDuration(2000 * 60, 1400)).toBe(1440);
    expect(clampFocusDuration(Infinity, 1420)).toBe(1440);
    expect(clampFocusDuration(Infinity, 30)).toBe(90);
  });

  test('handles invalid, negative, and zero planned inputs safely', () => {
    expect(clampFocusDuration(-120, 25)).toBe(1);
    expect(clampFocusDuration(Number.NaN, 25)).toBe(1);
    expect(clampFocusDuration(120 * 60, 0)).toBe(61);
    expect(clampFocusDuration(120 * 60, Number.NaN)).toBe(61);
  });
});

describe('formatTimerClock', () => {
  test('formats durations under an hour as MM:SS', () => {
    expect(formatTimerClock(0)).toBe('00:00');
    expect(formatTimerClock(5)).toBe('00:05');
    expect(formatTimerClock(59)).toBe('00:59');
    expect(formatTimerClock(60)).toBe('01:00');
    expect(formatTimerClock(3599)).toBe('59:59');
    expect(formatTimerClock(12.9)).toBe('00:12');
  });

  test('formats durations of an hour or more as H:MM:SS', () => {
    expect(formatTimerClock(3600)).toBe('1:00:00');
    expect(formatTimerClock(3661)).toBe('1:01:01');
    expect(formatTimerClock(36_000)).toBe('10:00:00');
  });

  test('returns 00:00 for negative, NaN, or infinite values', () => {
    expect(formatTimerClock(-1)).toBe('00:00');
    expect(formatTimerClock(Number.NaN)).toBe('00:00');
    expect(formatTimerClock(Number.POSITIVE_INFINITY)).toBe('00:00');
  });
});
