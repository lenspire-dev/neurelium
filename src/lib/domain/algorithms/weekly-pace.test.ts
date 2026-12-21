import { describe, expect, test } from 'bun:test';
import { evaluateWeeklyPace, normalizeDailyTargetPercent } from './weekly-pace';

const base = { weekStart: '2026-11-30', plannedWeight: 100, dailyTargetPercent: 15 };

describe('evaluateWeeklyPace', () => {
  test('day 1 at 15% is on track', () => {
    expect(evaluateWeeklyPace({ ...base, today: '2026-11-30', doneWeight: 15 })).toEqual({
      status: 'on-track',
      progressPercent: 15,
      targetPercent: 15,
      gapPercent: 0
    });
  });

  test('cumulative: 30% on Monday keeps Tuesday on track', () => {
    expect(evaluateWeeklyPace({ ...base, today: '2026-12-01', doneWeight: 30 })?.status).toBe(
      'on-track'
    );
  });

  test('behind reports the gap', () => {
    expect(evaluateWeeklyPace({ ...base, today: '2026-12-02', doneWeight: 22 })).toEqual({
      status: 'behind',
      progressPercent: 22,
      targetPercent: 45,
      gapPercent: 23
    });
  });

  test('target caps at 100', () => {
    expect(
      evaluateWeeklyPace({ ...base, dailyTargetPercent: 20, today: '2026-12-05', doneWeight: 100 })
        ?.targetPercent
    ).toBe(100);
  });

  test('empty pool gives null', () => {
    expect(
      evaluateWeeklyPace({ ...base, plannedWeight: 0, today: '2026-11-30', doneWeight: 0 })
    ).toBeNull();
  });

  test('today outside the week gives null', () => {
    expect(evaluateWeeklyPace({ ...base, today: '2026-12-07', doneWeight: 0 })).toBeNull();
    expect(evaluateWeeklyPace({ ...base, today: '2026-11-29', doneWeight: 0 })).toBeNull();
  });

  test('invalid daily target falls back to the normalized value', () => {
    expect(
      evaluateWeeklyPace({ ...base, dailyTargetPercent: Number.NaN, today: '2026-11-30', doneWeight: 0 })
        ?.targetPercent
    ).toBe(15);
  });

  test('uses exact ratio for on-track threshold and clamps progressPercent', () => {
    const belowTarget = evaluateWeeklyPace({
      weekStart: '2026-11-30',
      today: '2026-11-30',
      plannedWeight: 27,
      doneWeight: 4,
      dailyTargetPercent: 15
    });
    expect(belowTarget?.status).toBe('behind');
    expect(belowTarget?.progressPercent).toBe(15);
    expect(belowTarget?.gapPercent).toBe(0);

    const overComplete = evaluateWeeklyPace({
      ...base,
      today: '2026-11-30',
      doneWeight: 120
    });
    expect(overComplete?.progressPercent).toBe(100);
    expect(overComplete?.status).toBe('on-track');
  });
});

describe('normalizeDailyTargetPercent', () => {
  test('defaults, clamps and rounds', () => {
    expect(normalizeDailyTargetPercent(undefined)).toBe(15);
    expect(normalizeDailyTargetPercent(null)).toBe(15);
    expect(normalizeDailyTargetPercent('20')).toBe(15);
    expect(normalizeDailyTargetPercent(0)).toBe(1);
    expect(normalizeDailyTargetPercent(250)).toBe(100);
    expect(normalizeDailyTargetPercent(12.6)).toBe(13);
  });
});
