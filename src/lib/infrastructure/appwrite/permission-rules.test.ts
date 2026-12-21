import { describe, expect, test } from 'bun:test';
import {
  canCreateRow as serverCanCreateRow,
  deleteRolesFor as serverDeleteRolesFor,
  LEARNER_ACTIVITY_ACTIONS as SERVER_LEARNER_ACTIVITY_ACTIONS,
  updateRolesFor as serverUpdateRolesFor,
  WRITER_ROLES as SERVER_WRITER_ROLES
} from '../../../../functions/import-tree/src/permissions.js';
import {
  canCreateRow,
  deleteRolesFor,
  LEARNER_ACTIVITY_ACTIONS,
  updateRolesFor,
  WRITER_ROLES
} from './permission-rules';
import { APPWRITE_TABLES } from './schema';

const ALL_ROLES = ['owner', 'admin', 'member', 'learner', 'viewer'] as const;
const ALL_TABLES = Object.values(APPWRITE_TABLES);

describe('content permission rules', () => {
  test('learner cannot update or delete plan tables', () => {
    for (const table of ['categories', 'topics', 'tasks', 'milestones', 'activity_events']) {
      expect(updateRolesFor(table)).not.toContain('learner');
      expect(deleteRolesFor(table)).not.toContain('learner');
    }
  });

  test('activity_events is append-only', () => {
    expect(updateRolesFor(APPWRITE_TABLES.activityEvents)).toEqual([]);
    expect(deleteRolesFor(APPWRITE_TABLES.activityEvents)).toEqual([]);
  });

  test('learner can update pool entries and logs, and delete logs', () => {
    expect(updateRolesFor('weekly_pool_entries')).toContain('learner');
    expect(updateRolesFor('activity_logs')).toContain('learner');
    expect(deleteRolesFor('activity_logs')).toContain('learner');
    expect(deleteRolesFor('weekly_pool_entries')).not.toContain('learner');
  });

  test('viewer never appears', () => {
    for (const table of ALL_TABLES) {
      expect(updateRolesFor(table)).not.toContain('viewer');
      expect(deleteRolesFor(table)).not.toContain('viewer');
      expect(canCreateRow('viewer', table)).toBe(false);
    }
  });

  test('matches server permissions.js across all roles and tables', () => {
    expect([...WRITER_ROLES].sort()).toEqual([...SERVER_WRITER_ROLES].sort());
    expect([...LEARNER_ACTIVITY_ACTIONS].sort()).toEqual(
      [...SERVER_LEARNER_ACTIVITY_ACTIONS].sort()
    );

    for (const table of ALL_TABLES) {
      expect(updateRolesFor(table)).toEqual(serverUpdateRolesFor(table));
      expect(deleteRolesFor(table)).toEqual(serverDeleteRolesFor(table));

      for (const role of ALL_ROLES) {
        expect(canCreateRow(role, table)).toBe(serverCanCreateRow(role, table));
      }
    }
  });
});
