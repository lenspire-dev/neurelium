import type { WorkspaceRole } from './workspace-member';

export interface RoleCapabilities {
  /** Create, edit and delete categories, topics, tasks, milestones and pool entries. */
  readonly editPlan: boolean;
  /** Complete tasks, change weekly entry status, repeats and completion notes. */
  readonly recordProgress: boolean;
  /** Change workspace settings. */
  readonly manageWorkspace: boolean;
  /** Invite, remove and change the role of members. */
  readonly manageMembers: boolean;
}

const CAPABILITIES: Record<WorkspaceRole, RoleCapabilities> = {
  owner: { editPlan: true, recordProgress: true, manageWorkspace: true, manageMembers: true },
  admin: { editPlan: true, recordProgress: true, manageWorkspace: false, manageMembers: true },
  member: { editPlan: true, recordProgress: true, manageWorkspace: false, manageMembers: false },
  learner: { editPlan: false, recordProgress: true, manageWorkspace: false, manageMembers: false },
  viewer: { editPlan: false, recordProgress: false, manageWorkspace: false, manageMembers: false }
};

export function roleCapabilities(role: WorkspaceRole): RoleCapabilities {
  return CAPABILITIES[role];
}
