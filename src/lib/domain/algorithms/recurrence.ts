import type { IsoDate, WeekStart } from '../models/common';
import type { Weekday } from '../models/hierarchy';
import { addDays, parseIsoDate } from './week';

export type ParsedRecurrence =
  | { readonly kind: 'daily' }
  | { readonly kind: 'weekdays'; readonly weekdays: readonly Weekday[] }
  | { readonly kind: 'times_per_week'; readonly count: number };

const WEEKDAYS_PATTERN = /^weekdays:([0-6](?:,[0-6])*)$/;
const TIMES_PER_WEEK_PATTERN = /^times_per_week:([1-7])$/;

/**
 * Parses a recurrence rule string:
 * - `'daily'`
 * - `'weekdays:1,3,5'` (0 = Sunday .. 6 = Saturday)
 * - `'times_per_week:3'` (1..7)
 */
export function parseRecurrenceRule(rule: string | null | undefined): ParsedRecurrence | null {
  if (rule === null || rule === undefined) return null;
  const normalized = rule.trim().toLowerCase();
  if (normalized === '') return null;
  if (normalized === 'daily') return { kind: 'daily' };

  const weekdaysMatch = WEEKDAYS_PATTERN.exec(normalized);
  if (weekdaysMatch !== null && weekdaysMatch[1] !== undefined) {
    const unique = Array.from(
      new Set(weekdaysMatch[1].split(',').map((token) => Number(token) as Weekday))
    ).sort((a, b) => a - b);
    if (unique.length === 0) return null;
    return { kind: 'weekdays', weekdays: unique };
  }

  const timesMatch = TIMES_PER_WEEK_PATTERN.exec(normalized);
  if (timesMatch !== null && timesMatch[1] !== undefined) {
    return { kind: 'times_per_week', count: Number(timesMatch[1]) };
  }

  return null;
}

export function isValidRecurrenceRule(rule: string | null | undefined): boolean {
  return parseRecurrenceRule(rule) !== null;
}

export function formatRecurrenceRule(parsed: ParsedRecurrence): string {
  switch (parsed.kind) {
    case 'daily':
      return 'daily';
    case 'weekdays': {
      const unique = Array.from(new Set(parsed.weekdays)).sort((a, b) => a - b);
      return `weekdays:${unique.join(',')}`;
    }
    case 'times_per_week': {
      const clamped = Math.min(7, Math.max(1, Math.trunc(parsed.count)));
      return `times_per_week:${clamped}`;
    }
  }
}

export interface WeekRecurrencePlan {
  readonly dates: IsoDate[];
  readonly unscheduledCount: number;
}

/**
 * Expands a recurrence rule into concrete planned dates (or unscheduled pool slots)
 * for the 7-day week starting at `weekStart`.
 */
export function plannedDatesForWeek(
  rule: string | null | undefined,
  weekStart: WeekStart
): WeekRecurrencePlan {
  const parsed = parseRecurrenceRule(rule);
  if (parsed === null) return { dates: [], unscheduledCount: 0 };

  if (parsed.kind === 'times_per_week') {
    return { dates: [], unscheduledCount: parsed.count };
  }

  const dates: IsoDate[] = [];
  const weekdaySet = parsed.kind === 'weekdays' ? new Set(parsed.weekdays) : null;

  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(weekStart, offset);
    if (weekdaySet === null) {
      dates.push(date);
    } else {
      const day = parseIsoDate(date).getUTCDay() as Weekday;
      if (weekdaySet.has(day)) dates.push(date);
    }
  }

  return { dates, unscheduledCount: 0 };
}
