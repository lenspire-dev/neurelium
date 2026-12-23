import type { Milestone } from '../models/analytics';
import type { IsoDate, WeekStart } from '../models/common';
import type { Category, Task, Topic, Weekday } from '../models/hierarchy';
import type { TaskId, WeeklyPoolEntryId } from '../models/identifiers';
import type { WeeklyPoolEntry } from '../models/planning';
import { collectCategorySubtreeIds } from './hierarchy';
import { isReviewDue } from './spaced-repetition';
import { addDays, daysBetween, parseIsoDate } from './week';

export const DEFAULT_MINUTES_PER_WEIGHT = 20;
export const DEFAULT_LOW_ENERGY_MAX_MINUTES = 25;
export const DEFAULT_LOW_ENERGY_MAX_WEIGHT = 2;

export interface DailyCapacityConfig {
  readonly weekdayMinutes: number;
  readonly weekendMinutes: number;
  readonly restWeekdays?: readonly Weekday[];
  readonly holidayDates?: readonly IsoDate[];
}

export interface DailyLoad {
  readonly date: IsoDate;
  readonly budgetMinutes: number;
  readonly plannedMinutes: number;
  readonly remainingMinutes: number;
  readonly overloadedByMinutes: number;
  readonly isRestDay: boolean;
  readonly isOverloaded: boolean;
}

export interface EvaluateDailyLoadInput {
  readonly date: IsoDate;
  readonly entries: readonly WeeklyPoolEntry[];
  readonly tasksById: ReadonlyMap<TaskId, Task>;
  readonly config: DailyCapacityConfig;
  readonly fallbackPerWeight?: number;
}

export interface RescueRedistributionInput {
  readonly weekStart: WeekStart;
  readonly today: IsoDate;
  readonly entries: readonly WeeklyPoolEntry[];
  readonly tasks: readonly Task[];
  readonly topics?: readonly Topic[];
  readonly categories?: readonly Category[];
  readonly milestones?: readonly Milestone[];
  readonly config: DailyCapacityConfig;
  readonly fallbackPerWeight?: number;
}

export interface RescueMove {
  readonly entryId: WeeklyPoolEntryId;
  readonly taskId: TaskId;
  readonly fromDate: IsoDate | null;
  readonly toDate: IsoDate;
  readonly minutes: number;
}

export interface RescuePlan {
  readonly moves: readonly RescueMove[];
  readonly overflowToNextWeek: readonly WeeklyPoolEntryId[];
  readonly keptToday: readonly WeeklyPoolEntryId[];
}

export interface LowEnergyFilterOptions {
  readonly maxMinutes?: number;
  readonly maxWeight?: number;
  readonly fallbackPerWeight?: number;
}

/** Resolves a task's duration in minutes, falling back to `taskWeight * fallbackPerWeight`. */
export function resolveEstimatedMinutes(
  task: Pick<Task, 'estimatedMinutes' | 'taskWeight'>,
  fallbackPerWeight = DEFAULT_MINUTES_PER_WEIGHT
): number {
  if (
    task.estimatedMinutes !== null &&
    task.estimatedMinutes !== undefined &&
    Number.isFinite(task.estimatedMinutes) &&
    task.estimatedMinutes > 0
  ) {
    return Math.round(task.estimatedMinutes);
  }
  const weight = Number.isFinite(task.taskWeight) ? Math.max(0, task.taskWeight) : 0;
  return Math.round(weight * Math.max(0, fallbackPerWeight));
}

export function isRestOrHoliday(date: IsoDate, config: DailyCapacityConfig): boolean {
  if (config.holidayDates?.includes(date)) return true;
  if (config.restWeekdays && config.restWeekdays.length > 0) {
    const weekday = parseIsoDate(date).getUTCDay() as Weekday;
    if (config.restWeekdays.includes(weekday)) return true;
  }
  return false;
}

export function dailyBudgetMinutes(date: IsoDate, config: DailyCapacityConfig): number {
  if (isRestOrHoliday(date, config)) return 0;
  const weekday = parseIsoDate(date).getUTCDay() as Weekday;
  const isWeekend = weekday === 0 || weekday === 6;
  return Math.max(0, Math.round(isWeekend ? config.weekendMinutes : config.weekdayMinutes));
}

/** Evaluates planned workload vs. daily capacity budget for a single calendar date. */
export function evaluateDailyLoad(input: EvaluateDailyLoadInput): DailyLoad {
  const isRestDay = isRestOrHoliday(input.date, input.config);
  const budgetMinutes = isRestDay ? 0 : dailyBudgetMinutes(input.date, input.config);
  const fallback = input.fallbackPerWeight ?? DEFAULT_MINUTES_PER_WEIGHT;

  let plannedMinutes = 0;
  for (const entry of input.entries) {
    if (entry.plannedDate !== input.date) continue;
    if (entry.status === 'done' || entry.status === 'skipped') continue;
    const task = input.tasksById.get(entry.taskId);
    if (task === undefined) continue;
    plannedMinutes += resolveEstimatedMinutes(task, fallback);
  }

  const remainingMinutes = Math.max(0, budgetMinutes - plannedMinutes);
  const overloadedByMinutes = Math.max(0, plannedMinutes - budgetMinutes);

  return {
    date: input.date,
    budgetMinutes,
    plannedMinutes,
    remainingMinutes,
    overloadedByMinutes,
    isRestDay,
    isOverloaded: overloadedByMinutes > 0,
  };
}

/**
 * "Planı Kurtar": redistributes overdue (`plannedDate < today`) and excess today entries
 * across remaining non-rest days of the week in priority order:
 *   1. Reviews due
 *   2. Urgent milestone tasks (active & due within 14 days)
 *   3. Task weight & category importance
 * Habits (`kind === 'habit'` or `task.recurrenceRule != null`) are never moved.
 * Entries that cannot fit in the remaining week are returned in `overflowToNextWeek`.
 */
export function planRescueRedistribution(input: RescueRedistributionInput): RescuePlan {
  const fallback = input.fallbackPerWeight ?? DEFAULT_MINUTES_PER_WEIGHT;
  const taskById = new Map(input.tasks.map((task) => [task.id, task]));
  const topicById = new Map((input.topics ?? []).map((topic) => [topic.id, topic]));
  const categoryById = new Map((input.categories ?? []).map((cat) => [cat.id, cat]));

  const urgentTaskIds = collectUrgentMilestoneTaskIds(
    input.milestones ?? [],
    input.today,
    input.categories ?? [],
    input.topics ?? [],
    input.tasks
  );

  const weekEnd = addDays(input.weekStart, 6);
  const remainingDates: IsoDate[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(input.weekStart, offset);
    if (date >= input.today && date <= weekEnd) {
      remainingDates.push(date);
    }
  }

  // Remaining capacity per date after fixed entries (habits + future-planned entries).
  const capacityLeft = new Map<IsoDate, number>();
  for (const date of remainingDates) {
    capacityLeft.set(date, dailyBudgetMinutes(date, input.config));
  }

  interface CandidateEntry {
    readonly entry: WeeklyPoolEntry;
    readonly task: Task;
    readonly minutes: number;
    readonly priority: number;
  }

  const candidates: CandidateEntry[] = [];

  for (const entry of input.entries) {
    if (entry.weekStart !== input.weekStart) continue;
    if (entry.status === 'done' || entry.status === 'skipped') continue;
    const task = taskById.get(entry.taskId);
    if (task === undefined) continue;

    const minutes = resolveEstimatedMinutes(task, fallback);
    const isHabit = entry.kind === 'habit' || (task.recurrenceRule != null && task.recurrenceRule.trim() !== '');

    if (isHabit) {
      // Habits stay pinned to their planned date and consume capacity there.
      if (entry.plannedDate && capacityLeft.has(entry.plannedDate)) {
        capacityLeft.set(
          entry.plannedDate,
          Math.max(0, (capacityLeft.get(entry.plannedDate) ?? 0) - minutes)
        );
      }
      continue;
    }

    if (entry.plannedDate === null || entry.plannedDate === undefined) {
      // Unscheduled pool entries are not part of overdue/today overload rescue.
      continue;
    }

    if (entry.plannedDate > input.today) {
      // Already scheduled on a future day; reserve its capacity.
      if (capacityLeft.has(entry.plannedDate)) {
        capacityLeft.set(
          entry.plannedDate,
          Math.max(0, (capacityLeft.get(entry.plannedDate) ?? 0) - minutes)
        );
      }
      continue;
    }

    // Overdue (< today) or planned for today: eligible for rescue prioritization.
    const topic = topicById.get(task.topicId);
    const category = topic ? categoryById.get(topic.categoryId) : undefined;
    const reviewBoost = entry.kind === 'review' || isReviewDue(task, input.today) ? 1000 : 0;
    const milestoneBoost = urgentTaskIds.has(task.id) ? 500 : 0;
    const weightScore = task.taskWeight * 10 + (category?.importanceWeight ?? 0);

    candidates.push({
      entry,
      task,
      minutes,
      priority: reviewBoost + milestoneBoost + weightScore,
    });
  }

  candidates.sort(
    (a, b) =>
      b.priority - a.priority ||
      a.minutes - b.minutes ||
      a.entry.id.localeCompare(b.entry.id)
  );

  const moves: RescueMove[] = [];
  const overflowToNextWeek: WeeklyPoolEntryId[] = [];
  const keptToday: WeeklyPoolEntryId[] = [];

  for (const candidate of candidates) {
    let placedDate: IsoDate | null = null;
    for (const date of remainingDates) {
      const available = capacityLeft.get(date) ?? 0;
      if (available >= candidate.minutes) {
        capacityLeft.set(date, available - candidate.minutes);
        placedDate = date;
        break;
      }
    }

    if (placedDate === null) {
      overflowToNextWeek.push(candidate.entry.id);
    } else if (placedDate === candidate.entry.plannedDate) {
      keptToday.push(candidate.entry.id);
    } else {
      moves.push({
        entryId: candidate.entry.id,
        taskId: candidate.task.id,
        fromDate: candidate.entry.plannedDate ?? null,
        toDate: placedDate,
        minutes: candidate.minutes,
      });
    }
  }

  return { moves, overflowToNextWeek, keptToday };
}

/** True when a task is short, light, and not hard — ideal for low-energy mode. */
export function isLowEnergyTask(
  task: Task,
  options: LowEnergyFilterOptions = {}
): boolean {
  if (task.status === 'done' || task.status === 'skipped') return false;
  const maxMinutes = options.maxMinutes ?? DEFAULT_LOW_ENERGY_MAX_MINUTES;
  const maxWeight = options.maxWeight ?? DEFAULT_LOW_ENERGY_MAX_WEIGHT;
  const minutes = resolveEstimatedMinutes(task, options.fallbackPerWeight);
  return (
    minutes <= maxMinutes &&
    task.taskWeight <= maxWeight &&
    task.difficulty !== 'hard'
  );
}

/** Filters and ranks low-resistance tasks for low-energy mode (shortest & lightest first). */
export function filterLowEnergyTasks(
  tasks: readonly Task[],
  options: LowEnergyFilterOptions = {}
): Task[] {
  const fallback = options.fallbackPerWeight ?? DEFAULT_MINUTES_PER_WEIGHT;
  return tasks
    .filter((task) => isLowEnergyTask(task, options))
    .sort(
      (a, b) =>
        resolveEstimatedMinutes(a, fallback) - resolveEstimatedMinutes(b, fallback) ||
        a.taskWeight - b.taskWeight ||
        a.id.localeCompare(b.id)
    );
}

function collectUrgentMilestoneTaskIds(
  milestones: readonly Milestone[],
  today: IsoDate,
  categories: readonly Category[],
  topics: readonly Topic[],
  tasks: readonly Task[]
): Set<TaskId> {
  const urgent = new Set<TaskId>();
  if (milestones.length === 0) return urgent;

  for (const milestone of milestones) {
    if (
      milestone.status === 'achieved' ||
      milestone.status === 'paused' ||
      milestone.status === 'archived'
    ) {
      continue;
    }
    const daysLeft = daysBetween(today, milestone.dueDate);
    if (daysLeft > 14) continue;

    const scopeCategoryIds =
      milestone.scope.kind === 'category'
        ? collectCategorySubtreeIds(milestone.scope.categoryId, categories)
        : null;

    const scopeTopicIds = new Set(
      topics
        .filter((topic) =>
          scopeCategoryIds === null
            ? milestone.scope.kind === 'topic' && topic.id === milestone.scope.topicId
            : scopeCategoryIds.has(topic.categoryId)
        )
        .map((topic) => topic.id)
    );

    for (const task of tasks) {
      if (scopeTopicIds.has(task.topicId) && task.status !== 'done' && task.status !== 'skipped') {
        urgent.add(task.id);
      }
    }
  }

  return urgent;
}
