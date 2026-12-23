import { Client, Query, TablesDB, Teams, Users } from 'node-appwrite';
import webPush from 'web-push';
import {
  applyLastSent,
  buildLearnerActivityNotification,
  buildNotifications,
  getLocalParts,
  shouldSendEvening
} from './logic.js';

const DATABASE_ID = process.env.APPWRITE_DATABASE_ID || 'neurelium';
const TABLES = {
  workspaces: 'workspaces',
  tasks: 'tasks',
  weeklyPoolEntries: 'weekly_pool_entries',
  activityLogs: 'activity_logs',
  pushSubscriptions: 'push_subscriptions'
};
const BATCH_SIZE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

function addDays(isoDate, delta) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function daysBetween(startIso, endIso) {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  return Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / DAY_MS
  );
}

function weekStartFor(isoDate, weekStartsOn = 'monday') {
  const [y, m, d] = isoDate.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const offset = weekStartsOn === 'sunday' ? day : (day + 6) % 7;
  return addDays(isoDate, -offset);
}

async function listAllRows(tables, tableId, baseQueries = []) {
  const all = [];
  let cursor = null;
  while (true) {
    const queries = [...baseQueries, Query.orderAsc('$id'), Query.limit(BATCH_SIZE)];
    if (cursor !== null) queries.push(Query.cursorAfter(cursor));
    const page = await tables.listRows({
      databaseId: DATABASE_ID,
      tableId,
      queries
    });
    all.push(...page.rows);
    if (page.rows.length < BATCH_SIZE) break;
    cursor = page.rows[page.rows.length - 1].$id;
  }
  return all;
}

async function listAllMemberships(teams, teamId) {
  const all = [];
  let cursor = null;
  while (true) {
    const queries = [Query.limit(BATCH_SIZE)];
    if (cursor !== null) queries.push(Query.cursorAfter(cursor));
    const page = await teams.listMemberships({ teamId, queries });
    all.push(...page.memberships);
    if (page.memberships.length < BATCH_SIZE) break;
    cursor = page.memberships[page.memberships.length - 1].$id;
  }
  return all;
}

async function computeWorkspaceMetrics(tables, workspace, todayIso) {
  const weekStart = weekStartFor(todayIso, workspace.weekStartsOn || 'monday');
  const dailyTarget = Number.isInteger(workspace.dailyTargetPercent)
    ? Math.min(100, Math.max(1, workspace.dailyTargetPercent))
    : 15;

  const entries = await listAllRows(tables, TABLES.weeklyPoolEntries, [
    Query.equal('workspaceId', workspace.$id),
    Query.equal('weekStart', weekStart)
  ]);
  if (entries.length === 0) {
    return {
      pace: null,
      streak: { current: 0, longest: 0, todayMet: true },
      dueReviewCount: 0
    };
  }

  const tasks = await listAllRows(tables, TABLES.tasks, [
    Query.equal('workspaceId', workspace.$id)
  ]);
  const dueReviewCount = tasks.filter(
    (task) =>
      task.srEnabled === true &&
      typeof task.srDueDate === 'string' &&
      task.srDueDate !== '' &&
      task.srDueDate <= todayIso
  ).length;
  const weightByTask = new Map(
    tasks.map((task) => [task.$id, typeof task.taskWeight === 'number' ? task.taskWeight : 2])
  );

  const logs = await listAllRows(tables, TABLES.activityLogs, [
    Query.equal('workspaceId', workspace.$id),
    Query.greaterThanEqual('completedDate', weekStart)
  ]);
  const firstDoneByEntry = new Map();
  const firstDoneByTask = new Map();
  for (const log of logs) {
    if (typeof log.completedDate !== 'string') continue;
    if (log.entryId) {
      const prev = firstDoneByEntry.get(log.entryId);
      if (!prev || log.completedDate < prev) firstDoneByEntry.set(log.entryId, log.completedDate);
    }
    if (log.taskId) {
      const prev = firstDoneByTask.get(log.taskId);
      if (!prev || log.completedDate < prev) firstDoneByTask.set(log.taskId, log.completedDate);
    }
  }

  const items = entries.map((entry) => ({
    weight: weightByTask.get(entry.taskId) ?? 2,
    firstDoneDate:
      entry.completedDate ??
      firstDoneByEntry.get(entry.$id) ??
      firstDoneByTask.get(entry.taskId) ??
      null
  }));

  const plannedWeight = items.reduce((sum, item) => sum + item.weight, 0);
  const doneWeight = items.reduce(
    (sum, item) =>
      item.firstDoneDate !== null && daysBetween(item.firstDoneDate, todayIso) >= 0
        ? sum + item.weight
        : sum,
    0
  );

  const offset = daysBetween(weekStart, todayIso);
  const targetPercent = Math.min(100, (offset + 1) * dailyTarget);
  const progressPercent =
    plannedWeight > 0 ? Math.min(100, Math.round((doneWeight / plannedWeight) * 100)) : 0;
  const onTrack = doneWeight * 100 >= targetPercent * plannedWeight;

  const pace =
    plannedWeight > 0
      ? {
          status: onTrack ? 'on-track' : 'behind',
          progressPercent,
          targetPercent,
          gapPercent: onTrack ? 0 : Math.max(0, targetPercent - progressPercent)
        }
      : null;

  let current = 0;
  for (let i = offset; i >= 0; i -= 1) {
    const dayDate = addDays(weekStart, i);
    const dayTarget = Math.min(100, (i + 1) * dailyTarget);
    const dayDone = items.reduce(
      (sum, item) =>
        item.firstDoneDate !== null && daysBetween(item.firstDoneDate, dayDate) >= 0
          ? sum + item.weight
          : sum,
      0
    );
    const met = dayDone * 100 >= dayTarget * plannedWeight;
    if (met) current += 1;
    else if (i < offset) break;
  }

  return {
    pace,
    streak: { current, longest: current, todayMet: onTrack },
    dueReviewCount
  };
}

async function deliverNotification(subscription, notification, tables, logError) {
  const pushTarget = {
    endpoint: subscription.endpoint,
    keys: {
      p256dh: subscription.p256dh,
      auth: subscription.auth
    }
  };
  try {
    await webPush.sendNotification(pushTarget, JSON.stringify(notification));
    return { sent: true, deleted: false };
  } catch (failure) {
    const status = failure?.statusCode ?? failure?.code;
    if (status === 404 || status === 410) {
      await tables
        .deleteRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.pushSubscriptions,
          rowId: subscription.$id
        })
        .catch(() => {});
      return { sent: false, deleted: true };
    }
    logError(`Push delivery failed for ${subscription.$id}: ${failure?.message ?? String(failure)}`);
    return { sent: false, deleted: false };
  }
}

async function handleEventTrigger({ tables, teams, payload, now, logError }) {
  const workspaceId = payload?.workspaceId;
  if (typeof workspaceId !== 'string' || workspaceId === '') {
    return { ok: true, mode: 'event', sent: 0, skipped: 'missing_workspace' };
  }

  const workspace = await tables.getRow({
    databaseId: DATABASE_ID,
    tableId: TABLES.workspaces,
    rowId: workspaceId
  });
  const memberships = await listAllMemberships(teams, workspaceId);
  const managerIds = new Set(
    memberships
      .filter(
        (m) =>
          m.confirm === true &&
          Array.isArray(m.roles) &&
          (m.roles.includes('owner') || m.roles.includes('admin'))
      )
      .map((m) => m.userId)
  );
  if (workspace.ownerId) managerIds.add(workspace.ownerId);

  if (managerIds.size === 0) {
    return { ok: true, mode: 'event', sent: 0 };
  }

  const subscriptions = await listAllRows(tables, TABLES.pushSubscriptions, [
    Query.equal('userId', [...managerIds])
  ]);

  let sent = 0;
  for (const subscription of subscriptions) {
    const notification = buildLearnerActivityNotification({
      subscription,
      workspace,
      actorName: payload.actorName,
      taskName: payload.taskName,
      now
    });
    if (notification === null) continue;

    const delivery = await deliverNotification(subscription, notification, tables, logError);
    if (delivery.sent) {
      sent += 1;
      await tables.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.pushSubscriptions,
        rowId: subscription.$id,
        data: {
          lastSent: applyLastSent(subscription.lastSent, [notification]),
          updatedAt: now.toISOString()
        }
      });
    }
  }

  return { ok: true, mode: 'event', sent };
}

async function handleScheduleTrigger({ tables, teams, users, now, logError }) {
  const subscriptions = await listAllRows(tables, TABLES.pushSubscriptions);
  const metricsCache = new Map();
  let sent = 0;
  let checked = 0;

  for (const subscription of subscriptions) {
    checked += 1;
    if (!shouldSendEvening(subscription, now)) continue;

    const local = getLocalParts(now, subscription.timezone);
    let userMemberships = [];
    try {
      const page = await users.listMemberships({
        userId: subscription.userId,
        queries: [Query.limit(BATCH_SIZE)]
      });
      userMemberships = page.memberships.filter((m) => m.confirm === true);
    } catch (failure) {
      logError(`Failed to list memberships for ${subscription.userId}: ${failure?.message ?? String(failure)}`);
      continue;
    }

    const pendingNotifications = [];
    for (const membership of userMemberships) {
      const workspaceId = membership.teamId;
      let workspace;
      try {
        workspace = await tables.getRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.workspaces,
          rowId: workspaceId
        });
      } catch (failure) {
        if (failure?.code === 404) continue;
        throw failure;
      }

      const role =
        workspace.ownerId === subscription.userId
          ? 'owner'
          : (Array.isArray(membership.roles) && membership.roles[0]) || 'viewer';

      const cacheKey = `${workspaceId}:${local.date}`;
      let metrics = metricsCache.get(cacheKey);
      if (!metrics) {
        const teamMembers = await listAllMemberships(teams, workspaceId);
        const learnerCount = teamMembers.filter(
          (m) => m.confirm === true && Array.isArray(m.roles) && m.roles.includes('learner')
        ).length;
        const computed = await computeWorkspaceMetrics(tables, workspace, local.date);
        metrics = { ...computed, learnerCount };
        metricsCache.set(cacheKey, metrics);
      }

      const built = buildNotifications({
        subscription,
        user: { $id: subscription.userId, role },
        workspace: { ...workspace, learnerCount: metrics.learnerCount, role },
        pace: metrics.pace,
        streak: metrics.streak,
        isSunday: local.dayOfWeek === 0,
        now,
        dueReviewCount: metrics.dueReviewCount ?? 0
      });
      pendingNotifications.push(...built);
    }

    if (pendingNotifications.length === 0) continue;

    const delivered = [];
    let subscriptionDeleted = false;
    for (const notification of pendingNotifications) {
      const result = await deliverNotification(subscription, notification, tables, logError);
      if (result.deleted) {
        subscriptionDeleted = true;
        break;
      }
      if (result.sent) {
        sent += 1;
        delivered.push(notification);
      }
    }

    if (!subscriptionDeleted && delivered.length > 0) {
      await tables.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.pushSubscriptions,
        rowId: subscription.$id,
        data: {
          lastSent: applyLastSent(subscription.lastSent, delivered),
          updatedAt: now.toISOString()
        }
      });
    }
  }

  return { ok: true, mode: 'schedule', checked, sent };
}

function json(body) {
  return JSON.stringify(body);
}

export default async ({ req, res, log, error: logError }) => {
  const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:noreply@neurelium.app';

  if (!vapidPublicKey || !vapidPrivateKey) {
    const message = 'Push notifier is not configured (missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY).';
    log(message);
    return res.text(json({ ok: false, configured: false, reason: message }), 200);
  }

  const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT;
  const projectId = process.env.APPWRITE_FUNCTION_PROJECT_ID;
  const apiKey = process.env.APPWRITE_FUNCTION_API_KEY || req.headers?.['x-appwrite-key'];

  if (!endpoint || !projectId || !apiKey) {
    logError('Push notifier environment is incomplete.');
    return res.text(
      json({ ok: false, error: 'Function environment is incomplete.', code: 'INTERNAL_ERROR' }),
      500
    );
  }

  webPush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
  const tables = new TablesDB(client);
  const teams = new Teams(client);
  const users = new Users(client);
  const now = new Date();

  try {
    const eventHeader = req.headers?.['x-appwrite-event'] || '';
    const isActivityLogCreate =
      typeof eventHeader === 'string' &&
      eventHeader.includes(`.${TABLES.activityLogs}.rows.`) &&
      eventHeader.endsWith('.create');

    const result = isActivityLogCreate
      ? await handleEventTrigger({ tables, teams, payload: req.bodyJson, now, logError })
      : await handleScheduleTrigger({ tables, teams, users, now, logError });

    return res.text(json(result), 200);
  } catch (failure) {
    logError(failure);
    return res.text(
      json({ ok: false, error: 'Notifier execution failed.', code: 'INTERNAL_ERROR' }),
      500
    );
  }
};
