export const NOTIFICATION_TYPES = [
  'behind',
  'streak',
  'week_close',
  'learner_activity',
  'learner_behind',
  'spaced_repetition',
  'daily_checkin'
];

const NOTIFICATION_TYPE_SET = new Set(NOTIFICATION_TYPES);
export const EVENING_WINDOW_MINUTES = 15;
export const LEARNER_ACTIVITY_THROTTLE_MS = 60 * 60 * 1000;

const WEEKDAY_INDEX = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
};

function toDate(value) {
  if (value instanceof Date) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function parseLastSent(value) {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return { ...value };
  }
  if (typeof value !== 'string' || value.trim() === '') return {};
  try {
    const parsed = JSON.parse(value);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ...parsed };
    }
  } catch {
    return {};
  }
  return {};
}

export function parseEnabledTypes(value) {
  const result = new Set();
  let raw = value;
  if (typeof raw === 'string') {
    if (raw.trim() === '') return result;
    try {
      raw = JSON.parse(raw);
    } catch {
      return result;
    }
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && NOTIFICATION_TYPE_SET.has(item)) {
        result.add(item);
      }
    }
    return result;
  }
  if (raw !== null && typeof raw === 'object') {
    for (const [key, enabled] of Object.entries(raw)) {
      if (enabled === true && NOTIFICATION_TYPE_SET.has(key)) {
        result.add(key);
      }
    }
  }
  return result;
}

export function parseEveningTime(eveningTime) {
  if (typeof eveningTime !== 'string') return null;
  const match = eveningTime.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function getLocalParts(now, timezone = 'UTC') {
  const instant = toDate(now);
  let safeZone = typeof timezone === 'string' && timezone.trim() !== '' ? timezone.trim() : 'UTC';
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: safeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      weekday: 'short'
    });
  } catch {
    safeZone = 'UTC';
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: safeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      weekday: 'short'
    });
  }

  const parts = {};
  for (const part of formatter.formatToParts(instant)) {
    parts[part.type] = part.value;
  }
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: hour * 60 + minute,
    dayOfWeek: WEEKDAY_INDEX[parts.weekday] ?? instant.getUTCDay(),
    timezone: safeZone
  };
}

export function shouldSendEvening(subscription, now, windowMinutes = EVENING_WINDOW_MINUTES) {
  const targetMinutes = parseEveningTime(subscription?.eveningTime);
  if (targetMinutes === null) return false;
  const local = getLocalParts(now, subscription?.timezone);
  return local.minutes >= targetMinutes && local.minutes < targetMinutes + windowMinutes;
}

export function isSentOnDate(lastSent, key, dateStr) {
  const map = parseLastSent(lastSent);
  const previous = map[key];
  if (typeof previous !== 'string') return false;
  return previous === dateStr || previous.startsWith(`${dateStr}T`);
}

export function canSendLearnerActivity(
  lastSent,
  key,
  now,
  throttleMs = LEARNER_ACTIVITY_THROTTLE_MS
) {
  const map = parseLastSent(lastSent);
  const previous = map[key];
  if (typeof previous !== 'string' || previous.trim() === '') return true;
  const prevMs = Date.parse(previous);
  if (Number.isNaN(prevMs)) return true;
  const nowMs = toDate(now).getTime();
  return nowMs - prevMs >= throttleMs;
}

function workspaceKey(type, workspace) {
  const workspaceId = workspace?.$id ?? workspace?.id ?? 'default';
  return `${type}:${workspaceId}`;
}

function workspaceUrl(workspace) {
  if (typeof workspace?.url === 'string' && workspace.url.trim() !== '') {
    return workspace.url;
  }
  const workspaceId = workspace?.$id ?? workspace?.id;
  return workspaceId ? `/w/${workspaceId}` : '/';
}

export function buildLearnerActivityNotification({
  subscription,
  workspace,
  actorName,
  taskName,
  now
}) {
  const enabled = parseEnabledTypes(subscription?.types);
  if (!enabled.has('learner_activity')) return null;

  const dedupKey = workspaceKey('learner_activity', workspace);
  if (!canSendLearnerActivity(subscription?.lastSent, dedupKey, now)) {
    return null;
  }

  const wsName = workspace?.name || 'Workspace';
  const who = typeof actorName === 'string' && actorName.trim() !== '' ? actorName.trim() : 'A learner';
  const what = typeof taskName === 'string' && taskName.trim() !== '' ? `"${taskName.trim()}"` : 'a task';

  return {
    type: 'learner_activity',
    types: ['learner_activity'],
    dedupKey,
    dedupKeys: [dedupKey],
    dedupValue: toDate(now).toISOString(),
    title: wsName,
    body: `${who} completed ${what}.`,
    tag: dedupKey,
    url: workspaceUrl(workspace)
  };
}

function parseArrayField(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || value.trim() === '') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isRestOrFrozenDay(workspace, localDate, dayOfWeek) {
  const restDays = parseArrayField(workspace?.restDays);
  if (restDays.includes(dayOfWeek)) return true;
  const frozenDates = parseArrayField(workspace?.frozenDates);
  if (frozenDates.includes(localDate)) return true;
  return false;
}

export function buildNotifications({
  subscription,
  user,
  workspace,
  pace,
  streak,
  isSunday,
  now,
  activityEvent = null,
  dueReviewCount = 0
}) {
  const local = getLocalParts(now, subscription?.timezone);
  const enabled = parseEnabledTypes(subscription?.types);
  const lastSent = parseLastSent(subscription?.lastSent);
  const wsName = workspace?.name || 'Workspace';
  const url = workspaceUrl(workspace);
  const notifications = [];

  const behindKey = workspaceKey('behind', workspace);
  const streakKey = workspaceKey('streak', workspace);
  const weekCloseKey = workspaceKey('week_close', workspace);
  const learnerBehindKey = workspaceKey('learner_behind', workspace);
  const srKey = workspaceKey('spaced_repetition', workspace);

  const restOrFrozen = isRestOrFrozenDay(workspace, local.date, local.dayOfWeek);

  const behindEligible =
    !restOrFrozen &&
    enabled.has('behind') &&
    pace?.status === 'behind' &&
    !isSentOnDate(lastSent, behindKey, local.date);

  const streakAtRisk = Boolean(
    streak &&
      streak.current > 0 &&
      (pace?.status === 'behind' || streak.todayMet === false)
  );
  const streakEligible =
    !restOrFrozen &&
    enabled.has('streak') &&
    streakAtRisk &&
    !isSentOnDate(lastSent, streakKey, local.date);

  if (behindEligible && streakEligible) {
    const progress = Number.isFinite(pace?.progressPercent) ? pace.progressPercent : 0;
    const target = Number.isFinite(pace?.targetPercent) ? pace.targetPercent : 0;
    notifications.push({
      type: 'streak',
      types: ['streak', 'behind'],
      dedupKey: streakKey,
      dedupKeys: [streakKey, behindKey],
      dedupValue: local.date,
      title: `${wsName} · Keep your ${streak.current}-day streak`,
      body: `You are at ${progress}% vs ${target}% target today. Complete a task to stay on track and keep your streak alive.`,
      tag: streakKey,
      url
    });
  } else if (behindEligible) {
    const progress = Number.isFinite(pace?.progressPercent) ? pace.progressPercent : 0;
    const target = Number.isFinite(pace?.targetPercent) ? pace.targetPercent : 0;
    notifications.push({
      type: 'behind',
      types: ['behind'],
      dedupKey: behindKey,
      dedupKeys: [behindKey],
      dedupValue: local.date,
      title: `${wsName} · Behind weekly pace`,
      body: `Weekly progress is ${progress}% (target ${target}%). A quick task will catch you up.`,
      tag: behindKey,
      url
    });
  } else if (streakEligible) {
    notifications.push({
      type: 'streak',
      types: ['streak'],
      dedupKey: streakKey,
      dedupKeys: [streakKey],
      dedupValue: local.date,
      title: `${wsName} · Protect your ${streak.current}-day streak`,
      body: `Finish today's target before midnight to extend your ${streak.current}-day streak.`,
      tag: streakKey,
      url
    });
  }

  const sunday = typeof isSunday === 'boolean' ? isSunday : local.dayOfWeek === 0;
  if (
    sunday &&
    enabled.has('week_close') &&
    pace !== null &&
    pace !== undefined &&
    !isSentOnDate(lastSent, weekCloseKey, local.date)
  ) {
    const progress = Number.isFinite(pace.progressPercent) ? pace.progressPercent : 0;
    notifications.push({
      type: 'week_close',
      types: ['week_close'],
      dedupKey: weekCloseKey,
      dedupKeys: [weekCloseKey],
      dedupValue: local.date,
      title: `${wsName} · Weekly wrap-up`,
      body: `You wrapped up the week at ${progress}% of your plan.`,
      tag: weekCloseKey,
      url
    });
  }

  const isManager =
    user?.role === 'owner' ||
    user?.role === 'admin' ||
    workspace?.role === 'owner' ||
    workspace?.role === 'admin';
  const hasLearnerBehind = Boolean(
    workspace?.learnerBehind === true ||
      (isManager && (workspace?.learnerCount ?? 0) > 0 && pace?.status === 'behind')
  );
  if (
    enabled.has('learner_behind') &&
    hasLearnerBehind &&
    !isSentOnDate(lastSent, learnerBehindKey, local.date)
  ) {
    const progress = Number.isFinite(pace?.progressPercent) ? pace.progressPercent : 0;
    const target = Number.isFinite(pace?.targetPercent) ? pace.targetPercent : 0;
    const detail =
      pace !== null && pace !== undefined
        ? `Progress is ${progress}% vs ${target}% target.`
        : 'A learner has fallen behind schedule.';
    notifications.push({
      type: 'learner_behind',
      types: ['learner_behind'],
      dedupKey: learnerBehindKey,
      dedupKeys: [learnerBehindKey],
      dedupValue: local.date,
      title: `${wsName} · Learner behind pace`,
      body: detail,
      tag: learnerBehindKey,
      url
    });
  }

  if (
    enabled.has('spaced_repetition') &&
    Number.isFinite(dueReviewCount) &&
    dueReviewCount > 0 &&
    !isSentOnDate(lastSent, srKey, local.date)
  ) {
    const noun = dueReviewCount === 1 ? 'task' : 'tasks';
    notifications.push({
      type: 'spaced_repetition',
      types: ['spaced_repetition'],
      dedupKey: srKey,
      dedupKeys: [srKey],
      dedupValue: local.date,
      title: `${wsName} · Review due`,
      body: `You have ${dueReviewCount} ${noun} ready for spaced repetition review today.`,
      tag: srKey,
      url
    });
  }

  if (activityEvent !== null && typeof activityEvent === 'object') {
    const activityNotification = buildLearnerActivityNotification({
      subscription,
      workspace,
      actorName: activityEvent.actorName,
      taskName: activityEvent.taskName,
      now
    });
    if (activityNotification !== null) {
      notifications.push(activityNotification);
    }
  }

  return notifications;
}

export function applyLastSent(lastSent, notifications) {
  const next = parseLastSent(lastSent);
  for (const notification of notifications) {
    const keys = Array.isArray(notification.dedupKeys)
      ? notification.dedupKeys
      : [notification.dedupKey];
    for (const key of keys) {
      if (typeof key === 'string' && key !== '') {
        next[key] = notification.dedupValue;
      }
    }
  }
  return JSON.stringify(next);
}
