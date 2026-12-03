import type { DayOutcome } from '#lib/domain/algorithms/streak.js';
import { addDays, startOfWeek } from '#lib/domain/algorithms/week.js';
import type { IsoDate } from '#lib/domain/models/common.js';

export type CalendarOutcome = DayOutcome | 'future';

export interface CalendarWeek {
  readonly start: IsoDate;
  /** A date naming the month to print above this column, or null. */
  readonly monthDate: IsoDate | null;
  readonly days: readonly {
    readonly date: IsoDate;
    readonly outcome: CalendarOutcome;
    readonly isToday: boolean;
  }[];
}

/** The last `count` weeks as columns of seven days, oldest first. */
export function calendarWeeks(
  today: IsoDate,
  results: readonly { readonly date: IsoDate; readonly outcome: DayOutcome }[],
  count: number
): readonly CalendarWeek[] {
  const outcomes = new Map(results.map((day) => [day.date, day.outcome]));
  const first = addDays(startOfWeek(today), -7 * (count - 1));
  const weeks = Array.from({ length: count }, (_, week) => {
    const start = addDays(first, week * 7);
    const days = Array.from({ length: 7 }, (_, day) => {
      const date = addDays(start, day);
      return { date, outcome: outcomes.get(date) ?? ('future' as const), isToday: date === today };
    });
    const firstOfMonth = days.find((day) => day.date.endsWith('-01'))?.date;
    const monthDate = firstOfMonth ?? (week === 0 ? start : null);
    return { start: start as IsoDate, monthDate, days };
  });
  if (weeks[1]?.monthDate && weeks[0]) weeks[0] = { ...weeks[0], monthDate: null };
  return weeks;
}
