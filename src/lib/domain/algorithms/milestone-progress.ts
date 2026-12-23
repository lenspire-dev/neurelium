import type {
  Milestone,
  MilestoneProgress,
  MilestoneStatus,
  PaceStatus,
} from '../models/analytics';
import type { IsoDate, IsoDateTime } from '../models/common';
import type { Category, Task, Topic, Weekday } from '../models/hierarchy';
import type { TaskId } from '../models/identifiers';
import { collectCategorySubtreeIds } from './hierarchy';
import { addDays, clampPercentage, daysBetween, isIsoDate, parseIsoDate, toLocalIsoDate } from './week';

export const PACE_TOLERANCE_PERCENTAGE = 5;

export interface MilestoneProgressContext {
  readonly milestone: Milestone;
  readonly today: IsoDate;
  readonly categories: readonly Category[];
  readonly topics: readonly Topic[];
  readonly tasks: readonly Task[];
  readonly restWeekdays?: readonly Weekday[];
  readonly holidayDates?: readonly IsoDate[];
}

/**
 * Counts non-rest, non-holiday study days in the half-open interval `(from, to]`.
 * When `restWeekdays` and `holidayDates` are omitted/empty, equals `Math.max(0, daysBetween(from, to))`.
 */
export function countStudyDays(
  from: IsoDate,
  to: IsoDate,
  restWeekdays?: readonly Weekday[],
  holidayDates?: readonly IsoDate[]
): number {
  const totalDays = daysBetween(from, to);
  if (totalDays <= 0) return 0;

  const restSet = new Set<Weekday>(restWeekdays ?? []);
  const holidaySet = new Set<IsoDate>(holidayDates ?? []);
  if (restSet.size === 0 && holidaySet.size === 0) return totalDays;

  let count = 0;
  for (let offset = 1; offset <= totalDays; offset += 1) {
    const date = addDays(from, offset);
    if (holidaySet.has(date)) continue;
    if (restSet.size > 0 && restSet.has(parseIsoDate(date).getUTCDay() as Weekday)) continue;
    count += 1;
  }
  return count;
}

export function calculateMilestoneProgress(
  context: MilestoneProgressContext
): MilestoneProgress {
  const scopeCategoryIds =
    context.milestone.scope.kind === 'category'
      ? collectCategorySubtreeIds(context.milestone.scope.categoryId, context.categories)
      : null;

  const scopeTopicIds = new Set(
    context.topics
      .filter((topic) =>
        scopeCategoryIds === null
          ? context.milestone.scope.kind === 'topic' &&
            topic.id === context.milestone.scope.topicId
          : scopeCategoryIds.has(topic.categoryId)
      )
      .map((topic) => topic.id)
  );

  const scopeTasks = context.tasks.filter(
    (task) => scopeTopicIds.has(task.topicId) && task.status !== 'skipped'
  );
  const completedTaskIds = new Set<TaskId>(
    scopeTasks
      .filter(
        (task) =>
          task.status === 'done' &&
          (task.doneDate === null || task.doneDate <= context.today)
      )
      .map((task) => task.id)
  );

  const missingTaskIds = scopeTasks
    .filter((task) => !completedTaskIds.has(task.id))
    .map((task) => task.id);

  const totalWeight = sumWeights(scopeTasks);
  const completedWeight = sumWeights(
    scopeTasks.filter((task) => completedTaskIds.has(task.id))
  );
  const completionPercentage =
    totalWeight > 0 ? clampPercentage((completedWeight / totalWeight) * 100) : 0;
  const targetProgressPercentage =
    context.milestone.targetPercentage > 0
      ? clampPercentage(
          (completionPercentage / context.milestone.targetPercentage) * 100
        )
      : 0;

  const effectiveStartDate = resolveStartDate(
    context.milestone.startDate,
    context.milestone.createdAt
  );
  const elapsedPercentage = calculateElapsedPercentage(
    effectiveStartDate,
    context.milestone.dueDate,
    context.today,
    context.restWeekdays,
    context.holidayDates
  );
  const remainingStudyDays = countStudyDays(
    context.today,
    context.milestone.dueDate,
    context.restWeekdays,
    context.holidayDates
  );
  const derivedStatus = deriveMilestoneStatus(
    context.milestone.status,
    targetProgressPercentage,
    totalWeight,
    context.today,
    context.milestone.dueDate
  );

  return {
    milestoneId: context.milestone.id,
    completedWeight,
    totalWeight,
    completedTaskCount: completedTaskIds.size,
    totalTaskCount: scopeTasks.length,
    completionPercentage,
    targetProgressPercentage,
    targetPercentage: context.milestone.targetPercentage,
    elapsedPercentage,
    pace: paceFor(targetProgressPercentage, elapsedPercentage),
    effectiveStartDate,
    remainingStudyDays,
    derivedStatus,
    missingTaskIds,
  };
}

function resolveStartDate(
  startDate: IsoDate | null | undefined,
  createdAt: IsoDateTime
): IsoDate {
  if (startDate !== null && startDate !== undefined && isIsoDate(startDate)) {
    return startDate;
  }
  const parsed = new Date(createdAt);
  return Number.isNaN(parsed.getTime()) ? createdAt.slice(0, 10) : toLocalIsoDate(parsed);
}

function calculateElapsedPercentage(
  startDate: IsoDate,
  dueDate: IsoDate,
  today: IsoDate,
  restWeekdays?: readonly Weekday[],
  holidayDates?: readonly IsoDate[]
): number {
  const totalStudyDays = countStudyDays(startDate, dueDate, restWeekdays, holidayDates);
  if (totalStudyDays <= 0) return today >= dueDate ? 100 : 0;
  if (today <= startDate) return 0;
  if (today >= dueDate) return 100;
  const elapsedStudyDays = countStudyDays(startDate, today, restWeekdays, holidayDates);
  return clampPercentage((elapsedStudyDays / totalStudyDays) * 100);
}

function deriveMilestoneStatus(
  explicitStatus: MilestoneStatus | undefined,
  targetProgressPercentage: number,
  totalWeight: number,
  today: IsoDate,
  dueDate: IsoDate
): MilestoneStatus {
  if (explicitStatus === 'paused' || explicitStatus === 'archived') {
    return explicitStatus;
  }
  if (totalWeight > 0 && targetProgressPercentage >= 100) {
    return 'achieved';
  }
  if (today > dueDate) {
    return 'missed';
  }
  return 'active';
}

function paceFor(completionPercentage: number, elapsedPercentage: number): PaceStatus {
  const difference = completionPercentage - elapsedPercentage;
  if (difference >= PACE_TOLERANCE_PERCENTAGE) return 'ahead';
  if (difference <= -PACE_TOLERANCE_PERCENTAGE) return 'behind';
  return 'on-track';
}

function sumWeights(tasks: readonly Task[]): number {
  return tasks.reduce((sum, task) => sum + task.taskWeight, 0);
}
