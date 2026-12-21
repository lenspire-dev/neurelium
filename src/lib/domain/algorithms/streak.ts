import type { IsoDate, WeekStart } from '../models/common';
import { addDays, clampPercentage, daysBetween } from './week';
import { normalizeDailyTargetPercent } from './weekly-pace';

export type DayOutcome = 'met' | 'missed' | 'pending' | 'skip';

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
}

/**
 * Outcome of each day of a week up to and including today.
 * A week with an empty pool yields `skip` days: they neither break nor extend a streak.
 * Today is `met` once the target is reached, otherwise `pending`.
 */
export function weekDayResults(input: WeekDayInput): DayResult[] {
  const planned = input.entries.reduce((sum, entry) => sum + entry.weight, 0);
  const daily = normalizeDailyTargetPercent(input.dailyTargetPercent);
  const results: DayResult[] = [];

  for (let index = 0; index < 7; index += 1) {
    const date = addDays(input.weekStart, index);
    if (daysBetween(input.today, date) > 0) break;
    const targetPercent = Math.min(100, (index + 1) * daily);

    if (planned <= 0) {
      results.push({ date, outcome: 'skip', progressPercent: 0, targetPercent });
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
