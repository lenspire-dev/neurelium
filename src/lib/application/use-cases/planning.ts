import { endOfWeek } from '../../domain/algorithms/week';
import type { WeekStart } from '../../domain/models/common';
import type { TaskId, WeeklyPoolEntryId, WorkspaceId } from '../../domain/models/identifiers';
import { asWeeklyPoolEntryId } from '../../domain/models/identifiers';
import type { WeeklyPoolEntry } from '../../domain/models/planning';
import type { Task } from '../../domain/models/hierarchy';
import type { ActivityLogRepository } from '../../domain/ports/activity-log-repository';
import type { ClockPort } from '../../domain/ports/clock-port';
import type { IdGeneratorPort } from '../../domain/ports/id-generator-port';
import type { TaskRepository } from '../../domain/ports/task-repository';
import type { WeeklyPoolRepository } from '../../domain/ports/weekly-pool-repository';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { requireWeekStart } from '../validation';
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
}

export async function addTaskToWeek(
  deps: PlanningDependencies,
  input: AddTaskToWeekInput
): Promise<WeeklyPoolEntry> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start');

  const task = await deps.tasks.findById(input.workspaceId, input.taskId);
  if (task === null) throw new NotFoundError('Task not found.');

  return deps.weeklyPool.save({
    id: asWeeklyPoolEntryId(deps.ids.next()),
    workspaceId: input.workspaceId,
    taskId: input.taskId,
    weekStart,
    status: 'todo',
    completedDate: null,
    createdAt: deps.clock.now().toISOString(),
  });
}

export interface MoveWeeklyPoolEntryInput {
  readonly workspaceId: WorkspaceId;
  readonly entryId: WeeklyPoolEntryId;
  readonly weekStart: WeekStart;
}

export async function moveWeeklyPoolEntry(
  deps: PlanningDependencies,
  input: MoveWeeklyPoolEntryInput
): Promise<WeeklyPoolEntry> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start');

  const entry = await deps.weeklyPool.findById(input.workspaceId, input.entryId);
  if (entry === null) throw new NotFoundError('Weekly pool entry not found.');
  if (entry.status === 'done' || entry.completedDate !== null) {
    throw new ConflictError('Completed entries cannot be moved to another week.');
  }
  if (entry.weekStart === weekStart) return entry;

  return deps.weeklyPool.save({ ...entry, weekStart });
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

export async function previewWeekRollover(
  deps: PlanningDependencies,
  input: { readonly workspaceId: WorkspaceId; readonly weekStart: WeekStart }
): Promise<WeekRolloverPreview> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start');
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
    incomplete: entries.filter((entry) => !isDone(entry) && entry.status !== 'skipped'),
    completed: entries.filter(isDone),
  };
}

export interface RolloverWeekInput {
  readonly workspaceId: WorkspaceId;
  readonly fromWeekStart: WeekStart;
  readonly toWeekStart: WeekStart;
}

export async function rolloverWeek(
  deps: PlanningDependencies,
  input: RolloverWeekInput
): Promise<readonly WeeklyPoolEntry[]> {
  const fromWeekStart = requireWeekStart(input.fromWeekStart, 'Source week start');
  const toWeekStart = requireWeekStart(input.toWeekStart, 'Target week start');
  if (toWeekStart <= fromWeekStart) {
    throw new ValidationError('Tasks can only be rolled forward.');
  }

  const preview = await previewWeekRollover(deps, {
    workspaceId: input.workspaceId,
    weekStart: fromWeekStart,
  });
  const targetEntries = await deps.weeklyPool.listByWeek(
    input.workspaceId,
    toWeekStart
  );
  const existingTaskIds = new Set(targetEntries.map((entry) => entry.taskId));
  const createdAt = deps.clock.now().toISOString();
  const created: WeeklyPoolEntry[] = [];

  for (const entry of preview.incomplete) {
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
