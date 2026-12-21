import type { WeeklyPace } from '../models/analytics';
import type { IsoDate, WeekStart } from '../models/common';
import { clampPercentage, daysBetween } from './week';

export const DEFAULT_DAILY_TARGET_PERCENT = 15;

export function normalizeDailyTargetPercent(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_DAILY_TARGET_PERCENT;
  }
  return Math.min(100, Math.max(1, Math.round(value)));
}

export interface WeeklyPaceInput {
  readonly weekStart: WeekStart;
  readonly today: IsoDate;
  readonly plannedWeight: number;
  readonly doneWeight: number;
  readonly dailyTargetPercent: number;
}

/**
 * Cumulative pace: by the Nth day of the week (1-7) at least
 * N × dailyTargetPercent of the planned weight should be done.
 */
export function evaluateWeeklyPace(input: WeeklyPaceInput): WeeklyPace | null {
  if (!(input.plannedWeight > 0)) return null;
  const offset = daysBetween(input.weekStart, input.today);
  if (offset < 0 || offset > 6) return null;

  const dayIndex = offset + 1;
  const daily = normalizeDailyTargetPercent(input.dailyTargetPercent);
  const targetPercent = Math.min(100, dayIndex * daily);
  const progressPercent = clampPercentage(
    Math.round((input.doneWeight / input.plannedWeight) * 100)
  );
  const onTrack = input.doneWeight * 100 >= targetPercent * input.plannedWeight;

  return {
    status: onTrack ? 'on-track' : 'behind',
    progressPercent,
    targetPercent,
    gapPercent: onTrack ? 0 : Math.max(0, targetPercent - progressPercent)
  };
}
