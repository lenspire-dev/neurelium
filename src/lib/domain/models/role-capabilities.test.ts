import { describe, expect, test } from 'bun:test';
import { roleCapabilities } from './role-capabilities';
import { workspaceRoleFromRoles } from './workspace-member';

describe('roleCapabilities', () => {
  test('learner can only record progress', () => {
    expect(roleCapabilities('learner')).toEqual({
      editPlan: false,
      recordProgress: true,
      manageWorkspace: false,
      manageMembers: false
    });
  });

  test('viewer can do nothing', () => {
    expect(roleCapabilities('viewer').recordProgress).toBe(false);
    expect(roleCapabilities('viewer').editPlan).toBe(false);
  });

  test('member edits the plan but does not manage', () => {
    expect(roleCapabilities('member').editPlan).toBe(true);
    expect(roleCapabilities('member').manageMembers).toBe(false);
  });
});

describe('workspaceRoleFromRoles', () => {
  test('recognises learner', () => {
    expect(workspaceRoleFromRoles(['learner'])).toBe('learner');
  });
});
