import { describe, expect, test } from 'bun:test';
import type { Milestone, MilestoneScope } from '../models/analytics';
import type { Category, Task, Topic } from '../models/hierarchy';
import {
  asCategoryId,
  asMilestoneId,
  asTaskId,
  asTopicId,
  asWorkspaceId,
} from '../models/identifiers';
import {
  calculateMilestoneProgress,
  type MilestoneProgressContext,
} from './milestone-progress';

const workspaceId = asWorkspaceId('workspace');
const timestamp = '2026-10-01T00:00:00.000Z';
const dueDate = '2026-10-31';

function category(id: string, parentId: string | null = null): Category {
  return {
    id: asCategoryId(id),
    workspaceId,
    parentId: parentId === null ? null : asCategoryId(parentId),
    name: id,
    icon: null,
    color: null,
    importanceWeight: 5,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function topic(id: string, categoryId: string): Topic {
  return {
    id: asTopicId(id),
    workspaceId,
    categoryId: asCategoryId(categoryId),
    name: id,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function task(id: string, topicId: string, taskWeight: number): Task {
  return {
    id: asTaskId(id),
    workspaceId,
    topicId: asTopicId(topicId),
    title: id,
    icon: null,
    taskWeight,
    status: 'todo',
    statusChangedAt: null,
    doneDate: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function doneTask(
  id: string,
  topicId: string,
  taskWeight: number,
  doneDate = '2026-10-15'
): Task {
  return {
    ...task(id, topicId, taskWeight),
    status: 'done',
    doneDate,
  };
}

function milestone(
  scope: MilestoneScope,
  createdAt = timestamp,
  due = dueDate
): Milestone {
  return {
    id: asMilestoneId('milestone'),
    workspaceId,
    title: 'Milestone',
    scope,
    targetPercentage: 100,
    dueDate: due,
    createdAt,
    updatedAt: timestamp,
  };
}

function context(overrides: Partial<MilestoneProgressContext> = {}): MilestoneProgressContext {
  return {
    milestone: milestone({
      kind: 'category',
      categoryId: asCategoryId('Math'),
    }),
    today: dueDate,
    categories: [],
    topics: [],
    tasks: [],
    ...overrides,
  };
}

const mathScope: MilestoneScope = {
  kind: 'category',
  categoryId: asCategoryId('Math'),
};

describe('calculateMilestoneProgress', () => {
  test('calculates progress by task weight, not task count', () => {
    const progress = calculateMilestoneProgress(
      context({
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [
          doneTask('light', 'math-topic', 1, '2026-10-30'),
          task('heavy', 'math-topic', 9),
        ],
      })
    );

    expect(progress.completedWeight).toBe(1);
    expect(progress.totalWeight).toBe(10);
    expect(progress.completedTaskCount).toBe(1);
    expect(progress.totalTaskCount).toBe(2);
    expect(progress.completionPercentage).toBe(10);
    expect(progress.pace).toBe('behind');
  });

  test('includes nested category descendants for a category milestone', () => {
    const progress = calculateMilestoneProgress(
      context({
        categories: [
          category('Math'),
          category('Algebra', 'Math'),
          category('Physics'),
        ],
        topics: [
          topic('algebra-topic', 'Algebra'),
          topic('physics-topic', 'Physics'),
        ],
        tasks: [
          doneTask('algebra-a', 'algebra-topic', 9, '2026-10-30'),
          task('algebra-b', 'algebra-topic', 1),
          task('physics-a', 'physics-topic', 100),
        ],
      })
    );

    expect(progress.totalWeight).toBe(10);
    expect(progress.totalTaskCount).toBe(2);
    expect(progress.completedWeight).toBe(9);
    expect(progress.completionPercentage).toBe(90);
  });

  test('limits a topic milestone to that topic', () => {
    const progress = calculateMilestoneProgress(
      context({
        milestone: milestone({
          kind: 'topic',
          topicId: asTopicId('algebra-topic'),
        }),
        categories: [category('Math')],
        topics: [topic('algebra-topic', 'Math'), topic('geometry-topic', 'Math')],
        tasks: [
          task('algebra-a', 'algebra-topic', 5),
          doneTask('geometry-a', 'geometry-topic', 5, '2026-10-30'),
        ],
      })
    );

    expect(progress.totalWeight).toBe(5);
    expect(progress.completedWeight).toBe(0);
    expect(progress.completionPercentage).toBe(0);
  });

  test('counts a task once even with repeated completions', () => {
    const progress = calculateMilestoneProgress(
      context({
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [doneTask('math-task', 'math-topic', 10)],
      })
    );

    expect(progress.completedWeight).toBe(10);
    expect(progress.completedTaskCount).toBe(1);
    expect(progress.completionPercentage).toBe(100);
  });

  test('ignores activity logged after today', () => {
    const progress = calculateMilestoneProgress(
      context({
        today: '2026-10-31',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [doneTask('math-task', 'math-topic', 10, '2026-11-01')],
      })
    );

    expect(progress.completedWeight).toBe(0);
    expect(progress.completedTaskCount).toBe(0);
  });

  test('measures pace against a target below one hundred percent', () => {
    const progress = calculateMilestoneProgress(
      context({
        milestone: { ...milestone(mathScope), targetPercentage: 50 },
        today: '2026-10-16',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [doneTask('done', 'math-topic', 25), task('remaining', 'math-topic', 75)],
      })
    );

    expect(progress.completionPercentage).toBe(25);
    expect(progress.targetPercentage).toBe(50);
    expect(progress.targetProgressPercentage).toBe(50);
    expect(progress.elapsedPercentage).toBe(50);
    expect(progress.pace).toBe('on-track');
  });

  test('reports ahead of a target below one hundred percent', () => {
    const progress = calculateMilestoneProgress(
      context({
        milestone: { ...milestone(mathScope), targetPercentage: 50 },
        today: '2026-10-16',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [doneTask('done', 'math-topic', 40), task('remaining', 'math-topic', 60)],
      })
    );

    expect(progress.completionPercentage).toBe(40);
    expect(progress.targetProgressPercentage).toBe(80);
    expect(progress.elapsedPercentage).toBe(50);
    expect(progress.pace).toBe('ahead');
  });

  test('reports ahead when completion exceeds elapsed time', () => {
    const progress = calculateMilestoneProgress(
      context({
        milestone: milestone(mathScope),
        today: '2026-10-16',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [doneTask('done', 'math-topic', 60), task('remaining', 'math-topic', 40)],
      })
    );

    expect(progress.elapsedPercentage).toBe(50);
    expect(progress.completionPercentage).toBe(60);
    expect(progress.pace).toBe('ahead');
  });

  test('reports ahead at the positive tolerance boundary', () => {
    const progress = calculateMilestoneProgress(
      context({
        today: '2026-10-16',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [doneTask('done', 'math-topic', 55), task('remaining', 'math-topic', 45)],
      })
    );

    expect(progress.completionPercentage).toBeCloseTo(55);
    expect(progress.pace).toBe('ahead');
  });

  test('reports behind when completion lags elapsed time', () => {
    const progress = calculateMilestoneProgress(
      context({
        today: '2026-10-16',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [doneTask('done', 'math-topic', 40), task('remaining', 'math-topic', 60)],
      })
    );

    expect(progress.completionPercentage).toBe(40);
    expect(progress.elapsedPercentage).toBe(50);
    expect(progress.pace).toBe('behind');
  });

  test('reports on track when within five percentage points', () => {
    const progress = calculateMilestoneProgress(
      context({
        today: '2026-10-16',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [doneTask('done', 'math-topic', 46), task('remaining', 'math-topic', 54)],
      })
    );

    expect(progress.completionPercentage).toBe(46);
    expect(progress.elapsedPercentage).toBe(50);
    expect(progress.pace).toBe('on-track');
  });

  test('clamps elapsed time before the start and after the due date', () => {
    const before = calculateMilestoneProgress(
      context({ today: '2026-09-30' })
    );
    const after = calculateMilestoneProgress(
      context({ today: '2026-11-10' })
    );

    expect(before.elapsedPercentage).toBe(0);
    expect(after.elapsedPercentage).toBe(100);
  });

  test('handles an empty scope without dividing by zero', () => {
    const progress = calculateMilestoneProgress(
      context({
        today: '2026-10-31',
        categories: [category('Math')],
      })
    );

    expect(progress.totalWeight).toBe(0);
    expect(progress.completionPercentage).toBe(0);
    expect(progress.pace).toBe('behind');
  });

  test('excludes skipped tasks from the milestone scope', () => {
    const progress = calculateMilestoneProgress(
      context({
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [
          doneTask('a', 'math-topic', 5, '2026-10-20'),
          { ...task('skipped', 'math-topic', 5), status: 'skipped' },
        ],
      })
    );

    expect(progress.totalWeight).toBe(5);
    expect(progress.completedWeight).toBe(5);
    expect(progress.totalTaskCount).toBe(1);
    expect(progress.completedTaskCount).toBe(1);
    expect(progress.completionPercentage).toBe(100);
  });

  test('never reports more than one hundred percent completion', () => {
    const progress = calculateMilestoneProgress(
      context({
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [
          doneTask('a', 'math-topic', 5, '2026-10-20'),
          doneTask('b', 'math-topic', 5, '2026-10-21'),
        ],
      })
    );

    expect(progress.completionPercentage).toBe(100);
    expect(progress.completedWeight).toBe(10);
  });

  test('uses explicit startDate, excludes rest/holiday days, and computes derivedStatus & missingTaskIds', () => {
    // 2026-10-05 (Mon) to 2026-10-12 (Mon) = 7 calendar days, minus 1 Sunday (Oct 11) and 1 holiday (Oct 7) = 5 study days
    const m = {
      ...milestone(mathScope, timestamp, '2026-10-12'),
      startDate: '2026-10-05',
    };
    const progress = calculateMilestoneProgress(
      context({
        milestone: m,
        today: '2026-10-08', // Tue(6), Thu(8) = 2 study days elapsed out of 5 -> 40%
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [
          doneTask('done-1', 'math-topic', 4, '2026-10-06'),
          task('todo-1', 'math-topic', 6),
        ],
        restWeekdays: [0], // Sunday
        holidayDates: ['2026-10-07'], // Wednesday
      })
    );

    expect(progress.effectiveStartDate).toBe('2026-10-05');
    expect(progress.elapsedPercentage).toBe(40);
    expect(progress.remainingStudyDays).toBe(3);
    expect(progress.derivedStatus).toBe('active');
    expect(progress.missingTaskIds).toEqual([asTaskId('todo-1')]);
  });

  test('derives achieved, missed, and respects paused/archived statuses', () => {
    const achieved = calculateMilestoneProgress(
      context({
        today: '2026-10-15',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [doneTask('a', 'math-topic', 10, '2026-10-10')],
      })
    );
    expect(achieved.derivedStatus).toBe('achieved');

    const missed = calculateMilestoneProgress(
      context({
        today: '2026-11-05',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [task('a', 'math-topic', 10)],
      })
    );
    expect(missed.derivedStatus).toBe('missed');

    const paused = calculateMilestoneProgress(
      context({
        milestone: { ...milestone(mathScope), status: 'paused' },
        today: '2026-11-05',
        categories: [category('Math')],
        topics: [topic('math-topic', 'Math')],
        tasks: [task('a', 'math-topic', 10)],
      })
    );
    expect(paused.derivedStatus).toBe('paused');
  });
});
