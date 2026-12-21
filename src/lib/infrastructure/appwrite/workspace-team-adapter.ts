import { Query, Teams, type Models } from 'appwrite';
import type { WorkspaceTeamPort } from '../../domain/ports/workspace-team-port';
import {
  workspaceRoleFromRoles,
  type WorkspaceMember,
  type WorkspaceRole
} from '../../domain/models/workspace-member';
import type { Workspace } from '../../domain/models/workspace';
import { isNotFoundError } from './errors';
import type { MemberManager } from './trusted-writer';

const PAGE_SIZE = 100;

export class AppwriteWorkspaceTeamAdapter implements WorkspaceTeamPort {
  constructor(
    private readonly teams: Teams,
    private readonly writer: MemberManager
  ) {}

  async ensureTeam(workspace: Workspace): Promise<boolean> {
    try {
      await this.teams.get({ teamId: workspace.id });
      return false;
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
      await this.teams.create({
        teamId: workspace.id,
        name: workspace.name
      });
      return true;
    }
  }

  async renameTeam(workspace: Workspace): Promise<void> {
    await this.teams.updateName({ teamId: workspace.id, name: workspace.name });
  }

  async deleteTeam(workspace: Workspace): Promise<void> {
    await this.teams.delete({ teamId: workspace.id });
  }

  async listMembers(workspace: Workspace): Promise<readonly WorkspaceMember[]> {
    const members: WorkspaceMember[] = [];
    let cursor: string | null = null;

    while (true) {
      const queries = [Query.orderAsc('$id'), Query.limit(PAGE_SIZE)];
      if (cursor !== null) queries.push(Query.cursorAfter(cursor));

      const page = await this.teams.listMemberships({
        teamId: workspace.id,
        queries
      });
      members.push(...page.memberships.map(toMember));
      if (page.memberships.length < PAGE_SIZE) return members;
      const last = page.memberships[page.memberships.length - 1];
      if (last === undefined) return members;
      cursor = last.$id;
    }
  }

  async invite(
    workspace: Workspace,
    email: string,
    role: Exclude<WorkspaceRole, 'owner'>,
    redirectUrl: string
  ): Promise<void> {
    await this.writer.inviteMember({
      workspaceId: workspace.id,
      email,
      role,
      redirectUrl
    });
  }

  async resendInvite(
    workspace: Workspace,
    membershipId: string,
    email: string,
    role: Exclude<WorkspaceRole, 'owner'>,
    redirectUrl: string
  ): Promise<void> {
    await this.writer.resendInvite({
      workspaceId: workspace.id,
      membershipId,
      email,
      role,
      redirectUrl
    });
  }

  async updateRole(
    workspace: Workspace,
    membershipId: string,
    role: Exclude<WorkspaceRole, 'owner'>
  ): Promise<void> {
    await this.writer.updateMemberRole({
      workspaceId: workspace.id,
      membershipId,
      role
    });
  }

  async removeMember(workspace: Workspace, membershipId: string): Promise<void> {
    await this.writer.removeMember({
      workspaceId: workspace.id,
      membershipId
    });
  }

  async transferOwnership(
    workspace: Workspace,
    fromMembershipId: string,
    toMembershipId: string
  ): Promise<void> {
    await this.teams.updateMembership({
      teamId: workspace.id,
      membershipId: toMembershipId,
      roles: ['owner']
    });
    await this.teams.updateMembership({
      teamId: workspace.id,
      membershipId: fromMembershipId,
      roles: ['admin']
    });
  }

  async acceptInvitation(input: {
    workspaceId: string;
    membershipId: string;
    userId: string;
    secret: string;
  }): Promise<void> {
    await this.teams.updateMembershipStatus({
      teamId: input.workspaceId,
      membershipId: input.membershipId,
      userId: input.userId,
      secret: input.secret
    });
  }
}

function toMember(membership: Models.Membership): WorkspaceMember {
  return {
    membershipId: membership.$id,
    userId: membership.userId,
    name: membership.userName || 'Pending invite',
    email: membership.userEmail,
    role: workspaceRoleFromRoles(membership.roles),
    joinedAt: membership.joined ?? null,
    invited: !membership.confirm
  };
}
