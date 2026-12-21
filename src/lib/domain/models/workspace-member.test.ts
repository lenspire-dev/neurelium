import { describe, expect, test } from 'bun:test';
import { isWorkspaceRole, workspaceRoleFromRoles } from './workspace-member';

describe('workspace roles', () => {
  test('prefers the most privileged role in a membership and fails closed to viewer', () => {
    expect(workspaceRoleFromRoles(['member', 'owner'])).toBe('owner');
    expect(workspaceRoleFromRoles(['viewer', 'admin'])).toBe('admin');
    expect(workspaceRoleFromRoles(['learner', 'member'])).toBe('member');
    expect(workspaceRoleFromRoles(['viewer', 'member'])).toBe('member');
    expect(workspaceRoleFromRoles(['viewer', 'learner'])).toBe('learner');
    expect(workspaceRoleFromRoles(['viewer'])).toBe('viewer');
    expect(workspaceRoleFromRoles(['unknown'])).toBe('viewer');
    expect(workspaceRoleFromRoles([])).toBe('viewer');
  });

  test('rejects unknown role strings', () => {
    expect(isWorkspaceRole('admin')).toBe(true);
    expect(isWorkspaceRole('guest')).toBe(false);
  });
});
