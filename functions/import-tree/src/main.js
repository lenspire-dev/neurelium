import {
  Account,
  Client,
  ID,
  Permission,
  Query,
  Role,
  TablesDB,
  Teams,
  Users
} from 'node-appwrite';
import {
  monthStartIso,
  planName,
  PLAN_LIMITS,
  resolvePlan,
  resolveSubscriptionPlan
} from './plans.js';
import {
  canCreateRow,
  deleteRolesFor,
  LEARNER_ACTIVITY_ACTIONS,
  updateRolesFor,
  WRITER_ROLES
} from './permissions.js';

const DATABASE_ID = process.env.APPWRITE_DATABASE_ID || 'neurelium';
const TABLES = {
  workspaces: 'workspaces',
  categories: 'categories',
  topics: 'topics',
  tasks: 'tasks',
  weeklyPoolEntries: 'weekly_pool_entries',
  activityLogs: 'activity_logs',
  activityEvents: 'activity_events',
  milestones: 'milestones',
  subscriptions: 'subscriptions'
};
const CONTENT_TABLES = new Set([
  TABLES.categories,
  TABLES.topics,
  TABLES.tasks,
  TABLES.weeklyPoolEntries,
  TABLES.activityLogs,
  TABLES.activityEvents,
  TABLES.milestones
]);
const INVITE_ROLES = new Set(['admin', 'member', 'learner', 'viewer']);
const TASK_STATUSES = new Set(['todo', 'in_progress', 'done', 'skipped']);
const CATEGORY_STATUSES = new Set(['todo', 'in_progress', 'done']);
const WEEK_STARTS = new Set(['monday', 'sunday']);
const OVERRIDE_MODES = new Set(['any', 'done_only']);
const ACTIVITY_ACTIONS = new Set([
  'created',
  'updated',
  'deleted',
  'scheduled',
  'unscheduled',
  'moved',
  'completed',
  'uncompleted',
  'status_changed',
  'imported',
  'member_invited',
  'member_joined',
  'member_removed',
  'role_changed'
]);
const ACTIVITY_ENTITY_TYPES = new Set([
  'workspace',
  'category',
  'topic',
  'task',
  'weekly_entry',
  'completion',
  'milestone',
  'import',
  'member',
  'invitation'
]);
const MILESTONE_SCOPE_KINDS = new Set(['category', 'topic']);
const DIFFICULTY_RATINGS = new Set(['easy', 'medium', 'hard']);
const SESSION_KINDS = new Set(['one_off', 'habit', 'review']);
const MILESTONE_STATUSES = new Set(['active', 'achieved', 'missed', 'paused', 'archived']);
const RECURRENCE_RULE_PATTERN = /^(daily|weekdays:[0-6](,[0-6]){0,6}|times_per_week:[1-7])$/;
const MAX_SUBTASKS = 30;
const MAX_SUBTASKS_BYTES = 8192;
const MAX_STUDY_LINKS = 10;
const MAX_BOOKMARK_LENGTH = 512;
const MAX_DATE_LIST_ITEMS = 366;
const COLORS = new Set([
  'amber',
  'lime',
  'emerald',
  'teal',
  'sky',
  'indigo',
  'violet',
  'pink'
]);
const DEFAULT_WEIGHT = 2;
const BATCH_SIZE = 100;
const MAX_DEPTH = 15;
const MAX_ID_LENGTH = 64;
const MAX_ENTITY_ID_LENGTH = 256;
const MAX_NAME_LENGTH = 256;
const MAX_CONTEXT_NAME_LENGTH = 512;
const MAX_NOTE_LENGTH = 4000;
const MAX_EMAIL_LENGTH = 254;
const MAX_URL_LENGTH = 2048;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class AppError extends Error {
  constructor(message, status = 400, code = undefined, params = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.params = params;
  }
}

function text(value, path, maxLength = MAX_NAME_LENGTH) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new AppError(`${path} must be a non-empty string.`, 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new AppError(
      `${path} must be at most ${maxLength} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
}

function optionalText(value, path) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new AppError(`${path} must be a string.`, 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if ([...trimmed].length > 16) {
    throw new AppError(`${path} must be a short emoji.`, 400, 'VALIDATION_ERROR');
  }
  return trimmed;
}

function nullableText(value, path, maxLength = MAX_NOTE_LENGTH) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new AppError(`${path} must be a string.`, 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (trimmed.length > maxLength) {
    throw new AppError(
      `${path} must be at most ${maxLength} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
}

function optionalId(value, path) {
  if (value === undefined || value === null || value === '') return null;
  return text(value, path, MAX_ID_LENGTH);
}

export function validateEmail(value, path = 'email') {
  const result = text(value, path, MAX_EMAIL_LENGTH);
  if (!EMAIL_PATTERN.test(result)) {
    throw new AppError(`${path} must be a valid email address.`, 400, 'INVALID_EMAIL');
  }
  return result;
}

function normalizedOrigin(url) {
  if (url.origin && url.origin !== 'null') return url.origin;
  return `${url.protocol}//${url.host}`;
}

export function validateRedirectUrl(value, path = 'redirectUrl') {
  const raw = text(value, path, MAX_URL_LENGTH);
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new AppError('Invalid redirectUrl.', 400, 'INVALID_REDIRECT_URL');
  }

  if (parsed.username !== '' || parsed.password !== '') {
    throw new AppError('Invalid redirectUrl.', 400, 'INVALID_REDIRECT_URL');
  }

  if (parsed.pathname !== '/accept-invite') {
    throw new AppError('Invalid redirectUrl.', 400, 'INVALID_REDIRECT_URL');
  }

  const origin = normalizedOrigin(parsed);
  const envOrigins = (process.env.APP_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  if (envOrigins.length > 0) {
    const allowed = new Set(envOrigins.map((item) => item.replace(/\/+$/, '')));
    if (!allowed.has(origin)) {
      throw new AppError('Invalid redirectUrl.', 400, 'INVALID_REDIRECT_URL');
    }
    return parsed.toString();
  }

  const isHttps = parsed.protocol === 'https:';
  const isTauri = parsed.protocol === 'tauri:';
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'tauri.localhost');

  if (!isHttps && !isTauri && !isLocalHttp) {
    throw new AppError('Invalid redirectUrl.', 400, 'INVALID_REDIRECT_URL');
  }

  return parsed.toString();
}

export function isoDate(value, path, optional = false) {
  if (optional && (value === undefined || value === null || value === '')) return null;
  const result = text(value, path, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    throw new AppError(`${path} must be an ISO date.`, 400, 'VALIDATION_ERROR');
  }
  const [year, month, day] = result.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new AppError(`${path} must be a valid calendar date.`, 400, 'VALIDATION_ERROR');
  }
  return result;
}

function isoDateTime(value, path, optional = false) {
  if (optional && (value === undefined || value === null || value === '')) return null;
  const result = text(value, path, 64);
  if (Number.isNaN(Date.parse(result))) {
    throw new AppError(`${path} must be an ISO timestamp.`, 400, 'VALIDATION_ERROR');
  }
  return result;
}

function enumText(value, path, allowed) {
  const result = text(value, path, 64);
  if (!allowed.has(result)) {
    throw new AppError(`${path} is not a supported value.`, 400, 'VALIDATION_ERROR');
  }
  return result;
}

function status(value, path) {
  return value === undefined || value === null
    ? 'todo'
    : enumText(value, path, TASK_STATUSES);
}

function categoryStatus(value, path) {
  if (value === undefined || value === null || value === '') return null;
  return enumText(value, path, CATEGORY_STATUSES);
}

function rejectUnknownKeys(input, allowed, path) {
  for (const key of Object.keys(input)) {
    if (key === '$id' || key === '$permissions') continue;
    if (!allowed.has(key)) {
      throw new AppError(`${path}.${key} is not allowed.`, 400, 'VALIDATION_ERROR');
    }
  }
}

function weight(value, path) {
  if (value === undefined) return DEFAULT_WEIGHT;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
    throw new AppError(
      `${path} must be an integer from 1 to 5.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return value;
}

function dailyTargetPercent(value, path) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 100) {
    throw new AppError(
      `${path} must be an integer from 1 to 100.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return value;
}

function durationMinutes(value, path) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 1440) {
    throw new AppError(
      `${path} must be an integer from 1 to 1440.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return value;
}

function optionalInt(value, path, min, max) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new AppError(
      `${path} must be an integer from ${min} to ${max}.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return value;
}

function optionalBool(value, path) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'boolean') {
    throw new AppError(`${path} must be a boolean.`, 400, 'VALIDATION_ERROR');
  }
  return value;
}

function optionalEnum(value, path, allowed) {
  if (value === undefined || value === null || value === '') return null;
  return enumText(value, path, allowed);
}

export function sanitizeRecurrenceRule(value, path = 'data.recurrenceRule') {
  if (value === undefined || value === null || value === '') return null;
  const result = text(value, path, 128);
  if (!RECURRENCE_RULE_PATTERN.test(result)) {
    throw new AppError(
      `${path} must be a valid recurrence rule.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return result;
}

function parseJsonOrArray(value, path) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    let parsed;
    try {
      parsed = JSON.parse(value);
    } catch {
      throw new AppError(`${path} must be valid JSON.`, 400, 'VALIDATION_ERROR');
    }
    if (!Array.isArray(parsed)) {
      throw new AppError(`${path} must be an array.`, 400, 'VALIDATION_ERROR');
    }
    return parsed;
  }
  throw new AppError(`${path} must be an array or JSON array string.`, 400, 'VALIDATION_ERROR');
}

export function sanitizeSubtasks(value, path = 'data.subtasks') {
  if (value === undefined || value === null || value === '') return null;
  const items = parseJsonOrArray(value, path);
  if (items.length > MAX_SUBTASKS) {
    throw new AppError(
      `${path} cannot exceed ${MAX_SUBTASKS} items.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  const normalized = items.map((item, index) => {
    const entry = object(item, `${path}[${index}]`);
    const id = text(entry.id, `${path}[${index}].id`, MAX_ID_LENGTH);
    const title = text(entry.title, `${path}[${index}].title`, MAX_NAME_LENGTH);
    if (typeof entry.done !== 'boolean') {
      throw new AppError(`${path}[${index}].done must be a boolean.`, 400, 'VALIDATION_ERROR');
    }
    const result = { id, title, done: entry.done };
    if (entry.order !== undefined) {
      if (typeof entry.order !== 'number' || !Number.isInteger(entry.order) || entry.order < 0) {
        throw new AppError(
          `${path}[${index}].order must be a non-negative integer.`,
          400,
          'VALIDATION_ERROR'
        );
      }
      result.order = entry.order;
    }
    return result;
  });
  const serialized = JSON.stringify(normalized);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_SUBTASKS_BYTES) {
    throw new AppError(
      `${path} cannot exceed ${MAX_SUBTASKS_BYTES} bytes.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return serialized;
}

export function sanitizeStudyLinks(value, path = 'data.studyLinks') {
  if (value === undefined || value === null || value === '') return null;
  const items = parseJsonOrArray(value, path);
  if (items.length > MAX_STUDY_LINKS) {
    throw new AppError(
      `${path} cannot exceed ${MAX_STUDY_LINKS} items.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  const normalized = items.map((item, index) => {
    const entry = object(item, `${path}[${index}]`);
    const title = text(entry.title, `${path}[${index}].title`, MAX_NAME_LENGTH);
    const rawUrl = text(entry.url, `${path}[${index}].url`, MAX_URL_LENGTH);
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new AppError(`${path}[${index}].url must be a valid URL.`, 400, 'VALIDATION_ERROR');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new AppError(
        `${path}[${index}].url must use http or https protocol.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    const result = { title, url: parsed.toString() };
    if (entry.id !== undefined && entry.id !== null && entry.id !== '') {
      result.id = text(entry.id, `${path}[${index}].id`, MAX_ID_LENGTH);
    }
    return result;
  });
  return JSON.stringify(normalized);
}

function sanitizeRestDays(value, path) {
  if (value === undefined || value === null || value === '') return null;
  const items = parseJsonOrArray(value, path);
  if (items.length > 7) {
    throw new AppError(`${path} cannot exceed 7 days.`, 400, 'VALIDATION_ERROR');
  }
  const seen = new Set();
  const normalized = [];
  for (let index = 0; index < items.length; index += 1) {
    const day = items[index];
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 0 || day > 6) {
      throw new AppError(
        `${path}[${index}] must be an integer from 0 to 6.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    if (!seen.has(day)) {
      seen.add(day);
      normalized.push(day);
    }
  }
  return JSON.stringify(normalized);
}

function sanitizeDateList(value, path) {
  if (value === undefined || value === null || value === '') return null;
  const items = parseJsonOrArray(value, path);
  if (items.length > MAX_DATE_LIST_ITEMS) {
    throw new AppError(
      `${path} cannot exceed ${MAX_DATE_LIST_ITEMS} dates.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  const seen = new Set();
  const normalized = [];
  for (let index = 0; index < items.length; index += 1) {
    const dateStr = isoDate(items[index], `${path}[${index}]`);
    if (!seen.has(dateStr)) {
      seen.add(dateStr);
      normalized.push(dateStr);
    }
  }
  return JSON.stringify(normalized);
}

function color(value, path) {
  if (value === undefined || value === null || value === '') return null;
  if (!COLORS.has(value)) {
    throw new AppError(
      `${path} must be a supported category color.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return value;
}

function list(value, path) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new AppError(`${path} must be an array.`, 400, 'VALIDATION_ERROR');
  }
  return value;
}

function object(value, path) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError(`${path} must be an object.`, 400, 'VALIDATION_ERROR');
  }
  return value;
}

function bumpRowCounter(counter, maxRows, plan) {
  counter.rows += 1;
  if (counter.rows > maxRows) {
    throw new AppError(
      `Import is limited to ${maxRows} rows.`,
      403,
      'PLAN_LIMIT_IMPORT_ROWS',
      plan !== undefined ? { plan, limit: maxRows } : { limit: maxRows }
    );
  }
}

function parseTask(value, path, counter, maxRows, plan) {
  bumpRowCounter(counter, maxRows, plan);
  const input = object(value, path);
  return {
    title: text(input.title, `${path}.title`, MAX_NAME_LENGTH),
    icon: optionalText(input.icon, `${path}.icon`),
    weight: weight(input.weight, `${path}.weight`)
  };
}

function parseTopic(value, path, counter, maxRows, plan) {
  bumpRowCounter(counter, maxRows, plan);
  const input = object(value, path);
  return {
    name: text(input.name, `${path}.name`, MAX_NAME_LENGTH),
    tasks: list(input.tasks, `${path}.tasks`).map((task, index) =>
      parseTask(task, `${path}.tasks[${index}]`, counter, maxRows, plan)
    )
  };
}

export function parseCategory(
  value,
  path,
  depth = 0,
  counter = { rows: 0 },
  maxRows = Infinity,
  plan = undefined
) {
  if (depth > MAX_DEPTH) {
    throw new AppError(
      `Category tree cannot exceed depth ${MAX_DEPTH}.`,
      400,
      'IMPORT_MAX_DEPTH',
      { maxDepth: MAX_DEPTH }
    );
  }
  bumpRowCounter(counter, maxRows, plan);
  const input = object(value, path);
  return {
    name: text(input.name, `${path}.name`, MAX_NAME_LENGTH),
    icon: optionalText(input.icon, `${path}.icon`),
    color: color(input.color, `${path}.color`),
    weight: weight(input.weight, `${path}.weight`),
    topics: list(input.topics, `${path}.topics`).map((topic, index) =>
      parseTopic(topic, `${path}.topics[${index}]`, counter, maxRows, plan)
    ),
    subcategories: list(input.subcategories, `${path}.subcategories`).map((child, index) =>
      parseCategory(child, `${path}.subcategories[${index}]`, depth + 1, counter, maxRows, plan)
    )
  };
}

export function countTreeRows(node, depth = 0, counter = { rows: 0 }, maxRows = Infinity, plan = undefined) {
  if (depth > MAX_DEPTH) {
    throw new AppError(
      `Category tree cannot exceed depth ${MAX_DEPTH}.`,
      400,
      'IMPORT_MAX_DEPTH',
      { maxDepth: MAX_DEPTH }
    );
  }
  bumpRowCounter(counter, maxRows, plan);
  let topics = 0;
  let tasks = 0;
  for (const topic of node.topics) {
    bumpRowCounter(counter, maxRows, plan);
    topics += 1;
    for (let i = 0; i < topic.tasks.length; i += 1) {
      bumpRowCounter(counter, maxRows, plan);
      tasks += 1;
    }
  }
  const total = { categories: 1, topics, tasks };
  for (const child of node.subcategories) {
    const nested = countTreeRows(child, depth + 1, counter, maxRows, plan);
    total.categories += nested.categories;
    total.topics += nested.topics;
    total.tasks += nested.tasks;
  }
  return total;
}

export function contentPermissions(workspaceId, tableId) {
  if (tableId === TABLES.activityEvents) {
    return [Permission.read(Role.team(workspaceId))];
  }
  return [
    Permission.read(Role.team(workspaceId)),
    ...updateRolesFor(tableId).map((role) => Permission.update(Role.team(workspaceId, role))),
    ...deleteRolesFor(tableId).map((role) => Permission.delete(Role.team(workspaceId, role)))
  ];
}

export function workspacePermissions(workspaceId) {
  return [
    Permission.read(Role.team(workspaceId)),
    Permission.update(Role.team(workspaceId, 'owner')),
    Permission.delete(Role.team(workspaceId, 'owner'))
  ];
}

function json(body) {
  return JSON.stringify(body);
}

function plural(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

async function countRows(tables, tableId, queries) {
  const result = await tables.listRows({
    databaseId: DATABASE_ID,
    tableId,
    queries: [...queries, Query.limit(1)]
  });
  return result.total;
}

async function readPlan(tables, users, ownerId) {
  const owner = await users.get({ userId: ownerId });

  let subscriptions = [];
  try {
    const result = await tables.listRows({
      databaseId: DATABASE_ID,
      tableId: TABLES.subscriptions,
      queries: [Query.equal('userId', ownerId), Query.limit(100)]
    });
    subscriptions = result.rows;
  } catch (failure) {
    if (failure?.code !== 404) throw failure;
  }

  if (subscriptions.length > 0) {
    const { plan, expiresAt } = resolveSubscriptionPlan(subscriptions);
    return {
      plan,
      limits: PLAN_LIMITS[plan],
      source: 'subscription',
      expiresAt
    };
  }

  const plan = resolvePlan(owner.labels ?? []);
  return {
    plan,
    limits: PLAN_LIMITS[plan],
    source: 'label',
    expiresAt: null
  };
}

async function getPlan(context) {
  const info = await readPlan(context.tables, context.adminUsers, context.userId);
  return {
    plan: info.plan,
    name: planName(info.plan),
    limits: info.limits,
    source: info.source,
    expiresAt: info.expiresAt
  };
}

async function loadWorkspace(userTables, workspaceId) {
  try {
    return await userTables.getRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.workspaces,
      rowId: workspaceId
    });
  } catch (failure) {
    if (failure?.code === 404 || failure?.code === 401) {
      throw new AppError('Workspace not found.', 404, 'WORKSPACE_NOT_FOUND');
    }
    throw failure;
  }
}

async function loadMembership(adminTeams, workspaceId, membershipId) {
  try {
    return await adminTeams.getMembership({ teamId: workspaceId, membershipId });
  } catch (failure) {
    if (failure?.code === 404) {
      throw new AppError('Membership not found.', 404, 'MEMBERSHIP_NOT_FOUND');
    }
    throw failure;
  }
}

function requireOwner(workspace, userId, message) {
  if (workspace.ownerId !== userId) {
    throw new AppError(message, 403, 'OWNER_REQUIRED');
  }
}

async function requireMemberManager(adminTeams, userId, workspace, message) {
  const actorRole = await workspaceRole(
    adminTeams,
    userId,
    workspace.$id,
    workspace.ownerId
  );
  if (actorRole !== 'owner' && actorRole !== 'admin') {
    throw new AppError(message, 403, 'FORBIDDEN');
  }
  return actorRole;
}

async function requireWriterRole(adminTeams, userId, workspace) {
  const role = await workspaceRole(adminTeams, userId, workspace.$id, workspace.ownerId);
  if (role === null || !WRITER_ROLES.has(role)) {
    throw new AppError('You cannot create content in this workspace.', 403, 'FORBIDDEN');
  }
}

function isOwnerMembership(membership, ownerId) {
  return (
    membership.userId === ownerId ||
    (Array.isArray(membership.roles) && membership.roles.includes('owner'))
  );
}

async function assertOwnedWorkspaceLimit(tables, users, ownerId) {
  const { plan, limits } = await readPlan(tables, users, ownerId);
  const count = await countRows(tables, TABLES.workspaces, [
    Query.equal('ownerId', ownerId)
  ]);
  if (count >= limits.ownedWorkspaces) {
    throw new AppError(
      `${planName(plan)} plan allows ${plural(limits.ownedWorkspaces, 'workspace')}.`,
      403,
      'PLAN_LIMIT_WORKSPACES',
      { plan, limit: limits.ownedWorkspaces }
    );
  }
}

async function assertTaskCapacity(tables, users, workspaceId, ownerId, incoming = 0) {
  if (incoming === 0) return;
  const { plan, limits } = await readPlan(tables, users, ownerId);
  const count = await countRows(tables, TABLES.tasks, [
    Query.equal('workspaceId', workspaceId)
  ]);
  if (count + incoming > limits.tasksPerWorkspace) {
    throw new AppError(
      `${planName(plan)} plan allows ${limits.tasksPerWorkspace} tasks per workspace.`,
      403,
      'PLAN_LIMIT_TASKS',
      { plan, limit: limits.tasksPerWorkspace }
    );
  }
}

async function assertMilestoneCapacity(tables, users, workspaceId, ownerId) {
  const { plan, limits } = await readPlan(tables, users, ownerId);
  const today = new Date().toISOString().slice(0, 10);
  let activeCount = 0;
  let cursor = null;
  while (true) {
    const queries = [
      Query.equal('workspaceId', workspaceId),
      Query.greaterThanEqual('dueDate', today),
      Query.orderAsc('$id'),
      Query.limit(BATCH_SIZE)
    ];
    if (cursor !== null) queries.push(Query.cursorAfter(cursor));
    const page = await tables.listRows({
      databaseId: DATABASE_ID,
      tableId: TABLES.milestones,
      queries
    });
    for (const row of page.rows) {
      if (row.status === 'achieved' || row.status === 'archived') continue;
      if (typeof row.dueDate === 'string' && row.dueDate < today) continue;
      activeCount += 1;
    }
    if (page.rows.length < BATCH_SIZE) break;
    cursor = page.rows[page.rows.length - 1].$id;
  }
  if (activeCount >= limits.activeMilestonesPerWorkspace) {
    throw new AppError(
      `${planName(plan)} plan allows ${limits.activeMilestonesPerWorkspace} active milestones per workspace.`,
      403,
      'PLAN_LIMIT_MILESTONES',
      { plan, limit: limits.activeMilestonesPerWorkspace }
    );
  }
}

async function assertImportQuota(tables, users, ownerId) {
  const { plan, limits } = await readPlan(tables, users, ownerId);
  const owned = await tables.listRows({
    databaseId: DATABASE_ID,
    tableId: TABLES.workspaces,
    queries: [Query.equal('ownerId', ownerId), Query.limit(100)]
  });
  const workspaceIds = owned.rows.map((row) => row.$id);
  if (workspaceIds.length === 0) return;

  const queries = [
    Query.equal('workspaceId', workspaceIds),
    Query.equal('action', 'imported')
  ];
  if (limits.treeImportWindow === 'month') {
    queries.push(Query.greaterThanEqual('createdAt', monthStartIso()));
  }

  const count = await countRows(tables, TABLES.activityEvents, queries);
  if (count >= limits.treeImports) {
    const window = limits.treeImportWindow === 'month' ? 'this month' : 'in total';
    throw new AppError(
      `${planName(plan)} plan allows ${plural(limits.treeImports, 'tree import')} ${window}.`,
      403,
      'PLAN_LIMIT_IMPORTS',
      { plan, limit: limits.treeImports, window: limits.treeImportWindow }
    );
  }
}

async function assertMemberCapacity(tables, adminTeams, adminUsers, workspaceId, ownerId, replacingExisting = false) {
  const { plan, limits } = await readPlan(tables, adminUsers, ownerId);
  const memberships = await adminTeams.listMemberships({
    teamId: workspaceId,
    queries: [Query.limit(1)]
  });
  const effectiveTotal = replacingExisting ? Math.max(0, memberships.total - 1) : memberships.total;
  if (effectiveTotal >= limits.membersPerWorkspace) {
    throw new AppError(
      `${planName(plan)} plan allows ${plural(limits.membersPerWorkspace, 'member')} per workspace.`,
      403,
      'PLAN_LIMIT_MEMBERS',
      { plan, limit: limits.membersPerWorkspace }
    );
  }
}

async function importTree(context, body) {
  const { actor, userId, tables, userTables, adminTeams, adminUsers } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);
  const workspace = await loadWorkspace(userTables, workspaceId);
  await requireWriterRole(adminTeams, userId, workspace);
  await assertImportQuota(tables, adminUsers, workspace.ownerId);

  const { plan, limits } = await readPlan(tables, adminUsers, workspace.ownerId);
  const tree = parseCategory(
    body.tree,
    'category',
    0,
    { rows: 0 },
    limits.maxRowsPerImport,
    plan
  );
  countTreeRows(tree, 0, { rows: 0 }, limits.maxRowsPerImport, plan);

  const now = new Date().toISOString();
  const rows = { categories: [], topics: [], tasks: [] };
  const categoryPermissions = contentPermissions(workspaceId, TABLES.categories);
  const topicPermissions = contentPermissions(workspaceId, TABLES.topics);
  const taskPermissions = contentPermissions(workspaceId, TABLES.tasks);
  const eventPermissions = contentPermissions(workspaceId, TABLES.activityEvents);
  const created = { rows: 0 };

  function createNode(node, parentId, depth = 0) {
    if (depth > MAX_DEPTH) {
      throw new AppError(
        `Category tree cannot exceed depth ${MAX_DEPTH}.`,
        400,
        'IMPORT_MAX_DEPTH',
        { maxDepth: MAX_DEPTH }
      );
    }
    bumpRowCounter(created, limits.maxRowsPerImport, plan);
    const categoryId = ID.unique();
    rows.categories.push({
      $id: categoryId,
      $permissions: categoryPermissions,
      workspaceId,
      parentId,
      name: node.name,
      icon: node.icon,
      color: node.color,
      importanceWeight: node.weight,
      statusOverride: null,
      createdAt: now,
      updatedAt: now
    });

    for (const item of node.topics) {
      bumpRowCounter(created, limits.maxRowsPerImport, plan);
      const topicId = ID.unique();
      rows.topics.push({
        $id: topicId,
        $permissions: topicPermissions,
        workspaceId,
        categoryId,
        name: item.name,
        createdAt: now,
        updatedAt: now
      });
      for (const task of item.tasks) {
        bumpRowCounter(created, limits.maxRowsPerImport, plan);
        rows.tasks.push({
          $id: ID.unique(),
          $permissions: taskPermissions,
          workspaceId,
          topicId,
          title: task.title,
          icon: task.icon,
          taskWeight: task.weight,
          status: 'todo',
          statusChangedAt: null,
          doneDate: null,
          createdAt: now,
          updatedAt: now
        });
      }
    }
    for (const child of node.subcategories) createNode(child, categoryId, depth + 1);
  }

  createNode(tree, null, 0);
  await assertTaskCapacity(tables, adminUsers, workspaceId, workspace.ownerId, rows.tasks.length);

  const detail = `${rows.categories.length} categories · ${rows.topics.length} topics · ${rows.tasks.length} tasks`;
  rows.activityEvents = [
    {
      $id: ID.unique(),
      $permissions: eventPermissions,
      workspaceId,
      actorId: userId,
      actorName: actor.name || actor.email || 'Unknown member',
      action: 'imported',
      entityType: 'import',
      entityId: tree.name,
      entityName: tree.name,
      contextName: null,
      detail,
      createdAt: now
    }
  ];

  const transaction = await tables.createTransaction({ ttl: 300 });
  try {
    for (const tableId of Object.keys(rows)) {
      for (let index = 0; index < rows[tableId].length; index += BATCH_SIZE) {
        await tables.createRows({
          databaseId: DATABASE_ID,
          tableId: TABLES[tableId],
          rows: rows[tableId].slice(index, index + BATCH_SIZE),
          transactionId: transaction.$id
        });
      }
    }
    await tables.updateTransaction({ transactionId: transaction.$id, commit: true });
  } catch (failure) {
    await tables
      .updateTransaction({ transactionId: transaction.$id, rollback: true })
      .catch(() => {});
    throw failure;
  }

  return {
    categories: rows.categories.length,
    topics: rows.topics.length,
    tasks: rows.tasks.length
  };
}

async function createRow(context, body) {
  const { userId, actor, tables, userTables, adminTeams, adminUsers } = context;
  const tableId = text(body.tableId, 'tableId', 64);
  if (!CONTENT_TABLES.has(tableId)) {
    throw new AppError(
      'This row cannot be created through this function.',
      400,
      'VALIDATION_ERROR'
    );
  }
  const rowId = text(body.rowId, 'rowId', MAX_ID_LENGTH);
  const input = object(body.data, 'data');
  const workspaceId = text(input.workspaceId, 'data.workspaceId', MAX_ID_LENGTH);
  const workspace = await loadWorkspace(userTables, workspaceId);
  const role = await workspaceRole(adminTeams, userId, workspace.$id, workspace.ownerId);
  if (role === null || !canCreateRow(role, tableId)) {
    throw new AppError(
      'You cannot create this content in this workspace.',
      403,
      'FORBIDDEN'
    );
  }

  if (tableId === TABLES.tasks) {
    await assertTaskCapacity(tables, adminUsers, workspaceId, workspace.ownerId, 1);
  } else if (tableId === TABLES.milestones) {
    await assertMilestoneCapacity(tables, adminUsers, workspaceId, workspace.ownerId);
  }

  const data = await sanitizeRow(tables, tableId, input, workspaceId, userId, actor, role);
  const row = await tables.createRow({
    databaseId: DATABASE_ID,
    tableId,
    rowId,
    data,
    permissions: contentPermissions(workspaceId, tableId)
  });
  return { row };
}

async function sanitizeRow(tables, tableId, input, workspaceId, userId, actor, role) {
  const base = { workspaceId };
  const now = new Date().toISOString();

  switch (tableId) {
    case TABLES.categories: {
      rejectUnknownKeys(
        input,
        new Set([
          'workspaceId',
          'parentId',
          'name',
          'icon',
          'color',
          'importanceWeight',
          'statusOverride',
          'createdAt',
          'updatedAt'
        ]),
        'data'
      );
      const parentId = optionalId(input.parentId, 'data.parentId');
      if (parentId !== null) {
        await requireScopedRow(tables, TABLES.categories, parentId, workspaceId, 'Parent category');
      }
      return {
        ...base,
        parentId,
        name: text(input.name, 'data.name', MAX_NAME_LENGTH),
        icon: optionalText(input.icon, 'data.icon'),
        color: color(input.color, 'data.color'),
        importanceWeight: weight(input.importanceWeight, 'data.importanceWeight'),
        statusOverride: categoryStatus(input.statusOverride, 'data.statusOverride'),
        createdAt: now,
        updatedAt: now
      };
    }
    case TABLES.topics: {
      rejectUnknownKeys(
        input,
        new Set(['workspaceId', 'categoryId', 'name', 'createdAt', 'updatedAt']),
        'data'
      );
      const categoryId = text(input.categoryId, 'data.categoryId', MAX_ID_LENGTH);
      await requireScopedRow(tables, TABLES.categories, categoryId, workspaceId, 'Category');
      return {
        ...base,
        categoryId,
        name: text(input.name, 'data.name', MAX_NAME_LENGTH),
        createdAt: now,
        updatedAt: now
      };
    }
    case TABLES.tasks: {
      rejectUnknownKeys(
        input,
        new Set([
          'workspaceId',
          'topicId',
          'title',
          'icon',
          'taskWeight',
          'status',
          'statusChangedAt',
          'doneDate',
          'estimatedMinutes',
          'recurrenceRule',
          'srEnabled',
          'srStage',
          'srIntervalDays',
          'srDueDate',
          'difficulty',
          'contextBookmark',
          'subtasks',
          'studyLinks',
          'createdAt',
          'updatedAt'
        ]),
        'data'
      );
      const topicId = text(input.topicId, 'data.topicId', MAX_ID_LENGTH);
      await requireScopedRow(tables, TABLES.topics, topicId, workspaceId, 'Topic');
      return {
        ...base,
        topicId,
        title: text(input.title, 'data.title', MAX_NAME_LENGTH),
        icon: optionalText(input.icon, 'data.icon'),
        taskWeight: weight(input.taskWeight, 'data.taskWeight'),
        status: status(input.status, 'data.status'),
        statusChangedAt: isoDateTime(input.statusChangedAt, 'data.statusChangedAt', true),
        doneDate: isoDate(input.doneDate, 'data.doneDate', true),
        estimatedMinutes: optionalInt(input.estimatedMinutes, 'data.estimatedMinutes', 1, 1440),
        recurrenceRule: sanitizeRecurrenceRule(input.recurrenceRule, 'data.recurrenceRule'),
        srEnabled: optionalBool(input.srEnabled, 'data.srEnabled'),
        srStage: optionalInt(input.srStage, 'data.srStage', 0, 100),
        srIntervalDays: optionalInt(input.srIntervalDays, 'data.srIntervalDays', 0, 3650),
        srDueDate: isoDate(input.srDueDate, 'data.srDueDate', true),
        difficulty: optionalEnum(input.difficulty, 'data.difficulty', DIFFICULTY_RATINGS),
        contextBookmark: nullableText(
          input.contextBookmark,
          'data.contextBookmark',
          MAX_BOOKMARK_LENGTH
        ),
        subtasks: sanitizeSubtasks(input.subtasks, 'data.subtasks'),
        studyLinks: sanitizeStudyLinks(input.studyLinks, 'data.studyLinks'),
        createdAt: now,
        updatedAt: now
      };
    }
    case TABLES.weeklyPoolEntries: {
      rejectUnknownKeys(
        input,
        new Set([
          'workspaceId',
          'taskId',
          'weekStart',
          'status',
          'completedDate',
          'plannedDate',
          'kind',
          'createdAt'
        ]),
        'data'
      );
      const taskId = text(input.taskId, 'data.taskId', MAX_ID_LENGTH);
      await requireScopedRow(tables, TABLES.tasks, taskId, workspaceId, 'Task');
      return {
        ...base,
        taskId,
        weekStart: isoDate(input.weekStart, 'data.weekStart'),
        status: status(input.status, 'data.status'),
        completedDate: isoDate(input.completedDate, 'data.completedDate', true),
        plannedDate: isoDate(input.plannedDate, 'data.plannedDate', true),
        kind: optionalEnum(input.kind, 'data.kind', SESSION_KINDS),
        createdAt: now
      };
    }
    case TABLES.activityLogs: {
      rejectUnknownKeys(
        input,
        new Set([
          'workspaceId',
          'taskId',
          'entryId',
          'completedDate',
          'durationMinutes',
          'note',
          'difficultyRating',
          'sessionKind',
          'bookmarkSnapshot',
          'taskName',
          'topicName',
          'categoryName',
          'createdAt'
        ]),
        'data'
      );
      const taskId = text(input.taskId, 'data.taskId', MAX_ID_LENGTH);
      await requireScopedRow(tables, TABLES.tasks, taskId, workspaceId, 'Task');
      const entryId = optionalId(input.entryId, 'data.entryId');
      if (entryId !== null) {
        await requireScopedRow(
          tables,
          TABLES.weeklyPoolEntries,
          entryId,
          workspaceId,
          'Weekly pool entry'
        );
      }
      return {
        ...base,
        taskId,
        entryId,
        completedDate: isoDate(input.completedDate, 'data.completedDate'),
        durationMinutes: durationMinutes(input.durationMinutes, 'data.durationMinutes'),
        note: nullableText(input.note, 'data.note', MAX_NOTE_LENGTH),
        difficultyRating: optionalEnum(
          input.difficultyRating,
          'data.difficultyRating',
          DIFFICULTY_RATINGS
        ),
        sessionKind: optionalEnum(input.sessionKind, 'data.sessionKind', SESSION_KINDS),
        bookmarkSnapshot: nullableText(
          input.bookmarkSnapshot,
          'data.bookmarkSnapshot',
          MAX_BOOKMARK_LENGTH
        ),
        taskName: nullableText(input.taskName, 'data.taskName', MAX_NAME_LENGTH),
        topicName: nullableText(input.topicName, 'data.topicName', MAX_NAME_LENGTH),
        categoryName: nullableText(input.categoryName, 'data.categoryName', MAX_NAME_LENGTH),
        createdAt: now
      };
    }
    case TABLES.activityEvents: {
      rejectUnknownKeys(
        input,
        new Set([
          'workspaceId',
          'actorId',
          'actorName',
          'action',
          'entityType',
          'entityId',
          'entityName',
          'contextName',
          'detail',
          'createdAt'
        ]),
        'data'
      );
      const action = enumText(input.action, 'data.action', ACTIVITY_ACTIONS);
      if (action === 'imported') {
        throw new AppError(
          'Import activity events cannot be created directly.',
          403,
          'FORBIDDEN_ACTIVITY_ACTION'
        );
      }
      if (role === 'learner' && !LEARNER_ACTIVITY_ACTIONS.has(action)) {
        throw new AppError(
          'Learners cannot record this activity action.',
          403,
          'FORBIDDEN_ACTIVITY_ACTION'
        );
      }
      return {
        ...base,
        actorId: userId,
        actorName: actor.name || actor.email || 'Unknown member',
        action,
        entityType: enumText(input.entityType, 'data.entityType', ACTIVITY_ENTITY_TYPES),
        entityId: text(input.entityId, 'data.entityId', MAX_ENTITY_ID_LENGTH),
        entityName: text(input.entityName, 'data.entityName', MAX_NAME_LENGTH),
        contextName: nullableText(input.contextName, 'data.contextName', MAX_CONTEXT_NAME_LENGTH),
        detail: nullableText(input.detail, 'data.detail', MAX_NOTE_LENGTH),
        createdAt: now
      };
    }
    case TABLES.milestones: {
      rejectUnknownKeys(
        input,
        new Set([
          'workspaceId',
          'title',
          'scopeKind',
          'scopeId',
          'targetPercentage',
          'dueDate',
          'startDate',
          'status',
          'createdAt',
          'updatedAt'
        ]),
        'data'
      );
      const scopeKind = enumText(input.scopeKind, 'data.scopeKind', MILESTONE_SCOPE_KINDS);
      const scopeId = text(input.scopeId, 'data.scopeId', MAX_ID_LENGTH);
      await requireScopedRow(
        tables,
        scopeKind === 'category' ? TABLES.categories : TABLES.topics,
        scopeId,
        workspaceId,
        scopeKind === 'category' ? 'Category' : 'Topic'
      );
      return {
        ...base,
        title: text(input.title, 'data.title', MAX_NAME_LENGTH),
        scopeKind,
        scopeId,
        targetPercentage: percentage(input.targetPercentage, 'data.targetPercentage'),
        dueDate: isoDate(input.dueDate, 'data.dueDate'),
        startDate: isoDate(input.startDate, 'data.startDate', true),
        status: optionalEnum(input.status, 'data.status', MILESTONE_STATUSES),
        createdAt: now,
        updatedAt: now
      };
    }
    default:
      throw new AppError(
        'This row cannot be created through this function.',
        400,
        'VALIDATION_ERROR'
      );
  }
}

function percentage(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 100) {
    throw new AppError(
      `${path} must be a number greater than 0 and at most 100.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return value;
}

async function requireScopedRow(tables, tableId, rowId, workspaceId, label) {
  let row;
  try {
    row = await tables.getRow({ databaseId: DATABASE_ID, tableId, rowId });
  } catch (error) {
    if (error?.code === 404) {
      throw new AppError(`${label} not found.`, 404, 'NOT_FOUND');
    }
    throw error;
  }
  if (row.workspaceId !== workspaceId) {
    throw new AppError(
      `${label} does not belong to this workspace.`,
      403,
      'WORKSPACE_SCOPE_MISMATCH'
    );
  }
  return row;
}

async function recordTaskProgress(context, body) {
  const { userId, tables, userTables, adminTeams } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);
  const taskId = text(body.taskId, 'taskId', MAX_ID_LENGTH);
  const nextStatus = enumText(body.status, 'status', TASK_STATUSES);
  const nextDoneDate = isoDate(body.doneDate, 'doneDate', true);

  const workspace = await loadWorkspace(userTables, workspaceId);
  const role = await workspaceRole(adminTeams, userId, workspaceId, workspace.ownerId);
  if (role === null || role === 'viewer') {
    throw new AppError(
      'You cannot record task progress in this workspace.',
      403,
      'FORBIDDEN'
    );
  }

  await requireScopedRow(tables, TABLES.tasks, taskId, workspaceId, 'Task');

  const now = new Date().toISOString();
  const data = {
    status: nextStatus,
    statusChangedAt: now,
    doneDate: nextDoneDate,
    updatedAt: now
  };
  if (body.srStage !== undefined) {
    data.srStage = optionalInt(body.srStage, 'srStage', 0, 100);
  }
  if (body.srIntervalDays !== undefined) {
    data.srIntervalDays = optionalInt(body.srIntervalDays, 'srIntervalDays', 0, 3650);
  }
  if (body.srDueDate !== undefined) {
    data.srDueDate = isoDate(body.srDueDate, 'srDueDate', true);
  }
  if (body.difficulty !== undefined) {
    data.difficulty = optionalEnum(body.difficulty, 'difficulty', DIFFICULTY_RATINGS);
  }
  if (body.contextBookmark !== undefined) {
    data.contextBookmark = nullableText(
      body.contextBookmark,
      'contextBookmark',
      MAX_BOOKMARK_LENGTH
    );
  }
  if (body.subtasks !== undefined) {
    data.subtasks = sanitizeSubtasks(body.subtasks, 'subtasks');
  }

  const row = await tables.updateRow({
    databaseId: DATABASE_ID,
    tableId: TABLES.tasks,
    rowId: taskId,
    data
  });
  return { row };
}

async function createWorkspace(context, body) {
  const { userId, tables, adminUsers, userTeams } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);
  const input = object(body.data, 'data');
  rejectUnknownKeys(
    input,
    new Set([
      'name',
      'weekStartsOn',
      'categoryOverrideMode',
      'dailyTargetPercent',
      'dailyCapacityWeekday',
      'dailyCapacityWeekend',
      'restDays',
      'holidayDates',
      'frozenDates',
      'streakFreezesRemaining',
      'inboxTopicId',
      'simpleMode',
      'createdAt',
      'updatedAt'
    ]),
    'data'
  );
  const name = text(input.name, 'data.name', MAX_NAME_LENGTH);
  const weekStartsOn =
    input.weekStartsOn === undefined || input.weekStartsOn === null
      ? 'monday'
      : enumText(input.weekStartsOn, 'data.weekStartsOn', WEEK_STARTS);
  const categoryOverrideMode =
    input.categoryOverrideMode === undefined || input.categoryOverrideMode === null
      ? 'any'
      : enumText(input.categoryOverrideMode, 'data.categoryOverrideMode', OVERRIDE_MODES);
  const targetPercent =
    input.dailyTargetPercent === undefined || input.dailyTargetPercent === null
      ? 15
      : dailyTargetPercent(input.dailyTargetPercent, 'data.dailyTargetPercent');

  await assertOwnedWorkspaceLimit(tables, adminUsers, userId);

  const now = new Date().toISOString();
  const data = {
    name,
    ownerId: userId,
    weekStartsOn,
    categoryOverrideMode,
    dailyTargetPercent: targetPercent,
    createdAt: now,
    updatedAt: now
  };
  if (input.dailyCapacityWeekday !== undefined) {
    data.dailyCapacityWeekday = optionalInt(
      input.dailyCapacityWeekday,
      'data.dailyCapacityWeekday',
      15,
      1440
    );
  }
  if (input.dailyCapacityWeekend !== undefined) {
    data.dailyCapacityWeekend = optionalInt(
      input.dailyCapacityWeekend,
      'data.dailyCapacityWeekend',
      0,
      1440
    );
  }
  if (input.restDays !== undefined) {
    data.restDays = sanitizeRestDays(input.restDays, 'data.restDays');
  }
  if (input.holidayDates !== undefined) {
    data.holidayDates = sanitizeDateList(input.holidayDates, 'data.holidayDates');
  }
  if (input.frozenDates !== undefined) {
    data.frozenDates = sanitizeDateList(input.frozenDates, 'data.frozenDates');
  }
  if (input.streakFreezesRemaining !== undefined) {
    data.streakFreezesRemaining = optionalInt(
      input.streakFreezesRemaining,
      'data.streakFreezesRemaining',
      0,
      10
    );
  }
  if (input.inboxTopicId !== undefined) {
    data.inboxTopicId = optionalId(input.inboxTopicId, 'data.inboxTopicId');
  }
  if (input.simpleMode !== undefined) {
    data.simpleMode = optionalBool(input.simpleMode, 'data.simpleMode');
  }

  await userTeams.create({
    teamId: workspaceId,
    name
  });

  try {
    const row = await tables.createRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.workspaces,
      rowId: workspaceId,
      data,
      permissions: workspacePermissions(workspaceId)
    });
    return { row };
  } catch (failure) {
    await userTeams.delete({ teamId: workspaceId }).catch(() => {});
    throw failure;
  }
}

async function updateWorkspace(context, body) {
  const { userId, tables, userTables, adminTeams } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);
  const input = object(body.data, 'data');
  rejectUnknownKeys(
    input,
    new Set([
      'name',
      'weekStartsOn',
      'categoryOverrideMode',
      'dailyTargetPercent',
      'dailyCapacityWeekday',
      'dailyCapacityWeekend',
      'restDays',
      'holidayDates',
      'frozenDates',
      'streakFreezesRemaining',
      'inboxTopicId',
      'simpleMode'
    ]),
    'data'
  );

  const workspace = await loadWorkspace(userTables, workspaceId);
  requireOwner(workspace, userId, 'Only the workspace owner can update settings.');

  const patch = {};
  if (input.name !== undefined) {
    patch.name = text(input.name, 'data.name', MAX_NAME_LENGTH);
  }
  if (input.weekStartsOn !== undefined) {
    patch.weekStartsOn = enumText(input.weekStartsOn, 'data.weekStartsOn', WEEK_STARTS);
  }
  if (input.categoryOverrideMode !== undefined) {
    patch.categoryOverrideMode = enumText(
      input.categoryOverrideMode,
      'data.categoryOverrideMode',
      OVERRIDE_MODES
    );
  }
  if (input.dailyTargetPercent !== undefined) {
    patch.dailyTargetPercent = dailyTargetPercent(
      input.dailyTargetPercent,
      'data.dailyTargetPercent'
    );
  }
  if (input.dailyCapacityWeekday !== undefined) {
    patch.dailyCapacityWeekday = optionalInt(
      input.dailyCapacityWeekday,
      'data.dailyCapacityWeekday',
      15,
      1440
    );
  }
  if (input.dailyCapacityWeekend !== undefined) {
    patch.dailyCapacityWeekend = optionalInt(
      input.dailyCapacityWeekend,
      'data.dailyCapacityWeekend',
      0,
      1440
    );
  }
  if (input.restDays !== undefined) {
    patch.restDays = sanitizeRestDays(input.restDays, 'data.restDays');
  }
  if (input.holidayDates !== undefined) {
    patch.holidayDates = sanitizeDateList(input.holidayDates, 'data.holidayDates');
  }
  if (input.frozenDates !== undefined) {
    patch.frozenDates = sanitizeDateList(input.frozenDates, 'data.frozenDates');
  }
  if (input.streakFreezesRemaining !== undefined) {
    patch.streakFreezesRemaining = optionalInt(
      input.streakFreezesRemaining,
      'data.streakFreezesRemaining',
      0,
      10
    );
  }
  if (input.inboxTopicId !== undefined) {
    patch.inboxTopicId = optionalId(input.inboxTopicId, 'data.inboxTopicId');
  }
  if (input.simpleMode !== undefined) {
    patch.simpleMode = optionalBool(input.simpleMode, 'data.simpleMode');
  }

  if (Object.keys(patch).length === 0) {
    throw new AppError('No workspace fields to update.', 400, 'VALIDATION_ERROR');
  }

  patch.updatedAt = new Date().toISOString();

  const row = await tables.updateRow({
    databaseId: DATABASE_ID,
    tableId: TABLES.workspaces,
    rowId: workspaceId,
    data: patch,
    permissions: workspacePermissions(workspaceId)
  });

  if (patch.name !== undefined && typeof adminTeams.updateName === 'function') {
    await adminTeams.updateName({ teamId: workspaceId, name: patch.name });
  }

  return { row };
}

async function transferOwnership(context, body) {
  const { userId, tables, userTables, adminTeams, adminUsers } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);
  const newOwnerId = text(body.newOwnerId, 'newOwnerId', MAX_ID_LENGTH);

  const workspace = await loadWorkspace(userTables, workspaceId);
  requireOwner(workspace, userId, 'Only the workspace owner can transfer ownership.');

  if (newOwnerId === workspace.ownerId) {
    throw new AppError('Target user is already the owner.', 400, 'VALIDATION_ERROR');
  }

  const targetPage = await adminTeams.listMemberships({
    teamId: workspaceId,
    queries: [Query.equal('userId', newOwnerId), Query.limit(1)]
  });
  const targetMembership = targetPage.memberships[0];
  if (targetMembership === undefined || !targetMembership.confirm) {
    throw new AppError(
      'New owner must be a confirmed member of this workspace.',
      400,
      'INVALID_TRANSFER_TARGET'
    );
  }

  await assertOwnedWorkspaceLimit(tables, adminUsers, newOwnerId);

  const currentPage = await adminTeams.listMemberships({
    teamId: workspaceId,
    queries: [Query.equal('userId', userId), Query.limit(1)]
  });
  const currentMembership = currentPage.memberships[0];
  const previousTargetRoles = Array.isArray(targetMembership.roles)
    ? [...targetMembership.roles]
    : ['member'];
  const previousCurrentRoles =
    currentMembership !== undefined && Array.isArray(currentMembership.roles)
      ? [...currentMembership.roles]
      : ['owner'];

  await adminTeams.updateMembership({
    teamId: workspaceId,
    membershipId: targetMembership.$id,
    roles: ['owner']
  });

  if (currentMembership !== undefined) {
    try {
      await adminTeams.updateMembership({
        teamId: workspaceId,
        membershipId: currentMembership.$id,
        roles: ['admin']
      });
    } catch (failure) {
      await adminTeams
        .updateMembership({
          teamId: workspaceId,
          membershipId: targetMembership.$id,
          roles: previousTargetRoles
        })
        .catch(() => {});
      throw failure;
    }
  }

  try {
    const row = await tables.updateRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.workspaces,
      rowId: workspaceId,
      data: {
        ownerId: newOwnerId,
        updatedAt: new Date().toISOString()
      },
      permissions: workspacePermissions(workspaceId)
    });
    return { row };
  } catch (failure) {
    await adminTeams
      .updateMembership({
        teamId: workspaceId,
        membershipId: targetMembership.$id,
        roles: previousTargetRoles
      })
      .catch(() => {});
    if (currentMembership !== undefined) {
      await adminTeams
        .updateMembership({
          teamId: workspaceId,
          membershipId: currentMembership.$id,
          roles: previousCurrentRoles
        })
        .catch(() => {});
    }
    throw failure;
  }
}

async function deleteAllWorkspaceRows(tables, tableId, workspaceId) {
  while (true) {
    const page = await tables.listRows({
      databaseId: DATABASE_ID,
      tableId,
      queries: [
        Query.equal('workspaceId', workspaceId),
        Query.orderAsc('$id'),
        Query.limit(BATCH_SIZE)
      ]
    });
    if (page.rows.length === 0) break;
    for (const row of page.rows) {
      await tables.deleteRow({
        databaseId: DATABASE_ID,
        tableId,
        rowId: row.$id
      });
    }
    if (page.rows.length < BATCH_SIZE) break;
  }
}

async function deleteWorkspace(context, body) {
  const { userId, tables, userTables, adminTeams } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);

  const workspace = await loadWorkspace(userTables, workspaceId);
  requireOwner(workspace, userId, 'Only the workspace owner can delete this workspace.');

  for (const tableId of CONTENT_TABLES) {
    await deleteAllWorkspaceRows(tables, tableId, workspaceId);
  }

  await tables.deleteRow({
    databaseId: DATABASE_ID,
    tableId: TABLES.workspaces,
    rowId: workspaceId
  });

  try {
    await adminTeams.delete({ teamId: workspaceId });
  } catch (failure) {
    if (failure?.code !== 404) throw failure;
  }
}

async function listAllOwnedWorkspaces(tables, ownerId) {
  const owned = [];
  let cursor = null;
  while (true) {
    const queries = [
      Query.equal('ownerId', ownerId),
      Query.orderAsc('$id'),
      Query.limit(BATCH_SIZE)
    ];
    if (cursor !== null) queries.push(Query.cursorAfter(cursor));
    const page = await tables.listRows({
      databaseId: DATABASE_ID,
      tableId: TABLES.workspaces,
      queries
    });
    owned.push(...page.rows);
    if (page.rows.length < BATCH_SIZE) break;
    cursor = page.rows[page.rows.length - 1].$id;
  }
  return owned;
}

async function listAllTeamMemberships(adminTeams, teamId) {
  const all = [];
  let cursor = null;
  while (true) {
    const queries = [Query.limit(BATCH_SIZE)];
    if (cursor !== null) queries.push(Query.cursorAfter(cursor));
    const page = await adminTeams.listMemberships({ teamId, queries });
    all.push(...page.memberships);
    if (page.memberships.length < BATCH_SIZE) break;
    cursor = page.memberships[page.memberships.length - 1].$id;
  }
  return all;
}

async function listAllUserMemberships(adminUsers, userId) {
  const all = [];
  let cursor = null;
  while (true) {
    const queries = [Query.limit(BATCH_SIZE)];
    if (cursor !== null) queries.push(Query.cursorAfter(cursor));
    const page = await adminUsers.listMemberships({ userId, queries });
    all.push(...page.memberships);
    if (page.memberships.length < BATCH_SIZE) break;
    cursor = page.memberships[page.memberships.length - 1].$id;
  }
  return all;
}

async function leaveWorkspace(context, body) {
  const { userId, userTables, adminTeams } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);

  const workspace = await loadWorkspace(userTables, workspaceId);
  const page = await adminTeams.listMemberships({
    teamId: workspaceId,
    queries: [Query.equal('userId', userId), Query.limit(1)]
  });
  const membership = page.memberships[0];
  if (membership === undefined) {
    throw new AppError('Membership not found.', 404, 'MEMBERSHIP_NOT_FOUND');
  }

  if (isOwnerMembership(membership, workspace.ownerId)) {
    const allMemberships = await listAllTeamMemberships(adminTeams, workspaceId);
    const otherOwners = allMemberships.filter(
      (item) =>
        item.$id !== membership.$id &&
        item.userId !== userId &&
        item.confirm === true &&
        Array.isArray(item.roles) &&
        item.roles.includes('owner')
    );
    if (otherOwners.length === 0) {
      throw new AppError(
        'The last workspace owner cannot leave. Transfer ownership or delete the workspace first.',
        409,
        'LAST_OWNER_CANNOT_LEAVE'
      );
    }
  }

  await adminTeams.deleteMembership({
    teamId: workspaceId,
    membershipId: membership.$id
  });
}

async function deleteAccount(context) {
  const { userId, tables, adminTeams, adminUsers } = context;

  const ownedWorkspaces = await listAllOwnedWorkspaces(tables, userId);
  const ownedWorkspaceIds = new Set(ownedWorkspaces.map((row) => row.$id));

  for (const workspace of ownedWorkspaces) {
    for (const tableId of CONTENT_TABLES) {
      await deleteAllWorkspaceRows(tables, tableId, workspace.$id);
    }
    await tables.deleteRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.workspaces,
      rowId: workspace.$id
    });
    try {
      await adminTeams.delete({ teamId: workspace.$id });
    } catch (failure) {
      if (failure?.code !== 404) throw failure;
    }
  }

  const memberships = await listAllUserMemberships(adminUsers, userId);
  for (const membership of memberships) {
    if (ownedWorkspaceIds.has(membership.teamId)) continue;
    if (Array.isArray(membership.roles) && membership.roles.includes('owner')) continue;
    try {
      await adminTeams.deleteMembership({
        teamId: membership.teamId,
        membershipId: membership.$id
      });
    } catch (failure) {
      if (failure?.code !== 404) throw failure;
    }
  }

  try {
    await adminUsers.deleteSessions({ userId });
  } catch (failure) {
    if (failure?.code !== 404) throw failure;
  }

  await adminUsers.delete({ userId });
}

async function inviteMember(context, body) {
  const { tables, userTables, adminTeams, adminUsers, userId } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);
  const email = validateEmail(body.email, 'email');
  const role = text(body.role, 'role', 32);
  if (!INVITE_ROLES.has(role)) {
    throw new AppError('Invalid member role.', 400, 'INVALID_ROLE');
  }
  const redirectUrl = validateRedirectUrl(body.redirectUrl, 'redirectUrl');

  const workspace = await loadWorkspace(userTables, workspaceId);
  const actorRole = await requireMemberManager(
    adminTeams,
    userId,
    workspace,
    'You cannot invite members to this workspace.'
  );

  await assertMemberCapacity(
    tables,
    adminTeams,
    adminUsers,
    workspaceId,
    workspace.ownerId
  );

  // Owners invite via their JWT session (userTeams) so Appwrite sends a real
  // invitation email (confirm: false + ?secret=...). Admins aren't Appwrite
  // team owners, so they fall back to adminTeams.
  const inviteClient =
    actorRole === 'owner' && context.userTeams ? context.userTeams : adminTeams;
  await inviteClient.createMembership({
    teamId: workspaceId,
    roles: [role],
    email,
    url: redirectUrl
  });
}

async function updateMemberRole(context, body) {
  const { userTables, adminTeams, userId } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);
  const membershipId = text(body.membershipId, 'membershipId', MAX_ID_LENGTH);
  const role = text(body.role, 'role', 32);

  if (role === 'owner') {
    throw new AppError(
      'Use transferOwnership to assign the owner role.',
      403,
      'CANNOT_ASSIGN_OWNER'
    );
  }
  if (!INVITE_ROLES.has(role)) {
    throw new AppError('Invalid member role.', 400, 'INVALID_ROLE');
  }

  const workspace = await loadWorkspace(userTables, workspaceId);
  await requireMemberManager(
    adminTeams,
    userId,
    workspace,
    'You cannot manage members in this workspace.'
  );

  const membership = await loadMembership(adminTeams, workspaceId, membershipId);
  if (isOwnerMembership(membership, workspace.ownerId)) {
    throw new AppError(
      'The workspace owner role cannot be modified.',
      403,
      'CANNOT_MODIFY_OWNER'
    );
  }

  await adminTeams.updateMembership({
    teamId: workspaceId,
    membershipId,
    roles: [role]
  });
}

async function removeMember(context, body) {
  const { userTables, adminTeams, userId } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);
  const membershipId = text(body.membershipId, 'membershipId', MAX_ID_LENGTH);

  const workspace = await loadWorkspace(userTables, workspaceId);
  await requireMemberManager(
    adminTeams,
    userId,
    workspace,
    'You cannot remove members from this workspace.'
  );

  const membership = await loadMembership(adminTeams, workspaceId, membershipId);
  if (isOwnerMembership(membership, workspace.ownerId)) {
    throw new AppError(
      'The workspace owner cannot be removed.',
      403,
      'CANNOT_REMOVE_OWNER'
    );
  }

  await adminTeams.deleteMembership({ teamId: workspaceId, membershipId });
}

async function resendInvite(context, body) {
  const { tables, userTables, adminTeams, adminUsers, userId } = context;
  const workspaceId = text(body.workspaceId, 'workspaceId', MAX_ID_LENGTH);
  const membershipId = text(body.membershipId, 'membershipId', MAX_ID_LENGTH);
  const email = validateEmail(body.email, 'email');
  const role = text(body.role, 'role', 32);
  if (!INVITE_ROLES.has(role)) {
    throw new AppError('Invalid member role.', 400, 'INVALID_ROLE');
  }
  const redirectUrl = validateRedirectUrl(body.redirectUrl, 'redirectUrl');

  const workspace = await loadWorkspace(userTables, workspaceId);
  const actorRole = await requireMemberManager(
    adminTeams,
    userId,
    workspace,
    'You cannot invite members to this workspace.'
  );

  const membership = await loadMembership(adminTeams, workspaceId, membershipId);
  if (isOwnerMembership(membership, workspace.ownerId)) {
    throw new AppError(
      'Cannot resend an invitation for the workspace owner.',
      403,
      'CANNOT_MODIFY_OWNER'
    );
  }
  if (membership.confirm === true) {
    throw new AppError(
      'This member has already accepted the invitation.',
      400,
      'INVITE_ALREADY_ACCEPTED'
    );
  }

  await assertMemberCapacity(
    tables,
    adminTeams,
    adminUsers,
    workspaceId,
    workspace.ownerId,
    true
  );

  await adminTeams.deleteMembership({ teamId: workspaceId, membershipId });
  const inviteClient =
    actorRole === 'owner' && context.userTeams ? context.userTeams : adminTeams;
  await inviteClient.createMembership({
    teamId: workspaceId,
    roles: [role],
    email,
    url: redirectUrl
  });
}

export async function handleAction(context, body) {
  const action = typeof body.action === 'string' ? body.action : 'import';

  switch (action) {
    case 'import':
      return await importTree(context, body);
    case 'createRow':
      return await createRow(context, body);
    case 'recordTaskProgress':
      return await recordTaskProgress(context, body);
    case 'createWorkspace':
      return await createWorkspace(context, body);
    case 'updateWorkspace':
      return await updateWorkspace(context, body);
    case 'transferOwnership':
      return await transferOwnership(context, body);
    case 'deleteWorkspace':
      await deleteWorkspace(context, body);
      return {};
    case 'leaveWorkspace':
      await leaveWorkspace(context, body);
      return {};
    case 'deleteAccount':
      await deleteAccount(context);
      return {};
    case 'inviteMember':
      await inviteMember(context, body);
      return {};
    case 'updateMemberRole':
      await updateMemberRole(context, body);
      return {};
    case 'removeMember':
      await removeMember(context, body);
      return {};
    case 'resendInvite':
      await resendInvite(context, body);
      return {};
    case 'getPlan':
      return await getPlan(context);
    default:
      throw new AppError('Unknown action.', 400, 'UNKNOWN_ACTION');
  }
}

export default async ({ req, res, error: logError }) => {
  const jwt = req.headers['x-appwrite-user-jwt'];
  if (!jwt) {
    return res.text(
      json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' }),
      401
    );
  }

  const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT;
  const projectId = process.env.APPWRITE_FUNCTION_PROJECT_ID;
  const key = req.headers['x-appwrite-key'];
  if (!endpoint || !projectId || !key) {
    return res.text(
      json({ error: 'Function environment is incomplete.', code: 'INTERNAL_ERROR' }),
      500
    );
  }

  const admin = new Client().setEndpoint(endpoint).setProject(projectId).setKey(key);
  const user = new Client().setEndpoint(endpoint).setProject(projectId).setJWT(jwt);
  const adminTables = new TablesDB(admin);
  const userTables = new TablesDB(user);
  const adminTeams = new Teams(admin);
  const userTeams = new Teams(user);
  const adminUsers = new Users(admin);

  try {
    let actor;
    try {
      actor = await new Account(user).get();
    } catch {
      return res.text(
        json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' }),
        401
      );
    }

    const body = req.bodyJson;
    if (typeof body !== 'object' || body === null) {
      return res.text(
        json({ error: 'Request body must be JSON.', code: 'VALIDATION_ERROR' }),
        400
      );
    }

    const context = {
      actor,
      userId: actor.$id,
      adminUsers,
      userTeams,
      adminTeams,
      tables: adminTables,
      userTables
    };

    const result = await handleAction(context, body);
    return res.text(json({ ok: true, ...result }));
  } catch (failure) {
    logError(failure);
    if (failure instanceof AppError) {
      return res.text(
        json({
          error: failure.message,
          ...(failure.code ? { code: failure.code } : {}),
          ...(failure.params ? { params: failure.params } : {})
        }),
        failure.status
      );
    }
    return res.text(
      json({ error: 'Internal server error.', code: 'INTERNAL_ERROR' }),
      500
    );
  }
};

async function workspaceRole(teams, userId, workspaceId, ownerId) {
  if (ownerId === userId) return 'owner';
  try {
    const page = await teams.listMemberships({
      teamId: workspaceId,
      queries: [Query.equal('userId', userId), Query.limit(1)]
    });
    const membership = page.memberships[0];
    if (membership === undefined || !membership.confirm) return null;
    for (const role of ['owner', 'admin', 'member', 'learner', 'viewer']) {
      if (membership.roles.includes(role)) return role;
    }
    return null;
  } catch (failure) {
    if (failure?.code === 404) return null;
    throw failure;
  }
}
