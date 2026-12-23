export const DEFAULT_APPWRITE_DATABASE_ID = 'neurelium';

export const APPWRITE_TABLES = {
  workspaces: 'workspaces',
  categories: 'categories',
  topics: 'topics',
  tasks: 'tasks',
  weeklyPoolEntries: 'weekly_pool_entries',
  activityLogs: 'activity_logs',
  activityEvents: 'activity_events',
  milestones: 'milestones'
} as const;

export const APPWRITE_SYSTEM_TABLES = {
  subscriptions: 'subscriptions'
} as const;

export const APPWRITE_USER_TABLES = {
  pushSubscriptions: 'push_subscriptions'
} as const;

export type AppwriteTableId =
  | (typeof APPWRITE_TABLES)[keyof typeof APPWRITE_TABLES]
  | (typeof APPWRITE_SYSTEM_TABLES)[keyof typeof APPWRITE_SYSTEM_TABLES]
  | (typeof APPWRITE_USER_TABLES)[keyof typeof APPWRITE_USER_TABLES];

export interface AppwriteColumn {
  readonly key: string;
  readonly type: 'varchar' | 'text' | 'double' | 'datetime' | 'boolean' | 'integer';
  readonly size?: number;
  readonly required?: boolean;
  readonly array?: boolean;
  readonly min?: number;
  readonly max?: number;
}

export interface AppwriteIndex {
  readonly key: string;
  readonly type: 'key' | 'unique';
  readonly attributes: readonly string[];
}

export interface AppwriteTableDefinition {
  readonly id: AppwriteTableId;
  readonly name: string;
  readonly columns: readonly AppwriteColumn[];
  readonly indexes: readonly AppwriteIndex[];
}

const id = (key: string): AppwriteColumn => ({
  key,
  type: 'varchar',
  size: 64,
  required: true
});

const optionalId = (key: string): AppwriteColumn => ({
  key,
  type: 'varchar',
  size: 64,
  required: false
});

const name = (key: string, required = true): AppwriteColumn => ({
  key,
  type: 'varchar',
  size: 256,
  required
});

const timestamp = (key: string): AppwriteColumn => ({
  key,
  type: 'datetime',
  required: true
});

const optionalTimestamp = (key: string): AppwriteColumn => ({
  key,
  type: 'datetime',
  required: false
});

const date = (key: string): AppwriteColumn => ({
  key,
  type: 'varchar',
  size: 10,
  required: true
});

const optionalDate = (key: string): AppwriteColumn => ({
  key,
  type: 'varchar',
  size: 10,
  required: false
});

const optionalIcon = (key: string): AppwriteColumn => ({
  key,
  type: 'varchar',
  size: 32,
  required: false
});

const optionalColor = (key: string): AppwriteColumn => ({
  key,
  type: 'varchar',
  size: 24,
  required: false
});

const note = (key: string): AppwriteColumn => ({
  key,
  type: 'text',
  required: false
});

const number = (key: string): AppwriteColumn => ({
  key,
  type: 'double',
  required: true
});

const keyIndex = (key: string, ...attributes: string[]): AppwriteIndex => ({
  key,
  type: 'key',
  attributes
});

export const APPWRITE_SCHEMA: readonly AppwriteTableDefinition[] = [
  {
    id: APPWRITE_TABLES.workspaces,
    name: 'Workspaces',
    columns: [
      name('name'),
      id('ownerId'),
      { key: 'weekStartsOn', type: 'varchar', size: 16, required: false },
      { key: 'categoryOverrideMode', type: 'varchar', size: 16, required: false },
      { key: 'dailyTargetPercent', type: 'integer', required: false },
      { key: 'dailyCapacityWeekday', type: 'integer', required: false, min: 15, max: 1440 },
      { key: 'dailyCapacityWeekend', type: 'integer', required: false, min: 0, max: 1440 },
      { key: 'restDays', type: 'varchar', size: 32, required: false },
      { key: 'holidayDates', type: 'text', required: false },
      { key: 'frozenDates', type: 'text', required: false },
      { key: 'streakFreezesRemaining', type: 'integer', required: false, min: 0, max: 10 },
      optionalId('inboxTopicId'),
      { key: 'simpleMode', type: 'boolean', required: false },
      timestamp('createdAt'),
      timestamp('updatedAt')
    ],
    indexes: [keyIndex('idx_owner', 'ownerId')]
  },
  {
    id: APPWRITE_TABLES.categories,
    name: 'Categories',
    columns: [
      id('workspaceId'),
      optionalId('parentId'),
      name('name'),
      optionalIcon('icon'),
      optionalColor('color'),
      number('importanceWeight'),
      { key: 'statusOverride', type: 'varchar', size: 16, required: false },
      timestamp('createdAt'),
      timestamp('updatedAt')
    ],
    indexes: [
      keyIndex('idx_workspace', 'workspaceId'),
      keyIndex('idx_parent', 'parentId'),
      keyIndex('idx_workspace_parent', 'workspaceId', 'parentId')
    ]
  },
  {
    id: APPWRITE_TABLES.topics,
    name: 'Topics',
    columns: [
      id('workspaceId'),
      id('categoryId'),
      name('name'),
      timestamp('createdAt'),
      timestamp('updatedAt')
    ],
    indexes: [
      keyIndex('idx_workspace', 'workspaceId'),
      keyIndex('idx_category', 'categoryId'),
      keyIndex('idx_workspace_category', 'workspaceId', 'categoryId')
    ]
  },
  {
    id: APPWRITE_TABLES.tasks,
    name: 'Tasks',
    columns: [
      id('workspaceId'),
      id('topicId'),
      name('title'),
      optionalIcon('icon'),
      number('taskWeight'),
      { key: 'status', type: 'varchar', size: 16, required: false },
      optionalTimestamp('statusChangedAt'),
      optionalDate('doneDate'),
      { key: 'estimatedMinutes', type: 'integer', required: false, min: 1, max: 1440 },
      { key: 'recurrenceRule', type: 'varchar', size: 128, required: false },
      { key: 'srEnabled', type: 'boolean', required: false },
      { key: 'srStage', type: 'integer', required: false, min: 0, max: 100 },
      { key: 'srIntervalDays', type: 'integer', required: false, min: 0, max: 3650 },
      optionalDate('srDueDate'),
      { key: 'difficulty', type: 'varchar', size: 16, required: false },
      { key: 'contextBookmark', type: 'varchar', size: 512, required: false },
      { key: 'subtasks', type: 'text', required: false },
      { key: 'studyLinks', type: 'text', required: false },
      timestamp('createdAt'),
      timestamp('updatedAt')
    ],
    indexes: [
      keyIndex('idx_workspace', 'workspaceId'),
      keyIndex('idx_topic', 'topicId'),
      keyIndex('idx_workspace_topic', 'workspaceId', 'topicId'),
      keyIndex('idx_workspace_status', 'workspaceId', 'status'),
      keyIndex('idx_workspace_sr_due', 'workspaceId', 'srDueDate')
    ]
  },
  {
    id: APPWRITE_TABLES.weeklyPoolEntries,
    name: 'Weekly pool entries',
    columns: [
      id('workspaceId'),
      id('taskId'),
      date('weekStart'),
      { key: 'status', type: 'varchar', size: 16, required: false },
      optionalDate('completedDate'),
      optionalDate('plannedDate'),
      { key: 'kind', type: 'varchar', size: 16, required: false },
      timestamp('createdAt')
    ],
    indexes: [
      keyIndex('idx_workspace_week', 'workspaceId', 'weekStart'),
      keyIndex('idx_task', 'taskId'),
      keyIndex('idx_workspace_task', 'workspaceId', 'taskId'),
      keyIndex('idx_workspace_planned', 'workspaceId', 'plannedDate')
    ]
  },
  {
    id: APPWRITE_TABLES.activityLogs,
    name: 'Activity logs',
    columns: [
      id('workspaceId'),
      id('taskId'),
      optionalId('entryId'),
      date('completedDate'),
      { key: 'durationMinutes', type: 'integer', required: false, min: 1, max: 1440 },
      note('note'),
      { key: 'difficultyRating', type: 'varchar', size: 16, required: false },
      { key: 'sessionKind', type: 'varchar', size: 16, required: false },
      { key: 'bookmarkSnapshot', type: 'varchar', size: 512, required: false },
      name('taskName', false),
      name('topicName', false),
      name('categoryName', false),
      timestamp('createdAt')
    ],
    indexes: [
      keyIndex('idx_workspace_date', 'workspaceId', 'completedDate'),
      keyIndex('idx_workspace_date_created', 'workspaceId', 'completedDate', 'createdAt'),
      keyIndex('idx_task', 'taskId'),
      keyIndex('idx_workspace_task', 'workspaceId', 'taskId'),
      keyIndex('idx_workspace_entry', 'workspaceId', 'entryId')
    ]
  },
  {
    id: APPWRITE_TABLES.activityEvents,
    name: 'Activity events',
    columns: [
      id('workspaceId'),
      id('actorId'),
      name('actorName'),
      { key: 'action', type: 'varchar', size: 32, required: true },
      { key: 'entityType', type: 'varchar', size: 32, required: true },
      { key: 'entityId', type: 'varchar', size: 256, required: true },
      name('entityName'),
      { key: 'contextName', type: 'varchar', size: 512, required: false },
      note('detail'),
      timestamp('createdAt')
    ],
    indexes: [
      keyIndex('idx_workspace_created', 'workspaceId', 'createdAt'),
      keyIndex('idx_workspace_action_created', 'workspaceId', 'action', 'createdAt'),
      keyIndex('idx_entity', 'entityType', 'entityId')
    ]
  },
  {
    id: APPWRITE_TABLES.milestones,
    name: 'Milestones',
    columns: [
      id('workspaceId'),
      name('title'),
      name('scopeKind'),
      id('scopeId'),
      number('targetPercentage'),
      date('dueDate'),
      optionalDate('startDate'),
      { key: 'status', type: 'varchar', size: 16, required: false },
      timestamp('createdAt'),
      timestamp('updatedAt')
    ],
    indexes: [
      keyIndex('idx_workspace', 'workspaceId'),
      keyIndex('idx_workspace_due', 'workspaceId', 'dueDate'),
      keyIndex('idx_workspace_status', 'workspaceId', 'status')
    ]
  },
  {
    id: APPWRITE_SYSTEM_TABLES.subscriptions,
    name: 'Subscriptions',
    columns: [
      id('userId'),
      { key: 'plan', type: 'varchar', size: 16, required: true },
      { key: 'status', type: 'varchar', size: 16, required: true },
      timestamp('currentPeriodEnd'),
      { key: 'provider', type: 'varchar', size: 32, required: false },
      { key: 'providerSubscriptionId', type: 'varchar', size: 128, required: false }
    ],
    indexes: [keyIndex('idx_user', 'userId')]
  }
];

export const APPWRITE_USER_SCHEMA: readonly AppwriteTableDefinition[] = [
  {
    id: APPWRITE_USER_TABLES.pushSubscriptions,
    name: 'Push subscriptions',
    columns: [
      id('userId'),
      { key: 'endpoint', type: 'varchar', size: 1024, required: true },
      { key: 'p256dh', type: 'varchar', size: 256, required: true },
      { key: 'auth', type: 'varchar', size: 256, required: true },
      { key: 'timezone', type: 'varchar', size: 64, required: true },
      { key: 'eveningTime', type: 'varchar', size: 16, required: true },
      { key: 'types', type: 'varchar', size: 512, required: true },
      { key: 'lastSent', type: 'text', required: false },
      timestamp('createdAt'),
      timestamp('updatedAt')
    ],
    indexes: [keyIndex('idx_user', 'userId')]
  }
];
