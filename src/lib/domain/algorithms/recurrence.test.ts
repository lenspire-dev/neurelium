import { describe, expect, test } from 'bun:test';
import {
  formatRecurrenceRule,
  isValidRecurrenceRule,
  parseRecurrenceRule,
  plannedDatesForWeek,
} from './recurrence';

describe('parseRecurrenceRule & isValidRecurrenceRule', () => {
  test('parses daily, weekdays, and times_per_week rules', () => {
    expect(parseRecurrenceRule('daily')).toEqual({ kind: 'daily' });
    expect(parseRecurrenceRule('  DAILY  ')).toEqual({ kind: 'daily' });
    expect(parseRecurrenceRule('weekdays:5,1,3,1')).toEqual({
      kind: 'weekdays',
      weekdays: [1, 3, 5],
    });
    expect(parseRecurrenceRule('times_per_week:3')).toEqual({
      kind: 'times_per_week',
      count: 3,
    });
  });

  test('rejects malformed or out-of-range rules', () => {
    expect(parseRecurrenceRule(null)).toBeNull();
    expect(parseRecurrenceRule('')).toBeNull();
    expect(parseRecurrenceRule('weekly')).toBeNull();
    expect(parseRecurrenceRule('weekdays:')).toBeNull();
    expect(parseRecurrenceRule('weekdays:7')).toBeNull();
    expect(parseRecurrenceRule('times_per_week:0')).toBeNull();
    expect(parseRecurrenceRule('times_per_week:8')).toBeNull();

    expect(isValidRecurrenceRule('daily')).toBe(true);
    expect(isValidRecurrenceRule('weekdays:1,3,5')).toBe(true);
    expect(isValidRecurrenceRule('times_per_week:4')).toBe(true);
    expect(isValidRecurrenceRule('invalid')).toBe(false);
  });

  test('formats parsed rules canonically', () => {
    expect(formatRecurrenceRule({ kind: 'daily' })).toBe('daily');
    expect(formatRecurrenceRule({ kind: 'weekdays', weekdays: [5, 1, 3] })).toBe('weekdays:1,3,5');
    expect(formatRecurrenceRule({ kind: 'times_per_week', count: 3 })).toBe('times_per_week:3');
  });
});

describe('plannedDatesForWeek', () => {
  // 2026-10-26 is Monday
  const mondayWeekStart = '2026-10-26';

  test('expands daily into all 7 dates of the week', () => {
    expect(plannedDatesForWeek('daily', mondayWeekStart)).toEqual({
      dates: [
        '2026-10-26',
        '2026-10-27',
        '2026-10-28',
        '2026-10-29',
        '2026-10-30',
        '2026-10-31',
        '2026-11-01',
      ],
      unscheduledCount: 0,
    });
  });

  test('expands weekdays:1,3,5 into Monday, Wednesday, Friday', () => {
    expect(plannedDatesForWeek('weekdays:1,3,5', mondayWeekStart)).toEqual({
      dates: ['2026-10-26', '2026-10-28', '2026-10-30'],
      unscheduledCount: 0,
    });
  });

  test('expands weekdays:0,6 into Saturday and Sunday in chronological order', () => {
    expect(plannedDatesForWeek('weekdays:0,6', mondayWeekStart)).toEqual({
      dates: ['2026-10-31', '2026-11-01'],
      unscheduledCount: 0,
    });
  });

  test('expands times_per_week into unscheduledCount with no concrete dates', () => {
    expect(plannedDatesForWeek('times_per_week:3', mondayWeekStart)).toEqual({
      dates: [],
      unscheduledCount: 3,
    });
  });

  test('returns empty plan for invalid or null rules', () => {
    expect(plannedDatesForWeek(null, mondayWeekStart)).toEqual({
      dates: [],
      unscheduledCount: 0,
    });
    expect(plannedDatesForWeek('bad', mondayWeekStart)).toEqual({
      dates: [],
      unscheduledCount: 0,
    });
  });
});
