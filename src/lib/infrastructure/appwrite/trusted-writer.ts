import type { Functions } from 'appwrite';
import type { PlanInfo } from '../../domain/models/plan';
import type { TaskStatus } from '../../domain/models/task-status';
import type { Workspace } from '../../domain/models/workspace';
import type { WorkspaceRole } from '../../domain/models/workspace-member';
import { FunctionError } from './errors';
import {
  workspaceToData,
  type DifficultyRating,
  type RowData,
  type StoredRow,
  type StoredSubtask
} from './mappers';

interface FunctionResult extends Partial<PlanInfo> {
  readonly ok?: boolean;
  readonly error?: string;
  readonly code?: string;
  readonly params?: Record<string, string | number>;
  readonly row?: StoredRow;
  readonly categories?: number;
  readonly topics?: number;
  readonly tasks?: number;
}

export interface ImportResult {
  readonly categories: number;
  readonly topics: number;
  readonly tasks: number;
}

export interface RowWriter {
  createRow(tableId: string, rowId: string, data: RowData): Promise<StoredRow>;
}

export interface WorkspaceWriter extends RowWriter {
  createWorkspace(workspace: Workspace): Promise<StoredRow>;
  updateWorkspace(workspace: Workspace): Promise<StoredRow>;
  transferOwnership(
    workspaceId: string,
    newOwnerId: string,
    confirm?: boolean
  ): Promise<StoredRow>;
  deleteWorkspace(workspaceId: string): Promise<void>;
}

export interface InviteMemberInput {
  readonly workspaceId: string;
  readonly email: string;
  readonly role: Exclude<WorkspaceRole, 'owner'>;
  readonly redirectUrl: string;
}

export interface UpdateMemberRoleInput {
  readonly workspaceId: string;
  readonly membershipId: string;
  readonly role: Exclude<WorkspaceRole, 'owner'>;
}

export interface RemoveMemberInput {
  readonly workspaceId: string;
  readonly membershipId: string;
}

export interface ResendInviteInput {
  readonly workspaceId: string;
  readonly membershipId: string;
  readonly email: string;
  readonly role: Exclude<WorkspaceRole, 'owner'>;
  readonly redirectUrl: string;
}

export interface RecordTaskProgressInput {
  readonly workspaceId: string;
  readonly taskId: string;
  readonly status: TaskStatus;
  readonly doneDate: string | null;
  readonly srStage?: number | null;
  readonly srIntervalDays?: number | null;
  readonly srDueDate?: string | null;
  readonly difficulty?: DifficultyRating | null;
  readonly contextBookmark?: string | null;
  readonly subtasks?: readonly StoredSubtask[] | string | null;
}

export interface WorkspaceUpdatePayload {
  readonly name?: string;
  readonly weekStartsOn?: Workspace['weekStartsOn'];
  readonly categoryOverrideMode?: Workspace['categoryOverrideMode'];
  readonly dailyTargetPercent?: number;
  readonly dailyCapacityWeekday?: number | null;
  readonly dailyCapacityWeekend?: number | null;
  readonly restDays?: readonly number[] | string | null;
  readonly holidayDates?: readonly string[] | string | null;
  readonly frozenDates?: readonly string[] | string | null;
  readonly streakFreezesRemaining?: number | null;
  readonly inboxTopicId?: string | null;
  readonly simpleMode?: boolean | null;
}

export interface MemberInviter {
  inviteMember(input: InviteMemberInput): Promise<void>;
}

export interface MemberManager extends MemberInviter {
  updateMemberRole(input: UpdateMemberRoleInput): Promise<void>;
  removeMember(input: RemoveMemberInput): Promise<void>;
  resendInvite(input: ResendInviteInput): Promise<void>;
}

export class AppwriteTrustedWriter implements WorkspaceWriter, MemberManager {
  constructor(
    private readonly functions: Functions,
    private readonly functionId: string
  ) {}

  async createRow(tableId: string, rowId: string, data: RowData): Promise<StoredRow> {
    const result = await this.execute({ action: 'createRow', tableId, rowId, data });
    if (result.row === undefined) {
      throw new Error('Server function did not return the created row.');
    }
    return result.row;
  }

  async createWorkspace(workspace: Workspace): Promise<StoredRow> {
    const full = workspaceToData(workspace);
    const ws = workspace as Workspace & WorkspaceUpdatePayload;
    const data: Record<string, unknown> = {
      name: full.name,
      weekStartsOn: full.weekStartsOn,
      categoryOverrideMode: full.categoryOverrideMode,
      dailyTargetPercent: full.dailyTargetPercent,
      createdAt: full.createdAt,
      updatedAt: full.updatedAt
    };
    if (ws.dailyCapacityWeekday !== undefined) data.dailyCapacityWeekday = full.dailyCapacityWeekday;
    if (ws.dailyCapacityWeekend !== undefined) data.dailyCapacityWeekend = full.dailyCapacityWeekend;
    if (ws.restDays !== undefined) data.restDays = full.restDays;
    if (ws.holidayDates !== undefined) data.holidayDates = full.holidayDates;
    if (ws.frozenDates !== undefined) data.frozenDates = full.frozenDates;
    if (ws.streakFreezesRemaining !== undefined) {
      data.streakFreezesRemaining = full.streakFreezesRemaining;
    }
    if (ws.inboxTopicId !== undefined) data.inboxTopicId = full.inboxTopicId;
    if (ws.simpleMode !== undefined) data.simpleMode = full.simpleMode;

    const result = await this.execute({
      action: 'createWorkspace',
      workspaceId: workspace.id,
      data
    });
    if (result.row === undefined) {
      throw new Error('Server function did not return the created workspace.');
    }
    return result.row;
  }

  async updateWorkspace(workspace: Workspace): Promise<StoredRow> {
    const full = workspaceToData(workspace);
    const ws = workspace as Workspace & WorkspaceUpdatePayload;
    const data: Record<string, unknown> = {
      name: full.name,
      weekStartsOn: full.weekStartsOn,
      categoryOverrideMode: full.categoryOverrideMode,
      dailyTargetPercent: full.dailyTargetPercent
    };
    if (ws.dailyCapacityWeekday !== undefined) data.dailyCapacityWeekday = full.dailyCapacityWeekday;
    if (ws.dailyCapacityWeekend !== undefined) data.dailyCapacityWeekend = full.dailyCapacityWeekend;
    if (ws.restDays !== undefined) data.restDays = full.restDays;
    if (ws.holidayDates !== undefined) data.holidayDates = full.holidayDates;
    if (ws.frozenDates !== undefined) data.frozenDates = full.frozenDates;
    if (ws.streakFreezesRemaining !== undefined) {
      data.streakFreezesRemaining = full.streakFreezesRemaining;
    }
    if (ws.inboxTopicId !== undefined) data.inboxTopicId = full.inboxTopicId;
    if (ws.simpleMode !== undefined) data.simpleMode = full.simpleMode;

    const result = await this.execute({
      action: 'updateWorkspace',
      workspaceId: workspace.id,
      data
    });
    if (result.row === undefined) {
      throw new Error('Server function did not return the updated workspace.');
    }
    return result.row;
  }

  async transferOwnership(
    workspaceId: string,
    newOwnerId: string,
    confirm = true
  ): Promise<StoredRow> {
    const result = await this.execute({
      action: 'transferOwnership',
      workspaceId,
      newOwnerId,
      confirm
    });
    if (result.row === undefined) {
      throw new Error('Server function did not return the updated workspace.');
    }
    return result.row;
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    await this.execute({
      action: 'deleteWorkspace',
      workspaceId
    });
  }

  async leaveWorkspace(workspaceId: string): Promise<void> {
    await this.execute({
      action: 'leaveWorkspace',
      workspaceId
    });
  }

  async deleteAccount(): Promise<void> {
    await this.execute({
      action: 'deleteAccount'
    });
  }

  async inviteMember(input: InviteMemberInput): Promise<void> {
    await this.execute({
      action: 'inviteMember',
      workspaceId: input.workspaceId,
      email: input.email,
      role: input.role,
      redirectUrl: input.redirectUrl
    });
  }

  async updateMemberRole(input: UpdateMemberRoleInput): Promise<void> {
    await this.execute({
      action: 'updateMemberRole',
      workspaceId: input.workspaceId,
      membershipId: input.membershipId,
      role: input.role
    });
  }

  async removeMember(input: RemoveMemberInput): Promise<void> {
    await this.execute({
      action: 'removeMember',
      workspaceId: input.workspaceId,
      membershipId: input.membershipId
    });
  }

  async resendInvite(input: ResendInviteInput): Promise<void> {
    await this.execute({
      action: 'resendInvite',
      workspaceId: input.workspaceId,
      membershipId: input.membershipId,
      email: input.email,
      role: input.role,
      redirectUrl: input.redirectUrl
    });
  }

  async recordTaskProgress(input: RecordTaskProgressInput): Promise<StoredRow> {
    const payload: Record<string, unknown> = {
      action: 'recordTaskProgress',
      workspaceId: input.workspaceId,
      taskId: input.taskId,
      status: input.status,
      doneDate: input.doneDate
    };
    if (input.srStage !== undefined) payload.srStage = input.srStage;
    if (input.srIntervalDays !== undefined) payload.srIntervalDays = input.srIntervalDays;
    if (input.srDueDate !== undefined) payload.srDueDate = input.srDueDate;
    if (input.difficulty !== undefined) payload.difficulty = input.difficulty;
    if (input.contextBookmark !== undefined) payload.contextBookmark = input.contextBookmark;
    if (input.subtasks !== undefined) {
      payload.subtasks =
        input.subtasks === null || typeof input.subtasks === 'string'
          ? input.subtasks
          : JSON.stringify(input.subtasks);
    }

    const result = await this.execute(payload);
    if (result.row === undefined) {
      throw new Error('Server function did not return the updated task.');
    }
    return result.row;
  }

  async importTree(workspaceId: string, tree: unknown): Promise<ImportResult> {
    const result = await this.execute({ action: 'import', workspaceId, tree });
    return {
      categories: result.categories ?? 0,
      topics: result.topics ?? 0,
      tasks: result.tasks ?? 0
    };
  }

  async getPlan(): Promise<PlanInfo> {
    const result = await this.execute({ action: 'getPlan' });
    if (
      result.plan === undefined ||
      result.name === undefined ||
      result.limits === undefined ||
      result.source === undefined
    ) {
      throw new Error('Server function did not return plan details.');
    }
    return {
      plan: result.plan,
      name: result.name,
      limits: result.limits,
      source: result.source,
      expiresAt: result.expiresAt ?? null
    };
  }

  private async execute(body: Record<string, unknown>): Promise<FunctionResult> {
    const execution = await this.functions.createExecution({
      functionId: this.functionId,
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' }
    });

    let result: FunctionResult;
    try {
      result = JSON.parse(execution.responseBody) as FunctionResult;
    } catch {
      throw new FunctionError(
        'Server function returned an invalid response.',
        execution.responseStatusCode >= 400 ? execution.responseStatusCode : 500
      );
    }

    if (execution.responseStatusCode >= 400 || result.ok !== true) {
      throw new FunctionError(
        result.error ?? 'Request failed.',
        execution.responseStatusCode >= 400 ? execution.responseStatusCode : 400,
        result.code,
        result.params
      );
    }
    return result;
  }
}
