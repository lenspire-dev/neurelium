import { describe, expect, test } from 'bun:test';
import { calendarWeeks } from './streak-calendar';

describe('calendarWeeks', () => {
  // 2026-12-03 is a Thursday.
  const weeks = calendarWeeks('2026-12-03', [{ date: '2026-12-01', outcome: 'met' }], 8);

  test('returns one column per week, oldest first, each starting on Monday', () => {
    expect(weeks).toHaveLength(8);
    expect(weeks[0]?.days).toHaveLength(7);
    expect(weeks[0]?.start).toBe('2026-10-12');
    expect(weeks[7]?.start).toBe('2026-11-30');
  });

  test('fills days without a result as future and marks today', () => {
    const current = weeks[7]!.days;

    expect(current[1]).toEqual({ date: '2026-12-01', outcome: 'met', isToday: false });
    expect(current[3]?.isToday).toBe(true);
    expect(current[6]?.outcome).toBe('future');
  });

  test('labels the first column and every column containing a new month', () => {
    expect(weeks.map((week) => week.monthDate)).toEqual([
      '2026-10-12',
      null,
      '2026-11-01',
      null,
      null,
      null,
      null,
      '2026-12-01'
    ]);
  });

  test('drops the first label when the next column starts a month, so they cannot overlap', () => {
    const short = calendarWeeks('2026-11-04', [], 3);

    expect(short.map((week) => week.monthDate)).toEqual([null, '2026-11-01', null]);
  });
});
