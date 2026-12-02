import { APPWRITE_TABLES } from './schema';

/**
 * Team roles that may update or delete rows of a content table.
 * Must stay in sync with functions/import-tree/src/permissions.js.
 */
const LEARNER_UPDATE_TABLES = new Set<string>([
  APPWRITE_TABLES.weeklyPoolEntries,
  APPWRITE_TABLES.activityLogs
]);
const LEARNER_DELETE_TABLES = new Set<string>([APPWRITE_TABLES.activityLogs]);

export function updateRolesFor(tableId: string): readonly string[] {
  const roles = ['owner', 'admin', 'member'];
  if (LEARNER_UPDATE_TABLES.has(tableId)) roles.push('learner');
  return roles;
}

export function deleteRolesFor(tableId: string): readonly string[] {
  const roles = ['owner', 'admin'];
  if (LEARNER_DELETE_TABLES.has(tableId)) roles.push('learner');
  return roles;
}
