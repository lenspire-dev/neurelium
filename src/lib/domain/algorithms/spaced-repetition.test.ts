import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_REVIEW_INTERVALS,
  MASTERED_INTERVAL_DAYS,
  isReviewDue,
  nextReviewSchedule,
} from './spaced-repetition';

describe('nextReviewSchedule', () => {
  test('uses default intervals [1, 3, 7, 21]', () => {
    expect(DEFAULT_REVIEW_INTERVALS).toEqual([1, 3, 7, 21]);
  });

  test('schedules first review from null/undefined state based on rating', () => {
    expect(nextReviewSchedule(null, '2026-11-01', 'hard')).toEqual({
      srStage: 0,
      srIntervalDays: 1,
      srDueDate: '2026-11-02',
    });

    expect(nextReviewSchedule(undefined, '2026-11-01', 'medium')).toEqual({
      srStage: 0,
      srIntervalDays: 1,
      srDueDate: '2026-11-02',
    });

    expect(nextReviewSchedule({}, '2026-11-01', 'easy')).toEqual({
      srStage: 1,
      srIntervalDays: 3,
      srDueDate: '2026-11-04',
    });
  });

  test('advances by +1 on medium and +2 on easy across stages', () => {
    expect(nextReviewSchedule({ srStage: 0 }, '2026-11-02', 'medium')).toEqual({
      srStage: 1,
      srIntervalDays: 3,
      srDueDate: '2026-11-05',
    });

    expect(nextReviewSchedule({ srStage: 1 }, '2026-11-05', 'medium')).toEqual({
      srStage: 2,
      srIntervalDays: 7,
      srDueDate: '2026-11-12',
    });

    expect(nextReviewSchedule({ srStage: 0 }, '2026-11-02', 'easy')).toEqual({
      srStage: 2,
      srIntervalDays: 7,
      srDueDate: '2026-11-09',
    });

    expect(nextReviewSchedule({ srStage: 1 }, '2026-11-05', 'easy')).toEqual({
      srStage: 3,
      srIntervalDays: 21,
      srDueDate: '2026-11-26',
    });
  });

  test('drops one stage on hard and clamps at stage 0', () => {
    expect(nextReviewSchedule({ srStage: 2 }, '2026-11-10', 'hard')).toEqual({
      srStage: 1,
      srIntervalDays: 3,
      srDueDate: '2026-11-13',
    });

    expect(nextReviewSchedule({ srStage: 0 }, '2026-11-10', 'hard')).toEqual({
      srStage: 0,
      srIntervalDays: 1,
      srDueDate: '2026-11-11',
    });
  });

  test('reaches mastered (+30 days) on easy from late stages and stays capped on medium', () => {
    expect(nextReviewSchedule({ srStage: 3 }, '2026-11-01', 'easy')).toEqual({
      srStage: 4,
      srIntervalDays: MASTERED_INTERVAL_DAYS,
      srDueDate: '2026-12-01',
    });

    expect(nextReviewSchedule({ srStage: 3 }, '2026-11-01', 'medium')).toEqual({
      srStage: 3,
      srIntervalDays: 21,
      srDueDate: '2026-11-22',
    });

    expect(nextReviewSchedule({ srStage: 4 }, '2026-11-01', 'medium')).toEqual({
      srStage: 4,
      srIntervalDays: MASTERED_INTERVAL_DAYS,
      srDueDate: '2026-12-01',
    });

    expect(nextReviewSchedule({ srStage: 4 }, '2026-11-01', 'hard')).toEqual({
      srStage: 3,
      srIntervalDays: 21,
      srDueDate: '2026-11-22',
    });
  });
});

describe('isReviewDue', () => {
  test('returns true when srEnabled and srDueDate <= today', () => {
    expect(isReviewDue({ srEnabled: true, srDueDate: '2026-11-05', status: 'done' }, '2026-11-05')).toBe(true);
    expect(isReviewDue({ srEnabled: true, srDueDate: '2026-11-03', status: 'todo' }, '2026-11-05')).toBe(true);
  });

  test('returns false when disabled, future due date, missing due date, or skipped', () => {
    expect(isReviewDue({ srEnabled: false, srDueDate: '2026-11-01', status: 'done' }, '2026-11-05')).toBe(false);
    expect(isReviewDue({ srEnabled: true, srDueDate: '2026-11-06', status: 'done' }, '2026-11-05')).toBe(false);
    expect(isReviewDue({ srEnabled: true, srDueDate: null, status: 'done' }, '2026-11-05')).toBe(false);
    expect(isReviewDue({ srEnabled: true, srDueDate: '2026-11-01', status: 'skipped' }, '2026-11-05')).toBe(false);
  });
});
