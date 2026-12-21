import { APPWRITE_TABLES } from './schema';

/**
 * Team roles that may create, update, or delete rows of a content table.
 * Must stay in sync with functions/import-tree/src/permissions.js.
 */
export const WRITER_ROLES: ReadonlySet<string> = new Set(['owner', 'admin', 'member']);
export const LEARNER_ACTIVITY_ACTIONS: ReadonlySet<string> = new Set([
  'completed',
  'uncompleted',
  'status_changed'
]);

const APPEND_ONLY_TABLES = new Set<string>([APPWRITE_TABLES.activityEvents]);
const LEARNER_UPDATE_TABLES = new Set<string>([
  APPWRITE_TABLES.weeklyPoolEntries,
  APPWRITE_TABLES.activityLogs
]);
const LEARNER_DELETE_TABLES = new Set<string>([APPWRITE_TABLES.activityLogs]);
const LEARNER_CREATE_TABLES = new Set<string>([
  APPWRITE_TABLES.activityLogs,
  APPWRITE_TABLES.activityEvents
]);

export function updateRolesFor(tableId: string): readonly string[] {
  if (APPEND_ONLY_TABLES.has(tableId)) return [];
  const roles = ['owner', 'admin', 'member'];
  if (LEARNER_UPDATE_TABLES.has(tableId)) roles.push('learner');
  return roles;
}

export function deleteRolesFor(tableId: string): readonly string[] {
  if (APPEND_ONLY_TABLES.has(tableId)) return [];
  const roles = ['owner', 'admin'];
  if (LEARNER_DELETE_TABLES.has(tableId)) roles.push('learner');
  return roles;
}

/** Whether a workspace role may create a row in a content table. */
export function canCreateRow(role: string, tableId: string): boolean {
  if (WRITER_ROLES.has(role)) return true;
  return role === 'learner' && LEARNER_CREATE_TABLES.has(tableId);
}
