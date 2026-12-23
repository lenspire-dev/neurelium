import type { IsoDate, WeekStart } from '../models/common';
import type { Weekday } from '../models/hierarchy';
import { addDays, clampPercentage, daysBetween, parseIsoDate } from './week';
import { normalizeDailyTargetPercent } from './weekly-pace';

export type DayOutcome = 'met' | 'missed' | 'pending' | 'skip' | 'rest' | 'frozen';

export interface DayResult {
  readonly date: IsoDate;
  readonly outcome: DayOutcome;
  /** Cumulative weighted progress of the week at the end of this day (0-100). */
  readonly progressPercent: number;
  readonly targetPercent: number;
}

export interface WeekDayInput {
  readonly weekStart: WeekStart;
  readonly today: IsoDate;
  readonly dailyTargetPercent: number;
  /** One item per pool entry of this week. */
  readonly entries: readonly {
    readonly weight: number;
    /** First completion date of the entry, or null when not completed. */
    readonly firstDoneDate: IsoDate | null;
  }[];
  /** Recurring rest weekdays (0 = Sunday .. 6 = Saturday) that don't break streaks or inflate targets. */
  readonly restWeekdays?: readonly Weekday[];
  /** Specific holiday dates treated as rest days. */
  readonly holidayDates?: readonly IsoDate[];
  /** Streak-freeze dates that protect streaks without inflating cumulative targets. */
  readonly frozenDates?: readonly IsoDate[];
}

/**
 * Outcome of each day of a week up to and including today.
 * A week with an empty pool yields `skip` days: they neither break nor extend a streak.
 * Rest and frozen days neither break streaks nor inflate cumulative targets,
 * but if the target is still met on a rest/frozen day with work done, it counts as a `'met'` bonus.
 * Today is `met` once the target is reached, otherwise `pending`.
 */
export function weekDayResults(input: WeekDayInput): DayResult[] {
  const planned = input.entries.reduce((sum, entry) => sum + entry.weight, 0);
  const daily = normalizeDailyTargetPercent(input.dailyTargetPercent);
  const restWeekdays = new Set<Weekday>(input.restWeekdays ?? []);
  const holidayDates = new Set<IsoDate>(input.holidayDates ?? []);
  const frozenDates = new Set<IsoDate>(input.frozenDates ?? []);
  const results: DayResult[] = [];

  let studyDaysSoFar = 0;

  for (let index = 0; index < 7; index += 1) {
    const date = addDays(input.weekStart, index);
    if (daysBetween(input.today, date) > 0) break;

    const isFrozen = frozenDates.has(date);
    const isRest =
      holidayDates.has(date) ||
      (restWeekdays.size > 0 && restWeekdays.has(parseIsoDate(date).getUTCDay() as Weekday));

    if (!isRest && !isFrozen) {
      studyDaysSoFar += 1;
    }

    const targetPercent = Math.min(100, studyDaysSoFar * daily);

    if (planned <= 0) {
      const outcome: DayOutcome = isFrozen ? 'frozen' : isRest ? 'rest' : 'skip';
      results.push({ date, outcome, progressPercent: 0, targetPercent });
      continue;
    }

    const done = input.entries.reduce(
      (sum, entry) =>
        entry.firstDoneDate !== null && daysBetween(entry.firstDoneDate, date) >= 0
          ? sum + entry.weight
          : sum,
      0
    );
    const progressPercent = clampPercentage(Math.round((done / planned) * 100));

    if (isFrozen || isRest) {
      const bonusTarget = studyDaysSoFar > 0 ? targetPercent : daily;
      const metBonus = done > 0 && done * 100 >= bonusTarget * planned;
      const outcome: DayOutcome = metBonus ? 'met' : isFrozen ? 'frozen' : 'rest';
      results.push({ date, outcome, progressPercent, targetPercent });
      continue;
    }

    const met = done * 100 >= targetPercent * planned;
    const outcome: DayOutcome = met ? 'met' : date === input.today ? 'pending' : 'missed';
    results.push({ date, outcome, progressPercent, targetPercent });
  }

  return results;
}

export interface StreakSummary {
  readonly current: number;
  readonly longest: number;
}

/** Days must be in ascending date order. */
export function computeStreak(days: readonly DayResult[]): StreakSummary {
  let longest = 0;
  let run = 0;
  for (const day of days) {
    if (day.outcome === 'met') {
      run += 1;
      longest = Math.max(longest, run);
    } else if (day.outcome === 'missed') {
      run = 0;
    }
  }

  let current = 0;
  for (let index = days.length - 1; index >= 0; index -= 1) {
    const day = days[index]!;
    if (day.outcome === 'met') current += 1;
    else if (day.outcome === 'missed') break;
  }

  return { current, longest };
}
