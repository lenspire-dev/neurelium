import { afterEach, describe, expect, test } from 'bun:test';
import {
  AppError,
  contentPermissions,
  countTreeRows,
  handleAction,
  isoDate,
  parseCategory,
  validateEmail,
  validateRedirectUrl,
  workspacePermissions
} from './main.js';

function createContext(overrides = {}) {
  const calls = {
    createRow: [],
    updateRow: [],
    deleteRow: [],
    createRows: [],
    userTeamCreate: [],
    adminTeamCreateMembership: [],
    adminTeamUpdateMembership: [],
    adminTeamDeleteMembership: [],
    adminTeamDelete: [],
    adminTeamUpdateName: []
  };

  const workspace = overrides.workspace ?? {
    $id: 'ws-1',
    name: 'My Workspace',
    ownerId: 'owner-1',
    weekStartsOn: 'monday',
    categoryOverrideMode: 'any',
    dailyTargetPercent: 15
  };

  const memberships = overrides.memberships ?? [
    { $id: 'mem-owner', userId: 'owner-1', roles: ['owner'], confirm: true },
    { $id: 'mem-admin', userId: 'admin-1', roles: ['admin'], confirm: true },
    { $id: 'mem-learner', userId: 'learner-1', roles: ['learner'], confirm: true },
    { $id: 'mem-viewer', userId: 'viewer-1', roles: ['viewer'], confirm: true },
    { $id: 'mem-pending', userId: 'pending-1', roles: ['member'], confirm: false }
  ];

  const rowsByTable = overrides.rowsByTable ?? {
    tasks: [{ $id: 'task-1', workspaceId: 'ws-1', title: 'Task 1', status: 'todo' }],
    categories: [{ $id: 'cat-1', workspaceId: 'ws-1', name: 'Cat 1' }],
    topics: [{ $id: 'top-1', workspaceId: 'ws-1', categoryId: 'cat-1', name: 'Top 1' }],
    weekly_pool_entries: [],
    activity_logs: [],
    activity_events: [],
    milestones: []
  };

  const userLabels = overrides.userLabels ?? {
    'owner-1': ['planteam'],
    'admin-1': ['planpro'],
    'free-1': []
  };

  const tables = {
    async listRows({ tableId, queries = [] }) {
      if (tableId === 'subscriptions') return { rows: [], total: 0 };
      if (tableId === 'workspaces') {
        const ownerQuery = queries.find((q) => q.includes('ownerId'));
        const rows = ownerQuery && ownerQuery.includes('free-1')
          ? [{ $id: 'other-ws', ownerId: 'free-1' }]
          : [workspace];
        return { rows, total: rows.length };
      }
      const list = rowsByTable[tableId] ?? [];
      return { rows: list.slice(0, 100), total: list.length };
    },
    async getRow({ tableId, rowId }) {
      if (tableId === 'workspaces') {
        if (rowId === workspace.$id) return workspace;
        throw { code: 404 };
      }
      const found = (rowsByTable[tableId] ?? []).find((r) => r.$id === rowId);
      if (!found) throw { code: 404 };
      return found;
    },
    async createRow(params) {
      calls.createRow.push(params);
      return { $id: params.rowId, $permissions: params.permissions, ...params.data };
    },
    async updateRow(params) {
      calls.updateRow.push(params);
      return { $id: params.rowId, ...params.data };
    },
    async deleteRow(params) {
      calls.deleteRow.push(params);
      const list = rowsByTable[params.tableId];
      if (list) {
        rowsByTable[params.tableId] = list.filter((r) => r.$id !== params.rowId);
      }
      return {};
    },
    async createTransaction() {
      return { $id: 'tx-1' };
    },
    async createRows(params) {
      calls.createRows.push(params);
      return {};
    },
    async updateTransaction() {
      return {};
    }
  };

  const adminTeams = {
    async listMemberships({ queries = [] }) {
      const userIdMatch = queries.find((q) => q.includes('userId'));
      if (userIdMatch) {
        const matched = memberships.filter((m) => userIdMatch.includes(`"${m.userId}"`));
        return { memberships: matched, total: matched.length };
      }
      return { memberships, total: memberships.length };
    },
    async getMembership({ membershipId }) {
      const found = memberships.find((m) => m.$id === membershipId);
      if (!found) throw { code: 404 };
      return found;
    },
    async createMembership(params) {
      calls.adminTeamCreateMembership.push(params);
      return { $id: 'mem-new', ...params };
    },
    async updateMembership(params) {
      calls.adminTeamUpdateMembership.push(params);
      return { $id: params.membershipId, roles: params.roles };
    },
    async deleteMembership(params) {
      calls.adminTeamDeleteMembership.push(params);
      return {};
    },
    async delete(params) {
      calls.adminTeamDelete.push(params);
      return {};
    },
    async updateName(params) {
      calls.adminTeamUpdateName.push(params);
      return {};
    }
  };

  const userTeams = {
    async create(params) {
      calls.userTeamCreate.push(params);
      return { $id: params.teamId };
    },
    async delete() {
      return {};
    }
  };

  const adminUsers = {
    async get({ userId }) {
      return { $id: userId, labels: userLabels[userId] ?? [] };
    }
  };

  const actorId = overrides.userId ?? 'owner-1';
  const context = {
    actor: { $id: actorId, name: 'Test User', email: 'test@example.com' },
    userId: actorId,
    tables,
    userTables: tables,
    adminTeams,
    userTeams,
    adminUsers
  };

  return { context, calls };
}

describe('permissions (G-01, G-02, G-04, G-10)', () => {
  test('workspacePermissions uses only team roles and denies admin update', () => {
    const perms = workspacePermissions('ws-1');
    expect(perms).toContain('read("team:ws-1")');
    expect(perms).toContain('update("team:ws-1/owner")');
    expect(perms).toContain('delete("team:ws-1/owner")');
    expect(perms.some((p) => p.includes('admin'))).toBe(false);
    expect(perms.some((p) => p.includes('user:'))).toBe(false);
  });

  test('contentPermissions removes Role.user and makes activity_events append-only', () => {
    const taskPerms = contentPermissions('ws-1', 'tasks');
    expect(taskPerms.some((p) => p.includes('user:'))).toBe(false);
    expect(taskPerms).toContain('read("team:ws-1")');
    expect(taskPerms).toContain('update("team:ws-1/owner")');
    expect(taskPerms).not.toContain('update("team:ws-1/learner")');

    const eventPerms = contentPermissions('ws-1', 'activity_events');
    expect(eventPerms).toEqual(['read("team:ws-1")']);
  });

  test('importTree assigns table-specific permissions', async () => {
    const { context, calls } = createContext();
    await handleAction(context, {
      action: 'import',
      workspaceId: 'ws-1',
      tree: {
        name: 'Root',
        topics: [{ name: 'Topic', tasks: [{ title: 'Task' }] }],
        subcategories: []
      }
    });

    const byTable = Object.fromEntries(calls.createRows.map((c) => [c.tableId, c.rows[0]]));
    expect(byTable.categories.$permissions).toEqual(contentPermissions('ws-1', 'categories'));
    expect(byTable.topics.$permissions).toEqual(contentPermissions('ws-1', 'topics'));
    expect(byTable.tasks.$permissions).toEqual(contentPermissions('ws-1', 'tasks'));
    expect(byTable.activity_events.$permissions).toEqual(['read("team:ws-1")']);
  });

  test('createWorkspace omits custom roles from userTeams.create and rejects unknown keys', async () => {
    const { context, calls } = createContext({
      workspace: { $id: 'other', ownerId: 'someone-else' }
    });
    await handleAction(context, {
      action: 'createWorkspace',
      workspaceId: 'ws-new',
      data: { name: 'New WS' }
    });
    expect(calls.userTeamCreate[0]).toEqual({ teamId: 'ws-new', name: 'New WS' });
    expect(calls.createRow[0].permissions).toEqual(workspacePermissions('ws-new'));

    await expect(
      handleAction(context, {
        action: 'createWorkspace',
        workspaceId: 'ws-bad',
        data: { name: 'Bad', ownerId: 'hacked' }
      })
    ).rejects.toThrow(/not allowed/);
  });
});

describe('validation (G-05, G-06, G-07, G-08)', () => {
  const originalOrigins = process.env.APP_ALLOWED_ORIGINS;

  afterEach(() => {
    if (originalOrigins === undefined) delete process.env.APP_ALLOWED_ORIGINS;
    else process.env.APP_ALLOWED_ORIGINS = originalOrigins;
  });

  test('validateRedirectUrl checks path, scheme, and APP_ALLOWED_ORIGINS', () => {
    delete process.env.APP_ALLOWED_ORIGINS;
    expect(validateRedirectUrl('https://app.neurelium.com/accept-invite')).toBe(
      'https://app.neurelium.com/accept-invite'
    );
    expect(validateRedirectUrl('http://localhost:5173/accept-invite')).toBe(
      'http://localhost:5173/accept-invite'
    );
    expect(validateRedirectUrl('http://tauri.localhost/accept-invite')).toBe(
      'http://tauri.localhost/accept-invite'
    );
    expect(validateRedirectUrl('tauri://localhost/accept-invite')).toBe(
      'tauri://localhost/accept-invite'
    );
    expect(() => validateRedirectUrl('https://app.neurelium.com/other')).toThrow(AppError);
    expect(() => validateRedirectUrl('http://evil.com/accept-invite')).toThrow(AppError);

    process.env.APP_ALLOWED_ORIGINS = 'https://allowed.example,http://localhost:5173';
    expect(validateRedirectUrl('https://allowed.example/accept-invite')).toBe(
      'https://allowed.example/accept-invite'
    );
    try {
      validateRedirectUrl('https://evil.example/accept-invite');
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect(error.code).toBe('INVALID_REDIRECT_URL');
    }
  });

  test('validateEmail accepts valid emails and rejects invalid ones', () => {
    expect(validateEmail('user@example.com')).toBe('user@example.com');
    expect(() => validateEmail('not-an-email')).toThrow(AppError);
    expect(() => validateEmail(`${'a'.repeat(250)}@b.com`)).toThrow(AppError);
  });

  test('isoDate rejects impossible calendar dates', () => {
    expect(isoDate('2024-02-29', 'date')).toBe('2024-02-29');
    expect(() => isoDate('2026-02-29', 'date')).toThrow(AppError);
    expect(() => isoDate('2026-02-31', 'date')).toThrow(AppError);
  });

  test('parseCategory and countTreeRows enforce MAX_DEPTH and early maxRows exit', () => {
    let deep = { name: 'leaf', topics: [], subcategories: [] };
    for (let i = 0; i < 16; i += 1) {
      deep = { name: `level-${i}`, topics: [], subcategories: [deep] };
    }
    expect(() => parseCategory(deep, 'category')).toThrow(/depth 15/);
    expect(() => countTreeRows(deep)).toThrow(/depth 15/);

    const wide = {
      name: 'Root',
      topics: [{ name: 'T1', tasks: [{ title: '1' }, { title: '2' }, { title: '3' }] }],
      subcategories: []
    };
    try {
      parseCategory(wide, 'category', 0, { rows: 0 }, 3, 'free');
      throw new Error('should have thrown');
    } catch (error) {
      expect(error.code).toBe('PLAN_LIMIT_IMPORT_ROWS');
      expect(error.params).toEqual({ plan: 'free', limit: 3 });
    }
  });

  test('createRow enforces activity_events rules and server timestamps', async () => {
    const { context: ownerCtx, calls: ownerCalls } = createContext({ userId: 'owner-1' });
    await expect(
      handleAction(ownerCtx, {
        action: 'createRow',
        tableId: 'activity_events',
        rowId: 'ev-1',
        data: {
          workspaceId: 'ws-1',
          action: 'imported',
          entityType: 'import',
          entityId: 'x',
          entityName: 'x'
        }
      })
    ).rejects.toThrow(/Import activity events/);

    const { context: learnerCtx } = createContext({ userId: 'learner-1' });
    await expect(
      handleAction(learnerCtx, {
        action: 'createRow',
        tableId: 'activity_events',
        rowId: 'ev-2',
        data: {
          workspaceId: 'ws-1',
          action: 'created',
          entityType: 'task',
          entityId: 't-1',
          entityName: 'Task'
        }
      })
    ).rejects.toThrow(/Learners cannot record/);

    await handleAction(learnerCtx, {
      action: 'createRow',
      tableId: 'activity_events',
      rowId: 'ev-3',
      data: {
        workspaceId: 'ws-1',
        action: 'completed',
        entityType: 'task',
        entityId: 't-1',
        entityName: 'Task',
        createdAt: '1999-01-01T00:00:00.000Z'
      }
    });

    await handleAction(ownerCtx, {
      action: 'createRow',
      tableId: 'tasks',
      rowId: 't-new',
      data: {
        workspaceId: 'ws-1',
        topicId: 'top-1',
        title: 'Fresh Task',
        createdAt: '1999-01-01T00:00:00.000Z',
        updatedAt: '1999-01-01T00:00:00.000Z'
      }
    });
    expect(ownerCalls.createRow[0].data.createdAt).not.toBe('1999-01-01T00:00:00.000Z');
    expect(ownerCalls.createRow[0].data.updatedAt).not.toBe('1999-01-01T00:00:00.000Z');
  });
});

describe('new server actions', () => {
  test('recordTaskProgress lets learner update only progress fields and blocks viewer', async () => {
    const { context: learnerCtx, calls } = createContext({ userId: 'learner-1' });
    await handleAction(learnerCtx, {
      action: 'recordTaskProgress',
      workspaceId: 'ws-1',
      taskId: 'task-1',
      status: 'done',
      doneDate: '2026-12-21'
    });
    expect(Object.keys(calls.updateRow[0].data).sort()).toEqual([
      'doneDate',
      'status',
      'statusChangedAt',
      'updatedAt'
    ]);

    const { context: viewerCtx } = createContext({ userId: 'viewer-1' });
    await expect(
      handleAction(viewerCtx, {
        action: 'recordTaskProgress',
        workspaceId: 'ws-1',
        taskId: 'task-1',
        status: 'done',
        doneDate: '2026-12-21'
      })
    ).rejects.toThrow(/cannot record/);
  });

  test('updateWorkspace is owner-only and rejects ownerId mutation', async () => {
    const { context: adminCtx } = createContext({ userId: 'admin-1' });
    await expect(
      handleAction(adminCtx, {
        action: 'updateWorkspace',
        workspaceId: 'ws-1',
        data: { name: 'Hacked' }
      })
    ).rejects.toThrow(/Only the workspace owner/);

    const { context: ownerCtx, calls } = createContext({ userId: 'owner-1' });
    await expect(
      handleAction(ownerCtx, {
        action: 'updateWorkspace',
        workspaceId: 'ws-1',
        data: { ownerId: 'admin-1' }
      })
    ).rejects.toThrow(/not allowed/);

    await handleAction(ownerCtx, {
      action: 'updateWorkspace',
      workspaceId: 'ws-1',
      data: { name: 'Renamed', dailyTargetPercent: 25 }
    });
    expect(calls.updateRow[0].data.name).toBe('Renamed');
    expect(calls.updateRow[0].data.dailyTargetPercent).toBe(25);
    expect(calls.adminTeamUpdateName[0]).toEqual({ teamId: 'ws-1', name: 'Renamed' });
  });

  test('transferOwnership checks confirm and target ownedWorkspaces limit', async () => {
    const { context: ownerCtx, calls } = createContext({ userId: 'owner-1' });
    await expect(
      handleAction(ownerCtx, {
        action: 'transferOwnership',
        workspaceId: 'ws-1',
        newOwnerId: 'pending-1'
      })
    ).rejects.toThrow(/confirmed member/);

    const { context: limitCtx } = createContext({
      userId: 'owner-1',
      memberships: [
        { $id: 'mem-owner', userId: 'owner-1', roles: ['owner'], confirm: true },
        { $id: 'mem-free', userId: 'free-1', roles: ['admin'], confirm: true }
      ]
    });
    try {
      await handleAction(limitCtx, {
        action: 'transferOwnership',
        workspaceId: 'ws-1',
        newOwnerId: 'free-1'
      });
      throw new Error('should have thrown');
    } catch (error) {
      expect(error.code).toBe('PLAN_LIMIT_WORKSPACES');
      expect(error.params).toEqual({ plan: 'free', limit: 1 });
    }

    await handleAction(ownerCtx, {
      action: 'transferOwnership',
      workspaceId: 'ws-1',
      newOwnerId: 'admin-1'
    });
    expect(calls.adminTeamUpdateMembership).toEqual([
      { teamId: 'ws-1', membershipId: 'mem-admin', roles: ['owner'] },
      { teamId: 'ws-1', membershipId: 'mem-owner', roles: ['admin'] }
    ]);
    expect(calls.updateRow[0].data.ownerId).toBe('admin-1');
  });

  test('deleteWorkspace is owner-only and deletes all content rows, workspace, and team', async () => {
    const { context: adminCtx } = createContext({ userId: 'admin-1' });
    await expect(
      handleAction(adminCtx, { action: 'deleteWorkspace', workspaceId: 'ws-1' })
    ).rejects.toThrow(/Only the workspace owner/);

    const { context: ownerCtx, calls } = createContext({ userId: 'owner-1' });
    await handleAction(ownerCtx, { action: 'deleteWorkspace', workspaceId: 'ws-1' });
    expect(calls.deleteRow.some((c) => c.tableId === 'tasks' && c.rowId === 'task-1')).toBe(true);
    expect(calls.deleteRow.some((c) => c.tableId === 'workspaces' && c.rowId === 'ws-1')).toBe(true);
    expect(calls.adminTeamDelete[0]).toEqual({ teamId: 'ws-1' });
  });

  test('admin can invite, update role, remove, and resendInvite, but never touch owner', async () => {
    const { context: adminCtx, calls } = createContext({ userId: 'admin-1' });

    await handleAction(adminCtx, {
      action: 'inviteMember',
      workspaceId: 'ws-1',
      email: 'new@example.com',
      role: 'learner',
      redirectUrl: 'https://app.neurelium.com/accept-invite'
    });
    expect(calls.adminTeamCreateMembership[0]).toEqual({
      teamId: 'ws-1',
      roles: ['learner'],
      email: 'new@example.com',
      url: 'https://app.neurelium.com/accept-invite'
    });

    await expect(
      handleAction(adminCtx, {
        action: 'updateMemberRole',
        workspaceId: 'ws-1',
        membershipId: 'mem-learner',
        role: 'owner'
      })
    ).rejects.toThrow(/transferOwnership/);

    await expect(
      handleAction(adminCtx, {
        action: 'updateMemberRole',
        workspaceId: 'ws-1',
        membershipId: 'mem-owner',
        role: 'viewer'
      })
    ).rejects.toThrow(/owner role cannot be modified/);

    await expect(
      handleAction(adminCtx, {
        action: 'removeMember',
        workspaceId: 'ws-1',
        membershipId: 'mem-owner'
      })
    ).rejects.toThrow(/owner cannot be removed/);

    await handleAction(adminCtx, {
      action: 'updateMemberRole',
      workspaceId: 'ws-1',
      membershipId: 'mem-learner',
      role: 'member'
    });
    expect(calls.adminTeamUpdateMembership[0]).toEqual({
      teamId: 'ws-1',
      membershipId: 'mem-learner',
      roles: ['member']
    });

    await handleAction(adminCtx, {
      action: 'removeMember',
      workspaceId: 'ws-1',
      membershipId: 'mem-viewer'
    });
    expect(calls.adminTeamDeleteMembership[0]).toEqual({
      teamId: 'ws-1',
      membershipId: 'mem-viewer'
    });

    await expect(
      handleAction(adminCtx, {
        action: 'resendInvite',
        workspaceId: 'ws-1',
        membershipId: 'mem-learner',
        email: 'learner@example.com',
        role: 'learner',
        redirectUrl: 'https://app.neurelium.com/accept-invite'
      })
    ).rejects.toThrow(/already accepted/);

    await handleAction(adminCtx, {
      action: 'resendInvite',
      workspaceId: 'ws-1',
      membershipId: 'mem-pending',
      email: 'pending@example.com',
      role: 'member',
      redirectUrl: 'https://app.neurelium.com/accept-invite'
    });
    expect(calls.adminTeamDeleteMembership[1]).toEqual({
      teamId: 'ws-1',
      membershipId: 'mem-pending'
    });
    expect(calls.adminTeamCreateMembership[1]).toEqual({
      teamId: 'ws-1',
      roles: ['member'],
      email: 'pending@example.com',
      url: 'https://app.neurelium.com/accept-invite'
    });
  });
});
