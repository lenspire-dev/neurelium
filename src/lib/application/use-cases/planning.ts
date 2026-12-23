import { plannedDatesForWeek } from '../../domain/algorithms/recurrence';
import { endOfWeek, isWithinDateRange } from '../../domain/algorithms/week';
import type { IsoDate, WeekStart } from '../../domain/models/common';
import type { TaskId, WeeklyPoolEntryId, WorkspaceId } from '../../domain/models/identifiers';
import { asWeeklyPoolEntryId } from '../../domain/models/identifiers';
import type { PoolEntryKind, WeeklyPoolEntry } from '../../domain/models/planning';
import type { Task } from '../../domain/models/hierarchy';
import type { WorkspaceWeekStart } from '../../domain/models/workspace';
import type { ActivityLogRepository } from '../../domain/ports/activity-log-repository';
import type { ClockPort } from '../../domain/ports/clock-port';
import type { IdGeneratorPort } from '../../domain/ports/id-generator-port';
import type { TaskRepository } from '../../domain/ports/task-repository';
import type { WeeklyPoolRepository } from '../../domain/ports/weekly-pool-repository';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import {
  requireIsoDate,
  requirePoolEntryKind,
  requireWeekStart,
} from '../validation';
import { setTaskStatus } from './hierarchy';

export interface PlanningDependencies {
  readonly weeklyPool: WeeklyPoolRepository;
  readonly tasks: TaskRepository;
  readonly activityLogs: ActivityLogRepository;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
}

export interface AddTaskToWeekInput {
  readonly workspaceId: WorkspaceId;
  readonly taskId: TaskId;
  readonly weekStart: WeekStart;
  readonly plannedDate?: IsoDate | null;
  readonly kind?: PoolEntryKind;
  readonly weekStartsOn?: WorkspaceWeekStart;
}

export async function addTaskToWeek(
  deps: PlanningDependencies,
  input: AddTaskToWeekInput
): Promise<WeeklyPoolEntry> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start', input.weekStartsOn);
  const plannedDate =
    input.plannedDate === undefined
      ? undefined
      : input.plannedDate === null
        ? null
        : requireIsoDate(input.plannedDate, 'Planned date');
  if (
    plannedDate !== undefined &&
    plannedDate !== null &&
    !isWithinDateRange(plannedDate, weekStart, endOfWeek(weekStart))
  ) {
    throw new ValidationError('Planned date must fall inside the planned week.');
  }
  const kind =
    input.kind === undefined
      ? undefined
      : requirePoolEntryKind(input.kind, 'Weekly entry kind');

  const task = await deps.tasks.findById(input.workspaceId, input.taskId);
  if (task === null) throw new NotFoundError('Task not found.');

  return deps.weeklyPool.save({
    id: asWeeklyPoolEntryId(deps.ids.next()),
    workspaceId: input.workspaceId,
    taskId: input.taskId,
    weekStart,
    status: 'todo',
    completedDate: null,
    ...(plannedDate !== undefined ? { plannedDate } : {}),
    ...(kind !== undefined ? { kind } : {}),
    createdAt: deps.clock.now().toISOString(),
  });
}

export interface MoveWeeklyPoolEntryInput {
  readonly workspaceId: WorkspaceId;
  readonly entryId: WeeklyPoolEntryId;
  readonly weekStart: WeekStart;
  readonly weekStartsOn?: WorkspaceWeekStart;
}

export async function moveWeeklyPoolEntry(
  deps: PlanningDependencies,
  input: MoveWeeklyPoolEntryInput
): Promise<WeeklyPoolEntry> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start', input.weekStartsOn);

  const entry = await deps.weeklyPool.findById(input.workspaceId, input.entryId);
  if (entry === null) throw new NotFoundError('Weekly pool entry not found.');
  if (entry.status === 'done' || entry.completedDate !== null) {
    throw new ConflictError('Completed entries cannot be moved to another week.');
  }
  if (entry.weekStart === weekStart) return entry;

  return deps.weeklyPool.save({
    ...entry,
    weekStart,
    ...(entry.plannedDate !== undefined && entry.plannedDate !== null
      ? { plannedDate: null }
      : {}),
  });
}

export interface RemoveWeeklyPoolEntryInput {
  readonly workspaceId: WorkspaceId;
  readonly entryId: WeeklyPoolEntryId;
}

export interface RemoveWeeklyPoolEntryResult {
  readonly task: Task | null;
}

export async function removeWeeklyPoolEntry(
  deps: PlanningDependencies,
  input: RemoveWeeklyPoolEntryInput
): Promise<RemoveWeeklyPoolEntryResult> {
  const entry = await deps.weeklyPool.findById(input.workspaceId, input.entryId);
  if (entry === null) throw new NotFoundError('Weekly pool entry not found.');

  const logs = await deps.activityLogs.listByTask(input.workspaceId, entry.taskId);
  const hadCompletion = logs.some((log) => log.entryId === entry.id);
  for (const log of logs) {
    if (log.entryId === entry.id) {
      await deps.activityLogs.delete(input.workspaceId, log.id);
    }
  }

  const remainingLogs = logs.filter((log) => log.entryId !== entry.id);
  const task = await deps.tasks.findById(input.workspaceId, entry.taskId);
  const resetTask =
    hadCompletion &&
    remainingLogs.length === 0 &&
    task !== null &&
    task.status === 'done'
      ? await setTaskStatus(deps, {
          workspaceId: input.workspaceId,
          taskId: entry.taskId,
          status: 'todo',
        })
      : task;

  await deps.weeklyPool.delete(input.workspaceId, input.entryId);
  return { task: resetTask };
}

export interface WeekRolloverPreview {
  readonly incomplete: readonly WeeklyPoolEntry[];
  readonly completed: readonly WeeklyPoolEntry[];
}

export interface PreviewWeekRolloverInput {
  readonly workspaceId: WorkspaceId;
  readonly weekStart: WeekStart;
  readonly weekStartsOn?: WorkspaceWeekStart;
}

export async function previewWeekRollover(
  deps: PlanningDependencies,
  input: PreviewWeekRolloverInput
): Promise<WeekRolloverPreview> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start', input.weekStartsOn);
  const entries = await deps.weeklyPool.listByWeek(input.workspaceId, weekStart);
  const logs = await deps.activityLogs.listByDateRange(
    input.workspaceId,
    weekStart,
    endOfWeek(weekStart)
  );
  const completedTaskIds = new Set(
    logs.filter((log) => log.entryId === null).map((log) => log.taskId)
  );
  const completedEntryIds = new Set(
    logs.flatMap((log) => (log.entryId !== null ? [log.entryId] : []))
  );
  const isDone = (entry: WeeklyPoolEntry) =>
    entry.status === 'done' ||
    completedEntryIds.has(entry.id) ||
    (entry.status === 'todo' && completedTaskIds.has(entry.taskId));

  return {
    incomplete: entries.filter(
      (entry) => entry.kind !== 'habit' && !isDone(entry) && entry.status !== 'skipped'
    ),
    completed: entries.filter(isDone),
  };
}

export interface RolloverWeekInput {
  readonly workspaceId: WorkspaceId;
  readonly fromWeekStart: WeekStart;
  readonly toWeekStart: WeekStart;
  readonly weekStartsOn?: WorkspaceWeekStart;
}

export async function rolloverWeek(
  deps: PlanningDependencies,
  input: RolloverWeekInput
): Promise<readonly WeeklyPoolEntry[]> {
  const fromWeekStart = requireWeekStart(
    input.fromWeekStart,
    'Source week start',
    input.weekStartsOn
  );
  const toWeekStart = requireWeekStart(
    input.toWeekStart,
    'Target week start',
    input.weekStartsOn
  );
  if (toWeekStart <= fromWeekStart) {
    throw new ValidationError('Tasks can only be rolled forward.');
  }

  const preview = await previewWeekRollover(deps, {
    workspaceId: input.workspaceId,
    weekStart: fromWeekStart,
    ...(input.weekStartsOn !== undefined ? { weekStartsOn: input.weekStartsOn } : {}),
  });
  const targetEntries = await deps.weeklyPool.listByWeek(
    input.workspaceId,
    toWeekStart
  );
  const existingTaskIds = new Set(targetEntries.map((entry) => entry.taskId));
  const createdAt = deps.clock.now().toISOString();
  const created: WeeklyPoolEntry[] = [];

  for (const entry of preview.incomplete) {
    if (entry.kind === 'habit') continue;
    if (existingTaskIds.has(entry.taskId)) continue;
    existingTaskIds.add(entry.taskId);
    created.push(
      await deps.weeklyPool.save({
        id: asWeeklyPoolEntryId(deps.ids.next()),
        workspaceId: input.workspaceId,
        taskId: entry.taskId,
        weekStart: toWeekStart,
        status: 'todo',
        completedDate: null,
        createdAt,
      })
    );
  }

  return created;
}

export interface MaterializeWeekHabitsInput {
  readonly workspaceId: WorkspaceId;
  readonly weekStart: WeekStart;
  readonly weekStartsOn?: WorkspaceWeekStart;
}

/**
 * Idempotently creates weekly pool entries for tasks with a recurrenceRule
 * in the target week.
 */
export async function materializeWeekHabits(
  deps: Pick<PlanningDependencies, 'weeklyPool' | 'tasks' | 'clock' | 'ids'>,
  input: MaterializeWeekHabitsInput
): Promise<readonly WeeklyPoolEntry[]> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start', input.weekStartsOn);
  const [tasks, existingEntries] = await Promise.all([
    deps.tasks.listByWorkspace(input.workspaceId),
    deps.weeklyPool.listByWeek(input.workspaceId, weekStart),
  ]);

  const createdAt = deps.clock.now().toISOString();
  const created: WeeklyPoolEntry[] = [];

  for (const task of tasks) {
    if (task.recurrenceRule === null || task.recurrenceRule === undefined) continue;
    if (task.status === 'skipped') continue;

    const plan = plannedDatesForWeek(task.recurrenceRule, weekStart);
    const taskEntries = existingEntries.filter((entry) => entry.taskId === task.id);

    if (plan.dates.length > 0) {
      const existingDates = new Set(
        taskEntries
          .map((entry) => entry.plannedDate)
          .filter((date): date is IsoDate => date !== null && date !== undefined)
      );
      for (const date of plan.dates) {
        if (existingDates.has(date)) continue;
        existingDates.add(date);
        created.push(
          await deps.weeklyPool.save({
            id: asWeeklyPoolEntryId(deps.ids.next()),
            workspaceId: input.workspaceId,
            taskId: task.id,
            weekStart,
            plannedDate: date,
            kind: 'habit',
            status: 'todo',
            completedDate: null,
            createdAt,
          })
        );
      }
    } else if (plan.unscheduledCount > 0) {
      const existingUnscheduled = taskEntries.filter(
        (entry) => (entry.plannedDate ?? null) === null
      ).length;
      const needed = Math.max(0, plan.unscheduledCount - existingUnscheduled);
      for (let i = 0; i < needed; i += 1) {
        created.push(
          await deps.weeklyPool.save({
            id: asWeeklyPoolEntryId(deps.ids.next()),
            workspaceId: input.workspaceId,
            taskId: task.id,
            weekStart,
            plannedDate: null,
            kind: 'habit',
            status: 'todo',
            completedDate: null,
            createdAt,
          })
        );
      }
    }
  }

  return created;
}

export interface SetEntryPlannedDateInput {
  readonly workspaceId: WorkspaceId;
  readonly entryId: WeeklyPoolEntryId;
  readonly plannedDate: IsoDate | null;
}

/** Sets or clears `plannedDate` on an existing weekly pool entry. */
export async function setEntryPlannedDate(
  deps: Pick<PlanningDependencies, 'weeklyPool'>,
  input: SetEntryPlannedDateInput
): Promise<WeeklyPoolEntry> {
  const entry = await deps.weeklyPool.findById(input.workspaceId, input.entryId);
  if (entry === null) throw new NotFoundError('Weekly pool entry not found.');

  const plannedDate =
    input.plannedDate === null
      ? null
      : requireIsoDate(input.plannedDate, 'Planned date');
  if (
    plannedDate !== null &&
    !isWithinDateRange(plannedDate, entry.weekStart, endOfWeek(entry.weekStart))
  ) {
    throw new ValidationError('Planned date must fall inside the planned week.');
  }

  if ((entry.plannedDate ?? null) === plannedDate) return entry;
  return deps.weeklyPool.save({ ...entry, plannedDate });
}
