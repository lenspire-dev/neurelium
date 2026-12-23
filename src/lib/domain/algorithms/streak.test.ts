import { describe, expect, test } from 'bun:test';
import { computeStreak, weekDayResults, type DayResult } from './streak';

const week = '2026-11-30';

describe('weekDayResults', () => {
  test('uses cumulative targets and first completion dates', () => {
    const days = weekDayResults({
      weekStart: week,
      today: '2026-12-02',
      dailyTargetPercent: 15,
      entries: [
        { weight: 3, firstDoneDate: '2026-11-30' },
        { weight: 3, firstDoneDate: '2026-12-02' },
        { weight: 4, firstDoneDate: null }
      ]
    });
    expect(days.map((day) => day.outcome)).toEqual(['met', 'met', 'met']);
    expect(days.map((day) => day.progressPercent)).toEqual([30, 30, 60]);
    expect(days.map((day) => day.targetPercent)).toEqual([15, 30, 45]);
  });

  test('a past day below target is missed, today below target is pending', () => {
    const days = weekDayResults({
      weekStart: week,
      today: '2026-12-01',
      dailyTargetPercent: 50,
      entries: [{ weight: 10, firstDoneDate: null }]
    });
    expect(days.map((day) => day.outcome)).toEqual(['missed', 'pending']);
  });

  test('an empty pool yields skip days', () => {
    const days = weekDayResults({
      weekStart: week,
      today: '2026-12-06',
      dailyTargetPercent: 15,
      entries: []
    });
    expect(days).toHaveLength(7);
    expect(days.every((day) => day.outcome === 'skip')).toBe(true);
  });

  test('stops at today', () => {
    expect(
      weekDayResults({ weekStart: week, today: '2026-11-29', dailyTargetPercent: 15, entries: [] })
    ).toHaveLength(0);
  });

  test('uses exact ratio rather than rounded percentage for target comparison', () => {
    const days = weekDayResults({
      weekStart: week,
      today: '2026-11-30',
      dailyTargetPercent: 15,
      entries: [
        { weight: 4, firstDoneDate: '2026-11-30' },
        { weight: 23, firstDoneDate: null }
      ]
    });
    // 4 / 27 = 14.81% rounds to 15, but is strictly below the 15% target.
    expect(days[0]?.progressPercent).toBe(15);
    expect(days[0]?.outcome).toBe('pending');
  });

  test('clamps progressPercent when done weight exceeds planned weight', () => {
    const days = weekDayResults({
      weekStart: week,
      today: '2026-11-30',
      dailyTargetPercent: 15,
      entries: [{ weight: 10, firstDoneDate: '2026-11-30' }]
    });
    expect(days[0]?.progressPercent).toBe(100);
  });
});

function days(...outcomes: DayResult['outcome'][]): DayResult[] {
  return outcomes.map((outcome, index) => ({
    date: `2026-12-${String(index + 1).padStart(2, '0')}`,
    outcome,
    progressPercent: 0,
    targetPercent: 0
  }));
}

describe('computeStreak', () => {
  test('counts met days back from the latest', () => {
    expect(computeStreak(days('missed', 'met', 'met', 'met'))).toEqual({ current: 3, longest: 3 });
  });

  test('pending today does not break the streak', () => {
    expect(computeStreak(days('met', 'met', 'pending'))).toEqual({ current: 2, longest: 2 });
  });

  test('skip days are ignored', () => {
    expect(computeStreak(days('met', 'skip', 'skip', 'met'))).toEqual({ current: 2, longest: 2 });
  });

  test('a missed day resets the current streak but keeps the longest', () => {
    expect(computeStreak(days('met', 'met', 'met', 'missed', 'met'))).toEqual({
      current: 1,
      longest: 3
    });
  });

  test('no days gives zero', () => {
    expect(computeStreak([])).toEqual({ current: 0, longest: 0 });
  });

  test('rest and frozen days preserve streak without inflating it', () => {
    expect(computeStreak(days('met', 'rest', 'frozen', 'met'))).toEqual({
      current: 2,
      longest: 2,
    });
  });
});

describe('weekDayResults with rest, holiday, and frozen days', () => {
  test('rest and frozen days do not inflate cumulative target and allow met bonus', () => {
    // 2026-11-30 is Monday (1), 2026-12-01 Tue (2), 2026-12-02 Wed (3), 2026-12-03 Thu (4)
    const result = weekDayResults({
      weekStart: week,
      today: '2026-12-03',
      dailyTargetPercent: 20,
      restWeekdays: [2], // Tuesday rest
      frozenDates: ['2026-12-02'], // Wednesday frozen
      entries: [
        { weight: 2, firstDoneDate: '2026-11-30' }, // 20% on Mon
        { weight: 8, firstDoneDate: null },
      ],
    });

    // Mon: study day 1 -> target 20%, done 20% -> met
    // Tue (rest): target stays 20%, done 20% -> met bonus!
    // Wed (frozen): target stays 20%, done 20% -> met bonus!
    // Thu: study day 2 -> target 40%, done 20% -> pending (today)
    expect(result.map((d) => d.targetPercent)).toEqual([20, 20, 20, 40]);
    expect(result.map((d) => d.outcome)).toEqual(['met', 'met', 'met', 'pending']);
  });

  test('holiday and frozen days yield rest/frozen when no target met instead of missed', () => {
    const result = weekDayResults({
      weekStart: week,
      today: '2026-12-02',
      dailyTargetPercent: 20,
      holidayDates: ['2026-11-30'],
      frozenDates: ['2026-12-01'],
      entries: [{ weight: 10, firstDoneDate: null }],
    });

    expect(result.map((d) => d.outcome)).toEqual(['rest', 'frozen', 'pending']);
    expect(result.map((d) => d.targetPercent)).toEqual([0, 0, 20]);
  });
});
