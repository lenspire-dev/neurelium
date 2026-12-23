import { calculateMilestoneProgress } from '../../domain/algorithms/milestone-progress';
import { recommendStudyTasks } from '../../domain/algorithms/recommendation';
import { addDays, endOfWeek } from '../../domain/algorithms/week';
import type {
  Milestone,
  MilestoneProgress,
  RecommendationOptions,
  RecommendationResult,
} from '../../domain/models/analytics';
import type { IsoDate, WeekStart } from '../../domain/models/common';
import type { MilestoneId, WorkspaceId } from '../../domain/models/identifiers';
import type { WorkspaceWeekStart } from '../../domain/models/workspace';
import type { ActivityLogRepository } from '../../domain/ports/activity-log-repository';
import type { CategoryRepository } from '../../domain/ports/category-repository';
import type { MilestoneRepository } from '../../domain/ports/milestone-repository';
import type { TaskRepository } from '../../domain/ports/task-repository';
import type { TopicRepository } from '../../domain/ports/topic-repository';
import type { WeeklyPoolRepository } from '../../domain/ports/weekly-pool-repository';
import { NotFoundError } from '../errors';
import { requireIsoDate, requireWeekStart } from '../validation';

export interface RecommendationDependencies {
  readonly weeklyPool: WeeklyPoolRepository;
  readonly tasks: TaskRepository;
  readonly topics: TopicRepository;
  readonly categories: CategoryRepository;
  readonly activityLogs: ActivityLogRepository;
}

export interface GetStudyRecommendationInput {
  readonly workspaceId: WorkspaceId;
  readonly weekStart: WeekStart;
  readonly today: IsoDate;
  readonly limit?: number;
  readonly milestones?: readonly Milestone[];
  readonly options?: RecommendationOptions;
  readonly weekStartsOn?: WorkspaceWeekStart;
}

export async function getStudyRecommendation(
  deps: RecommendationDependencies,
  input: GetStudyRecommendationInput
): Promise<RecommendationResult> {
  const weekStart = requireWeekStart(input.weekStart, 'Week start', input.weekStartsOn);
  const today = requireIsoDate(input.today, 'Today');

  const recencyStart = addDays(today, -6);
  const logFrom = recencyStart < weekStart ? recencyStart : weekStart;

  const [poolEntries, tasks, topics, categories, activityLogs] = await Promise.all([
    deps.weeklyPool.listByWeek(input.workspaceId, weekStart),
    deps.tasks.listByWorkspace(input.workspaceId),
    deps.topics.listByWorkspace(input.workspaceId),
    deps.categories.listByWorkspace(input.workspaceId),
    deps.activityLogs.listByDateRange(
      input.workspaceId,
      logFrom,
      endOfWeek(weekStart)
    ),
  ]);

  return recommendStudyTasks(
    {
      weekStart,
      today,
      poolEntries,
      tasks,
      topics,
      categories,
      activityLogs,
      ...(input.milestones !== undefined ? { milestones: input.milestones } : {}),
      ...(input.options !== undefined ? { options: input.options } : {}),
    },
    input.limit
  );
}

export interface MilestoneProgressDependencies {
  readonly milestones: MilestoneRepository;
  readonly categories: CategoryRepository;
  readonly topics: TopicRepository;
  readonly tasks: TaskRepository;
}

export interface GetMilestoneProgressInput {
  readonly workspaceId: WorkspaceId;
  readonly milestoneId: MilestoneId;
  readonly today: IsoDate;
}

export async function getMilestoneProgress(
  deps: MilestoneProgressDependencies,
  input: GetMilestoneProgressInput
): Promise<MilestoneProgress> {
  const today = requireIsoDate(input.today, 'Today');

  const [milestone, categories, topics, tasks] = await Promise.all([
    deps.milestones.findById(input.workspaceId, input.milestoneId),
    deps.categories.listByWorkspace(input.workspaceId),
    deps.topics.listByWorkspace(input.workspaceId),
    deps.tasks.listByWorkspace(input.workspaceId),
  ]);

  if (milestone === null) throw new NotFoundError('Milestone not found.');

  return calculateMilestoneProgress({
    milestone,
    today,
    categories,
    topics,
    tasks,
  });
}
