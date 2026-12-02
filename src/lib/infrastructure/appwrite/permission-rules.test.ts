import { describe, expect, test } from 'bun:test';
import { deleteRolesFor, updateRolesFor } from './permission-rules';

describe('content permission rules', () => {
  test('learner cannot update plan tables', () => {
    for (const table of ['categories', 'topics', 'tasks', 'milestones', 'activity_events']) {
      expect(updateRolesFor(table)).not.toContain('learner');
      expect(deleteRolesFor(table)).not.toContain('learner');
    }
  });

  test('learner can update pool entries and logs, and delete logs', () => {
    expect(updateRolesFor('weekly_pool_entries')).toContain('learner');
    expect(updateRolesFor('activity_logs')).toContain('learner');
    expect(deleteRolesFor('activity_logs')).toContain('learner');
    expect(deleteRolesFor('weekly_pool_entries')).not.toContain('learner');
  });

  test('viewer never appears', () => {
    expect(updateRolesFor('activity_logs')).not.toContain('viewer');
  });
});
