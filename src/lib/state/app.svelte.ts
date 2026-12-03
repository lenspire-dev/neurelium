import { t } from '#lib/i18n/index.svelte.js';
import { roleCapabilities, type RoleCapabilities } from '#lib/domain/models/role-capabilities.js';
import { readOnlyTasks } from '#lib/application/read-only-tasks.js';
import {
  DEFAULT_DAILY_TARGET_PERCENT,
  evaluateWeeklyPace,
  normalizeDailyTargetPercent
} from '#lib/domain/algorithms/weekly-pace.js';
import type { WeeklyPace } from '#lib/domain/models/analytics.js';
import { weekWeights } from '#lib/presentation/dashboard.js';
import {
  PUBLIC_APPWRITE_DATABASE_ID,
  PUBLIC_APPWRITE_ENDPOINT,
  PUBLIC_APPWRITE_PROJECT_ID
} from '$app/env/public';
import {
  addDays,
  daysBetween,
  endOfWeek,
  isWithinDateRange,
  nextWeekStart,
  previousWeekStart,
  startOfWeek,
  toIsoDate
} from '#lib/domain/algorithms/week.js';
import {
  computeStreak,
  weekDayResults,
  type DayResult,
  type StreakSummary
} from '#lib/domain/algorithms/streak.js';
import { buildMilestoneViews, type MilestoneView } from '#lib/presentation/milestones.js';
import { calculateMilestoneProgress } from '#lib/domain/algorithms/milestone-progress.js';
import { categoryDescendantIds } from '#lib/presentation/tree.js';
import { tasksToSchedule } from '#lib/domain/algorithms/week-selection.js';
import type { ImportCategory } from '#lib/presentation/json-import.js';
import { recommendStudyTasks } from '#lib/domain/algorithms/recommendation.js';
import type {
  ActivityAction,
  ActivityEntityType,
  ActivityEvent
} from '#lib/domain/models/activity.js';
import type {
  Milestone,
  MilestoneProgress,
  RecommendationResult
} from '#lib/domain/models/analytics.js';
import type { CategoryColor } from '#lib/domain/models/category-color.js';
import type { CategoryStatus } from '#lib/domain/models/category-status.js';
import type { IsoDate, WeekStart } from '#lib/domain/models/common.js';
import type { ActivityLog } from '#lib/domain/models/execution.js';
import type {
  Category,
  Task,
  Topic
} from '#lib/domain/models/hierarchy.js';
import type { PlanInfo } from '#lib/domain/models/plan.js';
import type { WeeklyPoolEntry } from '#lib/domain/models/planning.js';
import type { Workspace, WorkspaceWeekStart } from '#lib/domain/models/workspace.js';
import type {
  WorkspaceMember,
  WorkspaceRole
} from '#lib/domain/models/workspace-member.js';
import type { TaskStatus } from '#lib/domain/models/task-status.js';
import type { WeightGrade } from '#lib/domain/models/weight.js';
import {
  asActivityEventId,
  asActivityLogId,
  asCategoryId,
  asTopicId,
  asMilestoneId,
  asTaskId,
  asWeeklyPoolEntryId,
  asWorkspaceId
} from '#lib/domain/models/identifiers.js';
import type { AuthenticatedUser } from '#lib/domain/ports/auth-port.js';
import { createAppwriteInfrastructureFromEnv } from '#lib/infrastructure/appwrite/index.js';
import { isNotFoundError } from '#lib/infrastructure/appwrite/errors.js';
import {
  addTaskToWeek,
  completeTask,
  createCategory,
  createMilestone,
  createTask,
  createTopic,
  deleteCategorySubtree,
  deleteMilestone,
  deleteTask as deleteTaskUseCase,
  removeRepeatedCompletion,
  removeWeeklyPoolEntry,
  repeatTaskCompletion,
  rolloverWeek,
  setTaskStatus as setTaskStatusUseCase,
  setActivityLogNote,
  setWeeklyEntryStatus,
  updateCategory,
  updateMilestone,
  updateTask,
  updateTopic
} from '#lib/application/index.js';

type Infrastructure = ReturnType<typeof createAppwriteInfrastructureFromEnv>;
type SessionState = 'loading' | 'signed-out' | 'signed-in';

const EMPTY_RECOMMENDATION: RecommendationResult = { primary: null, alternatives: [] };
const ACTIVE_WORKSPACE_KEY = 'neurelium-active-workspace';

function storedWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_WORKSPACE_KEY);
  } catch {
    return null;
  }
}

function storeWorkspaceId(workspaceId: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
  } catch {
    /* storage can be unavailable in private mode */
  }
}

export class AppStore {
  session = $state<SessionState>('loading');
  user = $state<AuthenticatedUser | null>(null);
  plan = $state<PlanInfo | null>(null);
  planLoading = $state(false);
  workspaces = $state<readonly Workspace[]>([]);
  workspace = $state<Workspace | null>(null);
  members = $state<readonly WorkspaceMember[]>([]);
  membersLoading = $state(false);
  categories = $state<readonly Category[]>([]);
  topics = $state<readonly Topic[]>([]);
  tasks = $state<readonly Task[]>([]);
  milestones = $state<readonly Milestone[]>([]);
  milestoneProgress = $state<readonly MilestoneProgress[]>([]);
  activityLogs = $state<readonly ActivityLog[]>([]);
  activityEvents = $state<readonly ActivityEvent[]>([]);
  weekEntries = $state<readonly WeeklyPoolEntry[]>([]);
  /** Pool entries of every week; the selected week is kept in `weekEntries`. */
  allEntries = $state<readonly WeeklyPoolEntry[]>([]);
  dismissedWeekCloses = $state<readonly string[]>(readDismissedWeekCloses());
  recommendation = $state<RecommendationResult>(EMPTY_RECOMMENDATION);
  weekStart = $state<WeekStart>(startOfWeek(toIsoDate(new Date())));
  today = $state<IsoDate>(toIsoDate(new Date()));
  busy = $state(false);
  error = $state<string | null>(null);
  initialized = $state(false);

  private infrastructure: Infrastructure | null = null;
  private initPromise: Promise<void> | null = null;
  private loadToken = 0;
  private writeQueue = new Map<string, Promise<void>>();
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private optimisticSeq = 0;
  private eventsAvailable = true;
  private realtimeUnsubscribe: (() => void) | null = null;
  private realtimeWorkspaceId: string | null = null;

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise !== null) return this.initPromise;
    this.initPromise = this.initialize();
    return this.initPromise;
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      const user = await infra.auth.signIn({ email, password });
      this.user = user;
      this.session = 'signed-in';
      await this.loadWorkspaces();
    });
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    await this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      const user = await infra.auth.signUp({ name, email, password });
      this.user = user;
      this.session = 'signed-in';
      await this.loadWorkspaces();
    });
  }

  async signOut(): Promise<void> {
    await this.withBusy(async () => {
      await this.requireInfrastructure().auth.signOut();
      this.user = null;
      this.plan = null;
      this.session = 'signed-out';
      this.workspace = null;
      this.workspaces = [];
      this.members = [];
      this.clearWorkspaceData();
    });
  }

  async updateName(name: string): Promise<void> {
    await this.withBusy(async () => {
      this.user = await this.requireInfrastructure().auth.updateName(name);
    });
  }

  async updateEmail(email: string, password: string): Promise<void> {
    await this.withBusy(async () => {
      this.user = await this.requireInfrastructure().auth.updateEmail({ email, password });
    });
  }

  async updatePassword(password: string, oldPassword: string): Promise<void> {
    await this.withBusy(async () => {
      await this.requireInfrastructure().auth.updatePassword({ password, oldPassword });
    });
  }

  async loadPlan(): Promise<void> {
    if (this.user === null || this.planLoading) return;
    this.planLoading = true;
    try {
      this.plan = await this.requireInfrastructure().writer.getPlan();
    } catch {
      this.plan = null;
    } finally {
      this.planLoading = false;
    }
  }

  async signOutEverywhere(): Promise<void> {
    await this.withBusy(async () => {
      await this.requireInfrastructure().auth.deleteSessions();
      this.user = null;
      this.plan = null;
      this.session = 'signed-out';
      this.workspace = null;
      this.workspaces = [];
      this.members = [];
      this.clearWorkspaceData();
    });
  }

  async selectWorkspace(workspaceId: string): Promise<void> {
    const workspace = this.workspaces.find((item) => item.id === workspaceId);
    if (workspace === undefined) return;
    this.workspace = workspace;
    storeWorkspaceId(workspace.id);
    await this.refresh();
  }

  async createWorkspace(name: string): Promise<void> {
    await this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      const user = this.requireUser();
      const now = infra.clock.now().toISOString();
      const workspace: Workspace = {
        id: asWorkspaceId(infra.ids.next()),
        name: name.trim() || t('shell.defaultWorkspace'),
        ownerId: user.id,
        weekStartsOn: 'monday',
        categoryOverrideMode: 'any',
        dailyTargetPercent: DEFAULT_DAILY_TARGET_PERCENT,
        createdAt: now,
        updatedAt: now
      };
      const saved = await infra.workspaces.create(workspace);
      this.workspaces = await infra.workspaces.listAccessible();
      this.workspace = saved;
      storeWorkspaceId(saved.id);
      await this.refresh();
      await this.recordEvent({
        action: 'created',
        entityType: 'workspace',
        entityId: saved.id,
        entityName: saved.name
      });
    });
  }

  get workspaceRole(): WorkspaceRole {
    if (this.workspace === null || this.user === null) return 'viewer';
    if (this.workspace.ownerId === this.user.id) return 'owner';
    return (
      this.members.find((member) => member.userId === this.user?.id)?.role ?? 'member'
    );
  }

  get weeklyPace(): WeeklyPace | null {
    const { plannedWeight, doneWeight } = weekWeights(this.entriesWithTask());
    return evaluateWeeklyPace({
      weekStart: this.weekStart,
      today: this.today,
      plannedWeight,
      doneWeight,
      dailyTargetPercent: normalizeDailyTargetPercent(this.workspace?.dailyTargetPercent)
    });
  }

  get capabilities(): RoleCapabilities {
    return roleCapabilities(this.workspaceRole);
  }

  get canManageMembers(): boolean {
    return this.capabilities.manageMembers;
  }

  get canEditPlan(): boolean {
    return this.capabilities.editPlan;
  }

  get canRecordProgress(): boolean {
    return this.capabilities.recordProgress;
  }

  get canDelete(): boolean {
    return this.workspaceRole === 'owner';
  }

  get canWrite(): boolean {
    return this.workspaceRole !== 'viewer';
  }

  async updateWorkspaceSettings(input: {
    name?: string;
    weekStartsOn?: WorkspaceWeekStart;
    categoryOverrideMode?: Workspace['categoryOverrideMode'];
    dailyTargetPercent?: number;
  }): Promise<void> {
    const current = this.workspace;
    if (current === null) return;
    if (current.ownerId !== this.user?.id) {
      throw new Error(t('error.ownerSettings'));
    }
    await this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      const workspace: Workspace = {
        id: current.id,
        name: input.name?.trim() || current.name,
        ownerId: current.ownerId,
        weekStartsOn: input.weekStartsOn ?? current.weekStartsOn ?? 'monday',
        categoryOverrideMode:
          input.categoryOverrideMode ?? current.categoryOverrideMode ?? 'any',
        dailyTargetPercent: normalizeDailyTargetPercent(
          input.dailyTargetPercent ?? current.dailyTargetPercent
        ),
        createdAt: current.createdAt,
        updatedAt: infra.clock.now().toISOString()
      };
      const created = await infra.team.ensureTeam(workspace);
      const saved = await infra.workspaces.save(workspace);
      if (created) {
        await infra.workspaces.migratePermissions(saved);
      } else {
        await infra.team.renameTeam(saved);
      }
      this.workspace = saved;
      this.workspaces = this.workspaces.map((item) =>
        item.id === saved.id ? saved : item
      );
      await this.recordEvent({
        action: 'updated',
        entityType: 'workspace',
        entityId: saved.id,
        entityName: saved.name
      });
    });
  }

  async loadMembers(): Promise<void> {
    if (this.workspace === null) return;
    this.membersLoading = true;
    try {
      const infra = this.requireInfrastructure();
      const isOwner = this.workspace.ownerId === this.user?.id;
      if (isOwner && (await infra.team.ensureTeam(this.workspace))) {
        const saved = await infra.workspaces.save(this.workspace);
        await infra.workspaces.migratePermissions(saved);
        this.workspace = saved;
        this.workspaces = this.workspaces.map((item) =>
          item.id === saved.id ? saved : item
        );
      }
      this.members = await infra.team.listMembers(this.workspace);
    } catch (error) {
      this.error = messageFor(error);
    } finally {
      this.membersLoading = false;
    }
  }

  async inviteMember(
    email: string,
    role: Exclude<WorkspaceRole, 'owner'>
  ): Promise<void> {
    if (this.workspace === null) return;
    if (!this.canManageMembers) {
      throw new Error(t('error.cannotInvite'));
    }
    await this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      const isOwner = this.workspace!.ownerId === this.user?.id;
      if (isOwner && (await infra.team.ensureTeam(this.workspace!))) {
        const saved = await infra.workspaces.save(this.workspace!);
        await infra.workspaces.migratePermissions(saved);
        this.workspace = saved;
        this.workspaces = this.workspaces.map((item) =>
          item.id === saved.id ? saved : item
        );
      }
      await infra.team.invite(
        this.workspace!,
        email,
        role,
        `${window.location.origin}/accept-invite`
      );
      await this.grantLearnerAccess(role);
      this.members = await infra.team.listMembers(this.workspace!);
      await this.recordEvent({
        action: 'member_invited',
        entityType: 'member',
        entityId: email,
        entityName: email,
        detail: role
      });
    });
  }

  async updateMemberRole(
    membershipId: string,
    role: Exclude<WorkspaceRole, 'owner'>
  ): Promise<void> {
    if (this.workspace === null) return;
    if (!this.canManageMembers) {
      throw new Error(t('error.cannotChangeRoles'));
    }
    await this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      const member = this.members.find((item) => item.membershipId === membershipId);
      await infra.team.updateRole(this.workspace!, membershipId, role);
      await this.grantLearnerAccess(role);
      this.members = await infra.team.listMembers(this.workspace!);
      if (member !== undefined) {
        await this.recordEvent({
          action: 'role_changed',
          entityType: 'member',
          entityId: member.userId,
          entityName: member.name || member.email,
          detail: role
        });
      }
    });
  }

  /**
   * Rows created before the learner role existed lack learner update rights on
   * weekly entries and logs; rewrite them once when a learner is added.
   */
  private async grantLearnerAccess(role: WorkspaceRole): Promise<void> {
    const workspace = this.workspace;
    if (role !== 'learner' || workspace === null) return;
    if (workspace.ownerId !== this.user?.id) return;
    await this.requireInfrastructure().workspaces.migratePermissions(workspace);
  }

  async removeMember(membershipId: string): Promise<void> {
    if (this.workspace === null) return;
    if (!this.canManageMembers) {
      throw new Error(t('error.cannotRemove'));
    }
    const member = this.members.find((item) => item.membershipId === membershipId);
    await this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      await infra.team.removeMember(this.workspace!, membershipId);
      this.members = await infra.team.listMembers(this.workspace!);
      if (member !== undefined) {
        await this.recordEvent({
          action: 'member_removed',
          entityType: 'member',
          entityId: member.userId,
          entityName: member.name || member.email
        });
      }
    });
  }

  async deleteWorkspace(): Promise<void> {
    if (this.workspace === null) return;
    if (!this.canDelete) {
      throw new Error(t('error.ownerDelete'));
    }
    await this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      const workspace = this.workspace!;
      await infra.team.ensureTeam(workspace);
      await infra.workspaces.deleteWorkspace(workspace);
      await infra.team.deleteTeam(workspace);
      this.workspace = null;
      this.members = [];
      this.clearWorkspaceData();
      await this.loadWorkspaces();
    });
  }

  async transferOwnership(targetUserId: string): Promise<void> {
    if (this.workspace === null || this.user === null) return;
    await this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      const currentMember = this.members.find(
        (member) => member.userId === this.user?.id
      );
      const targetMember = this.members.find((member) => member.userId === targetUserId);
      if (currentMember === undefined || targetMember === undefined) {
        throw new Error(t('error.loadMembers'));
      }
      await infra.team.transferOwnership(
        this.workspace!,
        currentMember.membershipId,
        targetMember.membershipId
      );
      const saved = await infra.workspaces.transferOwnership(
        this.workspace!,
        targetMember.userId as typeof this.workspace.ownerId
      );
      this.workspace = saved;
      this.workspaces = this.workspaces.map((item) =>
        item.id === saved.id ? saved : item
      );
      this.members = await infra.team.listMembers(saved);
      await this.recordEvent({
        action: 'role_changed',
        entityType: 'member',
        entityId: targetMember.userId,
        entityName: targetMember.name || targetMember.email,
        detail: 'owner'
      });
    });
  }

  async acceptInvitation(input: {
    workspaceId: string;
    membershipId: string;
    userId: string;
    secret: string;
  }): Promise<void> {
    await this.withBusy(async () => {
      await this.requireInfrastructure().team.acceptInvitation(input);
      await this.loadWorkspaces();
    });
  }

  async refresh(): Promise<void> {
    if (this.workspace === null) return;
    const token = ++this.loadToken;
    await this.withBusy(() => this.reload(token));
  }

  async setWeek(weekStart: WeekStart): Promise<void> {
    this.weekStart = weekStart;
    await this.withBusy(() => this.loadWeek(++this.loadToken));
  }

  async addTaskToCurrentWeek(taskId: string): Promise<void> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return;
    const id = asTaskId(taskId);
    const weekStart = this.weekStart;
    const tempId = asWeeklyPoolEntryId(`optimistic-${++this.optimisticSeq}`);
    const temp: WeeklyPoolEntry = {
      id: tempId,
      workspaceId,
      taskId: id,
      weekStart,
      status: 'todo',
      completedDate: null,
      createdAt: new Date().toISOString()
    };
    this.weekEntries = [...this.weekEntries, temp];
    this.recomputeDerived();

    await this.queueWrite(`task-week:${taskId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const saved = await addTaskToWeek(
            {
              weeklyPool: infra.weeklyPool,
              tasks: infra.tasks,
              activityLogs: infra.activityLogs,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, taskId: id, weekStart }
          );
          this.weekEntries = this.weekEntries.map((entry) =>
            entry.id === tempId ? saved : entry
          );
          this.recomputeDerived();
          const task = this.tasks.find((item) => item.id === id);
          if (task !== undefined) {
            await this.recordTaskEvent(task, 'scheduled', weekStart);
          }
        },
        () => {
          this.weekEntries = this.weekEntries.filter((entry) => entry.id !== tempId);
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async removeEntry(entryId: string): Promise<void> {
    const id = asWeeklyPoolEntryId(entryId);
    const previous = this.weekEntries;
    const removed = previous.find((entry) => entry.id === id);
    if (removed === undefined) return;
    this.weekEntries = previous.filter((entry) => entry.id !== id);
    this.recomputeDerived();

    await this.queueWrite(`entry:${entryId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const workspaceId = this.workspace?.id;
          if (workspaceId === undefined) return;
          const result = await removeWeeklyPoolEntry(
            {
              weeklyPool: infra.weeklyPool,
              tasks: infra.tasks,
              activityLogs: infra.activityLogs,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, entryId: id }
          );
          this.activityLogs = this.activityLogs.filter((log) => log.entryId !== id);
          if (result.task !== null) {
            this.tasks = this.upsert(this.tasks, result.task);
            await this.recordTaskEvent(result.task, 'unscheduled');
          }
          this.recomputeDerived();
        },
        () => {
          this.weekEntries = previous;
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async completeTask(taskId: string): Promise<void> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return;
    const id = asTaskId(taskId);
    const weekStart = this.weekStart;
    const today = this.today;
    const entry = this.weekEntries.find(
      (item) =>
        item.taskId === id && item.weekStart === weekStart && item.completedDate === null
    );
    if (entry === undefined) return;
    const logsBefore = this.activityLogs;
    const weekEntriesBefore = this.weekEntries;
    const tasksBefore = this.tasks;
    const now = new Date().toISOString();
    const tempId = asActivityLogId(`optimistic-${++this.optimisticSeq}`);
    const task = this.tasks.find((item) => item.id === id);
    const topic = task === undefined ? undefined : this.topicForTask(task);
    const category = this.categoryForTopic(topic);
    this.activityLogs = [
      ...logsBefore,
      {
        id: tempId,
        workspaceId,
        taskId: id,
        entryId: entry.id,
        completedDate: today,
        note: null,
        taskName: task?.title ?? null,
        topicName: topic?.name ?? null,
        categoryName: category?.name ?? null,
        createdAt: now
      }
    ];
    this.replaceEntry({ ...entry, status: 'done', completedDate: today });
    if (task !== undefined) {
      this.tasks = this.upsert(this.tasks, {
        ...task,
        status: 'done',
        statusChangedAt: task.status === 'done' ? task.statusChangedAt : now,
        doneDate: today,
        updatedAt: now
      });
    }
    this.recomputeDerived();

    await this.queueWrite(`entry:${entry.id}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const log = await completeTask(
            {
              tasks: infra.tasks,
              weeklyPool: infra.weeklyPool,
              activityLogs: infra.activityLogs,
              topics: infra.topics,
              categories: infra.categories,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, taskId: id, weekStart, completedDate: today, entryId: entry.id }
          );
          this.activityLogs = this.activityLogs.map((item) =>
            item.id === tempId ? log : item
          );
          this.recomputeDerived();
          await this.recordCompletionEvent(log, 'completed');
        },
        () => {
          this.activityLogs = logsBefore;
          this.weekEntries = weekEntriesBefore;
          this.tasks = tasksBefore;
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  /** Every pool entry, with the selected week's entries taken from `weekEntries`. */
  private mergedEntries(): readonly WeeklyPoolEntry[] {
    return [
      ...this.allEntries.filter((entry) => entry.weekStart !== this.weekStart),
      ...this.weekEntries
    ];
  }

  private firstDoneDates(): Map<string, IsoDate> {
    const dates = new Map<string, IsoDate>();
    for (const log of this.activityLogs) {
      if (log.entryId === null) continue;
      const known = dates.get(log.entryId);
      if (known === undefined || log.completedDate < known) dates.set(log.entryId, log.completedDate);
    }
    return dates;
  }

  /** Day outcomes from `weeks` weeks ago up to today, oldest first. */
  dayResults(weeks = 26): DayResult[] {
    const entries = this.mergedEntries();
    const firstDone = this.firstDoneDates();
    const taskWeight = new Map(this.tasks.map((task) => [task.id, task.taskWeight]));
    const daily = normalizeDailyTargetPercent(this.workspace?.dailyTargetPercent);
    const thisWeek = startOfWeek(this.today);
    let week = thisWeek;
    for (let index = 1; index < weeks; index += 1) week = previousWeekStart(week);
    const results: DayResult[] = [];
    for (; week <= thisWeek; week = nextWeekStart(week)) {
      const weekEntries = entries.filter((entry) => entry.weekStart === week);
      results.push(
        ...weekDayResults({
          weekStart: week,
          today: this.today,
          dailyTargetPercent: daily,
          entries: weekEntries.map((entry) => ({
            weight: taskWeight.get(entry.taskId) ?? 0,
            firstDoneDate:
              entry.status === 'done'
                ? (firstDone.get(entry.id) ?? entry.completedDate ?? null)
                : null
          }))
        })
      );
    }
    return results;
  }

  get streak(): StreakSummary {
    return computeStreak(this.dayResults());
  }

  /** Completion logs of a single day, newest first. */
  logsOnDate(date: IsoDate): readonly ActivityLog[] {
    return this.activityLogs
      .filter((log) => log.completedDate === date)
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Milestones behind pace, most urgent first. */
  get urgentMilestones(): readonly MilestoneView[] {
    return buildMilestoneViews(this.milestones, this.milestoneProgress, {
      today: this.today,
      categories: this.categories,
      topics: this.topics,
      tasks: this.tasks,
      activityLogs: this.activityLogs
    })
      .filter((view) => view.status === 'behind')
      .slice()
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }

  /**
   * The week waiting to be closed: last week while it still has open entries,
   * or the current week on its last day.
   */
  get weekClose(): WeekCloseSummary | null {
    const thisWeek = startOfWeek(this.today);
    const lastWeek = previousWeekStart(thisWeek);
    const candidates: WeekStart[] = [lastWeek];
    if (daysBetween(thisWeek, this.today) === 6) candidates.push(thisWeek);
    for (const weekStart of candidates) {
      if (this.dismissedWeekCloses.includes(weekStart)) continue;
      const summary = this.weekSummary(weekStart);
      if (summary.plannedWeight === 0) continue;
      if (weekStart === lastWeek && summary.openEntries.length === 0) continue;
      return summary;
    }
    return null;
  }

  weekSummary(weekStart: WeekStart): WeekCloseSummary {
    const entries = this.mergedEntries().filter((entry) => entry.weekStart === weekStart);
    const taskById = new Map(this.tasks.map((task) => [task.id, task]));
    const items = entries.flatMap((entry) => {
      const task = taskById.get(entry.taskId);
      return task === undefined ? [] : [{ entry, task }];
    });
    const { plannedWeight, doneWeight } = weekWeights(items);
    const end = endOfWeek(weekStart);
    const logs = this.activityLogs.filter((log) => isWithinDateRange(log.completedDate, weekStart, end));
    const byCategory = new Map<string, number>();
    for (const log of logs) {
      if (log.categoryName === null) continue;
      byCategory.set(log.categoryName, (byCategory.get(log.categoryName) ?? 0) + 1);
    }
    const topCategory =
      [...byCategory.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const lastDay = this.dayResults(8).filter(
      (day) => day.date >= weekStart && day.date <= end && day.outcome !== 'skip'
    );
    return {
      weekStart,
      plannedWeight,
      doneWeight,
      progressPercent: plannedWeight === 0 ? 0 : Math.round((doneWeight / plannedWeight) * 100),
      daysMet: lastDay.filter((day) => day.outcome === 'met').length,
      daysCounted: lastDay.length,
      topCategory,
      notes: logs.filter((log) => log.note !== null).length,
      openEntries: items
        .filter((item) => item.entry.status !== 'done' && item.entry.status !== 'skipped')
        .map((item) => item.task)
    };
  }

  dismissWeekClose(weekStart: WeekStart): void {
    this.dismissedWeekCloses = [...this.dismissedWeekCloses, weekStart].slice(-12);
    writeDismissedWeekCloses(this.dismissedWeekCloses);
  }

  /** Moves the open entries of `fromWeekStart` into the following (or current) week. */
  async closeWeek(fromWeekStart: WeekStart): Promise<void> {
    const thisWeek = startOfWeek(this.today);
    const toWeekStart = fromWeekStart < thisWeek ? thisWeek : nextWeekStart(fromWeekStart);
    await this.persist(async (infra, workspaceId) => {
      await rolloverWeek(
        {
          weeklyPool: infra.weeklyPool,
          tasks: infra.tasks,
          activityLogs: infra.activityLogs,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, fromWeekStart, toWeekStart }
      );
    });
    this.dismissWeekClose(fromWeekStart);
    await this.refresh();
  }

  /** Latest completion log of a weekly entry, if any. */
  latestEntryLog(entryId: string): ActivityLog | undefined {
    return this.activityLogs
      .filter((log) => log.entryId === entryId)
      .reduce<ActivityLog | undefined>(
        (latest, log) => (latest === undefined || log.createdAt > latest.createdAt ? log : latest),
        undefined
      );
  }

  /** Sets the note of the entry's latest completion; runs after a pending completion. */
  async setEntryNote(entryId: string, note: string): Promise<void> {
    await this.queueWrite(`entry:${entryId}`, () =>
      this.withBusy(async () => {
        const log = this.latestEntryLog(entryId);
        if (log === undefined) return;
        const saved = await setActivityLogNote(
          { activityLogs: this.requireInfrastructure().activityLogs },
          { log, note }
        );
        this.activityLogs = this.activityLogs.map((item) => (item.id === saved.id ? saved : item));
        this.recomputeDerived();
      })
    );
  }

  entryCompletionCount(entryId: string): number {
    return this.activityLogs.filter((log) => log.entryId === entryId).length;
  }

  async addEntryRepeat(entryId: string): Promise<void> {
    const id = asWeeklyPoolEntryId(entryId);
    const entry = this.weekEntries.find((item) => item.id === id);
    if (entry === undefined || entry.status !== 'done') return;

    await this.persist(async (infra, workspaceId) => {
      const log = await repeatTaskCompletion(
        {
          tasks: infra.tasks,
          weeklyPool: infra.weeklyPool,
          activityLogs: infra.activityLogs,
          topics: infra.topics,
          categories: infra.categories,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, entryId: id }
      );
      this.activityLogs = [...this.activityLogs, log];
      this.recomputeDerived();
      await this.recordCompletionEvent(log, 'completed');
    });
  }

  async removeEntryRepeat(entryId: string): Promise<void> {
    const id = asWeeklyPoolEntryId(entryId);
    if (this.entryCompletionCount(entryId) <= 1) return;

    await this.persist(async (infra, workspaceId) => {
      const removed = await removeRepeatedCompletion(
        { weeklyPool: infra.weeklyPool, activityLogs: infra.activityLogs },
        { workspaceId, entryId: id }
      );
      this.activityLogs = this.activityLogs.filter((log) => log.id !== removed.id);
      this.recomputeDerived();
    });
  }

  async setTaskStatus(
    taskId: string,
    status: TaskStatus,
    doneDate: string | null = null
  ): Promise<void> {
    const id = asTaskId(taskId);
    await this.persist(async (infra, workspaceId) => {
      const saved = await setTaskStatusUseCase(
        { tasks: infra.tasks, clock: infra.clock },
        { workspaceId, taskId: id, status, doneDate }
      );
      this.tasks = this.upsert(this.tasks, saved);
      this.recomputeDerived();
    });
  }

  async setEntryStatus(entryId: string, status: TaskStatus): Promise<void> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return;
    const id = asWeeklyPoolEntryId(entryId);
    const entry = this.weekEntries.find((item) => item.id === id);
    if (entry === undefined) return;
    if (entry.status === status && (status !== 'done' || entry.completedDate !== null)) return;
    const weekEntriesBefore = this.weekEntries;
    const logsBefore = this.activityLogs;
    const tasksBefore = this.tasks;
    const today = this.today;
    const task = this.tasks.find((item) => item.id === entry.taskId);
    const topic = task === undefined ? undefined : this.topicForTask(task);
    const category = this.categoryForTopic(topic);
    const tempId = asActivityLogId(`optimistic-${++this.optimisticSeq}`);
    const removedLog = logsBefore.find((log) => log.entryId === entry.id);
    this.replaceEntry({
      ...entry,
      status,
      completedDate: status === 'done' ? (entry.completedDate ?? today) : null
    });
    if (status === 'done') {
      this.activityLogs = [
        ...logsBefore.filter((log) => log.entryId !== entry.id),
        {
          id: tempId,
          workspaceId,
          taskId: entry.taskId,
          entryId: entry.id,
          completedDate: today,
          note: null,
          taskName: task?.title ?? null,
          topicName: topic?.name ?? null,
          categoryName: category?.name ?? null,
          createdAt: new Date().toISOString()
        }
      ];
    } else {
      this.activityLogs = logsBefore.filter((log) => log.entryId !== entry.id);
    }
    this.recomputeDerived();

    await this.queueWrite(`entry:${entryId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const result = await setWeeklyEntryStatus(
            {
              tasks: infra.tasks,
              weeklyPool: infra.weeklyPool,
              activityLogs: infra.activityLogs,
              topics: infra.topics,
              categories: infra.categories,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, entryId: id, status, completedDate: today }
          );
          this.replaceEntry(result.entry);
          if (result.task !== null) {
            this.tasks = this.upsert(this.tasks, result.task);
          }
          if (result.log !== null) {
            this.activityLogs = this.activityLogs
              .filter((log) => log.entryId !== entry.id)
              .concat(result.log);
            await this.recordCompletionEvent(result.log, 'completed');
          } else if (removedLog !== undefined) {
            await this.recordCompletionEvent(removedLog, 'uncompleted');
          }
          this.recomputeDerived();
          if (result.task !== null) {
            await this.recordTaskEvent(result.task, 'status_changed', status);
          }
        },
        () => {
          this.weekEntries = weekEntriesBefore;
          this.activityLogs = logsBefore;
          this.tasks = tasksBefore;
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async addCategory(
    parentId: Category['parentId'],
    name: string,
    importanceWeight: WeightGrade,
    icon: string | null = null,
    color: CategoryColor | null = null
  ): Promise<void> {
    await this.persist(async (infra, workspaceId) => {
      const category = await createCategory(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, parentId, name, icon, color, importanceWeight }
      );
      this.categories = this.upsert(this.categories, category);
      this.recomputeDerived();
      await this.recordEvent({
        action: 'created',
        entityType: 'category',
        entityId: category.id,
        entityName: category.name,
        contextName:
          this.categories.find((item) => item.id === category.parentId)?.name ?? null
      });
    });
  }

  async setCategoryStatusOverride(
    categoryId: string,
    statusOverride: CategoryStatus | null
  ): Promise<void> {
    await this.persist(async (infra, workspaceId) => {
      const category = await updateCategory(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          clock: infra.clock,
          ids: infra.ids
        },
        {
          workspaceId,
          categoryId: asCategoryId(categoryId),
          statusOverride
        }
      );
      this.categories = this.upsert(this.categories, category);
      this.recomputeDerived();
      await this.recordEvent({
        action: 'updated',
        entityType: 'category',
        entityId: category.id,
        entityName: category.name,
        detail: statusOverride === null ? 'Automatic status' : `Status set to ${statusOverride}`
      });
    });
  }

  async addCategoryToCurrentWeek(categoryId: string): Promise<void> {
    const category = this.categories.find((item) => item.id === asCategoryId(categoryId));
    if (category === undefined) return;
    await this.addTasksToCurrentWeek(this.tasksInCategory(category.id), {
      entityType: 'category',
      entityId: category.id,
      entityName: category.name
    });
  }

  async addTopicToCurrentWeek(topicId: string): Promise<void> {
    const topic = this.topics.find((item) => item.id === asTopicId(topicId));
    if (topic === undefined) return;
    await this.addTasksToCurrentWeek(this.tasksForTopic(topic.id), {
      entityType: 'topic',
      entityId: topic.id,
      entityName: topic.name
    });
  }

  /** Tasks of a category and all its subcategories. */
  tasksInCategory(categoryId: string): Task[] {
    const categoryIds = categoryDescendantIds(this.categories, asCategoryId(categoryId));
    const topicIds = new Set(
      this.topics.filter((topic) => categoryIds.has(topic.categoryId)).map((topic) => topic.id)
    );
    return this.tasks.filter((task) => topicIds.has(task.topicId));
  }

  private async addTasksToCurrentWeek(
    tasks: readonly Task[],
    source: { entityType: 'category' | 'topic'; entityId: string; entityName: string }
  ): Promise<void> {
    await this.persist(async (infra, workspaceId) => {
      const weekStart = this.weekStart;
      const scheduled = new Set(
        this.weekEntries
          .filter((entry) => entry.weekStart === weekStart)
          .map((entry) => entry.taskId)
      );
      const created: WeeklyPoolEntry[] = [];
      for (const task of tasksToSchedule(tasks, scheduled)) {
        created.push(
          await addTaskToWeek(
            {
              weeklyPool: infra.weeklyPool,
              tasks: infra.tasks,
              activityLogs: infra.activityLogs,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, taskId: task.id, weekStart }
          )
        );
      }
      this.weekEntries = [...this.weekEntries, ...created];
      this.recomputeDerived();
      if (created.length > 0) {
        await this.recordEvent({
          action: 'scheduled',
          ...source,
          detail: `${created.length} ${created.length === 1 ? 'task' : 'tasks'} added to the week`
        });
      }
    });
  }

  async importCategoryTree(input: ImportCategory): Promise<void> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return;

    await this.withBusy(async () => {
      await this.requireInfrastructure().writer.importTree(workspaceId, input);
      await this.reload(++this.loadToken);
    });
  }

  async addTopic(categoryId: Category['id'], name: string): Promise<void> {
    await this.persist(async (infra, workspaceId) => {
      const topic = await createTopic(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, categoryId, name }
      );
      this.topics = this.upsert(this.topics, topic);
      this.recomputeDerived();
      await this.recordEvent({
        action: 'created',
        entityType: 'topic',
        entityId: topic.id,
        entityName: topic.name,
        contextName:
          this.categories.find((category) => category.id === topic.categoryId)?.name ?? null
      });
    });
  }

  async addTask(
    topicId: Topic['id'],
    title: string,
    taskWeight: WeightGrade,
    icon: string | null = null,
    status: TaskStatus = 'todo',
    doneDate: string | null = null
  ): Promise<string | null> {
    let createdId: string | null = null;
    await this.persist(async (infra, workspaceId) => {
      let task = await createTask(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, topicId, title, icon, taskWeight }
      );
      if (status !== 'todo' || doneDate !== null) {
        task = await setTaskStatusUseCase(
          { tasks: infra.tasks, clock: infra.clock },
          { workspaceId, taskId: task.id, status, doneDate }
        );
      }
      this.tasks = this.upsert(this.tasks, task);
      createdId = task.id;
      this.recomputeDerived();
      await this.recordTaskEvent(task, 'created');
    });
    return createdId;
  }

  async removeCategory(categoryId: string): Promise<void> {
    const categoryName =
      this.categories.find((category) => category.id === categoryId)?.name ?? 'Category';
    const categoryIds = categoryDescendantIds(this.categories, asCategoryId(categoryId));
    const topicIds = new Set(
      this.topics
        .filter((topic) => categoryIds.has(topic.categoryId))
        .map((topic) => topic.id)
    );
    const taskIds = new Set(
      this.tasks
        .filter((task) => topicIds.has(task.topicId))
        .map((task) => task.id)
    );

    await this.persist(async (infra, workspaceId) => {
      await deleteCategorySubtree(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          weeklyPool: infra.weeklyPool,
          activityLogs: infra.activityLogs
        },
        { workspaceId, categoryId: asCategoryId(categoryId) }
      );
      this.categories = this.categories.filter((category) => !categoryIds.has(category.id));
      this.topics = this.topics.filter((topic) => !topicIds.has(topic.id));
      this.tasks = this.tasks.filter((task) => !taskIds.has(task.id));
      this.weekEntries = this.weekEntries.filter((entry) => !taskIds.has(entry.taskId));
      this.activityLogs = this.activityLogs.filter((log) => !taskIds.has(log.taskId));
      this.recomputeDerived();
      await this.recordEvent({
        action: 'deleted',
        entityType: 'category',
        entityId: categoryId,
        entityName: categoryName
      });
    });
  }

  async removeTopic(topicId: string): Promise<void> {
    if (this.tasks.some((task) => task.topicId === topicId)) {
      throw new Error(t('error.topicHasTasks'));
    }
    const topic = this.topics.find((item) => item.id === topicId);
    await this.persist(async (infra, workspaceId) => {
      await infra.topics.delete(workspaceId, asTopicId(topicId));
      this.topics = this.topics.filter((item) => item.id !== topicId);
      this.recomputeDerived();
      if (topic !== undefined) {
        await this.recordEvent({
          action: 'deleted',
          entityType: 'topic',
          entityId: topic.id,
          entityName: topic.name,
          contextName:
            this.categories.find((category) => category.id === topic.categoryId)?.name ?? null
        });
      }
    });
  }

  async removeTask(taskId: string): Promise<void> {
    const task = this.tasks.find((item) => item.id === taskId);
    await this.persist(async (infra, workspaceId) => {
      await deleteTaskUseCase(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          weeklyPool: infra.weeklyPool,
          activityLogs: infra.activityLogs
        },
        { workspaceId, taskId: asTaskId(taskId) }
      );
      this.tasks = this.tasks.filter((item) => item.id !== taskId);
      this.weekEntries = this.weekEntries.filter((entry) => entry.taskId !== taskId);
      this.activityLogs = this.activityLogs.filter((log) => log.taskId !== taskId);
      this.recomputeDerived();
      if (task !== undefined) await this.recordTaskEvent(task, 'deleted');
    });
  }

  async updateCategory(
    categoryId: string,
    name: string,
    importanceWeight: WeightGrade,
    icon: string | null = null,
    color?: CategoryColor | null
  ): Promise<void> {
    await this.persist(async (infra, workspaceId) => {
      const category = await updateCategory(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, categoryId: asCategoryId(categoryId), name, icon, color, importanceWeight }
      );
      this.categories = this.upsert(this.categories, category);
      this.recomputeDerived();
      await this.recordEvent({
        action: 'updated',
        entityType: 'category',
        entityId: category.id,
        entityName: category.name
      });
    });
  }

  async updateTopic(topicId: string, name: string): Promise<void> {
    await this.persist(async (infra, workspaceId) => {
      const topic = await updateTopic(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, topicId: asTopicId(topicId), name }
      );
      this.topics = this.upsert(this.topics, topic);
      this.recomputeDerived();
      await this.recordEvent({
        action: 'updated',
        entityType: 'topic',
        entityId: topic.id,
        entityName: topic.name
      });
    });
  }

  async updateTask(
    taskId: string,
    title: string,
    taskWeight: WeightGrade,
    icon: string | null = null,
    status: TaskStatus = 'todo',
    doneDate: string | null = null
  ): Promise<void> {
    await this.persist(async (infra, workspaceId) => {
      const id = asTaskId(taskId);
      let task = await updateTask(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, taskId: id, title, icon, taskWeight }
      );
      task = await setTaskStatusUseCase(
        { tasks: infra.tasks, clock: infra.clock },
        { workspaceId, taskId: id, status, doneDate }
      );
      this.tasks = this.upsert(this.tasks, task);
      this.recomputeDerived();
      await this.recordTaskEvent(task, 'updated');
    });
  }

  async addMilestone(input: {
    title: string;
    scope: Milestone['scope'];
    targetPercentage: number;
    dueDate: IsoDate;
  }): Promise<void> {
    await this.persist(async (infra, workspaceId) => {
      const milestone = await createMilestone(
        {
          milestones: infra.milestones,
          categories: infra.categories,
          topics: infra.topics,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, ...input }
      );
      this.milestones = this.upsert(this.milestones, milestone);
      this.recomputeDerived();
      await this.recordEvent({
        action: 'created',
        entityType: 'milestone',
        entityId: milestone.id,
        entityName: milestone.title
      });
    });
  }

  async updateMilestone(input: {
    milestoneId: string;
    title: string;
    targetPercentage: number;
    dueDate: IsoDate;
  }): Promise<void> {
    await this.persist(async (infra, workspaceId) => {
      const milestone = await updateMilestone(
        {
          milestones: infra.milestones,
          categories: infra.categories,
          topics: infra.topics,
          clock: infra.clock,
          ids: infra.ids
        },
        {
          workspaceId,
          milestoneId: asMilestoneId(input.milestoneId),
          title: input.title,
          targetPercentage: input.targetPercentage,
          dueDate: input.dueDate
        }
      );
      this.milestones = this.upsert(this.milestones, milestone);
      this.recomputeDerived();
      await this.recordEvent({
        action: 'updated',
        entityType: 'milestone',
        entityId: milestone.id,
        entityName: milestone.title
      });
    });
  }

  async removeMilestone(milestoneId: string): Promise<void> {
    const milestone = this.milestones.find((item) => item.id === milestoneId);
    await this.persist(async (infra, workspaceId) => {
      await deleteMilestone(
        {
          milestones: infra.milestones,
          categories: infra.categories,
          topics: infra.topics,
          clock: infra.clock,
          ids: infra.ids
        },
        { workspaceId, milestoneId: asMilestoneId(milestoneId) }
      );
      this.milestones = this.milestones.filter((item) => item.id !== milestoneId);
      this.recomputeDerived();
      if (milestone !== undefined) {
        await this.recordEvent({
          action: 'deleted',
          entityType: 'milestone',
          entityId: milestone.id,
          entityName: milestone.title
        });
      }
    });
  }

  categoryForTopic(topic: Topic | undefined): Category | undefined {
    return this.categories.find((category) => category.id === topic?.categoryId);
  }

  topicForTask(task: Task): Topic | undefined {
    return this.topics.find((topic) => topic.id === task.topicId);
  }

  tasksForTopic(topicId: string): readonly Task[] {
    return this.tasks.filter((task) => task.topicId === topicId);
  }

  entriesWithTask(): readonly { entry: WeeklyPoolEntry; task: Task }[] {
    const taskById = new Map(this.tasks.map((task) => [task.id, task]));
    return this.weekEntries.flatMap((entry) => {
      const task = taskById.get(entry.taskId);
      return task === undefined ? [] : [{ entry, task }];
    });
  }

  completionCount(taskId: string): number {
    return this.activityLogs.filter((log) => log.taskId === taskId).length;
  }

  lastCompletionDate(taskId: string): IsoDate | null {
    return (
      this.activityLogs
        .filter((log) => log.taskId === taskId)
        .map((log) => log.completedDate)
        .sort()
        .at(-1) ?? null
    );
  }

  clearError(): void {
    this.error = null;
  }

  clearErrorOnInput(): void {
    if (this.error !== null) this.error = null;
  }

  private async recordEvent(input: {
    action: ActivityAction;
    entityType: ActivityEntityType;
    entityId: string;
    entityName: string;
    contextName?: string | null;
    detail?: string | null;
  }): Promise<void> {
    const workspaceId = this.workspace?.id;
    const user = this.user;
    if (workspaceId === undefined || user === null || !this.eventsAvailable) return;

    try {
      const infra = this.requireInfrastructure();
      const event = await infra.activityEvents.save({
        id: asActivityEventId(infra.ids.next()),
        workspaceId,
        actorId: user.id,
        actorName: user.name ?? user.email,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        entityName: input.entityName,
        contextName: input.contextName ?? null,
        detail: input.detail ?? null,
        createdAt: infra.clock.now().toISOString()
      });
      this.activityEvents = [event, ...this.activityEvents];
    } catch (error) {
      if (isNotFoundError(error)) this.eventsAvailable = false;
    }
  }

  private async recordTaskEvent(
    task: Task,
    action: ActivityAction,
    detail: string | null = null
  ): Promise<void> {
    const topic = this.topicForTask(task);
    const category = this.categoryForTopic(topic);
    await this.recordEvent({
      action,
      entityType: 'task',
      entityId: task.id,
      entityName: task.title,
      contextName:
        topic === undefined
          ? null
          : category === undefined
            ? topic.name
            : `${category.name} · ${topic.name}`,
      detail
    });
  }

  private async recordCompletionEvent(
    log: ActivityLog,
    action: 'completed' | 'uncompleted'
  ): Promise<void> {
    const task = this.tasks.find((item) => item.id === log.taskId);
    const topic = task === undefined ? undefined : this.topicForTask(task);
    const category = this.categoryForTopic(topic);
    await this.recordEvent({
      action,
      entityType: 'completion',
      entityId: log.id,
      entityName: task?.title ?? 'Deleted task',
      contextName:
        topic === undefined
          ? null
          : category === undefined
            ? topic.name
            : `${category.name} · ${topic.name}`,
      detail: log.completedDate
    });
  }

  private async loadMembersForRole(): Promise<readonly WorkspaceMember[]> {
    const workspace = this.workspace;
    if (workspace === null) return [];
    try {
      return await this.requireInfrastructure().team.listMembers(workspace);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
      return [];
    }
  }

  private async loadActivityEvents(
    workspaceId: Workspace['id']
  ): Promise<readonly ActivityEvent[]> {
    try {
      const events = await this.requireInfrastructure().activityEvents.listByWorkspace(workspaceId);
      this.eventsAvailable = true;
      return events;
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
      this.eventsAvailable = false;
      return [];
    }
  }

  private async initialize(): Promise<void> {
    try {
      this.infrastructure = createAppwriteInfrastructureFromEnv({
        PUBLIC_APPWRITE_ENDPOINT,
        PUBLIC_APPWRITE_PROJECT_ID,
        PUBLIC_APPWRITE_DATABASE_ID
      });
      const user = await this.infrastructure.auth.getCurrentUser();
      if (user === null) {
        this.session = 'signed-out';
      } else {
        this.user = user;
        this.session = 'signed-in';
        await this.loadWorkspaces();
      }
    } catch (error) {
      this.error = messageFor(error);
      this.session = 'signed-out';
    } finally {
      this.initialized = true;
    }
  }

  private async loadWorkspaces(): Promise<void> {
    const infra = this.requireInfrastructure();
    const user = this.requireUser();
    this.workspaces = await infra.workspaces.listAccessible();
    if (this.workspaces.length === 0) {
      await this.createWorkspace(t('shell.defaultWorkspace'));
      return;
    }
    const stored = storedWorkspaceId();
    const selected =
      this.workspaces.find((workspace) => workspace.id === stored) ?? this.workspaces[0];
    if (selected !== undefined) {
      this.workspace = selected;
      storeWorkspaceId(selected.id);
      await this.refresh();
    }
  }

  private async reload(token: number): Promise<void> {
    const infra = this.requireInfrastructure();
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return;
    this.today = toIsoDate(infra.clock.now());
    const [categories, topics, tasks, milestones, activityLogs, activityEvents, members, allEntries] =
      await Promise.all([
        infra.categories.listByWorkspace(workspaceId),
        infra.topics.listByWorkspace(workspaceId),
        infra.tasks.listByWorkspace(workspaceId),
        infra.milestones.listByWorkspace(workspaceId),
        infra.activityLogs.listByWorkspace(workspaceId),
        this.loadActivityEvents(workspaceId),
        this.loadMembersForRole(),
        infra.weeklyPool.listByWorkspace(workspaceId)
      ]);
    if (token !== this.loadToken) return;

    this.categories = categories;
    this.topics = topics;
    this.tasks = tasks;
    this.milestones = milestones;
    this.activityLogs = activityLogs;
    this.activityEvents = activityEvents;
    this.members = members;
    this.allEntries = allEntries;
    this.startRealtime();
    await this.loadWeek(token);
  }

  private async loadWeek(token: number): Promise<void> {
    const infra = this.requireInfrastructure();
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return;

    const entries = await infra.weeklyPool.listByWeek(workspaceId, this.weekStart);
    if (token !== this.loadToken) return;
    const end = endOfWeek(this.weekStart);
    const legacyLogs = this.activityLogs.filter(
      (log) =>
        log.entryId === null &&
        isWithinDateRange(log.completedDate, this.weekStart, end)
    );
    this.weekEntries = entries.map((entry) => {
      const legacy = legacyLogs.find((log) => log.taskId === entry.taskId);
      if (entry.status !== 'todo' || entry.completedDate !== null || legacy === undefined) {
        return entry;
      }
      return { ...entry, status: 'done', completedDate: legacy.completedDate };
    });
    this.recomputeDerived();
  }

  private recomputeDerived(): void {
    this.recommendation = recommendStudyTasks({
      weekStart: this.weekStart,
      today: this.today,
      poolEntries: this.weekEntries,
      tasks: this.tasks,
      topics: this.topics,
      categories: this.categories,
      activityLogs: this.activityLogs
    });
    this.milestoneProgress = this.milestones.map((milestone) =>
      calculateMilestoneProgress({
        milestone,
        today: this.today,
        categories: this.categories,
        topics: this.topics,
        tasks: this.tasks
      })
    );
  }

  private queueWrite(key: string, run: () => Promise<void>): Promise<void> {
    const previous = this.writeQueue.get(key) ?? Promise.resolve();
    const next = previous.then(run, run);
    this.writeQueue.set(key, next);
    void next.then(
      () => {
        if (this.writeQueue.get(key) === next) this.writeQueue.delete(key);
      },
      () => {
        if (this.writeQueue.get(key) === next) this.writeQueue.delete(key);
      }
    );
    return next;
  }

  private async persist(
    operation: (infra: Infrastructure, workspaceId: Workspace['id']) => Promise<void>
  ): Promise<void> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) {
      this.error = t('error.selectWorkspace');
      return;
    }
    await this.queueWrite(`persist:${workspaceId}`, () =>
      this.withBusy(
        () => operation(this.requireInfrastructure(), workspaceId),
        () => this.scheduleRefresh()
      )
    );
  }

  private startRealtime(): void {
    const workspace = this.workspace;
    if (workspace === null || this.realtimeWorkspaceId === workspace.id) return;
    this.stopRealtime();
    this.realtimeUnsubscribe = this.requireInfrastructure().subscribeToWorkspaceRows(
      () => this.scheduleRefresh()
    );
    this.realtimeWorkspaceId = workspace.id;
  }

  private stopRealtime(): void {
    this.realtimeUnsubscribe?.();
    this.realtimeUnsubscribe = null;
    this.realtimeWorkspaceId = null;
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (this.workspace === null) return;
      const token = ++this.loadToken;
      void this.reload(token).catch(() => {});
    }, 600);
  }

  private replaceEntry(entry: WeeklyPoolEntry): void {
    const exists = this.weekEntries.some((item) => item.id === entry.id);
    this.weekEntries = exists
      ? this.weekEntries.map((item) => (item.id === entry.id ? entry : item))
      : [...this.weekEntries, entry];
  }

  private upsert<T extends { readonly id: string }>(
    list: readonly T[],
    item: T
  ): readonly T[] {
    return list.some((entry) => entry.id === item.id)
      ? list.map((entry) => (entry.id === item.id ? item : entry))
      : [...list, item];
  }

  private async withBusy(
    operation: () => Promise<void>,
    onError?: () => void
  ): Promise<void> {
    this.busy = true;
    this.error = null;
    try {
      await operation();
    } catch (error) {
      this.error = messageFor(error);
      onError?.();
    } finally {
      this.busy = false;
    }
  }

  private requireInfrastructure(): Infrastructure {
    if (this.infrastructure === null) throw new Error(t('error.notConfigured'));
    if (this.workspaceRole === 'learner') {
      // Learners record progress but cannot write task rows (enforced by row permissions).
      return { ...this.infrastructure, tasks: readOnlyTasks(this.infrastructure.tasks) };
    }
    return this.infrastructure;
  }

  private requireUser(): AuthenticatedUser {
    if (this.user === null) throw new Error(t('error.authRequired'));
    return this.user;
  }

  private clearWorkspaceData(): void {
    this.stopRealtime();
    this.categories = [];
    this.topics = [];
    this.tasks = [];
    this.milestones = [];
    this.milestoneProgress = [];
    this.activityLogs = [];
    this.activityEvents = [];
    this.weekEntries = [];
    this.recommendation = EMPTY_RECOMMENDATION;
  }
}



function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : t('error.generic');
}

export interface WeekCloseSummary {
  readonly weekStart: WeekStart;
  readonly plannedWeight: number;
  readonly doneWeight: number;
  readonly progressPercent: number;
  readonly daysMet: number;
  readonly daysCounted: number;
  readonly topCategory: string | null;
  readonly notes: number;
  readonly openEntries: readonly Task[];
}

const WEEK_CLOSE_KEY = 'neurelium.dismissedWeekCloses';

function readDismissedWeekCloses(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(WEEK_CLOSE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function writeDismissedWeekCloses(weeks: readonly string[]): void {
  try {
    globalThis.localStorage?.setItem(WEEK_CLOSE_KEY, JSON.stringify(weeks));
  } catch {
    // Storage can be unavailable (private mode); the card simply shows again.
  }
}

export const app = new AppStore();
