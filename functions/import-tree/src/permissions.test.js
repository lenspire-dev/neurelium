import { describe, expect, test } from 'bun:test';
import {
  canCreateRow,
  deleteRolesFor,
  LEARNER_ACTIVITY_ACTIONS,
  updateRolesFor
} from './permissions.js';

describe('content permissions', () => {
  test('learner cannot update or delete plan rows', () => {
    for (const table of ['categories', 'topics', 'tasks', 'milestones']) {
      expect(updateRolesFor(table)).not.toContain('learner');
      expect(deleteRolesFor(table)).not.toContain('learner');
    }
  });

  test('learner updates pool entries and logs, deletes logs', () => {
    expect(updateRolesFor('weekly_pool_entries')).toContain('learner');
    expect(updateRolesFor('activity_logs')).toContain('learner');
    expect(deleteRolesFor('activity_logs')).toContain('learner');
  });

  test('activity_events is append-only', () => {
    expect(updateRolesFor('activity_events')).toEqual([]);
    expect(deleteRolesFor('activity_events')).toEqual([]);
  });

  test('learner activity actions are restricted', () => {
    expect([...LEARNER_ACTIVITY_ACTIONS].sort()).toEqual([
      'completed',
      'status_changed',
      'uncompleted'
    ]);
  });

  test('row creation by role', () => {
    expect(canCreateRow('learner', 'tasks')).toBe(false);
    expect(canCreateRow('learner', 'weekly_pool_entries')).toBe(false);
    expect(canCreateRow('learner', 'activity_logs')).toBe(true);
    expect(canCreateRow('learner', 'activity_events')).toBe(true);
    expect(canCreateRow('viewer', 'activity_logs')).toBe(false);
    expect(canCreateRow('member', 'tasks')).toBe(true);
  });
});
