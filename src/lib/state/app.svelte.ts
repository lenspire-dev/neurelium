import { i18n, t } from '#lib/i18n/index.svelte.js';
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
import {
  isReviewDue,
  nextReviewSchedule
} from '#lib/domain/algorithms/spaced-repetition.js';
import { recommendStudyTasks } from '#lib/domain/algorithms/recommendation.js';
import { parseQuickTaskLines } from '#lib/domain/algorithms/quick-tasks.js';
import type {
  ActivityAction,
  ActivityEntityType,
  ActivityEvent
} from '#lib/domain/models/activity.js';
import type {
  LearnerWorkspaceSummary,
  Milestone,
  MilestoneProgress,
  MilestoneStatus,
  RecommendationResult
} from '#lib/domain/models/analytics.js';
import type { CategoryColor } from '#lib/domain/models/category-color.js';
import type { CategoryStatus } from '#lib/domain/models/category-status.js';
import type { IsoDate, WeekStart } from '#lib/domain/models/common.js';
import type { ActivityLog } from '#lib/domain/models/execution.js';
import type {
  Category,
  DifficultyRating,
  StudyResource,
  Task,
  TaskStep,
  Topic,
  Weekday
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
  asUserId,
  asWeeklyPoolEntryId,
  asWorkspaceId,
  type TopicId
} from '#lib/domain/models/identifiers.js';
import type { AuthenticatedUser } from '#lib/domain/ports/auth-port.js';
import {
  createAppwriteInfrastructureFromEnv,
  type RealtimeRowEvent
} from '#lib/infrastructure/appwrite/index.js';
import {
  isAppwriteException,
  isFunctionError,
  isNotFoundError,
  isUnauthorizedError
} from '#lib/infrastructure/appwrite/errors.js';
import { rowToTask } from '#lib/infrastructure/appwrite/mappers.js';
import { createOfflineStore } from '#lib/infrastructure/offline/idb-store.js';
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
  materializeWeekHabits,
  removeRepeatedCompletion,
  removeWeeklyPoolEntry,
  repeatTaskCompletion,
  rolloverWeek,
  scheduleMilestoneMissingTasks,
  setActivityLogNote,
  setEntryPlannedDate as setEntryPlannedDateUseCase,
  setTaskStatus as setTaskStatusUseCase,
  setWeeklyEntryStatus,
  updateCategory,
  updateMilestone,
  updateTask,
  updateTopic
} from '#lib/application/index.js';
import { v3Prefs } from './v3-preferences.svelte.js';

export interface TaskV3Options {
  readonly estimatedMinutes?: number | null;
  readonly recurrenceRule?: string | null;
  readonly srEnabled?: boolean;
  readonly subtasks?: readonly TaskStep[];
  readonly studyLinks?: readonly StudyResource[];
  readonly contextBookmark?: string | null;
}

type Infrastructure = ReturnType<typeof createAppwriteInfrastructureFromEnv>;
type SessionState = 'loading' | 'signed-out' | 'signed-in';

const EMPTY_RECOMMENDATION: RecommendationResult = { primary: null, alternatives: [] };
const ACTIVE_WORKSPACE_KEY = 'neurelium-active-workspace';
const WEEK_CLOSE_KEY_PREFIX = 'neurelium.dismissedWeekCloses';
const LAST_TOPIC_KEY_PREFIX = 'neurelium.lastTopic';
const HISTORY_WEEKS = 26;
const RECENT_EVENTS_LIMIT = 50;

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

function clearStoredWorkspaceId(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
  } catch {
    /* storage can be unavailable in private mode */
  }
}

function isAcceptInviteRoute(): boolean {
  return typeof window !== 'undefined' && window.location.pathname === '/accept-invite';
}

export class AppStore {
  session = $state<SessionState>('loading');
  user = $state<AuthenticatedUser | null>(null);
  plan = $state<PlanInfo | null>(null);
  planLoading = $state(false);
  planError = $state<string | null>(null);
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
  /** Pool entries within the loaded window; the selected week is mirrored in `weekEntries`. */
  allEntries = $state<readonly WeeklyPoolEntry[]>([]);
  dismissedWeekCloses = $state<readonly string[]>([]);
  lastTopicId = $state('');
  learnerSummaries = $state<readonly LearnerWorkspaceSummary[]>([]);
  learnerSummariesLoading = $state(false);
  recommendation = $state<RecommendationResult>(EMPTY_RECOMMENDATION);
  weekStart = $state<WeekStart>(startOfWeek(toIsoDate(new Date())));
  today = $state<IsoDate>(toIsoDate(new Date()));
  private busyCount = $state(0);
  error = $state<string | null>(null);
  initialized = $state(false);
  offlinePendingCount = $state(0);
  offlineSyncing = $state(false);
  offlineFailedCount = $state(0);

  private infrastructure: Infrastructure | null = null;
  private initPromise: Promise<void> | null = null;
  private loadToken = 0;
  private loadedFromWeek: WeekStart | null = null;
  private writeQueue = new Map<string, Promise<unknown>>();
  private pendingRealtimeRefresh = false;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private eventsAvailable = true;
  private realtimeUnsubscribe: (() => void) | null = null;
  private realtimeWorkspaceId: string | null = null;

  get busy(): boolean {
    return this.busyCount > 0;
  }

  get dueReviewTasks(): readonly Task[] {
    return this.tasks.filter((task) => isReviewDue(task, this.today));
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise !== null) return this.initPromise;
    this.initPromise = this.initialize();
    return this.initPromise;
  }

  async signIn(email: string, password: string): Promise<boolean> {
    return this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      const user = await infra.auth.signIn({ email, password });
      this.user = user;
      this.session = 'signed-in';
      await this.loadWorkspaces();
    });
  }

  async signUp(name: string, email: string, password: string): Promise<boolean> {
    return this.withBusy(async () => {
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
      this.resetSessionState(true);
    });
  }

  async updateName(name: string): Promise<boolean> {
    return this.withBusy(async () => {
      this.user = await this.requireInfrastructure().auth.updateName(name);
    });
  }

  async updateEmail(email: string, password: string): Promise<boolean> {
    return this.withBusy(async () => {
      this.user = await this.requireInfrastructure().auth.updateEmail({ email, password });
    });
  }

  async updatePassword(password: string, oldPassword: string): Promise<boolean> {
    return this.withBusy(async () => {
      await this.requireInfrastructure().auth.updatePassword({ password, oldPassword });
    });
  }

  async requestPasswordReset(email: string): Promise<boolean> {
    return this.withBusy(async () => {
      await this.requireInfrastructure().auth.requestPasswordReset(
        email,
        `${window.location.origin}/reset-password`
      );
    });
  }

  async confirmPasswordReset(
    userId: string,
    secret: string,
    password: string
  ): Promise<boolean> {
    return this.withBusy(async () => {
      await this.requireInfrastructure().auth.confirmPasswordReset(
        userId,
        secret,
        password
      );
    });
  }

  async requestEmailVerification(): Promise<boolean> {
    return this.withBusy(async () => {
      await this.requireInfrastructure().auth.requestEmailVerification(
        `${window.location.origin}/verify-email`
      );
    });
  }

  async confirmEmailVerification(userId: string, secret: string): Promise<boolean> {
    return this.withBusy(async () => {
      const auth = this.requireInfrastructure().auth;
      await auth.confirmEmailVerification(userId, secret);
      if (this.user !== null) {
        this.user = await auth.getCurrentUser();
      }
    });
  }

  async deleteAccount(): Promise<boolean> {
    return this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      await infra.writer.deleteAccount();
      infra.auth.invalidateCache();
      this.resetSessionState(true);
    });
  }

  async loadPlan(): Promise<void> {
    if (this.user === null || this.planLoading) return;
    this.planLoading = true;
    this.planError = null;
    try {
      this.plan = await this.requireInfrastructure().writer.getPlan();
    } catch (error) {
      if (isUnauthorizedError(error)) {
        this.handleUnauthorized();
        return;
      }
      this.plan = null;
      this.planError = messageFor(error);
      console.warn('Failed to load plan:', error);
    } finally {
      this.planLoading = false;
    }
  }

  async signOutEverywhere(): Promise<void> {
    await this.withBusy(async () => {
      await this.requireInfrastructure().auth.deleteSessions();
      this.resetSessionState(true);
    });
  }

  async selectWorkspace(workspaceId: string): Promise<void> {
    const workspace = this.workspaces.find((item) => item.id === workspaceId);
    if (workspace === undefined) return;
    this.members = [];
    this.clearWorkspaceData();
    this.workspace = workspace;
    this.dismissedWeekCloses = readDismissedWeekCloses(this.user?.id, workspace.id);
    this.lastTopicId = readLastTopicId(workspace.id);
    storeWorkspaceId(workspace.id);
    await this.refresh();
  }

  async createWorkspace(name: string): Promise<boolean> {
    return this.withBusy(async () => {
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
      this.members = [];
      this.clearWorkspaceData();
      this.workspace = saved;
      this.dismissedWeekCloses = readDismissedWeekCloses(user.id, saved.id);
      this.lastTopicId = readLastTopicId(saved.id);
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
      this.members.find((member) => member.userId === this.user?.id)?.role ?? 'viewer'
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

  get canManageWorkspace(): boolean {
    return this.capabilities.manageWorkspace;
  }

  get canEditPlan(): boolean {
    return this.capabilities.editPlan;
  }

  get canRecordProgress(): boolean {
    return this.capabilities.recordProgress;
  }

  get canDelete(): boolean {
    return this.workspaceRole === 'owner' || this.workspaceRole === 'admin';
  }

  get canWrite(): boolean {
    return this.workspaceRole !== 'viewer';
  }

  async updateWorkspaceSettings(input: {
    name?: string;
    weekStartsOn?: WorkspaceWeekStart;
    categoryOverrideMode?: Workspace['categoryOverrideMode'];
    dailyTargetPercent?: number;
    dailyCapacityWeekday?: number | null;
    dailyCapacityWeekend?: number | null;
    restDays?: readonly Weekday[];
    holidayDates?: readonly IsoDate[];
    frozenDates?: readonly IsoDate[];
    streakFreezesRemaining?: number | null;
    simpleMode?: boolean;
  }): Promise<boolean> {
    const current = this.workspace;
    if (current === null) return false;
    return this.withBusy(async () => {
      if (current.ownerId !== this.user?.id) {
        throw new Error(t('error.ownerSettings'));
      }
      const infra = this.requireInfrastructure();
      const dailyCapacityWeekday =
        input.dailyCapacityWeekday !== undefined
          ? input.dailyCapacityWeekday
          : current.dailyCapacityWeekday;
      const dailyCapacityWeekend =
        input.dailyCapacityWeekend !== undefined
          ? input.dailyCapacityWeekend
          : current.dailyCapacityWeekend;
      const restDays = input.restDays !== undefined ? input.restDays : current.restDays;
      const holidayDates =
        input.holidayDates !== undefined ? input.holidayDates : current.holidayDates;
      const frozenDates =
        input.frozenDates !== undefined ? input.frozenDates : current.frozenDates;
      const streakFreezesRemaining =
        input.streakFreezesRemaining !== undefined
          ? input.streakFreezesRemaining
          : current.streakFreezesRemaining;
      const inboxTopicId = current.inboxTopicId;
      const simpleMode =
        input.simpleMode !== undefined ? input.simpleMode : current.simpleMode;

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
        ...(dailyCapacityWeekday !== undefined ? { dailyCapacityWeekday } : {}),
        ...(dailyCapacityWeekend !== undefined ? { dailyCapacityWeekend } : {}),
        ...(restDays !== undefined ? { restDays } : {}),
        ...(holidayDates !== undefined ? { holidayDates } : {}),
        ...(frozenDates !== undefined ? { frozenDates } : {}),
        ...(streakFreezesRemaining !== undefined ? { streakFreezesRemaining } : {}),
        ...(inboxTopicId !== undefined ? { inboxTopicId } : {}),
        ...(simpleMode !== undefined ? { simpleMode } : {}),
        createdAt: current.createdAt,
        updatedAt: infra.clock.now().toISOString()
      };
      const saved = await infra.workspaces.save(workspace);
      if (this.workspace?.id === saved.id) {
        this.workspace = saved;
        this.recomputeDerived();
      }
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

  async toggleRestDay(weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6): Promise<boolean> {
    const current = this.workspace;
    if (current === null) return false;
    const existing = current.restDays ?? [];
    const next = existing.includes(weekday)
      ? existing.filter((day) => day !== weekday)
      : ([...existing, weekday].sort((a, b) => a - b) as Weekday[]);
    return this.updateWorkspaceSettings({ restDays: next });
  }

  async toggleTodayRestDay(): Promise<boolean> {
    const current = this.workspace;
    if (current === null) return false;
    const existing = current.holidayDates ?? [];
    const today = this.today;
    const next = existing.includes(today)
      ? existing.filter((date) => date !== today)
      : [...existing, today].sort();
    return this.updateWorkspaceSettings({ holidayDates: next });
  }

  async loadMembers(): Promise<void> {
    const workspace = this.workspace;
    if (workspace === null) return;
    this.membersLoading = true;
    try {
      const infra = this.requireInfrastructure();
      const loaded = await infra.team.listMembers(workspace);
      if (this.workspace?.id === workspace.id) {
        this.members = loaded;
      }
    } catch (error) {
      if (isUnauthorizedError(error)) {
        this.handleUnauthorized();
        return;
      }
      this.error = messageFor(error);
    } finally {
      this.membersLoading = false;
    }
  }

  async inviteMember(
    email: string,
    role: Exclude<WorkspaceRole, 'owner'>
  ): Promise<boolean> {
    const workspace = this.workspace;
    if (workspace === null) return false;
    return this.withBusy(async () => {
      if (!this.canManageMembers) {
        throw new Error(t('error.cannotInvite'));
      }
      const infra = this.requireInfrastructure();
      await infra.team.invite(
        workspace,
        email,
        role,
        `${window.location.origin}/accept-invite`
      );
      const updatedMembers = await infra.team.listMembers(workspace);
      if (this.workspace?.id === workspace.id) {
        this.members = updatedMembers;
      }
      const normalizedEmail = email.trim().toLowerCase();
      const invitedMember = updatedMembers.find(
        (member) => member.email.toLowerCase() === normalizedEmail
      );
      await this.recordEvent({
        action: 'member_invited',
        entityType: 'member',
        entityId: invitedMember?.membershipId ?? email.trim().slice(0, 64),
        entityName: email.trim(),
        detail: role
      });
    });
  }

  async resendInvite(member: WorkspaceMember): Promise<boolean> {
    const workspace = this.workspace;
    if (workspace === null) return false;
    return this.withBusy(async () => {
      if (!this.canManageMembers) {
        throw new Error(t('error.cannotInvite'));
      }
      if (member.role === 'owner') {
        throw new Error(t('error.cannotChangeRoles'));
      }
      const infra = this.requireInfrastructure();
      await infra.team.resendInvite(
        workspace,
        member.membershipId,
        member.email,
        member.role,
        `${window.location.origin}/accept-invite`
      );
      const updatedMembers = await infra.team.listMembers(workspace);
      if (this.workspace?.id === workspace.id) {
        this.members = updatedMembers;
      }
    });
  }

  async updateMemberRole(
    membershipId: string,
    role: Exclude<WorkspaceRole, 'owner'>
  ): Promise<boolean> {
    const workspace = this.workspace;
    if (workspace === null) return false;
    return this.withBusy(async () => {
      if (!this.canManageMembers) {
        throw new Error(t('error.cannotChangeRoles'));
      }
      const member = this.members.find((item) => item.membershipId === membershipId);
      if (member?.role === 'owner') {
        throw new Error(t('error.cannotChangeRoles'));
      }
      const infra = this.requireInfrastructure();
      await infra.team.updateRole(workspace, membershipId, role);
      const updatedMembers = await infra.team.listMembers(workspace);
      if (this.workspace?.id === workspace.id) {
        this.members = updatedMembers;
      }
      if (member !== undefined) {
        await this.recordEvent({
          action: 'role_changed',
          entityType: 'member',
          entityId: member.userId || member.membershipId,
          entityName: member.name || member.email,
          detail: role
        });
      }
    });
  }

  async removeMember(membershipId: string): Promise<boolean> {
    const workspace = this.workspace;
    if (workspace === null) return false;
    return this.withBusy(async () => {
      if (!this.canManageMembers) {
        throw new Error(t('error.cannotRemove'));
      }
      const member = this.members.find((item) => item.membershipId === membershipId);
      if (member?.role === 'owner') {
        throw new Error(t('error.cannotRemove'));
      }
      const infra = this.requireInfrastructure();
      await infra.team.removeMember(workspace, membershipId);
      const updatedMembers = await infra.team.listMembers(workspace);
      if (this.workspace?.id === workspace.id) {
        this.members = updatedMembers;
      }
      if (member !== undefined) {
        await this.recordEvent({
          action: 'member_removed',
          entityType: 'member',
          entityId: member.userId || member.membershipId,
          entityName: member.name || member.email
        });
      }
    });
  }

  async deleteWorkspace(): Promise<boolean> {
    const workspace = this.workspace;
    if (workspace === null) return false;
    return this.withBusy(async () => {
      if (workspace.ownerId !== this.user?.id) {
        throw new Error(t('error.ownerDelete'));
      }
      const infra = this.requireInfrastructure();
      await infra.workspaces.deleteWorkspace(workspace);
      this.workspace = null;
      this.members = [];
      this.clearWorkspaceData();
      await this.loadWorkspaces();
    });
  }

  async leaveWorkspace(): Promise<boolean> {
    const workspace = this.workspace;
    if (workspace === null) return false;
    return this.withBusy(async () => {
      const infra = this.requireInfrastructure();
      await infra.writer.leaveWorkspace(workspace.id);
      this.workspace = null;
      this.members = [];
      this.clearWorkspaceData();
      await this.loadWorkspaces();
    });
  }

  exportWorkspaceJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        workspace: this.workspace,
        categories: this.categories,
        topics: this.topics,
        tasks: this.tasks,
        milestones: this.milestones,
        weekEntries: this.weekEntries,
        allEntries: this.allEntries,
        activityLogs: this.activityLogs
      },
      null,
      2
    );
  }

  async transferOwnership(targetUserId: string): Promise<boolean> {
    const workspace = this.workspace;
    const user = this.user;
    if (workspace === null || user === null) return false;
    return this.withBusy(async () => {
      if (workspace.ownerId !== user.id) {
        throw new Error(t('error.ownerSettings'));
      }
      const targetMember = this.members.find((member) => member.userId === targetUserId);
      if (targetMember === undefined) {
        throw new Error(t('error.loadMembers'));
      }
      if (targetMember.invited) {
        throw new Error(
          localizedError(
            'Yeni sahip bu çalışma alanına katılmış bir üye olmalıdır.',
            'New owner must be a confirmed member of this workspace.'
          )
        );
      }
      const infra = this.requireInfrastructure();
      const saved = await infra.workspaces.transferOwnership(
        workspace,
        asUserId(targetMember.userId)
      );
      if (this.workspace?.id === saved.id) {
        this.workspace = saved;
      }
      this.workspaces = this.workspaces.map((item) =>
        item.id === saved.id ? saved : item
      );
      const updatedMembers = await infra.team.listMembers(saved);
      if (this.workspace?.id === saved.id) {
        this.members = updatedMembers;
      }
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
  }): Promise<boolean> {
    return this.withBusy(async () => {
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

  async addTaskToCurrentWeek(taskId: string): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const infra = this.infrastructure;
    if (infra === null) {
      this.error = t('error.notConfigured');
      return false;
    }
    const id = asTaskId(taskId);
    const weekStart = this.weekStart;
    const tempId = asWeeklyPoolEntryId(infra.ids.next());
    const temp: WeeklyPoolEntry = {
      id: tempId,
      workspaceId,
      taskId: id,
      weekStart,
      status: 'todo',
      completedDate: null,
      createdAt: new Date().toISOString()
    };
    this.replaceEntry(temp);
    this.recomputeDerived();

    return this.queueWrite(`task-week:${taskId}`, () =>
      this.withBusy(
        async () => {
          const activeInfra = this.requireInfrastructure();
          const saved = await addTaskToWeek(
            {
              weeklyPool: activeInfra.weeklyPool,
              tasks: activeInfra.tasks,
              activityLogs: activeInfra.activityLogs,
              clock: activeInfra.clock,
              ids: activeInfra.ids
            },
            { workspaceId, taskId: id, weekStart }
          );
          if (this.workspace?.id !== workspaceId) return;
          this.weekEntries = this.weekEntries.map((entry) =>
            entry.id === tempId ? saved : entry
          );
          this.allEntries = this.allEntries.map((entry) =>
            entry.id === tempId ? saved : entry
          );
          this.recomputeDerived();
          const task = this.tasks.find((item) => item.id === id);
          if (task !== undefined) {
            await this.recordTaskEvent(task, 'scheduled', weekStart);
          }
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.removeEntryLocal(tempId);
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async removeEntry(entryId: string): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const id = asWeeklyPoolEntryId(entryId);
    const removed = this.weekEntries.find((entry) => entry.id === id);
    if (removed === undefined) return false;
    this.removeEntryLocal(id);
    this.recomputeDerived();

    return this.queueWrite(`entry:${entryId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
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
          if (this.workspace?.id !== workspaceId) return;
          this.activityLogs = this.activityLogs.filter((log) => log.entryId !== id);
          if (result.task !== null) {
            this.tasks = this.upsert(this.tasks, result.task);
            await this.recordTaskEvent(result.task, 'unscheduled');
          }
          this.recomputeDerived();
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.replaceEntry(removed);
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async loadLearnerSummaries(): Promise<void> {
    const currentUser = this.user;
    const infra = this.infrastructure;
    if (currentUser === null || infra === null) {
      this.learnerSummaries = [];
      return;
    }
    if (this.learnerSummariesLoading) return;

    this.learnerSummariesLoading = true;
    const thisWeek = startOfWeek(this.today);
    const weekEnd = endOfWeek(thisWeek);
    const workspaces = [...this.workspaces];

    try {
      const settled = await Promise.allSettled(
        workspaces.map(async (ws): Promise<LearnerWorkspaceSummary | null> => {
          let members: readonly WorkspaceMember[];
          try {
            members = await infra.team.listMembers(ws);
          } catch (error) {
            if (isNotFoundError(error)) return null;
            throw error;
          }

          const role: WorkspaceRole =
            ws.ownerId === currentUser.id
              ? 'owner'
              : (members.find((member) => member.userId === currentUser.id)?.role ?? 'viewer');
          if (role !== 'owner' && role !== 'admin') return null;

          const learners = members.filter((member) => member.role === 'learner');
          if (learners.length === 0) return null;

          const [tasks, entries, logs] = await Promise.all([
            infra.tasks.listByWorkspace(ws.id),
            infra.weeklyPool.listByWeek(ws.id, thisWeek),
            infra.activityLogs.listByDateRange(ws.id, thisWeek, weekEnd)
          ]);

          const taskById = new Map(tasks.map((task) => [task.id, task]));
          const items = entries.flatMap((entry) => {
            const task = taskById.get(entry.taskId);
            return task === undefined ? [] : [{ entry, task }];
          });
          const { plannedWeight, doneWeight } = weekWeights(items);
          const dailyTarget = normalizeDailyTargetPercent(ws.dailyTargetPercent);
          const pace = evaluateWeeklyPace({
            weekStart: thisWeek,
            today: this.today,
            plannedWeight,
            doneWeight,
            dailyTargetPercent: dailyTarget
          });

          const lastActivityAt =
            logs.reduce<string | null>(
              (latest, log) => (latest === null || log.createdAt > latest ? log.createdAt : latest),
              null
            );

          const recentNotes = logs
            .filter((log): log is ActivityLog & { readonly note: string } =>
              typeof log.note === 'string' && log.note.trim().length > 0
            )
            .slice()
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 5)
            .map((log) => ({
              taskName: log.taskName ?? taskById.get(log.taskId)?.title ?? '',
              note: log.note,
              completedDate: log.completedDate
            }));

          return {
            workspaceId: ws.id,
            workspaceName: ws.name,
            learnerNames: learners.map((learner) => learner.name || learner.email),
            progressPercent:
              pace !== null
                ? pace.progressPercent
                : plannedWeight === 0
                  ? 0
                  : Math.round((doneWeight / plannedWeight) * 100),
            targetPercent: pace?.targetPercent ?? 0,
            paceStatus: pace?.status ?? null,
            gapPercent: pace?.gapPercent ?? 0,
            lastActivityAt,
            recentNotes
          };
        })
      );

      if (this.user?.id !== currentUser.id) return;

      const summaries: LearnerWorkspaceSummary[] = [];
      for (const result of settled) {
        if (result.status === 'fulfilled' && result.value !== null) {
          summaries.push(result.value);
        } else if (result.status === 'rejected') {
          if (isUnauthorizedError(result.reason)) {
            this.handleUnauthorized();
            return;
          }
          console.warn('Failed to load learner summary:', result.reason);
        }
      }
      this.learnerSummaries = summaries;
    } finally {
      this.learnerSummariesLoading = false;
    }
  }

  async completeTask(
    taskId: string,
    options?: { note?: string; durationMinutes?: number | null; entryId?: string | null }
  ): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const rawInfra = this.infrastructure;
    if (rawInfra === null) {
      this.error = t('error.notConfigured');
      return false;
    }
    const id = asTaskId(taskId);
    const weekStart = this.weekStart;
    const today = this.today;
    const preferredEntryId =
      typeof options?.entryId === 'string' && options.entryId.length > 0
        ? asWeeklyPoolEntryId(options.entryId)
        : null;
    const entry =
      (preferredEntryId === null
        ? undefined
        : this.weekEntries.find(
            (item) => item.id === preferredEntryId && item.completedDate === null
          )) ??
      this.weekEntries.find(
        (item) =>
          item.taskId === id && item.weekStart === weekStart && item.completedDate === null
      );
    if (entry === undefined) return false;
    const prevEntry: WeeklyPoolEntry = { ...entry };
    const task = this.tasks.find((item) => item.id === id);
    const prevTask: Task | undefined = task === undefined ? undefined : { ...task };
    const now = new Date().toISOString();
    const tempLogId = asActivityLogId(rawInfra.ids.next());
    const topic = task === undefined ? undefined : this.topicForTask(task);
    const category = this.categoryForTopic(topic);
    const trimmedNote = options?.note?.trim();
    const optimisticNote = trimmedNote ? trimmedNote : null;
    const durationMinutes = options?.durationMinutes;
    this.activityLogs = [
      ...this.activityLogs,
      {
        id: tempLogId,
        workspaceId,
        taskId: id,
        entryId: entry.id,
        completedDate: today,
        note: optimisticNote,
        durationMinutes: durationMinutes ?? null,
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

    return this.queueWrite(`entry:${entry.id}`, () =>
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
            {
              workspaceId,
              taskId: id,
              weekStart,
              completedDate: today,
              entryId: entry.id,
              ...(options?.note !== undefined ? { note: options.note } : {}),
              ...(durationMinutes !== undefined ? { durationMinutes } : {})
            }
          );
          if (this.workspace?.id !== workspaceId) return;
          this.activityLogs = this.activityLogs.some((item) => item.id === tempLogId)
            ? this.activityLogs.map((item) => (item.id === tempLogId ? log : item))
            : [...this.activityLogs, log];
          this.recomputeDerived();
          await this.recordCompletionEvent(log, 'completed');
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.activityLogs = this.activityLogs.filter((item) => item.id !== tempLogId);
          this.replaceEntry(prevEntry);
          if (prevTask !== undefined) {
            this.tasks = this.upsert(this.tasks, prevTask);
          }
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

  private entriesGroupedByWeek(): Map<WeekStart, WeeklyPoolEntry[]> {
    const byWeek = new Map<WeekStart, WeeklyPoolEntry[]>();
    for (const entry of this.mergedEntries()) {
      const bucket = byWeek.get(entry.weekStart);
      if (bucket === undefined) {
        byWeek.set(entry.weekStart, [entry]);
      } else {
        bucket.push(entry);
      }
    }
    return byWeek;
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
  dayResults(weeks = HISTORY_WEEKS): DayResult[] {
    const entriesByWeek = this.entriesGroupedByWeek();
    const firstDone = this.firstDoneDates();
    const taskWeight = new Map(this.tasks.map((task) => [task.id, task.taskWeight]));
    const daily = normalizeDailyTargetPercent(this.workspace?.dailyTargetPercent);
    const restWeekdays = this.workspace?.restDays;
    const holidayDates = this.workspace?.holidayDates;
    const frozenDates = this.workspace?.frozenDates;
    const thisWeek = startOfWeek(this.today);
    let week = thisWeek;
    for (let index = 1; index < weeks; index += 1) week = previousWeekStart(week);
    const results: DayResult[] = [];
    for (; week <= thisWeek; week = nextWeekStart(week)) {
      const weekEntries = entriesByWeek.get(week) ?? [];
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
          })),
          ...(restWeekdays !== undefined ? { restWeekdays } : {}),
          ...(holidayDates !== undefined ? { holidayDates } : {}),
          ...(frozenDates !== undefined ? { frozenDates } : {})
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
    const entries = this.entriesGroupedByWeek().get(weekStart) ?? [];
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
    const unique = new Set([...this.dismissedWeekCloses, weekStart]);
    this.dismissedWeekCloses = [...unique].slice(-12);
    writeDismissedWeekCloses(this.user?.id, this.workspace?.id, this.dismissedWeekCloses);
  }

  /** Moves the open entries of `fromWeekStart` into the following (or current) week. */
  async closeWeek(fromWeekStart: WeekStart): Promise<boolean> {
    const thisWeek = startOfWeek(this.today);
    const toWeekStart = fromWeekStart < thisWeek ? thisWeek : nextWeekStart(fromWeekStart);
    const ok = await this.persist(async (infra, workspaceId) => {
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
    if (!ok) return false;
    this.dismissWeekClose(fromWeekStart);
    await this.refresh();
    return true;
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
  async setEntryNote(entryId: string, note: string): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    return this.queueWrite(`entry:${entryId}`, () =>
      this.withBusy(async () => {
        const log = this.latestEntryLog(entryId);
        if (log === undefined) return;
        const saved = await setActivityLogNote(
          { activityLogs: this.requireInfrastructure().activityLogs },
          { log, note }
        );
        if (workspaceId !== undefined && this.workspace?.id !== workspaceId) return;
        this.activityLogs = this.activityLogs.map((item) => (item.id === saved.id ? saved : item));
        this.recomputeDerived();
      })
    );
  }

  entryCompletionCount(entryId: string): number {
    return this.activityLogs.filter((log) => log.entryId === entryId).length;
  }

  async addEntryRepeat(entryId: string): Promise<boolean> {
    const id = asWeeklyPoolEntryId(entryId);
    const entry = this.weekEntries.find((item) => item.id === id);
    if (entry === undefined || entry.status !== 'done') return false;

    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
      this.activityLogs = [...this.activityLogs, log];
      this.recomputeDerived();
      await this.recordCompletionEvent(log, 'completed');
    });
  }

  async removeEntryRepeat(entryId: string): Promise<boolean> {
    const id = asWeeklyPoolEntryId(entryId);
    if (this.entryCompletionCount(entryId) <= 1) return false;

    return this.persist(async (infra, workspaceId) => {
      const removed = await removeRepeatedCompletion(
        { weeklyPool: infra.weeklyPool, activityLogs: infra.activityLogs },
        { workspaceId, entryId: id }
      );
      if (this.workspace?.id !== workspaceId) return;
      this.activityLogs = this.activityLogs.filter((log) => log.id !== removed.id);
      this.recomputeDerived();
    });
  }

  async setTaskStatus(
    taskId: string,
    status: TaskStatus,
    doneDate: string | null = null
  ): Promise<boolean> {
    const id = asTaskId(taskId);
    return this.persist(async (infra, workspaceId) => {
      const saved = await setTaskStatusUseCase(
        { tasks: infra.tasks, clock: infra.clock },
        { workspaceId, taskId: id, status, doneDate }
      );
      if (this.workspace?.id !== workspaceId) return;
      this.tasks = this.upsert(this.tasks, saved);
      this.recomputeDerived();
    });
  }

  async setEntryStatus(entryId: string, status: TaskStatus): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const rawInfra = this.infrastructure;
    if (rawInfra === null) {
      this.error = t('error.notConfigured');
      return false;
    }
    const id = asWeeklyPoolEntryId(entryId);
    const entry = this.weekEntries.find((item) => item.id === id);
    if (entry === undefined) return false;
    if (entry.status === status && (status !== 'done' || entry.completedDate !== null)) {
      return true;
    }
    const prevEntry: WeeklyPoolEntry = { ...entry };
    const task = this.tasks.find((item) => item.id === entry.taskId);
    const prevTask: Task | undefined = task === undefined ? undefined : { ...task };
    const removedLogs = this.activityLogs.filter((log) => log.entryId === entry.id);
    const removedLog = removedLogs[0];
    const today = this.today;
    const topic = task === undefined ? undefined : this.topicForTask(task);
    const category = this.categoryForTopic(topic);
    const tempLogId = status === 'done' ? asActivityLogId(rawInfra.ids.next()) : null;
    this.replaceEntry({
      ...entry,
      status,
      completedDate: status === 'done' ? (entry.completedDate ?? today) : null
    });
    if (status === 'done' && tempLogId !== null) {
      this.activityLogs = [
        ...this.activityLogs.filter((log) => log.entryId !== entry.id),
        {
          id: tempLogId,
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
      this.activityLogs = this.activityLogs.filter((log) => log.entryId !== entry.id);
    }
    this.recomputeDerived();

    return this.queueWrite(`entry:${entryId}`, () =>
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
          if (this.workspace?.id !== workspaceId) return;
          this.replaceEntry(result.entry);
          if (result.task !== null) {
            this.tasks = this.upsert(this.tasks, result.task);
          }
          if (result.log !== null) {
            this.activityLogs = this.activityLogs
              .filter((log) => log.entryId !== entry.id && log.id !== tempLogId)
              .concat(result.log);
            await this.recordCompletionEvent(result.log, 'completed');
          } else {
            this.activityLogs = this.activityLogs.filter(
              (log) => log.entryId !== entry.id && log.id !== tempLogId
            );
            if (removedLog !== undefined) {
              await this.recordCompletionEvent(removedLog, 'uncompleted');
            }
          }
          this.recomputeDerived();
          if (result.task !== null) {
            await this.recordTaskEvent(result.task, 'status_changed', status);
          }
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.replaceEntry(prevEntry);
          const withoutTemp =
            tempLogId === null
              ? this.activityLogs
              : this.activityLogs.filter((log) => log.id !== tempLogId);
          const existingIds = new Set(withoutTemp.map((log) => log.id));
          this.activityLogs = [
            ...withoutTemp,
            ...removedLogs.filter((log) => !existingIds.has(log.id))
          ];
          if (prevTask !== undefined) {
            this.tasks = this.upsert(this.tasks, prevTask);
          }
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async toggleTaskSubtask(taskId: string, stepId: string): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const task = this.tasks.find((item) => item.id === taskId);
    if (task === undefined) return false;
    const steps = task.subtasks ?? [];
    if (!steps.some((step) => step.id === stepId)) return false;

    const prevTask: Task = { ...task };
    const nextSubtasks: TaskStep[] = steps.map((step) =>
      step.id === stepId ? { ...step, done: !step.done } : step
    );
    this.tasks = this.upsert(this.tasks, { ...task, subtasks: nextSubtasks });
    this.recomputeDerived();

    return this.queueWrite(`task:${taskId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const saved = await updateTask(
            {
              categories: infra.categories,
              topics: infra.topics,
              tasks: infra.tasks,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, taskId: asTaskId(taskId), subtasks: nextSubtasks }
          );
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, saved);
          this.recomputeDerived();
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, prevTask);
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async addTaskSubtask(taskId: string, title: string): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const trimmed = title.trim();
    if (trimmed.length === 0) return false;
    const task = this.tasks.find((item) => item.id === taskId);
    if (task === undefined) return false;
    const steps = task.subtasks ?? [];
    if (steps.length >= 30) return false;

    const prevTask: Task = { ...task };
    const stepId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : (this.infrastructure?.ids.next() ?? `${Date.now()}-${steps.length}`);
    const nextSubtasks: TaskStep[] = [
      ...steps,
      { id: stepId, title: trimmed, done: false, order: steps.length }
    ];
    this.tasks = this.upsert(this.tasks, { ...task, subtasks: nextSubtasks });
    this.recomputeDerived();

    return this.queueWrite(`task:${taskId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const saved = await updateTask(
            {
              categories: infra.categories,
              topics: infra.topics,
              tasks: infra.tasks,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, taskId: asTaskId(taskId), subtasks: nextSubtasks }
          );
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, saved);
          this.recomputeDerived();
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, prevTask);
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async removeTaskSubtask(taskId: string, stepId: string): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const task = this.tasks.find((item) => item.id === taskId);
    if (task === undefined) return false;
    const steps = task.subtasks ?? [];
    if (!steps.some((step) => step.id === stepId)) return false;

    const prevTask: Task = { ...task };
    const nextSubtasks: TaskStep[] = steps
      .filter((step) => step.id !== stepId)
      .map((step, index) => ({ ...step, order: index }));
    this.tasks = this.upsert(this.tasks, { ...task, subtasks: nextSubtasks });
    this.recomputeDerived();

    return this.queueWrite(`task:${taskId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const saved = await updateTask(
            {
              categories: infra.categories,
              topics: infra.topics,
              tasks: infra.tasks,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, taskId: asTaskId(taskId), subtasks: nextSubtasks }
          );
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, saved);
          this.recomputeDerived();
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, prevTask);
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async setTaskBookmark(taskId: string, bookmark: string | null): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const task = this.tasks.find((item) => item.id === taskId);
    if (task === undefined) return false;

    const trimmed = bookmark === null ? '' : bookmark.trim();
    const normalized = trimmed.length === 0 ? null : trimmed.slice(0, 512);
    const prevTask: Task = { ...task };
    this.tasks = this.upsert(this.tasks, { ...task, contextBookmark: normalized });

    return this.queueWrite(`task:${taskId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const saved = await updateTask(
            {
              categories: infra.categories,
              topics: infra.topics,
              tasks: infra.tasks,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, taskId: asTaskId(taskId), contextBookmark: normalized }
          );
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, saved);
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, prevTask);
          this.scheduleRefresh();
        }
      )
    );
  }

  async setTaskStudyLinks(
    taskId: string,
    links: readonly { id: string; title: string; url: string }[]
  ): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const task = this.tasks.find((item) => item.id === taskId);
    if (task === undefined) return false;

    const prevTask: Task = { ...task };
    this.tasks = this.upsert(this.tasks, { ...task, studyLinks: links });

    return this.queueWrite(`task:${taskId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const saved = await updateTask(
            {
              categories: infra.categories,
              topics: infra.topics,
              tasks: infra.tasks,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, taskId: asTaskId(taskId), studyLinks: links }
          );
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, saved);
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.tasks = this.upsert(this.tasks, prevTask);
          this.scheduleRefresh();
        }
      )
    );
  }

  async completeEntryWithDifficulty(
    entryId: string,
    difficulty: DifficultyRating,
    durationMinutes?: number,
    bookmark?: string
  ): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const id = asWeeklyPoolEntryId(entryId);
    const entry =
      this.weekEntries.find((item) => item.id === id) ??
      this.allEntries.find((item) => item.id === id);
    if (entry === undefined) return false;

    const bookmarkSnapshot =
      bookmark === undefined
        ? undefined
        : bookmark.trim().length === 0
          ? null
          : bookmark.trim().slice(0, 512);
    const today = this.today;
    const weekStartsOn = this.workspace?.weekStartsOn;

    return this.queueWrite(`entry:${entryId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const alreadyDone = entry.status === 'done' || entry.completedDate !== null;

          if (!alreadyDone) {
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
              {
                workspaceId,
                taskId: entry.taskId,
                weekStart: entry.weekStart,
                completedDate: today,
                entryId: entry.id,
                difficultyRating: difficulty,
                ...(durationMinutes !== undefined ? { durationMinutes } : {}),
                ...(bookmarkSnapshot !== undefined ? { bookmarkSnapshot } : {}),
                ...(weekStartsOn !== undefined ? { weekStartsOn } : {})
              }
            );
            if (this.workspace?.id !== workspaceId) return;
            this.replaceEntry({ ...entry, status: 'done', completedDate: today });
            this.activityLogs = this.upsert(this.activityLogs, log);

            const refreshedTask = await infra.tasks.findById(workspaceId, entry.taskId);
            if (refreshedTask !== null) {
              const savedTask =
                bookmarkSnapshot !== undefined
                  ? await infra.tasks.save({
                      ...refreshedTask,
                      contextBookmark: bookmarkSnapshot,
                      difficulty,
                      updatedAt: infra.clock.now().toISOString()
                    })
                  : refreshedTask.difficulty !== difficulty
                    ? await infra.tasks.save({
                        ...refreshedTask,
                        difficulty,
                        updatedAt: infra.clock.now().toISOString()
                      })
                    : refreshedTask;
              if (this.workspace?.id === workspaceId) {
                this.tasks = this.upsert(this.tasks, savedTask);
              }
            }
            this.recomputeDerived();
            await this.recordCompletionEvent(log, 'completed');
            return;
          }

          const latestLog = this.latestEntryLog(entryId);
          if (latestLog !== undefined) {
            const savedLog = await infra.activityLogs.save({
              ...latestLog,
              difficultyRating: difficulty,
              ...(durationMinutes !== undefined ? { durationMinutes } : {}),
              ...(bookmarkSnapshot !== undefined ? { bookmarkSnapshot } : {})
            });
            if (this.workspace?.id === workspaceId) {
              this.activityLogs = this.upsert(this.activityLogs, savedLog);
            }
          }

          const existingTask =
            (await infra.tasks.findById(workspaceId, entry.taskId)) ??
            this.tasks.find((item) => item.id === entry.taskId) ??
            null;
          if (existingTask !== null) {
            const completedDate = entry.completedDate ?? today;
            const srPatch = existingTask.srEnabled
              ? nextReviewSchedule(existingTask, completedDate, difficulty)
              : null;
            const savedTask = await infra.tasks.save({
              ...existingTask,
              difficulty,
              ...(bookmarkSnapshot !== undefined ? { contextBookmark: bookmarkSnapshot } : {}),
              ...(srPatch !== null
                ? {
                    srStage: srPatch.srStage,
                    srIntervalDays: srPatch.srIntervalDays,
                    srDueDate: srPatch.srDueDate
                  }
                : {}),
              updatedAt: infra.clock.now().toISOString()
            });
            if (this.workspace?.id === workspaceId) {
              this.tasks = this.upsert(this.tasks, savedTask);
            }
          }

          if (this.workspace?.id === workspaceId) {
            this.recomputeDerived();
          }
        },
        () => {
          this.scheduleRefresh();
        }
      )
    );
  }

  async setEntryPlannedDate(entryId: string, plannedDate: IsoDate | null): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;
    const id = asWeeklyPoolEntryId(entryId);
    const entry =
      this.weekEntries.find((item) => item.id === id) ??
      this.allEntries.find((item) => item.id === id);
    if (entry === undefined) return false;

    const prevEntry: WeeklyPoolEntry = { ...entry };
    this.replaceEntry({ ...entry, plannedDate });
    this.recomputeDerived();

    return this.queueWrite(`entry:${entryId}`, () =>
      this.withBusy(
        async () => {
          const infra = this.requireInfrastructure();
          const saved = await setEntryPlannedDateUseCase(
            { weeklyPool: infra.weeklyPool },
            { workspaceId, entryId: id, plannedDate }
          );
          if (this.workspace?.id !== workspaceId) return;
          this.replaceEntry(saved);
          this.recomputeDerived();
        },
        () => {
          if (this.workspace?.id !== workspaceId) return;
          this.replaceEntry(prevEntry);
          this.recomputeDerived();
          this.scheduleRefresh();
        }
      )
    );
  }

  async materializeCurrentWeekHabits(): Promise<number> {
    if (this.workspace === null) return 0;
    let createdCount = 0;
    const weekStart = this.weekStart;
    const weekStartsOn = this.workspace.weekStartsOn;
    await this.persist(async (infra, workspaceId) => {
      const created = await materializeWeekHabits(
        {
          weeklyPool: infra.weeklyPool,
          tasks: infra.tasks,
          clock: infra.clock,
          ids: infra.ids
        },
        {
          workspaceId,
          weekStart,
          ...(weekStartsOn !== undefined ? { weekStartsOn } : {})
        }
      );
      if (this.workspace?.id !== workspaceId) return;
      for (const entry of created) {
        this.replaceEntry(entry);
      }
      createdCount = created.length;
      if (createdCount > 0) {
        this.recomputeDerived();
      }
    });
    return createdCount;
  }

  async scheduleMilestoneMissingTasksToWeek(
    milestoneId: string,
    maxTasks = 5
  ): Promise<number> {
    if (this.workspace === null) return 0;
    let createdCount = 0;
    const weekStart = this.weekStart;
    const weekStartsOn = this.workspace.weekStartsOn;
    await this.persist(async (infra, workspaceId) => {
      const created = await scheduleMilestoneMissingTasks(
        {
          milestones: infra.milestones,
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          weeklyPool: infra.weeklyPool,
          clock: infra.clock,
          ids: infra.ids
        },
        {
          workspaceId,
          milestoneId: asMilestoneId(milestoneId),
          weekStart,
          maxTasks,
          ...(weekStartsOn !== undefined ? { weekStartsOn } : {})
        }
      );
      if (this.workspace?.id !== workspaceId) return;
      for (const entry of created) {
        this.replaceEntry(entry);
      }
      createdCount = created.length;
      if (createdCount > 0) {
        this.recomputeDerived();
      }
    });
    return createdCount;
  }

  async addCategory(
    parentId: Category['parentId'],
    name: string,
    importanceWeight: WeightGrade,
    icon: string | null = null,
    color: CategoryColor | null = null
  ): Promise<boolean> {
    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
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
  ): Promise<boolean> {
    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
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

  async addCategoryToCurrentWeek(categoryId: string): Promise<boolean> {
    const category = this.categories.find((item) => item.id === asCategoryId(categoryId));
    if (category === undefined) return false;
    return this.addTasksToCurrentWeek(this.tasksInCategory(category.id), {
      entityType: 'category',
      entityId: category.id,
      entityName: category.name
    });
  }

  async addTopicToCurrentWeek(topicId: string): Promise<boolean> {
    const topic = this.topics.find((item) => item.id === asTopicId(topicId));
    if (topic === undefined) return false;
    return this.addTasksToCurrentWeek(this.tasksForTopic(topic.id), {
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
  ): Promise<boolean> {
    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
      for (const entry of created) this.replaceEntry(entry);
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

  async importCategoryTree(input: ImportCategory): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return false;

    return this.withBusy(async () => {
      await this.requireInfrastructure().writer.importTree(workspaceId, input);
      await this.reload(++this.loadToken);
    });
  }

  async addTopic(categoryId: Category['id'], name: string): Promise<boolean> {
    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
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

  setLastTopicId(topicId: string): void {
    this.lastTopicId = topicId;
    if (this.workspace !== null && topicId.length > 0) {
      writeLastTopicId(this.workspace.id, topicId);
    }
  }

  async ensureDefaultTopic(): Promise<TopicId | null> {
    if (this.workspace === null) return null;
    if (this.topics.length > 0) {
      const remembered = this.topics.find((topic) => topic.id === this.lastTopicId);
      if (remembered !== undefined) return remembered.id;
      const first = this.topics[0]!;
      this.setLastTopicId(first.id);
      return first.id;
    }

    let resolvedId: TopicId | null = null;
    const ok = await this.persist(async (infra, workspaceId) => {
      if (this.topics.length > 0) {
        const existing =
          this.topics.find((topic) => topic.id === this.lastTopicId) ?? this.topics[0]!;
        this.setLastTopicId(existing.id);
        resolvedId = existing.id;
        return;
      }

      const hierarchyDeps = {
        categories: infra.categories,
        topics: infra.topics,
        tasks: infra.tasks,
        clock: infra.clock,
        ids: infra.ids
      };
      let category = this.categories[0];
      if (category === undefined) {
        category = await createCategory(hierarchyDeps, {
          workspaceId,
          parentId: null,
          name: i18n.locale === 'tr' ? 'Genel' : 'General',
          icon: null,
          color: null,
          importanceWeight: 3
        });
        if (this.workspace?.id === workspaceId) {
          this.categories = this.upsert(this.categories, category);
        }
        await this.recordEvent({
          action: 'created',
          entityType: 'category',
          entityId: category.id,
          entityName: category.name
        });
      }

      const topic = await createTopic(hierarchyDeps, {
        workspaceId,
        categoryId: category.id,
        name: i18n.locale === 'tr' ? 'Görevler' : 'Tasks'
      });
      if (this.workspace?.id !== workspaceId) return;
      this.topics = this.upsert(this.topics, topic);
      this.setLastTopicId(topic.id);
      resolvedId = topic.id;
      this.recomputeDerived();
      await this.recordEvent({
        action: 'created',
        entityType: 'topic',
        entityId: topic.id,
        entityName: topic.name,
        contextName: category.name
      });
    });

    return ok ? resolvedId : null;
  }

  async quickAddTasks(input: {
    topicId?: string;
    newCategoryName?: string;
    newTopicName?: string;
    lines: string[];
    weight: WeightGrade;
    addToWeek: boolean;
  }): Promise<number> {
    if (this.workspace === null) return 0;
    const drafts = parseQuickTaskLines(input.lines.join('\n'));
    if (drafts.length === 0) return 0;

    let createdCount = 0;
    await this.persist(async (infra, workspaceId) => {
      const hierarchyDeps = {
        categories: infra.categories,
        topics: infra.topics,
        tasks: infra.tasks,
        clock: infra.clock,
        ids: infra.ids
      };
      const defaultCategoryName = i18n.locale === 'tr' ? 'Genel' : 'General';
      const defaultTopicName = i18n.locale === 'tr' ? 'Görevler' : 'Tasks';

      const newCategoryName = input.newCategoryName?.trim() ?? '';
      const newTopicName = input.newTopicName?.trim() ?? '';

      let targetTopic: Topic | undefined;
      if (newCategoryName !== '') {
        const category = await createCategory(hierarchyDeps, {
          workspaceId,
          parentId: null,
          name: newCategoryName,
          icon: null,
          color: null,
          importanceWeight: 3
        });
        if (this.workspace?.id === workspaceId) {
          this.categories = this.upsert(this.categories, category);
        }
        await this.recordEvent({
          action: 'created',
          entityType: 'category',
          entityId: category.id,
          entityName: category.name
        });

        targetTopic = await createTopic(hierarchyDeps, {
          workspaceId,
          categoryId: category.id,
          name: newTopicName || defaultTopicName
        });
        if (this.workspace?.id === workspaceId) {
          this.topics = this.upsert(this.topics, targetTopic);
        }
        await this.recordEvent({
          action: 'created',
          entityType: 'topic',
          entityId: targetTopic.id,
          entityName: targetTopic.name,
          contextName: category.name
        });
      } else if (newTopicName !== '') {
        const explicitTopic =
          input.topicId !== undefined
            ? this.topics.find((item) => item.id === input.topicId)
            : undefined;
        let parentCategory =
          (explicitTopic !== undefined
            ? this.categories.find((cat) => cat.id === explicitTopic.categoryId)
            : undefined) ?? this.categories[0];
        if (parentCategory === undefined) {
          parentCategory = await createCategory(hierarchyDeps, {
            workspaceId,
            parentId: null,
            name: defaultCategoryName,
            icon: null,
            color: null,
            importanceWeight: 3
          });
          if (this.workspace?.id === workspaceId) {
            this.categories = this.upsert(this.categories, parentCategory);
          }
          await this.recordEvent({
            action: 'created',
            entityType: 'category',
            entityId: parentCategory.id,
            entityName: parentCategory.name
          });
        }

        targetTopic = await createTopic(hierarchyDeps, {
          workspaceId,
          categoryId: parentCategory.id,
          name: newTopicName
        });
        if (this.workspace?.id === workspaceId) {
          this.topics = this.upsert(this.topics, targetTopic);
        }
        await this.recordEvent({
          action: 'created',
          entityType: 'topic',
          entityId: targetTopic.id,
          entityName: targetTopic.name,
          contextName: parentCategory.name
        });
      } else {
        targetTopic =
          (input.topicId !== undefined
            ? this.topics.find((item) => item.id === input.topicId)
            : undefined) ??
          this.topics.find((item) => item.id === this.lastTopicId) ??
          this.topics[0];

        if (targetTopic === undefined) {
          let category = this.categories[0];
          if (category === undefined) {
            category = await createCategory(hierarchyDeps, {
              workspaceId,
              parentId: null,
              name: defaultCategoryName,
              icon: null,
              color: null,
              importanceWeight: 3
            });
            if (this.workspace?.id === workspaceId) {
              this.categories = this.upsert(this.categories, category);
            }
            await this.recordEvent({
              action: 'created',
              entityType: 'category',
              entityId: category.id,
              entityName: category.name
            });
          }

          targetTopic = await createTopic(hierarchyDeps, {
            workspaceId,
            categoryId: category.id,
            name: defaultTopicName
          });
          if (this.workspace?.id === workspaceId) {
            this.topics = this.upsert(this.topics, targetTopic);
          }
          await this.recordEvent({
            action: 'created',
            entityType: 'topic',
            entityId: targetTopic.id,
            entityName: targetTopic.name,
            contextName: category.name
          });
        }
      }

      if (this.workspace?.id !== workspaceId) return;
      this.setLastTopicId(targetTopic.id);

      const weekStart = this.weekStart;
      for (const draft of drafts) {
        const task = await createTask(hierarchyDeps, {
          workspaceId,
          topicId: targetTopic.id,
          title: draft.title,
          icon: null,
          taskWeight: draft.weight ?? input.weight
        });
        createdCount += 1;
        if (this.workspace?.id === workspaceId) {
          this.tasks = this.upsert(this.tasks, task);
        }
        await this.recordTaskEvent(task, 'created');

        if (input.addToWeek) {
          const entry = await addTaskToWeek(
            {
              weeklyPool: infra.weeklyPool,
              tasks: infra.tasks,
              activityLogs: infra.activityLogs,
              clock: infra.clock,
              ids: infra.ids
            },
            { workspaceId, taskId: task.id, weekStart }
          );
          if (this.workspace?.id === workspaceId) {
            this.replaceEntry(entry);
          }
          await this.recordTaskEvent(task, 'scheduled', weekStart);
        }
      }

      if (this.workspace?.id === workspaceId) {
        this.recomputeDerived();
      }
    });

    return createdCount;
  }

  async addTask(
    topicId: Topic['id'],
    title: string,
    taskWeight: WeightGrade,
    icon: string | null = null,
    status: TaskStatus = 'todo',
    doneDate: string | null = null,
    v3?: TaskV3Options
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
        {
          workspaceId,
          topicId,
          title,
          icon,
          taskWeight,
          ...(v3?.estimatedMinutes !== undefined
            ? { estimatedMinutes: v3.estimatedMinutes }
            : {}),
          ...(v3?.recurrenceRule !== undefined ? { recurrenceRule: v3.recurrenceRule } : {}),
          ...(v3?.srEnabled !== undefined ? { srEnabled: v3.srEnabled } : {}),
          ...(v3?.subtasks !== undefined ? { subtasks: v3.subtasks } : {}),
          ...(v3?.studyLinks !== undefined ? { studyLinks: v3.studyLinks } : {}),
          ...(v3?.contextBookmark !== undefined ? { contextBookmark: v3.contextBookmark } : {})
        }
      );
      if (status !== 'todo' || doneDate !== null) {
        task = await setTaskStatusUseCase(
          { tasks: infra.tasks, clock: infra.clock },
          { workspaceId, taskId: task.id, status, doneDate }
        );
      }
      if (this.workspace?.id !== workspaceId) return;
      this.tasks = this.upsert(this.tasks, task);
      createdId = task.id;
      this.recomputeDerived();
      await this.recordTaskEvent(task, 'created');
    });
    return createdId;
  }

  async removeCategory(categoryId: string): Promise<boolean> {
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

    return this.persist(async (infra, workspaceId) => {
      await deleteCategorySubtree(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          weeklyPool: infra.weeklyPool,
          activityLogs: infra.activityLogs,
          milestones: infra.milestones
        },
        { workspaceId, categoryId: asCategoryId(categoryId) }
      );
      if (this.workspace?.id !== workspaceId) return;
      this.categories = this.categories.filter((category) => !categoryIds.has(category.id));
      this.topics = this.topics.filter((topic) => !topicIds.has(topic.id));
      this.tasks = this.tasks.filter((task) => !taskIds.has(task.id));
      this.milestones = this.milestones.filter((milestone) =>
        milestone.scope.kind === 'category'
          ? !categoryIds.has(milestone.scope.categoryId)
          : !topicIds.has(milestone.scope.topicId)
      );
      this.weekEntries = this.weekEntries.filter((entry) => !taskIds.has(entry.taskId));
      this.allEntries = this.allEntries.filter((entry) => !taskIds.has(entry.taskId));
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

  async removeTopic(topicId: string): Promise<boolean> {
    const topic = this.topics.find((item) => item.id === topicId);
    return this.persist(async (infra, workspaceId) => {
      const id = asTopicId(topicId);
      const serverTasks = await infra.tasks.listByTopic(workspaceId, id);
      if (serverTasks.length > 0 || this.tasks.some((task) => task.topicId === topicId)) {
        throw new Error(t('error.topicHasTasks'));
      }
      await infra.topics.delete(workspaceId, id);
      if (this.workspace?.id !== workspaceId) return;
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

  async removeTask(taskId: string): Promise<boolean> {
    const task = this.tasks.find((item) => item.id === taskId);
    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
      this.tasks = this.tasks.filter((item) => item.id !== taskId);
      this.weekEntries = this.weekEntries.filter((entry) => entry.taskId !== taskId);
      this.allEntries = this.allEntries.filter((entry) => entry.taskId !== taskId);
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
  ): Promise<boolean> {
    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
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

  async updateTopic(topicId: string, name: string): Promise<boolean> {
    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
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
    doneDate: string | null = null,
    v3?: TaskV3Options
  ): Promise<boolean> {
    return this.persist(async (infra, workspaceId) => {
      const id = asTaskId(taskId);
      let task = await updateTask(
        {
          categories: infra.categories,
          topics: infra.topics,
          tasks: infra.tasks,
          clock: infra.clock,
          ids: infra.ids
        },
        {
          workspaceId,
          taskId: id,
          title,
          icon,
          taskWeight,
          ...(v3?.estimatedMinutes !== undefined
            ? { estimatedMinutes: v3.estimatedMinutes }
            : {}),
          ...(v3?.recurrenceRule !== undefined ? { recurrenceRule: v3.recurrenceRule } : {}),
          ...(v3?.srEnabled !== undefined ? { srEnabled: v3.srEnabled } : {}),
          ...(v3?.subtasks !== undefined ? { subtasks: v3.subtasks } : {}),
          ...(v3?.studyLinks !== undefined ? { studyLinks: v3.studyLinks } : {}),
          ...(v3?.contextBookmark !== undefined ? { contextBookmark: v3.contextBookmark } : {})
        }
      );
      task = await setTaskStatusUseCase(
        { tasks: infra.tasks, clock: infra.clock },
        { workspaceId, taskId: id, status, doneDate }
      );
      if (this.workspace?.id !== workspaceId) return;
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
    startDate?: IsoDate | null;
    status?: MilestoneStatus;
  }): Promise<boolean> {
    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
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
    startDate?: IsoDate | null;
    status?: MilestoneStatus;
  }): Promise<boolean> {
    return this.persist(async (infra, workspaceId) => {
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
          dueDate: input.dueDate,
          ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
          ...(input.status !== undefined ? { status: input.status } : {})
        }
      );
      if (this.workspace?.id !== workspaceId) return;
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

  async removeMilestone(milestoneId: string): Promise<boolean> {
    const milestone = this.milestones.find((item) => item.id === milestoneId);
    return this.persist(async (infra, workspaceId) => {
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
      if (this.workspace?.id !== workspaceId) return;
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
      if (this.workspace?.id === workspaceId) {
        this.activityEvents = [event, ...this.activityEvents].slice(0, RECENT_EVENTS_LIMIT);
      }
    } catch (error) {
      if (isNotFoundError(error)) {
        this.eventsAvailable = false;
      } else {
        console.warn('Failed to record activity event:', error);
      }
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
      const events = await this.requireInfrastructure().activityEvents.listRecent(
        workspaceId,
        RECENT_EVENTS_LIMIT
      );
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
    this.workspaces = await infra.workspaces.listAccessible();
    if (this.workspaces.length === 0) {
      if (isAcceptInviteRoute()) return;
      await this.createWorkspace(t('shell.defaultWorkspace'));
      return;
    }
    const stored = storedWorkspaceId();
    const selected =
      this.workspaces.find((workspace) => workspace.id === stored) ?? this.workspaces[0];
    if (selected !== undefined) {
      this.members = [];
      this.clearWorkspaceData();
      this.workspace = selected;
      this.dismissedWeekCloses = readDismissedWeekCloses(this.user?.id, selected.id);
      this.lastTopicId = readLastTopicId(selected.id);
      storeWorkspaceId(selected.id);
      await this.refresh();
    }
  }

  private async reload(token: number): Promise<void> {
    const infra = this.requireInfrastructure();
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return;
    this.today = toIsoDate(infra.clock.now());
    const thisWeek = startOfWeek(this.today);
    let cutoffWeek = thisWeek;
    for (let index = 1; index < HISTORY_WEEKS; index += 1) {
      cutoffWeek = previousWeekStart(cutoffWeek);
    }
    if (this.weekStart < cutoffWeek) cutoffWeek = this.weekStart;

    const [categories, topics, tasks, milestones, activityLogs, activityEvents, members, allEntries] =
      await Promise.all([
        infra.categories.listByWorkspace(workspaceId),
        infra.topics.listByWorkspace(workspaceId),
        infra.tasks.listByWorkspace(workspaceId),
        infra.milestones.listByWorkspace(workspaceId),
        infra.activityLogs.listFromDate(workspaceId, cutoffWeek),
        this.loadActivityEvents(workspaceId),
        this.loadMembersForRole(),
        infra.weeklyPool.listFromWeek(workspaceId, cutoffWeek)
      ]);
    if (token !== this.loadToken || this.workspace?.id !== workspaceId) return;

    this.loadedFromWeek = cutoffWeek;
    this.categories = categories;
    this.topics = topics;
    this.tasks = tasks;
    this.milestones = milestones;
    this.activityLogs = activityLogs;
    this.activityEvents = activityEvents;
    this.members = members;
    this.allEntries = allEntries;
    this.applyWeekEntries(allEntries.filter((entry) => entry.weekStart === this.weekStart));
    this.startRealtime();
    void this.persistOfflineSnapshot(workspaceId);
  }

  private async persistOfflineSnapshot(workspaceId: Workspace['id']): Promise<void> {
    try {
      const store = createOfflineStore();
      await store.putSnapshot({
        workspaceId,
        savedAt: Date.now(),
        data: {
          workspace: this.workspace,
          categories: this.categories,
          topics: this.topics,
          tasks: this.tasks,
          milestones: this.milestones,
          activityLogs: this.activityLogs,
          allEntries: this.allEntries
        }
      });
    } catch {
      /* IndexedDB / private browsing may be unavailable */
    }
  }

  private async loadWeek(token: number): Promise<void> {
    const infra = this.requireInfrastructure();
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) return;

    if (this.loadedFromWeek !== null && this.weekStart >= this.loadedFromWeek) {
      this.applyWeekEntries(this.allEntries.filter((entry) => entry.weekStart === this.weekStart));
      return;
    }

    const [entries, weekLogs] = await Promise.all([
      infra.weeklyPool.listByWeek(workspaceId, this.weekStart),
      infra.activityLogs.listByDateRange(workspaceId, this.weekStart, endOfWeek(this.weekStart))
    ]);
    if (token !== this.loadToken || this.workspace?.id !== workspaceId) return;

    this.allEntries = [
      ...this.allEntries.filter((entry) => entry.weekStart !== this.weekStart),
      ...entries
    ];
    const logIds = new Set(this.activityLogs.map((log) => log.id));
    const newLogs = weekLogs.filter((log) => !logIds.has(log.id));
    if (newLogs.length > 0) {
      this.activityLogs = [...this.activityLogs, ...newLogs];
    }
    this.applyWeekEntries(entries);
  }

  private applyWeekEntries(entries: readonly WeeklyPoolEntry[]): void {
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
    const focusCategoryId =
      v3Prefs.focusCategoryId === null ? null : asCategoryId(v3Prefs.focusCategoryId);
    this.recommendation = recommendStudyTasks({
      weekStart: this.weekStart,
      today: this.today,
      poolEntries: this.weekEntries,
      tasks: this.tasks,
      topics: this.topics,
      categories: this.categories,
      activityLogs: this.activityLogs,
      milestones: this.milestones,
      options: {
        strategy: v3Prefs.recommendationStrategy,
        focusCategoryId,
        lowEnergyMode: v3Prefs.lowEnergyMode
      }
    });
    const restWeekdays = this.workspace?.restDays;
    const holidayDates = this.workspace?.holidayDates;
    this.milestoneProgress = this.milestones.map((milestone) =>
      calculateMilestoneProgress({
        milestone,
        today: this.today,
        categories: this.categories,
        topics: this.topics,
        tasks: this.tasks,
        ...(restWeekdays !== undefined ? { restWeekdays } : {}),
        ...(holidayDates !== undefined ? { holidayDates } : {})
      })
    );
  }

  private queueWrite<T>(key: string, run: () => Promise<T>): Promise<T> {
    const previous = this.writeQueue.get(key) ?? Promise.resolve();
    const next = previous.then(run, run);
    this.writeQueue.set(key, next);
    const cleanup = () => {
      if (this.writeQueue.get(key) === next) {
        this.writeQueue.delete(key);
        if (this.writeQueue.size === 0 && this.pendingRealtimeRefresh) {
          this.pendingRealtimeRefresh = false;
          this.scheduleRefresh();
        }
      }
    };
    void next.then(cleanup, cleanup);
    return next;
  }

  private async persist(
    operation: (infra: Infrastructure, workspaceId: Workspace['id']) => Promise<void>
  ): Promise<boolean> {
    const workspaceId = this.workspace?.id;
    if (workspaceId === undefined) {
      this.error = t('error.selectWorkspace');
      return false;
    }
    return this.queueWrite(`persist:${workspaceId}`, () =>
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
      (payload) => this.handleRealtime(payload)
    );
    this.realtimeWorkspaceId = workspace.id;
  }

  private handleRealtime(payload: RealtimeRowEvent): void {
    if (payload.workspaceId !== this.workspace?.id) return;
    if (this.writeQueue.size > 0) {
      this.pendingRealtimeRefresh = true;
      return;
    }
    this.scheduleRefresh();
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
      void this.reload(token).catch((error) => {
        if (isUnauthorizedError(error)) {
          this.handleUnauthorized();
          return;
        }
        console.warn('Background refresh failed:', error);
      });
    }, 600);
  }

  private replaceEntry(entry: WeeklyPoolEntry): void {
    this.weekEntries = this.upsert(this.weekEntries, entry);
    this.allEntries = this.upsert(this.allEntries, entry);
  }

  private removeEntryLocal(entryId: WeeklyPoolEntry['id']): void {
    this.weekEntries = this.weekEntries.filter((item) => item.id !== entryId);
    this.allEntries = this.allEntries.filter((item) => item.id !== entryId);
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
  ): Promise<boolean> {
    this.busyCount += 1;
    this.error = null;
    try {
      await operation();
      return true;
    } catch (error) {
      if (isUnauthorizedError(error)) {
        this.handleUnauthorized();
        this.error = messageFor(error);
        return false;
      }
      this.error = messageFor(error);
      onError?.();
      return false;
    } finally {
      this.busyCount = Math.max(0, this.busyCount - 1);
    }
  }

  private handleUnauthorized(): void {
    this.infrastructure?.auth.invalidateCache();
    this.resetSessionState(false);
  }

  private resetSessionState(clearStorage: boolean): void {
    this.user = null;
    this.plan = null;
    this.planError = null;
    this.session = 'signed-out';
    this.workspace = null;
    this.workspaces = [];
    this.members = [];
    this.dismissedWeekCloses = [];
    this.learnerSummaries = [];
    this.learnerSummariesLoading = false;
    this.clearWorkspaceData();
    if (clearStorage) {
      clearStoredWorkspaceId();
      clearAllDismissedWeekCloses();
      clearAllLastTopicIds();
    }
  }

  private requireInfrastructure(): Infrastructure {
    if (this.infrastructure === null) throw new Error(t('error.notConfigured'));
    if (this.workspaceRole === 'learner') {
      const infra = this.infrastructure;
      const base = readOnlyTasks(infra.tasks);
      return {
        ...infra,
        tasks: {
          ...base,
          async save(task: Task): Promise<Task> {
            const row = await infra.writer.recordTaskProgress({
              workspaceId: task.workspaceId,
              taskId: task.id,
              status: task.status,
              doneDate: task.doneDate,
              ...(task.srStage !== undefined ? { srStage: task.srStage } : {}),
              ...(task.srIntervalDays !== undefined
                ? { srIntervalDays: task.srIntervalDays }
                : {}),
              ...(task.srDueDate !== undefined ? { srDueDate: task.srDueDate } : {}),
              ...(task.difficulty !== undefined ? { difficulty: task.difficulty } : {}),
              ...(task.contextBookmark !== undefined
                ? { contextBookmark: task.contextBookmark }
                : {}),
              ...(task.subtasks !== undefined ? { subtasks: task.subtasks } : {})
            });
            return rowToTask(row);
          }
        }
      };
    }
    return this.infrastructure;
  }

  private requireUser(): AuthenticatedUser {
    if (this.user === null) throw new Error(t('error.authRequired'));
    return this.user;
  }

  private clearWorkspaceData(): void {
    this.stopRealtime();
    if (this.refreshTimer !== null) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    this.pendingRealtimeRefresh = false;
    this.loadToken += 1;
    this.loadedFromWeek = null;
    this.eventsAvailable = true;
    this.lastTopicId = '';
    this.categories = [];
    this.topics = [];
    this.tasks = [];
    this.milestones = [];
    this.milestoneProgress = [];
    this.activityLogs = [];
    this.activityEvents = [];
    this.weekEntries = [];
    this.allEntries = [];
    this.recommendation = EMPTY_RECOMMENDATION;
  }
}

function localizedError(trMessage: string, enMessage: string): string {
  return i18n.locale === 'tr' ? trMessage : enMessage;
}

function functionErrorMessage(
  code: string | undefined,
  params: Record<string, string | number> | undefined
): string | null {
  if (code === undefined) return null;
  const limit = params?.limit !== undefined ? String(params.limit) : '';
  switch (code) {
    case 'AUTH_REQUIRED':
      return t('error.authRequired');
    case 'OWNER_REQUIRED':
      return t('error.ownerSettings');
    case 'FORBIDDEN':
    case 'FORBIDDEN_ACTIVITY_ACTION':
    case 'WORKSPACE_SCOPE_MISMATCH':
      return localizedError(
        'Bu işlem için yetkin yok.',
        'You do not have permission to perform this action.'
      );
    case 'CANNOT_ASSIGN_OWNER':
      return localizedError(
        'Sahip rolünü atamak için sahiplik devrini kullan.',
        'Use ownership transfer to assign the owner role.'
      );
    case 'CANNOT_MODIFY_OWNER':
      return localizedError(
        'Çalışma alanı sahibinin rolü değiştirilemez.',
        'The workspace owner role cannot be modified.'
      );
    case 'CANNOT_REMOVE_OWNER':
      return localizedError(
        'Çalışma alanı sahibi çıkarılamaz.',
        'The workspace owner cannot be removed.'
      );
    case 'LAST_OWNER_CANNOT_LEAVE':
      return localizedError(
        'Çalışma alanının son sahibi ayrılamaz. Önce sahipliği devret veya çalışma alanını sil.',
        'The last workspace owner cannot leave. Transfer ownership or delete the workspace first.'
      );
    case 'PLAN_LIMIT_WORKSPACES':
      return localizedError(
        limit
          ? `Planın en fazla ${limit} çalışma alanına izin veriyor.`
          : 'Planının çalışma alanı limitine ulaştın.',
        limit
          ? `Your plan allows at most ${limit} workspaces.`
          : 'You reached your plan workspace limit.'
      );
    case 'PLAN_LIMIT_MEMBERS':
      return localizedError(
        limit
          ? `Planın çalışma alanı başına en fazla ${limit} üyeye izin veriyor.`
          : 'Planının üye limitine ulaştın.',
        limit
          ? `Your plan allows at most ${limit} members per workspace.`
          : 'You reached your plan member limit.'
      );
    case 'PLAN_LIMIT_TASKS':
      return localizedError(
        limit
          ? `Planın çalışma alanı başına en fazla ${limit} göreve izin veriyor.`
          : 'Planının görev limitine ulaştın.',
        limit
          ? `Your plan allows at most ${limit} tasks per workspace.`
          : 'You reached your plan task limit.'
      );
    case 'PLAN_LIMIT_MILESTONES':
      return localizedError(
        limit
          ? `Planın çalışma alanı başına en fazla ${limit} aktif hedefe izin veriyor.`
          : 'Planının aktif hedef limitine ulaştın.',
        limit
          ? `Your plan allows at most ${limit} active milestones per workspace.`
          : 'You reached your plan active milestone limit.'
      );
    case 'PLAN_LIMIT_IMPORTS':
      return localizedError(
        limit
          ? `Planın ${limit} ağaç içe aktarmasına izin veriyor.`
          : 'Planının ağaç içe aktarma limitine ulaştın.',
        limit
          ? `Your plan allows ${limit} tree imports.`
          : 'You reached your plan tree import limit.'
      );
    case 'PLAN_LIMIT_IMPORT_ROWS':
      return localizedError(
        limit
          ? `İçe aktarma plan limitini aşıyor (en fazla ${limit} satır).`
          : 'İçe aktarma satır limitini aşıyor.',
        limit
          ? `This import exceeds your plan limit (at most ${limit} rows).`
          : 'This import exceeds your plan row limit.'
      );
    case 'IMPORT_MAX_DEPTH':
      return localizedError(
        'Kategori ağacı çok derin. En fazla izin verilen derinliği aşmayın.',
        'The category tree is too deep.'
      );
    case 'INVALID_EMAIL':
      return t('account.invalidEmail');
    case 'INVALID_REDIRECT_URL':
      return localizedError(
        'Geçersiz yönlendirme adresi.',
        'Invalid redirect URL.'
      );
    case 'INVALID_ROLE':
      return localizedError('Geçersiz üye rolü.', 'Invalid member role.');
    case 'INVALID_TRANSFER_TARGET':
      return localizedError(
        'Yeni sahip bu çalışma alanına katılmış bir üye olmalıdır.',
        'New owner must be a confirmed member of this workspace.'
      );
    case 'INVITE_ALREADY_ACCEPTED':
      return localizedError(
        'Bu davet zaten kabul edilmiş.',
        'This invitation has already been accepted.'
      );
    case 'MEMBERSHIP_NOT_FOUND':
      return localizedError('Üyelik bulunamadı.', 'Membership not found.');
    case 'WORKSPACE_NOT_FOUND':
      return localizedError('Çalışma alanı bulunamadı.', 'Workspace not found.');
    case 'NOT_FOUND':
      return localizedError('Kayıt bulunamadı.', 'Record not found.');
    case 'INTERNAL_ERROR':
    case 'UNKNOWN_ACTION':
      return t('error.generic');
    default:
      return null;
  }
}

function messageFor(error: unknown): string {
  if (isFunctionError(error)) {
    const mapped = functionErrorMessage(error.code, error.params);
    if (mapped !== null) return mapped;
    if (error.status === 401) return t('error.authRequired');
    if (error.status === 403) {
      return localizedError(
        'Bu işlem için yetkin yok.',
        'You do not have permission to perform this action.'
      );
    }
    if (error.status === 429) {
      return localizedError(
        'Çok fazla istek gönderildi. Biraz bekleyip tekrar dene.',
        'Too many requests. Please wait a moment and try again.'
      );
    }
    return error.message || t('error.generic');
  }

  if (isAppwriteException(error)) {
    switch (error.type) {
      case 'user_invalid_credentials':
        return localizedError(
          'E-posta veya şifre hatalı.',
          'Invalid email or password.'
        );
      case 'user_already_exists':
      case 'user_email_already_exists':
        return localizedError(
          'Bu e-posta adresi zaten kullanımda.',
          'This email address is already in use.'
        );
      case 'general_rate_limit_exceeded':
        return localizedError(
          'Çok fazla istek gönderildi. Biraz bekleyip tekrar dene.',
          'Too many requests. Please wait a moment and try again.'
        );
      case 'membership_already_confirmed':
        return localizedError(
          'Bu davet zaten kabul edilmiş.',
          'This invitation has already been accepted.'
        );
      case 'team_invite_mismatch':
        return localizedError(
          'Davet bağlantısı bu hesapla eşleşmiyor.',
          'This invitation does not match this account.'
        );
      case 'user_unauthorized':
        return t('error.authRequired');
      default:
        break;
    }

    if (error.code === 401) return t('error.authRequired');
    if (error.code === 403) {
      return localizedError(
        'Bu işlem için yetkin yok.',
        'You do not have permission to perform this action.'
      );
    }
    if (error.code === 404) {
      return localizedError('Kayıt bulunamadı.', 'Record not found.');
    }
    if (error.code === 429) {
      return localizedError(
        'Çok fazla istek gönderildi. Biraz bekleyip tekrar dene.',
        'Too many requests. Please wait a moment and try again.'
      );
    }
  }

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

function weekCloseStorageKey(
  userId: string | undefined,
  workspaceId: string | undefined
): string | null {
  if (!userId || !workspaceId) return null;
  return `${WEEK_CLOSE_KEY_PREFIX}:${userId}:${workspaceId}`;
}

function readDismissedWeekCloses(
  userId: string | undefined,
  workspaceId: string | undefined
): string[] {
  const key = weekCloseStorageKey(userId, workspaceId);
  if (key === null) return [];
  try {
    const raw = globalThis.localStorage?.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((item): item is string => typeof item === 'string'))];
  } catch {
    return [];
  }
}

function writeDismissedWeekCloses(
  userId: string | undefined,
  workspaceId: string | undefined,
  weeks: readonly string[]
): void {
  const key = weekCloseStorageKey(userId, workspaceId);
  if (key === null) return;
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify([...new Set(weeks)]));
  } catch {
    // Storage can be unavailable (private mode); the card simply shows again.
  }
}

function clearAllDismissedWeekCloses(): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(WEEK_CLOSE_KEY_PREFIX)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) storage.removeItem(key);
  } catch {
    /* storage can be unavailable in private mode */
  }
}

function lastTopicStorageKey(workspaceId: string): string {
  return `${LAST_TOPIC_KEY_PREFIX}:${workspaceId}`;
}

function readLastTopicId(workspaceId: string): string {
  try {
    return globalThis.localStorage?.getItem(lastTopicStorageKey(workspaceId)) ?? '';
  } catch {
    return '';
  }
}

function writeLastTopicId(workspaceId: string, topicId: string): void {
  try {
    globalThis.localStorage?.setItem(lastTopicStorageKey(workspaceId), topicId);
  } catch {
    /* storage can be unavailable in private mode */
  }
}

function clearAllLastTopicIds(): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(LAST_TOPIC_KEY_PREFIX)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) storage.removeItem(key);
  } catch {
    /* storage can be unavailable in private mode */
  }
}

export const app = new AppStore();
