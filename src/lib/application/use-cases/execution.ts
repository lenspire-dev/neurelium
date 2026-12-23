import { MAX_DURATION_MINUTES } from '../../domain/algorithms/focus-timer';
import { nextReviewSchedule } from '../../domain/algorithms/spaced-repetition';
import {
  endOfWeek,
  isWithinDateRange,
  toLocalIsoDate,
} from '../../domain/algorithms/week';
import type { IsoDate, WeekStart } from '../../domain/models/common';
import type { ActivityLog } from '../../domain/models/execution';
import type { DifficultyRating, Task } from '../../domain/models/hierarchy';
import type { TaskId, WeeklyPoolEntryId, WorkspaceId } from '../../domain/models/identifiers';
import { asActivityLogId } from '../../domain/models/identifiers';
import type { PoolEntryKind, WeeklyPoolEntry } from '../../domain/models/planning';
import type { TaskStatus } from '../../domain/models/task-status';
import type { WorkspaceWeekStart } from '../../domain/models/workspace';
import type { ActivityLogRepository } from '../../domain/ports/activity-log-repository';
import type { CategoryRepository } from '../../domain/ports/category-repository';
import type { ClockPort } from '../../domain/ports/clock-port';
import type { IdGeneratorPort } from '../../domain/ports/id-generator-port';
import type { TaskRepository } from '../../domain/ports/task-repository';
import type { TopicRepository } from '../../domain/ports/topic-repository';
import type { WeeklyPoolRepository } from '../../domain/ports/weekly-pool-repository';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import {
  optionalBookmark,
  optionalNote,
  requireDifficultyRating,
  requireIsoDate,
  requireTaskStatus,
  requireWeekStart,
} from '../validation';
import { setTaskStatus } from './hierarchy';

export interface ExecutionDependencies {
  readonly tasks: TaskRepository;
  readonly weeklyPool: WeeklyPoolRepository;
  readonly activityLogs: ActivityLogRepository;
  readonly topics?: TopicRepository;
  readonly categories?: CategoryRepository;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
}

export interface CompleteTaskInput {
  readonly workspaceId: WorkspaceId;
  readonly taskId: TaskId;
  readonly weekStart: WeekStart;
  readonly completedDate: IsoDate;
  readonly note?: string;
  readonly durationMinutes?: number | null;
  readonly entryId?: WeeklyPoolEntryId;
  readonly difficultyRating?: DifficultyRating | null;
  readonly bookmarkSnapshot?: string | null;
  readonly weekStartsOn?: WorkspaceWeekStart;
}

export async function completeTask(
  deps: ExecutionDependencies,
  input: CompleteTaskInput
): Promise<ActivityLog> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start', input.weekStartsOn);
  const completedDate = requireIsoDate(input.completedDate, 'Completed date');
  const difficultyRating =
    input.difficultyRating === undefined
      ? undefined
      : input.difficultyRating === null
        ? null
        : requireDifficultyRating(input.difficultyRating, 'Difficulty rating');
  const bookmarkSnapshot =
    input.bookmarkSnapshot === undefined
      ? undefined
      : optionalBookmark(input.bookmarkSnapshot, 'Bookmark snapshot');

  if (!isWithinDateRange(completedDate, weekStart, endOfWeek(weekStart))) {
    throw new ValidationError('Completed date must fall inside the planned week.');
  }

  const task = await deps.tasks.findById(input.workspaceId, input.taskId);
  if (task === null) throw new NotFoundError('Task not found.');

  const entry = await resolveEntry(deps, input, weekStart);
  if (entry.completedDate !== null) {
    throw new ConflictError('This task occurrence is already completed.');
  }

  const existingLogs = await deps.activityLogs.listByTask(
    input.workspaceId,
    input.taskId
  );
  if (
    existingLogs.some(
      (log) =>
        log.entryId === entry.id ||
        (log.entryId === null &&
          isWithinDateRange(log.completedDate, weekStart, endOfWeek(weekStart)))
    )
  ) {
    throw new ConflictError('This task occurrence is already completed.');
  }

  const log = await saveCompletionLog(deps, {
    workspaceId: input.workspaceId,
    task,
    entryId: entry.id,
    completedDate,
    note: input.note,
    durationMinutes: input.durationMinutes,
    difficultyRating,
    sessionKind: entry.kind,
    bookmarkSnapshot,
  });

  try {
    await deps.weeklyPool.save({
      ...entry,
      status: 'done',
      completedDate,
    });
  } catch (error) {
    await deps.activityLogs.delete(input.workspaceId, log.id).catch(() => undefined);
    throw error;
  }

  const isRecurring =
    task.recurrenceRule !== null &&
    task.recurrenceRule !== undefined &&
    task.recurrenceRule.trim() !== '';

  let latestTask = task;
  if (!isRecurring) {
    const latestDoneDate = latestCompletedDate(existingLogs, completedDate);
    latestTask = await setTaskStatus(deps, {
      workspaceId: input.workspaceId,
      taskId: input.taskId,
      status: 'done',
      doneDate: latestDoneDate,
    });
  }

  if (latestTask.srEnabled) {
    const effectiveRating: DifficultyRating = difficultyRating ?? 'medium';
    const schedule = nextReviewSchedule(latestTask, completedDate, effectiveRating);
    await deps.tasks.save({
      ...latestTask,
      srStage: schedule.srStage,
      srIntervalDays: schedule.srIntervalDays,
      srDueDate: schedule.srDueDate,
      difficulty: effectiveRating,
      updatedAt: deps.clock.now().toISOString(),
    });
  }

  return log;
}

function latestCompletedDate(
  logs: readonly ActivityLog[],
  fallback?: IsoDate
): IsoDate | null {
  let latest: IsoDate | null = fallback ?? null;
  for (const log of logs) {
    if (latest === null || log.completedDate > latest) {
      latest = log.completedDate;
    }
  }
  return latest;
}

function normalizeAndValidateNote(value: string | undefined): string | null {
  const note = optionalNote(value);
  if (note !== null && note.length > MAX_NOTE_LENGTH) {
    throw new ValidationError(`Notes can be at most ${MAX_NOTE_LENGTH} characters.`);
  }
  return note;
}

function normalizeAndValidateDurationMinutes(value: number | null | undefined): number | null {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 1 || value > MAX_DURATION_MINUTES) {
    throw new ValidationError(
      `Duration must be a whole number between 1 and ${MAX_DURATION_MINUTES} minutes.`
    );
  }
  return value;
}

async function saveCompletionLog(
  deps: ExecutionDependencies,
  input: {
    readonly workspaceId: WorkspaceId;
    readonly task: Task;
    readonly entryId: WeeklyPoolEntryId;
    readonly completedDate: IsoDate;
    readonly note?: string | undefined;
    readonly durationMinutes?: number | null | undefined;
    readonly difficultyRating?: DifficultyRating | null | undefined;
    readonly sessionKind?: PoolEntryKind | undefined;
    readonly bookmarkSnapshot?: string | null | undefined;
  }
): Promise<ActivityLog> {
  const topic =
    deps.topics === undefined
      ? null
      : await deps.topics.findById(input.workspaceId, input.task.topicId);
  const category =
    topic === null || deps.categories === undefined
      ? null
      : await deps.categories.findById(input.workspaceId, topic.categoryId);

  const note = normalizeAndValidateNote(input.note);
  const durationMinutes = normalizeAndValidateDurationMinutes(input.durationMinutes);

  return deps.activityLogs.save({
    id: asActivityLogId(deps.ids.next()),
    workspaceId: input.workspaceId,
    taskId: input.task.id,
    entryId: input.entryId,
    completedDate: input.completedDate,
    taskName: input.task.title,
    topicName: topic?.name ?? null,
    categoryName: category?.name ?? null,
    note,
    durationMinutes,
    ...(input.difficultyRating !== undefined
      ? { difficultyRating: input.difficultyRating }
      : {}),
    ...(input.sessionKind !== undefined ? { sessionKind: input.sessionKind } : {}),
    ...(input.bookmarkSnapshot !== undefined
      ? { bookmarkSnapshot: input.bookmarkSnapshot }
      : {}),
    createdAt: deps.clock.now().toISOString(),
  });
}

export interface RepeatTaskCompletionInput {
  readonly workspaceId: WorkspaceId;
  readonly entryId: WeeklyPoolEntryId;
  readonly completedDate?: IsoDate;
  readonly note?: string;
  readonly durationMinutes?: number | null;
}

/** Logs another completion of the same weekly occurrence on the same day. */
export async function repeatTaskCompletion(
  deps: ExecutionDependencies,
  input: RepeatTaskCompletionInput
): Promise<ActivityLog> {
  const entry = await deps.weeklyPool.findById(input.workspaceId, input.entryId);
  if (entry === null) throw new NotFoundError('Weekly pool entry not found.');
  if (entry.status !== 'done' || entry.completedDate === null) {
    throw new ValidationError('Complete this occurrence before adding repeats.');
  }

  const completedDate = requireIsoDate(
    input.completedDate ?? entry.completedDate,
    'Completed date'
  );
  if (!isWithinDateRange(completedDate, entry.weekStart, endOfWeek(entry.weekStart))) {
    throw new ValidationError('Completed date must fall inside the planned week.');
  }

  const task = await deps.tasks.findById(input.workspaceId, entry.taskId);
  if (task === null) throw new NotFoundError('Task not found.');

  return saveCompletionLog(deps, {
    workspaceId: input.workspaceId,
    task,
    entryId: entry.id,
    completedDate,
    note: input.note,
    durationMinutes: input.durationMinutes,
  });
}

export interface RemoveRepeatedCompletionInput {
  readonly workspaceId: WorkspaceId;
  readonly entryId: WeeklyPoolEntryId;
}

/** Removes the newest repeat, keeping the occurrence itself completed. */
export async function removeRepeatedCompletion(
  deps: Pick<ExecutionDependencies, 'weeklyPool' | 'activityLogs'>,
  input: RemoveRepeatedCompletionInput
): Promise<ActivityLog> {
  const entry = await deps.weeklyPool.findById(input.workspaceId, input.entryId);
  if (entry === null) throw new NotFoundError('Weekly pool entry not found.');

  const logs = (await deps.activityLogs.listByTask(input.workspaceId, entry.taskId))
    .filter((log) => log.entryId === entry.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const latest = logs.at(-1);
  if (logs.length <= 1 || latest === undefined) {
    throw new ValidationError('Change the status instead of removing the only completion.');
  }

  await deps.activityLogs.delete(input.workspaceId, latest.id);
  return latest;
}

async function resolveEntry(
  deps: Pick<ExecutionDependencies, 'weeklyPool'>,
  input: CompleteTaskInput,
  weekStart: WeekStart
): Promise<WeeklyPoolEntry> {
  if (input.entryId !== undefined) {
    const entry = await deps.weeklyPool.findById(input.workspaceId, input.entryId);
    if (entry === null || entry.taskId !== input.taskId) {
      throw new NotFoundError('Weekly pool entry not found.');
    }
    if (entry.weekStart !== weekStart) {
      throw new ValidationError('Weekly pool entry is not in the selected week.');
    }
    return entry;
  }

  const entries = await deps.weeklyPool.listByTask(input.workspaceId, input.taskId);
  const entry =
    entries.find((item) => item.weekStart === weekStart && item.completedDate === null) ??
    entries.find((item) => item.weekStart === weekStart);
  if (entry === undefined) {
    throw new ValidationError('Task is not in the selected week pool.');
  }
  return entry;
}

export interface SetWeeklyEntryStatusInput {
  readonly workspaceId: WorkspaceId;
  readonly entryId: WeeklyPoolEntryId;
  readonly status: TaskStatus;
  readonly completedDate?: IsoDate;
  readonly durationMinutes?: number | null;
  readonly difficultyRating?: DifficultyRating | null;
  readonly bookmarkSnapshot?: string | null;
  readonly weekStartsOn?: WorkspaceWeekStart;
}

/** Changes one occurrence's status and syncs completion logs and task lifecycle status when needed. */
export async function setWeeklyEntryStatus(
  deps: ExecutionDependencies,
  input: SetWeeklyEntryStatusInput
): Promise<{ entry: WeeklyPoolEntry; log: ActivityLog | null; task: Task | null }> {
  const status = requireTaskStatus(input.status, 'Weekly entry status');

  const entry = await deps.weeklyPool.findById(input.workspaceId, input.entryId);
  if (entry === null) throw new NotFoundError('Weekly pool entry not found.');

  if (status === 'done') {
    if (entry.status === 'done') {
      return {
        entry,
        log: null,
        task: await deps.tasks.findById(input.workspaceId, entry.taskId)
      };
    }
    const completedDate =
      input.completedDate ?? toLocalIsoDate(deps.clock.now());
    const log = await completeTask(deps, {
      workspaceId: input.workspaceId,
      taskId: entry.taskId,
      weekStart: entry.weekStart,
      completedDate,
      entryId: entry.id,
      ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
      ...(input.difficultyRating !== undefined
        ? { difficultyRating: input.difficultyRating }
        : {}),
      ...(input.bookmarkSnapshot !== undefined
        ? { bookmarkSnapshot: input.bookmarkSnapshot }
        : {}),
      ...(input.weekStartsOn !== undefined ? { weekStartsOn: input.weekStartsOn } : {}),
    });
    return {
      entry: { ...entry, status: 'done', completedDate },
      log,
      task: await deps.tasks.findById(input.workspaceId, entry.taskId)
    };
  }

  const wasCompleted = entry.status === 'done' || entry.completedDate !== null;
  const updatedEntry = await deps.weeklyPool.save({
    ...entry,
    status,
    completedDate: null
  });
  await removeEntryCompletion(deps, input.workspaceId, entry);
  const remainingLogs = await deps.activityLogs.listByTask(
    input.workspaceId,
    entry.taskId
  );
  const task = await deps.tasks.findById(input.workspaceId, entry.taskId);
  let updatedTask = task;
  if (wasCompleted && task !== null && task.status === 'done') {
    if (remainingLogs.length === 0) {
      updatedTask = await setTaskStatus(deps, {
        workspaceId: input.workspaceId,
        taskId: entry.taskId,
        status: 'todo',
      });
    } else {
      const latestDoneDate = latestCompletedDate(remainingLogs);
      if (latestDoneDate !== null && latestDoneDate !== task.doneDate) {
        updatedTask = await setTaskStatus(deps, {
          workspaceId: input.workspaceId,
          taskId: entry.taskId,
          status: 'done',
          doneDate: latestDoneDate,
        });
      }
    }
  }

  return {
    entry: updatedEntry,
    log: null,
    task: updatedTask
  };
}

export interface RemoveWeekCompletionInput {
  readonly workspaceId: WorkspaceId;
  readonly taskId: TaskId;
  readonly weekStart: WeekStart;
}

export async function removeWeekCompletion(
  deps: Pick<ExecutionDependencies, 'activityLogs' | 'tasks' | 'clock'> &
    Partial<Pick<ExecutionDependencies, 'weeklyPool'>>,
  input: RemoveWeekCompletionInput
): Promise<void> {
  const end = endOfWeek(input.weekStart);
  let removed = false;

  if (deps.weeklyPool !== undefined) {
    const entries = await deps.weeklyPool.listByTask(input.workspaceId, input.taskId);
    for (const entry of entries) {
      if (
        entry.weekStart === input.weekStart &&
        (entry.status === 'done' || entry.completedDate !== null)
      ) {
        await deps.weeklyPool.save({
          ...entry,
          status: 'todo',
          completedDate: null,
        });
        removed = true;
      }
    }
  }

  const logs = await deps.activityLogs.listByTask(input.workspaceId, input.taskId);
  for (const log of logs) {
    if (isWithinDateRange(log.completedDate, input.weekStart, end)) {
      await deps.activityLogs.delete(input.workspaceId, log.id);
      removed = true;
    }
  }
  if (!removed) return;

  const remaining = await deps.activityLogs.listByTask(
    input.workspaceId,
    input.taskId
  );
  const task = await deps.tasks.findById(input.workspaceId, input.taskId);
  if (task === null || task.status !== 'done') return;

  if (remaining.length === 0) {
    await setTaskStatus(deps, {
      workspaceId: input.workspaceId,
      taskId: input.taskId,
      status: 'todo',
    });
    return;
  }

  const latestDoneDate = latestCompletedDate(remaining);
  if (latestDoneDate !== null && latestDoneDate !== task.doneDate) {
    await setTaskStatus(deps, {
      workspaceId: input.workspaceId,
      taskId: input.taskId,
      status: 'done',
      doneDate: latestDoneDate,
    });
  }
}

async function removeEntryCompletion(
  deps: Pick<ExecutionDependencies, 'activityLogs'>,
  workspaceId: WorkspaceId,
  entry: WeeklyPoolEntry
): Promise<void> {
  const end = endOfWeek(entry.weekStart);
  const logs = await deps.activityLogs.listByTask(workspaceId, entry.taskId);
  for (const log of logs) {
    if (
      log.entryId === entry.id ||
      (log.entryId === null && isWithinDateRange(log.completedDate, entry.weekStart, end))
    ) {
      await deps.activityLogs.delete(workspaceId, log.id);
    }
  }
}

export const MAX_NOTE_LENGTH = 500;

export interface SetActivityLogNoteInput {
  readonly log: ActivityLog;
  readonly note: string;
}

/** Adds, replaces or clears (blank text) the note on a completion log. */
export async function setActivityLogNote(
  deps: Pick<ExecutionDependencies, 'activityLogs'>,
  input: SetActivityLogNoteInput
): Promise<ActivityLog> {
  const note = normalizeAndValidateNote(input.note);
  if (note === input.log.note) return input.log;
  return deps.activityLogs.save({ ...input.log, note });
}
