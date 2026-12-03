import type { Plan, PlanLimits } from '../domain/models/plan';
import type { MessageKey } from '../i18n/en';

export type { Plan, PlanInfo, PlanLimits } from '../domain/models/plan';

export interface PlanDetail {
  readonly labelKey: MessageKey;
  readonly value: string;
  /** Set when the value needs a translated sentence around the number. */
  readonly valueKey?: MessageKey;
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: {
    ownedWorkspaces: 1,
    membersPerWorkspace: 1,
    tasksPerWorkspace: 500,
    activeMilestonesPerWorkspace: 3,
    treeImports: 1,
    treeImportWindow: 'total',
    maxRowsPerImport: 600
  },
  pro: {
    ownedWorkspaces: 5,
    membersPerWorkspace: 3,
    tasksPerWorkspace: 5000,
    activeMilestonesPerWorkspace: 25,
    treeImports: 10,
    treeImportWindow: 'month',
    maxRowsPerImport: 3000
  },
  team: {
    ownedWorkspaces: 20,
    membersPerWorkspace: 30,
    tasksPerWorkspace: 20000,
    activeMilestonesPerWorkspace: 100,
    treeImports: 50,
    treeImportWindow: 'month',
    maxRowsPerImport: 10000
  }
};

const PLAN_NAMES: Record<Plan, string> = {
  free: 'Free',
  pro: 'Pro',
  team: 'Team'
};

export function resolvePlan(labels: readonly string[]): Plan {
  if (labels.includes('planteam')) return 'team';
  if (labels.includes('planpro')) return 'pro';
  return 'free';
}

export function planName(labels: readonly string[]): string {
  return PLAN_NAMES[resolvePlan(labels)];
}

export function planDetails(limits: PlanLimits): PlanDetail[] {
  return [
    { labelKey: 'planLimit.ownedWorkspaces', value: String(limits.ownedWorkspaces) },
    { labelKey: 'planLimit.members', value: String(limits.membersPerWorkspace) },
    { labelKey: 'planLimit.tasks', value: String(limits.tasksPerWorkspace) },
    {
      labelKey: 'planLimit.milestones',
      value: String(limits.activeMilestonesPerWorkspace)
    },
    {
      labelKey: 'planLimit.imports',
      value: String(limits.treeImports),
      valueKey: limits.treeImportWindow === 'month' ? 'planLimit.perMonth' : 'planLimit.total'
    },
    { labelKey: 'planLimit.rows', value: String(limits.maxRowsPerImport) }
  ];
}
