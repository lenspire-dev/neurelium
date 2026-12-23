import { describe, expect, test } from 'bun:test';
import {
  applyLastSent,
  buildLearnerActivityNotification,
  buildNotifications,
  canSendLearnerActivity,
  getLocalParts,
  isRestOrFrozenDay,
  LEARNER_ACTIVITY_THROTTLE_MS,
  NOTIFICATION_TYPES,
  shouldSendEvening
} from './logic.js';

const BASE_SUB = {
  userId: 'user-1',
  endpoint: 'https://push.example/sub-1',
  timezone: 'Europe/Istanbul',
  eveningTime: '20:00',
  types: JSON.stringify([
    'behind',
    'streak',
    'week_close',
    'learner_activity',
    'learner_behind'
  ]),
  lastSent: '{}'
};

const WORKSPACE = {
  $id: 'ws-1',
  name: 'Math Prep'
};

describe('shouldSendEvening', () => {
  test('matches exact 15-minute window in subscriber timezone', () => {
    // 20:00 Europe/Istanbul (UTC+3) === 17:00 UTC
    expect(shouldSendEvening(BASE_SUB, '2026-12-21T16:59:00Z')).toBe(false);
    expect(shouldSendEvening(BASE_SUB, '2026-12-21T17:00:00Z')).toBe(true);
    expect(shouldSendEvening(BASE_SUB, '2026-12-21T17:14:59Z')).toBe(true);
    expect(shouldSendEvening(BASE_SUB, '2026-12-21T17:15:00Z')).toBe(false);
  });

  test('returns false for invalid eveningTime and falls back to UTC for bad timezone', () => {
    expect(shouldSendEvening({ ...BASE_SUB, eveningTime: '25:00' }, '2026-12-21T17:00:00Z')).toBe(
      false
    );
    expect(shouldSendEvening({ ...BASE_SUB, eveningTime: 'invalid' }, '2026-12-21T17:00:00Z')).toBe(
      false
    );
    const local = getLocalParts('2026-12-21T20:05:00Z', 'Not/A_Zone');
    expect(local.timezone).toBe('UTC');
    expect(shouldSendEvening({ ...BASE_SUB, timezone: 'Not/A_Zone' }, '2026-12-21T20:05:00Z')).toBe(
      true
    );
  });
});

describe('canSendLearnerActivity throttle', () => {
  test('allows first send and enforces 1-hour throttle per key', () => {
    const start = Date.parse('2026-12-21T12:00:00Z');
    expect(canSendLearnerActivity('{}', 'learner_activity:ws-1', start)).toBe(true);

    const lastSent = JSON.stringify({
      'learner_activity:ws-1': new Date(start).toISOString()
    });
    expect(
      canSendLearnerActivity(lastSent, 'learner_activity:ws-1', start + 30 * 60 * 1000)
    ).toBe(false);
    expect(
      canSendLearnerActivity(
        lastSent,
        'learner_activity:ws-1',
        start + LEARNER_ACTIVITY_THROTTLE_MS - 1
      )
    ).toBe(false);
    expect(
      canSendLearnerActivity(
        lastSent,
        'learner_activity:ws-1',
        start + LEARNER_ACTIVITY_THROTTLE_MS
      )
    ).toBe(true);
    // Different workspace key is independent
    expect(canSendLearnerActivity(lastSent, 'learner_activity:ws-2', start + 1000)).toBe(true);
  });
});

describe('buildNotifications', () => {
  const now = '2026-12-21T17:05:00Z'; // Monday 20:05 in Europe/Istanbul
  const behindPace = {
    status: 'behind',
    progressPercent: 20,
    targetPercent: 45,
    gapPercent: 25
  };
  const onTrackPace = {
    status: 'on-track',
    progressPercent: 50,
    targetPercent: 45,
    gapPercent: 0
  };

  test('emits behind notification when behind pace with no streak', () => {
    const result = buildNotifications({
      subscription: BASE_SUB,
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: behindPace,
      streak: { current: 0, longest: 2 },
      isSunday: false,
      now
    });
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('behind');
    expect(result[0].types).toEqual(['behind']);
    expect(result[0].body).toContain('20%');
    expect(result[0].body).toContain('45%');
  });

  test('emits streak notification alone when behind type is disabled', () => {
    const sub = { ...BASE_SUB, types: JSON.stringify(['streak']) };
    const result = buildNotifications({
      subscription: sub,
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: onTrackPace,
      streak: { current: 7, longest: 10, todayMet: false },
      isSunday: false,
      now
    });
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('streak');
    expect(result[0].types).toEqual(['streak']);
    expect(result[0].title).toContain('7-day streak');
  });

  test('merges streak and behind into a single notification and deduplicates both keys', () => {
    const result = buildNotifications({
      subscription: BASE_SUB,
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: behindPace,
      streak: { current: 5, longest: 8 },
      isSunday: false,
      now
    });
    expect(result).toHaveLength(1);
    expect(result[0].types).toEqual(['streak', 'behind']);
    expect(result[0].dedupKeys).toEqual(['streak:ws-1', 'behind:ws-1']);
    expect(result[0].title).toContain('5-day streak');
    expect(result[0].body).toContain('20%');

    const updatedLastSent = applyLastSent(BASE_SUB.lastSent, result);
    const secondRun = buildNotifications({
      subscription: { ...BASE_SUB, lastSent: updatedLastSent },
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: behindPace,
      streak: { current: 5, longest: 8 },
      isSunday: false,
      now
    });
    expect(secondRun).toEqual([]);
  });

  test('deduplicates notifications sent on the same local date', () => {
    const lastSent = JSON.stringify({ 'behind:ws-1': '2026-12-21' });
    const result = buildNotifications({
      subscription: { ...BASE_SUB, lastSent },
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: behindPace,
      streak: { current: 0, longest: 0 },
      isSunday: false,
      now
    });
    expect(result).toEqual([]);

    // Next local day allows sending again
    const nextDay = buildNotifications({
      subscription: { ...BASE_SUB, lastSent },
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: behindPace,
      streak: { current: 0, longest: 0 },
      isSunday: false,
      now: '2026-12-22T17:05:00Z'
    });
    expect(nextDay).toHaveLength(1);
  });

  test('emits week_close only on Sunday and deduplicates same day', () => {
    const sundayNow = '2026-12-27T17:05:00Z';
    const weekday = buildNotifications({
      subscription: BASE_SUB,
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: onTrackPace,
      streak: { current: 3, longest: 3 },
      isSunday: false,
      now
    });
    expect(weekday).toEqual([]);

    const sunday = buildNotifications({
      subscription: BASE_SUB,
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: onTrackPace,
      streak: { current: 3, longest: 3 },
      isSunday: true,
      now: sundayNow
    });
    expect(sunday).toHaveLength(1);
    expect(sunday[0].type).toBe('week_close');
    expect(sunday[0].body).toContain('50%');

    const sundayAgain = buildNotifications({
      subscription: { ...BASE_SUB, lastSent: applyLastSent('{}', sunday) },
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: onTrackPace,
      streak: { current: 3, longest: 3 },
      isSunday: true,
      now: sundayNow
    });
    expect(sundayAgain).toEqual([]);
  });

  test('emits learner_behind for workspace managers when learners are behind', () => {
    const result = buildNotifications({
      subscription: { ...BASE_SUB, types: JSON.stringify(['learner_behind']) },
      user: { $id: 'owner-1', role: 'owner' },
      workspace: { ...WORKSPACE, learnerCount: 2 },
      pace: behindPace,
      streak: { current: 0, longest: 0 },
      isSunday: false,
      now
    });
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('learner_behind');
    expect(result[0].dedupKey).toBe('learner_behind:ws-1');
  });

  test('builds and throttles learner_activity notifications', () => {
    const first = buildLearnerActivityNotification({
      subscription: BASE_SUB,
      workspace: WORKSPACE,
      actorName: 'Ada',
      taskName: 'Algebra Set 1',
      now: '2026-12-21T10:00:00Z'
    });
    expect(first).not.toBeNull();
    expect(first.type).toBe('learner_activity');
    expect(first.body).toBe('Ada completed "Algebra Set 1".');

    const lastSent = applyLastSent('{}', [first]);
    const throttled = buildLearnerActivityNotification({
      subscription: { ...BASE_SUB, lastSent },
      workspace: WORKSPACE,
      actorName: 'Ada',
      taskName: 'Algebra Set 2',
      now: '2026-12-21T10:45:00Z'
    });
    expect(throttled).toBeNull();

    const afterOneHour = buildLearnerActivityNotification({
      subscription: { ...BASE_SUB, lastSent },
      workspace: WORKSPACE,
      actorName: 'Ada',
      taskName: 'Algebra Set 2',
      now: '2026-12-21T11:00:00Z'
    });
    expect(afterOneHour).not.toBeNull();
    expect(afterOneHour.body).toBe('Ada completed "Algebra Set 2".');
  });

  test('supports object-map types format', () => {
    const sub = {
      ...BASE_SUB,
      types: JSON.stringify({ behind: true, streak: false, week_close: true })
    };
    const result = buildNotifications({
      subscription: sub,
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: behindPace,
      streak: { current: 4, longest: 4 },
      isSunday: true,
      now: '2026-12-27T17:05:00Z'
    });
    expect(result.map((item) => item.type)).toEqual(['behind', 'week_close']);
  });

  test('includes spaced_repetition and daily_checkin in NOTIFICATION_TYPES', () => {
    expect(NOTIFICATION_TYPES).toContain('spaced_repetition');
    expect(NOTIFICATION_TYPES).toContain('daily_checkin');
  });

  test('suppresses behind and streak notifications on restDays and frozenDates', () => {
    // 2026-12-21 is Monday (dayOfWeek === 1)
    expect(isRestOrFrozenDay({ restDays: JSON.stringify([1]) }, '2026-12-21', 1)).toBe(true);
    expect(isRestOrFrozenDay({ frozenDates: JSON.stringify(['2026-12-21']) }, '2026-12-21', 1)).toBe(
      true
    );
    expect(isRestOrFrozenDay({ restDays: [0] }, '2026-12-21', 1)).toBe(false);

    const onRestDay = buildNotifications({
      subscription: BASE_SUB,
      user: { $id: 'user-1', role: 'learner' },
      workspace: { ...WORKSPACE, restDays: JSON.stringify([1]) },
      pace: behindPace,
      streak: { current: 5, longest: 8 },
      isSunday: false,
      now
    });
    expect(onRestDay).toEqual([]);

    const onFrozenDay = buildNotifications({
      subscription: BASE_SUB,
      user: { $id: 'user-1', role: 'learner' },
      workspace: { ...WORKSPACE, frozenDates: ['2026-12-21'] },
      pace: behindPace,
      streak: { current: 5, longest: 8 },
      isSunday: false,
      now
    });
    expect(onFrozenDay).toEqual([]);
  });

  test('emits a single spaced_repetition summary notification when dueReviewCount > 0 and deduplicates', () => {
    const sub = {
      ...BASE_SUB,
      types: JSON.stringify(['behind', 'streak', 'spaced_repetition'])
    };
    const result = buildNotifications({
      subscription: sub,
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: onTrackPace,
      streak: { current: 3, longest: 3, todayMet: true },
      isSunday: false,
      now,
      dueReviewCount: 4
    });
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('spaced_repetition');
    expect(result[0].dedupKey).toBe('spaced_repetition:ws-1');
    expect(result[0].body).toContain('4 tasks');

    const deduped = buildNotifications({
      subscription: { ...sub, lastSent: applyLastSent('{}', result) },
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: onTrackPace,
      streak: { current: 3, longest: 3, todayMet: true },
      isSunday: false,
      now,
      dueReviewCount: 4
    });
    expect(deduped).toEqual([]);

    const zeroDue = buildNotifications({
      subscription: sub,
      user: { $id: 'user-1', role: 'learner' },
      workspace: WORKSPACE,
      pace: onTrackPace,
      streak: { current: 3, longest: 3, todayMet: true },
      isSunday: false,
      now,
      dueReviewCount: 0
    });
    expect(zeroDue).toEqual([]);
  });
});
