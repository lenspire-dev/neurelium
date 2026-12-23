import { collectCategorySubtreeIds } from '../../domain/algorithms/hierarchy';
import type {
  Milestone,
  MilestoneScope,
  MilestoneStatus,
} from '../../domain/models/analytics';
import type { WeekStart } from '../../domain/models/common';
import type { MilestoneId, WorkspaceId } from '../../domain/models/identifiers';
import { asMilestoneId, asWeeklyPoolEntryId } from '../../domain/models/identifiers';
import type { WeeklyPoolEntry } from '../../domain/models/planning';
import type { WorkspaceWeekStart } from '../../domain/models/workspace';
import type { CategoryRepository } from '../../domain/ports/category-repository';
import type { ClockPort } from '../../domain/ports/clock-port';
import type { IdGeneratorPort } from '../../domain/ports/id-generator-port';
import type { MilestoneRepository } from '../../domain/ports/milestone-repository';
import type { TaskRepository } from '../../domain/ports/task-repository';
import type { TopicRepository } from '../../domain/ports/topic-repository';
import type { WeeklyPoolRepository } from '../../domain/ports/weekly-pool-repository';
import { NotFoundError, ValidationError } from '../errors';
import {
  optionalIsoDate,
  requireIsoDate,
  requireMilestoneStatus,
  requireNonEmpty,
  requirePercentage,
  requireWeekStart,
} from '../validation';

export interface MilestoneDependencies {
  readonly milestones: MilestoneRepository;
  readonly categories: CategoryRepository;
  readonly topics: TopicRepository;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
}

export interface CreateMilestoneInput {
  readonly workspaceId: WorkspaceId;
  readonly title: string;
  readonly scope: MilestoneScope;
  readonly targetPercentage: number;
  readonly dueDate: string;
  readonly startDate?: string | null;
  readonly status?: MilestoneStatus;
}

export async function createMilestone(
  deps: MilestoneDependencies,
  input: CreateMilestoneInput
): Promise<Milestone> {
  const title = requireNonEmpty(input.title, 'Milestone title');
  const targetPercentage = requirePercentage(
    input.targetPercentage,
    'Milestone target percentage'
  );
  const dueDate = requireIsoDate(input.dueDate, 'Milestone due date');
  const startDate =
    input.startDate === undefined
      ? undefined
      : optionalIsoDate(input.startDate, 'Milestone start date');
  if (startDate !== undefined && startDate !== null && startDate > dueDate) {
    throw new ValidationError('Milestone start date cannot be after due date.');
  }
  const status =
    input.status === undefined
      ? undefined
      : requireMilestoneStatus(input.status, 'Milestone status');

  if (input.scope.kind === 'category') {
    const category = await deps.categories.findById(
      input.workspaceId,
      input.scope.categoryId
    );
    if (category === null) throw new NotFoundError('Milestone category not found.');
  } else {
    const topic = await deps.topics.findById(input.workspaceId, input.scope.topicId);
    if (topic === null) throw new NotFoundError('Milestone topic not found.');
  }

  const now = deps.clock.now().toISOString();
  return deps.milestones.save({
    id: asMilestoneId(deps.ids.next()),
    workspaceId: input.workspaceId,
    title,
    scope: input.scope,
    targetPercentage,
    dueDate,
    ...(startDate !== undefined ? { startDate } : {}),
    ...(status !== undefined ? { status } : {}),
    createdAt: now,
    updatedAt: now,
  });
}

export interface UpdateMilestoneInput {
  readonly workspaceId: WorkspaceId;
  readonly milestoneId: MilestoneId;
  readonly title?: string;
  readonly targetPercentage?: number;
  readonly dueDate?: string;
  readonly startDate?: string | null;
  readonly status?: MilestoneStatus;
}

export async function updateMilestone(
  deps: MilestoneDependencies,
  input: UpdateMilestoneInput
): Promise<Milestone> {
  const existing = await deps.milestones.findById(
    input.workspaceId,
    input.milestoneId
  );
  if (existing === null) throw new NotFoundError('Milestone not found.');

  const dueDate =
    input.dueDate === undefined
      ? existing.dueDate
      : requireIsoDate(input.dueDate, 'Milestone due date');
  const startDate =
    input.startDate === undefined
      ? undefined
      : optionalIsoDate(input.startDate, 'Milestone start date');
  const effectiveStartDate = startDate === undefined ? (existing.startDate ?? null) : startDate;
  if (effectiveStartDate !== null && effectiveStartDate > dueDate) {
    throw new ValidationError('Milestone start date cannot be after due date.');
  }
  const status =
    input.status === undefined
      ? undefined
      : requireMilestoneStatus(input.status, 'Milestone status');

  return deps.milestones.save({
    ...existing,
    title:
      input.title === undefined
        ? existing.title
        : requireNonEmpty(input.title, 'Milestone title'),
    targetPercentage:
      input.targetPercentage === undefined
        ? existing.targetPercentage
        : requirePercentage(input.targetPercentage, 'Milestone target percentage'),
    dueDate,
    ...(startDate !== undefined ? { startDate } : {}),
    ...(status !== undefined ? { status } : {}),
    updatedAt: deps.clock.now().toISOString(),
  });
}

export async function deleteMilestone(
  deps: MilestoneDependencies,
  input: { readonly workspaceId: WorkspaceId; readonly milestoneId: MilestoneId }
): Promise<void> {
  const existing = await deps.milestones.findById(
    input.workspaceId,
    input.milestoneId
  );
  if (existing === null) throw new NotFoundError('Milestone not found.');
  await deps.milestones.delete(input.workspaceId, input.milestoneId);
}

export interface ScheduleMilestoneMissingTasksDependencies {
  readonly milestones: MilestoneRepository;
  readonly categories: CategoryRepository;
  readonly topics: TopicRepository;
  readonly tasks: TaskRepository;
  readonly weeklyPool: WeeklyPoolRepository;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
}

export interface ScheduleMilestoneMissingTasksInput {
  readonly workspaceId: WorkspaceId;
  readonly milestoneId: MilestoneId;
  readonly weekStart: WeekStart;
  readonly maxTasks?: number;
  readonly weekStartsOn?: WorkspaceWeekStart;
}

/**
 * Adds uncompleted, non-skipped tasks in the milestone scope that are not yet
 * scheduled in `weekStart`, ordered by highest task weight first.
 */
export async function scheduleMilestoneMissingTasks(
  deps: ScheduleMilestoneMissingTasksDependencies,
  input: ScheduleMilestoneMissingTasksInput
): Promise<readonly WeeklyPoolEntry[]> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start', input.weekStartsOn);
  if (
    input.maxTasks !== undefined &&
    (!Number.isInteger(input.maxTasks) || input.maxTasks < 1)
  ) {
    throw new ValidationError('Max tasks must be a positive whole number.');
  }

  const milestone = await deps.milestones.findById(input.workspaceId, input.milestoneId);
  if (milestone === null) throw new NotFoundError('Milestone not found.');

  const [categories, topics, tasks, existingEntries] = await Promise.all([
    deps.categories.listByWorkspace(input.workspaceId),
    deps.topics.listByWorkspace(input.workspaceId),
    deps.tasks.listByWorkspace(input.workspaceId),
    deps.weeklyPool.listByWeek(input.workspaceId, weekStart),
  ]);

  let scopedTopicIds: ReadonlySet<string>;
  if (milestone.scope.kind === 'topic') {
    scopedTopicIds = new Set([milestone.scope.topicId]);
  } else {
    const categoryIds = collectCategorySubtreeIds(milestone.scope.categoryId, categories);
    scopedTopicIds = new Set(
      topics
        .filter((topic) => categoryIds.has(topic.categoryId))
        .map((topic) => topic.id)
    );
  }

  const scheduledTaskIds = new Set(existingEntries.map((entry) => entry.taskId));
  const candidates = tasks
    .filter(
      (task) =>
        scopedTopicIds.has(task.topicId) &&
        task.status !== 'done' &&
        task.status !== 'skipped' &&
        !scheduledTaskIds.has(task.id)
    )
    .sort(
      (a, b) =>
        b.taskWeight - a.taskWeight ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id)
    );

  const selected =
    input.maxTasks === undefined ? candidates : candidates.slice(0, input.maxTasks);
  const createdAt = deps.clock.now().toISOString();
  const created: WeeklyPoolEntry[] = [];

  for (const task of selected) {
    created.push(
      await deps.weeklyPool.save({
        id: asWeeklyPoolEntryId(deps.ids.next()),
        workspaceId: input.workspaceId,
        taskId: task.id,
        weekStart,
        status: 'todo',
        completedDate: null,
        createdAt,
      })
    );
  }

  return created;
}
