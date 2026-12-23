import type { IsoDate } from '../models/common';
import type { DifficultyRating, Task } from '../models/hierarchy';
import { addDays } from './week';

export const DEFAULT_REVIEW_INTERVALS: readonly number[] = [1, 3, 7, 21];
export const MASTERED_INTERVAL_DAYS = 30;

export interface SpacedRepetitionState {
  readonly srStage?: number | null;
  readonly srIntervalDays?: number | null;
  readonly srDueDate?: IsoDate | null;
}

export interface SpacedRepetitionUpdate {
  readonly srStage: number;
  readonly srIntervalDays: number;
  readonly srDueDate: IsoDate;
}

/**
 * Computes the next spaced-repetition stage, interval, and due date after a review.
 * - `hard`: drops one stage (min 0)
 * - `medium`: advances one stage (capped at last review stage, or stays mastered)
 * - `easy`: advances two stages (reaches mastered = +30 days when past the last interval)
 */
export function nextReviewSchedule(
  current: SpacedRepetitionState | null | undefined,
  completedDate: IsoDate,
  rating: DifficultyRating = 'medium',
  intervals: readonly number[] = DEFAULT_REVIEW_INTERVALS
): SpacedRepetitionUpdate {
  const safeIntervals = intervals.length > 0 ? intervals : DEFAULT_REVIEW_INTERVALS;
  const maxStage = safeIntervals.length; // stage === safeIntervals.length means mastered
  const lastIndex = safeIntervals.length - 1;
  const rawStage = current?.srStage;
  const hasStage = rawStage !== null && rawStage !== undefined && Number.isFinite(rawStage);
  const currentStage = hasStage ? Math.max(0, Math.min(maxStage, Math.trunc(rawStage))) : -1;

  let nextStage: number;
  if (rating === 'hard') {
    nextStage = Math.max(0, currentStage - 1);
  } else if (rating === 'easy') {
    nextStage = Math.min(maxStage, currentStage + 2);
  } else {
    nextStage =
      currentStage >= maxStage ? maxStage : Math.min(lastIndex, currentStage + 1);
  }

  const srIntervalDays =
    nextStage >= maxStage
      ? MASTERED_INTERVAL_DAYS
      : (safeIntervals[nextStage] ?? safeIntervals[0] ?? 1);

  return {
    srStage: nextStage,
    srIntervalDays,
    srDueDate: addDays(completedDate, srIntervalDays),
  };
}

/** True when a task has spaced repetition enabled and its review is due on or before `today`. */
export function isReviewDue(
  task: Pick<Task, 'srEnabled' | 'srDueDate' | 'status'>,
  today: IsoDate
): boolean {
  if (!task.srEnabled) return false;
  if (task.status === 'skipped') return false;
  if (task.srDueDate === null || task.srDueDate === undefined) return false;
  return task.srDueDate <= today;
}
