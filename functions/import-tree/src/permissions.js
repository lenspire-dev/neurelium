// Role rules for content rows. Must stay in sync with
// src/lib/infrastructure/appwrite/permission-rules.ts.

export const WRITER_ROLES = new Set(['owner', 'admin', 'member']);
export const LEARNER_ACTIVITY_ACTIONS = new Set([
  'completed',
  'uncompleted',
  'status_changed'
]);

const APPEND_ONLY_TABLES = new Set(['activity_events']);
const LEARNER_UPDATE_TABLES = new Set(['weekly_pool_entries', 'activity_logs']);
const LEARNER_DELETE_TABLES = new Set(['activity_logs']);
const LEARNER_CREATE_TABLES = new Set(['activity_logs', 'activity_events']);

export function updateRolesFor(tableId) {
  if (APPEND_ONLY_TABLES.has(tableId)) return [];
  const roles = ['owner', 'admin', 'member'];
  if (LEARNER_UPDATE_TABLES.has(tableId)) roles.push('learner');
  return roles;
}

export function deleteRolesFor(tableId) {
  if (APPEND_ONLY_TABLES.has(tableId)) return [];
  const roles = ['owner', 'admin'];
  if (LEARNER_DELETE_TABLES.has(tableId)) roles.push('learner');
  return roles;
}

/** Whether a workspace role may create a row in a content table. */
export function canCreateRow(role, tableId) {
  if (WRITER_ROLES.has(role)) return true;
  return role === 'learner' && LEARNER_CREATE_TABLES.has(tableId);
}
