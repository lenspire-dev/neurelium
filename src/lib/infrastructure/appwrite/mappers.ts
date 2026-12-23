import type { Models } from 'appwrite';
import {
  isActivityAction,
  isActivityEntityType,
  type ActivityEvent
} from '../../domain/models/activity';
import type { Milestone } from '../../domain/models/analytics';
import { isCategoryStatus } from '../../domain/models/category-status';
import { isCategoryColor, type CategoryColor } from '../../domain/models/category-color';
import type { ActivityLog } from '../../domain/models/execution';
import type { Category, Task, Topic } from '../../domain/models/hierarchy';
import { DEFAULT_TASK_STATUS, isTaskStatus } from '../../domain/models/task-status';
import {
  asActivityEventId,
  asActivityLogId,
  asCategoryId,
  asMilestoneId,
  asTaskId,
  asTopicId,
  asUserId,
  asWeeklyPoolEntryId,
  asWorkspaceId
} from '../../domain/models/identifiers';
import type { WeeklyPoolEntry } from '../../domain/models/planning';
import type { Workspace } from '../../domain/models/workspace';
import { normalizeDailyTargetPercent } from '../../domain/algorithms/weekly-pace';
import { normalizeWeightGrade } from '../../domain/models/weight';

export type StoredRow = Models.Row & Record<string, unknown>;
export type RowData = Record<string, unknown>;

export type DifficultyRating = 'easy' | 'medium' | 'hard';
export type SessionKind = 'one_off' | 'habit' | 'review';
export type MilestoneStatus = 'active' | 'achieved' | 'missed' | 'paused' | 'archived';

export interface StoredSubtask {
  readonly id: string;
  readonly title: string;
  readonly done: boolean;
  readonly order?: number;
}

export interface StoredStudyLink {
  readonly id?: string;
  readonly title: string;
  readonly url: string;
}

interface WorkspaceV3Fields {
  readonly dailyCapacityWeekday?: number | null;
  readonly dailyCapacityWeekend?: number | null;
  readonly restDays?: readonly number[] | null;
  readonly holidayDates?: readonly string[] | null;
  readonly frozenDates?: readonly string[] | null;
  readonly streakFreezesRemaining?: number | null;
  readonly inboxTopicId?: string | null;
  readonly simpleMode?: boolean | null;
}

interface TaskV3Fields {
  readonly estimatedMinutes?: number | null;
  readonly recurrenceRule?: string | null;
  readonly srEnabled?: boolean | null;
  readonly srStage?: number | null;
  readonly srIntervalDays?: number | null;
  readonly srDueDate?: string | null;
  readonly difficulty?: DifficultyRating | null;
  readonly contextBookmark?: string | null;
  readonly subtasks?: readonly StoredSubtask[] | null;
  readonly studyLinks?: readonly StoredStudyLink[] | null;
}

interface WeeklyPoolEntryV3Fields {
  readonly plannedDate?: string | null;
  readonly kind?: SessionKind | null;
}

interface ActivityLogV3Fields {
  readonly difficultyRating?: DifficultyRating | null;
  readonly sessionKind?: SessionKind | null;
  readonly bookmarkSnapshot?: string | null;
}

interface MilestoneV3Fields {
  readonly startDate?: string | null;
  readonly status?: MilestoneStatus | null;
}

const DIFFICULTY_RATINGS = new Set<string>(['easy', 'medium', 'hard']);
const SESSION_KINDS = new Set<string>(['one_off', 'habit', 'review']);
const MILESTONE_STATUSES = new Set<string>([
  'active',
  'achieved',
  'missed',
  'paused',
  'archived'
]);

function isDifficultyRating(value: unknown): value is DifficultyRating {
  return typeof value === 'string' && DIFFICULTY_RATINGS.has(value);
}

function isSessionKind(value: unknown): value is SessionKind {
  return typeof value === 'string' && SESSION_KINDS.has(value);
}

function isMilestoneStatus(value: unknown): value is MilestoneStatus {
  return typeof value === 'string' && MILESTONE_STATUSES.has(value);
}

function isWeekday(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isStoredSubtask(value: unknown): value is StoredSubtask {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.done === 'boolean' &&
    (item.order === undefined || typeof item.order === 'number')
  );
}

function isStoredStudyLink(value: unknown): value is StoredStudyLink {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.title === 'string' &&
    typeof item.url === 'string' &&
    (item.id === undefined || typeof item.id === 'string')
  );
}

export function parseJsonArray<T>(
  value: unknown,
  guard: (item: unknown) => item is T
): T[] {
  if (Array.isArray(value)) {
    return value.filter(guard);
  }
  if (typeof value !== 'string' || value.trim() === '') {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(guard);
  } catch {
    return [];
  }
}

function nullableBoolean(row: StoredRow, key: string): boolean | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== 'boolean') {
    throw new Error(`Appwrite row ${row.$id} has a non-boolean column "${key}".`);
  }
  return value;
}

function serializeOptionalJsonArray(value: readonly unknown[] | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return JSON.stringify(value);
}

function requiredString(row: StoredRow, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') {
    throw new Error(`Appwrite row ${row.$id} has no string column "${key}".`);
  }
  return value;
}

function nullableString(row: StoredRow, key: string): string | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw new Error(`Appwrite row ${row.$id} has a non-string column "${key}".`);
  }
  return value;
}

function nullableCategoryColor(row: StoredRow, key: string): CategoryColor | null {
  const value = nullableString(row, key);
  return isCategoryColor(value) ? value : null;
}

function requiredNumber(row: StoredRow, key: string): number {
  const value = row[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Appwrite row ${row.$id} has no finite number column "${key}".`);
  }
  return value;
}

function nullableNumber(row: StoredRow, key: string): number | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Appwrite row ${row.$id} has a non-number column "${key}".`);
  }
  return value;
}

export function rowToWorkspace(row: StoredRow): Workspace {
  const weekStartsOn = nullableString(row, 'weekStartsOn');
  const categoryOverrideMode = nullableString(row, 'categoryOverrideMode');
  const dailyCapacityWeekday = nullableNumber(row, 'dailyCapacityWeekday');
  const dailyCapacityWeekend = nullableNumber(row, 'dailyCapacityWeekend');
  const streakFreezesRemaining = nullableNumber(row, 'streakFreezesRemaining');
  const inboxTopicId = nullableString(row, 'inboxTopicId');
  const simpleMode = nullableBoolean(row, 'simpleMode');

  const result: Record<string, unknown> = {
    id: asWorkspaceId(row.$id),
    name: requiredString(row, 'name'),
    ownerId: asUserId(requiredString(row, 'ownerId')),
    weekStartsOn: weekStartsOn === 'sunday' ? 'sunday' : 'monday',
    categoryOverrideMode: categoryOverrideMode === 'done_only' ? 'done_only' : 'any',
    dailyTargetPercent: normalizeDailyTargetPercent(row.dailyTargetPercent),
    createdAt: requiredString(row, 'createdAt'),
    updatedAt: requiredString(row, 'updatedAt')
  };

  if (dailyCapacityWeekday !== null) result.dailyCapacityWeekday = dailyCapacityWeekday;
  if (dailyCapacityWeekend !== null) result.dailyCapacityWeekend = dailyCapacityWeekend;
  if (row.restDays !== undefined && row.restDays !== null) {
    result.restDays = parseJsonArray(row.restDays, isWeekday);
  }
  if (row.holidayDates !== undefined && row.holidayDates !== null) {
    result.holidayDates = parseJsonArray(row.holidayDates, isNonEmptyString);
  }
  if (row.frozenDates !== undefined && row.frozenDates !== null) {
    result.frozenDates = parseJsonArray(row.frozenDates, isNonEmptyString);
  }
  if (streakFreezesRemaining !== null) result.streakFreezesRemaining = streakFreezesRemaining;
  if (inboxTopicId !== null) result.inboxTopicId = asTopicId(inboxTopicId);
  if (simpleMode !== null) result.simpleMode = simpleMode;

  return result as unknown as Workspace;
}

export function workspaceToData(workspace: Workspace): RowData {
  const ws = workspace as Workspace & WorkspaceV3Fields;
  return {
    name: ws.name,
    ownerId: ws.ownerId,
    weekStartsOn: ws.weekStartsOn ?? 'monday',
    categoryOverrideMode: ws.categoryOverrideMode ?? 'any',
    dailyTargetPercent: normalizeDailyTargetPercent(ws.dailyTargetPercent),
    dailyCapacityWeekday: ws.dailyCapacityWeekday ?? null,
    dailyCapacityWeekend: ws.dailyCapacityWeekend ?? null,
    restDays: serializeOptionalJsonArray(ws.restDays),
    holidayDates: serializeOptionalJsonArray(ws.holidayDates),
    frozenDates: serializeOptionalJsonArray(ws.frozenDates),
    streakFreezesRemaining: ws.streakFreezesRemaining ?? null,
    inboxTopicId: ws.inboxTopicId ?? null,
    simpleMode: ws.simpleMode ?? null,
    createdAt: ws.createdAt,
    updatedAt: ws.updatedAt
  };
}

export function rowToCategory(row: StoredRow): Category {
  const parentId = nullableString(row, 'parentId');
  const statusOverride = nullableString(row, 'statusOverride');
  return {
    id: asCategoryId(row.$id),
    workspaceId: asWorkspaceId(requiredString(row, 'workspaceId')),
    parentId: parentId === null ? null : asCategoryId(parentId),
    name: requiredString(row, 'name'),
    icon: nullableString(row, 'icon'),
    color: nullableCategoryColor(row, 'color'),
    importanceWeight: normalizeWeightGrade(requiredNumber(row, 'importanceWeight')),
    statusOverride: isCategoryStatus(statusOverride) ? statusOverride : null,
    createdAt: requiredString(row, 'createdAt'),
    updatedAt: requiredString(row, 'updatedAt')
  };
}

export function categoryToData(category: Category): RowData {
  return {
    workspaceId: category.workspaceId,
    parentId: category.parentId,
    name: category.name,
    icon: category.icon,
    color: category.color,
    importanceWeight: category.importanceWeight,
    statusOverride: category.statusOverride,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt
  };
}

export function rowToTopic(row: StoredRow): Topic {
  return {
    id: asTopicId(row.$id),
    workspaceId: asWorkspaceId(requiredString(row, 'workspaceId')),
    categoryId: asCategoryId(requiredString(row, 'categoryId')),
    name: requiredString(row, 'name'),
    createdAt: requiredString(row, 'createdAt'),
    updatedAt: requiredString(row, 'updatedAt')
  };
}

export function topicToData(topic: Topic): RowData {
  return {
    workspaceId: topic.workspaceId,
    categoryId: topic.categoryId,
    name: topic.name,
    createdAt: topic.createdAt,
    updatedAt: topic.updatedAt
  };
}

export function rowToTask(row: StoredRow): Task {
  const status = nullableString(row, 'status');
  const estimatedMinutes = nullableNumber(row, 'estimatedMinutes');
  const recurrenceRule = nullableString(row, 'recurrenceRule');
  const srEnabled = nullableBoolean(row, 'srEnabled');
  const srStage = nullableNumber(row, 'srStage');
  const srIntervalDays = nullableNumber(row, 'srIntervalDays');
  const srDueDate = nullableString(row, 'srDueDate');
  const difficulty = nullableString(row, 'difficulty');
  const contextBookmark = nullableString(row, 'contextBookmark');

  const result: Record<string, unknown> = {
    id: asTaskId(row.$id),
    workspaceId: asWorkspaceId(requiredString(row, 'workspaceId')),
    topicId: asTopicId(requiredString(row, 'topicId')),
    title: requiredString(row, 'title'),
    icon: nullableString(row, 'icon'),
    taskWeight: normalizeWeightGrade(requiredNumber(row, 'taskWeight')),
    status: isTaskStatus(status) ? status : DEFAULT_TASK_STATUS,
    statusChangedAt: nullableString(row, 'statusChangedAt'),
    doneDate: nullableString(row, 'doneDate'),
    createdAt: requiredString(row, 'createdAt'),
    updatedAt: requiredString(row, 'updatedAt')
  };

  if (estimatedMinutes !== null) result.estimatedMinutes = estimatedMinutes;
  if (recurrenceRule !== null) result.recurrenceRule = recurrenceRule;
  if (srEnabled !== null) result.srEnabled = srEnabled;
  if (srStage !== null) result.srStage = srStage;
  if (srIntervalDays !== null) result.srIntervalDays = srIntervalDays;
  if (srDueDate !== null) result.srDueDate = srDueDate;
  if (difficulty !== null && isDifficultyRating(difficulty)) result.difficulty = difficulty;
  if (contextBookmark !== null) result.contextBookmark = contextBookmark;
  if (row.subtasks !== undefined && row.subtasks !== null) {
    result.subtasks = parseJsonArray(row.subtasks, isStoredSubtask);
  }
  if (row.studyLinks !== undefined && row.studyLinks !== null) {
    result.studyLinks = parseJsonArray(row.studyLinks, isStoredStudyLink);
  }

  return result as unknown as Task;
}

export function taskToData(task: Task): RowData {
  const t = task as Task & TaskV3Fields;
  return {
    workspaceId: t.workspaceId,
    topicId: t.topicId,
    title: t.title,
    icon: t.icon,
    taskWeight: t.taskWeight,
    status: t.status,
    statusChangedAt: t.statusChangedAt,
    doneDate: t.doneDate,
    estimatedMinutes: t.estimatedMinutes ?? null,
    recurrenceRule: t.recurrenceRule ?? null,
    srEnabled: t.srEnabled ?? null,
    srStage: t.srStage ?? null,
    srIntervalDays: t.srIntervalDays ?? null,
    srDueDate: t.srDueDate ?? null,
    difficulty: t.difficulty ?? null,
    contextBookmark: t.contextBookmark ?? null,
    subtasks: serializeOptionalJsonArray(t.subtasks),
    studyLinks: serializeOptionalJsonArray(t.studyLinks),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt
  };
}

export function rowToWeeklyPoolEntry(row: StoredRow): WeeklyPoolEntry {
  const status = nullableString(row, 'status');
  const plannedDate = nullableString(row, 'plannedDate');
  const kind = nullableString(row, 'kind');

  const result: Record<string, unknown> = {
    id: asWeeklyPoolEntryId(row.$id),
    workspaceId: asWorkspaceId(requiredString(row, 'workspaceId')),
    taskId: asTaskId(requiredString(row, 'taskId')),
    weekStart: requiredString(row, 'weekStart'),
    status: isTaskStatus(status) ? status : DEFAULT_TASK_STATUS,
    completedDate: nullableString(row, 'completedDate'),
    createdAt: requiredString(row, 'createdAt')
  };

  if (plannedDate !== null) result.plannedDate = plannedDate;
  if (kind !== null && isSessionKind(kind)) result.kind = kind;

  return result as unknown as WeeklyPoolEntry;
}

export function weeklyPoolEntryToData(entry: WeeklyPoolEntry): RowData {
  const e = entry as WeeklyPoolEntry & WeeklyPoolEntryV3Fields;
  return {
    workspaceId: e.workspaceId,
    taskId: e.taskId,
    weekStart: e.weekStart,
    status: e.status,
    completedDate: e.completedDate,
    plannedDate: e.plannedDate ?? null,
    kind: e.kind ?? null,
    createdAt: e.createdAt
  };
}

export function rowToActivityLog(row: StoredRow): ActivityLog {
  const entryId = nullableString(row, 'entryId');
  const difficultyRating = nullableString(row, 'difficultyRating');
  const sessionKind = nullableString(row, 'sessionKind');
  const bookmarkSnapshot = nullableString(row, 'bookmarkSnapshot');

  const result: Record<string, unknown> = {
    id: asActivityLogId(row.$id),
    workspaceId: asWorkspaceId(requiredString(row, 'workspaceId')),
    taskId: asTaskId(requiredString(row, 'taskId')),
    entryId: entryId === null ? null : asWeeklyPoolEntryId(entryId),
    completedDate: requiredString(row, 'completedDate'),
    note: nullableString(row, 'note'),
    durationMinutes: nullableNumber(row, 'durationMinutes'),
    taskName: nullableString(row, 'taskName'),
    topicName: nullableString(row, 'topicName'),
    categoryName: nullableString(row, 'categoryName'),
    createdAt: requiredString(row, 'createdAt')
  };

  if (difficultyRating !== null && isDifficultyRating(difficultyRating)) {
    result.difficultyRating = difficultyRating;
  }
  if (sessionKind !== null && isSessionKind(sessionKind)) {
    result.sessionKind = sessionKind;
  }
  if (bookmarkSnapshot !== null) {
    result.bookmarkSnapshot = bookmarkSnapshot;
  }

  return result as unknown as ActivityLog;
}

export function activityLogToData(log: ActivityLog): RowData {
  const l = log as ActivityLog & ActivityLogV3Fields;
  return {
    workspaceId: l.workspaceId,
    taskId: l.taskId,
    entryId: l.entryId,
    completedDate: l.completedDate,
    note: l.note,
    durationMinutes: l.durationMinutes ?? null,
    difficultyRating: l.difficultyRating ?? null,
    sessionKind: l.sessionKind ?? null,
    bookmarkSnapshot: l.bookmarkSnapshot ?? null,
    taskName: l.taskName,
    topicName: l.topicName,
    categoryName: l.categoryName,
    createdAt: l.createdAt
  };
}

export function rowToActivityEvent(row: StoredRow): ActivityEvent {
  const action = requiredString(row, 'action');
  const entityType = requiredString(row, 'entityType');
  if (!isActivityAction(action)) {
    throw new Error(`Appwrite row ${row.$id} has an unknown activity action.`);
  }
  if (!isActivityEntityType(entityType)) {
    throw new Error(`Appwrite row ${row.$id} has an unknown activity entity type.`);
  }

  return {
    id: asActivityEventId(row.$id),
    workspaceId: asWorkspaceId(requiredString(row, 'workspaceId')),
    actorId: asUserId(requiredString(row, 'actorId')),
    actorName: requiredString(row, 'actorName'),
    action,
    entityType,
    entityId: requiredString(row, 'entityId'),
    entityName: requiredString(row, 'entityName'),
    contextName: nullableString(row, 'contextName'),
    detail: nullableString(row, 'detail'),
    createdAt: requiredString(row, 'createdAt')
  };
}

export function activityEventToData(event: ActivityEvent): RowData {
  return {
    workspaceId: event.workspaceId,
    actorId: event.actorId,
    actorName: event.actorName,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    entityName: event.entityName,
    contextName: event.contextName,
    detail: event.detail,
    createdAt: event.createdAt
  };
}

export function rowToMilestone(row: StoredRow): Milestone {
  const scopeKind = requiredString(row, 'scopeKind');
  const scopeId = requiredString(row, 'scopeId');
  const startDate = nullableString(row, 'startDate');
  const status = nullableString(row, 'status');

  if (scopeKind !== 'category' && scopeKind !== 'topic') {
    throw new Error(`Appwrite row ${row.$id} has an unknown milestone scope.`);
  }

  const result: Record<string, unknown> = {
    id: asMilestoneId(row.$id),
    workspaceId: asWorkspaceId(requiredString(row, 'workspaceId')),
    title: requiredString(row, 'title'),
    scope:
      scopeKind === 'category'
        ? { kind: 'category', categoryId: asCategoryId(scopeId) }
        : { kind: 'topic', topicId: asTopicId(scopeId) },
    targetPercentage: requiredNumber(row, 'targetPercentage'),
    dueDate: requiredString(row, 'dueDate'),
    createdAt: requiredString(row, 'createdAt'),
    updatedAt: requiredString(row, 'updatedAt')
  };

  if (startDate !== null) result.startDate = startDate;
  if (status !== null && isMilestoneStatus(status)) result.status = status;

  return result as unknown as Milestone;
}

export function milestoneToData(milestone: Milestone): RowData {
  const m = milestone as Milestone & MilestoneV3Fields;
  return {
    workspaceId: m.workspaceId,
    title: m.title,
    scopeKind: m.scope.kind,
    scopeId:
      m.scope.kind === 'category'
        ? m.scope.categoryId
        : m.scope.topicId,
    targetPercentage: m.targetPercentage,
    dueDate: m.dueDate,
    startDate: m.startDate ?? null,
    status: m.status ?? null,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt
  };
}
