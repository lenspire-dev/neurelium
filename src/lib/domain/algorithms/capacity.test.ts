import { describe, expect, test } from 'bun:test';
import type { Milestone } from '../models/analytics';
import type { Category, Task, Topic } from '../models/hierarchy';
import {
  asCategoryId,
  asMilestoneId,
  asTaskId,
  asTopicId,
  asWeeklyPoolEntryId,
  asWorkspaceId,
} from '../models/identifiers';
import type { WeeklyPoolEntry } from '../models/planning';
import {
  evaluateDailyLoad,
  filterLowEnergyTasks,
  planRescueRedistribution,
  resolveEstimatedMinutes,
} from './capacity';

const workspaceId = asWorkspaceId('ws');
const createdAt = '2026-10-01T00:00:00.000Z';
const weekStart = '2026-10-26'; // Monday

function makeTask(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id: asTaskId(id),
    workspaceId,
    topicId: asTopicId('topic-1'),
    title: id,
    icon: null,
    taskWeight: 2,
    status: 'todo',
    statusChangedAt: null,
    doneDate: null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

function makeEntry(
  id: string,
  taskId: string,
  overrides: Partial<WeeklyPoolEntry> = {}
): WeeklyPoolEntry {
  return {
    id: asWeeklyPoolEntryId(id),
    workspaceId,
    taskId: asTaskId(taskId),
    weekStart,
    status: 'todo',
    completedDate: null,
    createdAt,
    ...overrides,
  };
}

describe('resolveEstimatedMinutes', () => {
  test('uses explicit estimatedMinutes when positive, else falls back to taskWeight * 20', () => {
    expect(resolveEstimatedMinutes({ estimatedMinutes: 45, taskWeight: 1 })).toBe(45);
    expect(resolveEstimatedMinutes({ estimatedMinutes: null, taskWeight: 3 })).toBe(60);
    expect(resolveEstimatedMinutes({ taskWeight: 2 }, 15)).toBe(30);
    expect(resolveEstimatedMinutes({ estimatedMinutes: 0, taskWeight: 2 })).toBe(40);
  });
});

describe('evaluateDailyLoad', () => {
  const config = {
    weekdayMinutes: 120,
    weekendMinutes: 240,
    restWeekdays: [0 as const], // Sunday
    holidayDates: ['2026-10-29'],
  };

  test('computes planned, remaining, and overloaded minutes on a weekday', () => {
    const t1 = makeTask('t1', { estimatedMinutes: 90 });
    const t2 = makeTask('t2', { estimatedMinutes: 60 });
    const t3 = makeTask('t3', { estimatedMinutes: 30 });
    const tasksById = new Map([
      [t1.id, t1],
      [t2.id, t2],
      [t3.id, t3],
    ]);

    const load = evaluateDailyLoad({
      date: '2026-10-28', // Wednesday
      entries: [
        makeEntry('e1', 't1', { plannedDate: '2026-10-28' }),
        makeEntry('e2', 't2', { plannedDate: '2026-10-28' }),
        makeEntry('e3', 't3', { plannedDate: '2026-10-28', status: 'done' }),
      ],
      tasksById,
      config,
    });

    expect(load).toEqual({
      date: '2026-10-28',
      budgetMinutes: 120,
      plannedMinutes: 150,
      remainingMinutes: 0,
      overloadedByMinutes: 30,
      isRestDay: false,
      isOverloaded: true,
    });
  });

  test('uses weekend budget on Saturday and zero budget on rest days and holidays', () => {
    const t1 = makeTask('t1', { estimatedMinutes: 60 });
    const tasksById = new Map([[t1.id, t1]]);

    const sat = evaluateDailyLoad({
      date: '2026-10-31', // Saturday
      entries: [makeEntry('e1', 't1', { plannedDate: '2026-10-31' })],
      tasksById,
      config,
    });
    expect(sat.budgetMinutes).toBe(240);
    expect(sat.remainingMinutes).toBe(180);
    expect(sat.isRestDay).toBe(false);

    const sun = evaluateDailyLoad({
      date: '2026-11-01', // Sunday (rest)
      entries: [],
      tasksById,
      config,
    });
    expect(sun.budgetMinutes).toBe(0);
    expect(sun.isRestDay).toBe(true);

    const holiday = evaluateDailyLoad({
      date: '2026-10-29',
      entries: [makeEntry('e1', 't1', { plannedDate: '2026-10-29' })],
      tasksById,
      config,
    });
    expect(holiday.budgetMinutes).toBe(0);
    expect(holiday.isRestDay).toBe(true);
    expect(holiday.isOverloaded).toBe(true);
  });
});

describe('planRescueRedistribution', () => {
  test('prioritizes reviews and urgent milestones, keeps habits pinned, skips rest days, and reports overflow', () => {
    const cat: Category = {
      id: asCategoryId('math'),
      workspaceId,
      parentId: null,
      name: 'Math',
      icon: null,
      color: null,
      importanceWeight: 5,
      createdAt,
      updatedAt: createdAt,
    };
    const topic: Topic = {
      id: asTopicId('topic-1'),
      workspaceId,
      categoryId: cat.id,
      name: 'Algebra',
      createdAt,
      updatedAt: createdAt,
    };
    const urgentMilestone: Milestone = {
      id: asMilestoneId('m1'),
      workspaceId,
      title: 'Exam',
      scope: { kind: 'topic', topicId: topic.id },
      targetPercentage: 100,
      dueDate: '2026-11-05',
      createdAt,
      updatedAt: createdAt,
    };

    const habitTask = makeTask('habit', { estimatedMinutes: 30, recurrenceRule: 'daily' });
    const reviewTask = makeTask('review', { estimatedMinutes: 60, srEnabled: true, srDueDate: '2026-10-28' });
    const urgentTask = makeTask('urgent', { estimatedMinutes: 60 });
    const normalTask = makeTask('normal', { estimatedMinutes: 60, topicId: asTopicId('other') });
    const overflowTask = makeTask('overflow', { estimatedMinutes: 90, topicId: asTopicId('other') });

    // Today is Friday 2026-10-30. Remaining week: Fri (90m), Sat (90m), Sun (rest = 0m).
    // Habit takes 30m on Fri -> 60m left on Fri, 90m left on Sat.
    const plan = planRescueRedistribution({
      weekStart,
      today: '2026-10-30',
      tasks: [habitTask, reviewTask, urgentTask, normalTask, overflowTask],
      topics: [topic],
      categories: [cat],
      milestones: [urgentMilestone],
      entries: [
        makeEntry('e-habit', 'habit', { plannedDate: '2026-10-30', kind: 'habit' }),
        makeEntry('e-review', 'review', { plannedDate: '2026-10-28', kind: 'review' }), // overdue
        makeEntry('e-urgent', 'urgent', { plannedDate: '2026-10-30' }),
        makeEntry('e-normal', 'normal', { plannedDate: '2026-10-29' }), // overdue
        makeEntry('e-overflow', 'overflow', { plannedDate: '2026-10-30' }),
      ],
      config: {
        weekdayMinutes: 90,
        weekendMinutes: 90,
        restWeekdays: [0], // Sunday
      },
    });

    // Review (highest priority) takes remaining 60m on Fri (moved from Wed 28 -> Fri 30)
    // Urgent takes 60m on Sat (moved from Fri 30 -> Sat 31), leaving 30m on Sat
    // Normal (60m) and Overflow (90m) cannot fit on Sat (30m) or Sun (rest) -> overflowToNextWeek
    expect(plan.moves).toEqual([
      {
        entryId: asWeeklyPoolEntryId('e-review'),
        taskId: asTaskId('review'),
        fromDate: '2026-10-28',
        toDate: '2026-10-30',
        minutes: 60,
      },
      {
        entryId: asWeeklyPoolEntryId('e-urgent'),
        taskId: asTaskId('urgent'),
        fromDate: '2026-10-30',
        toDate: '2026-10-31',
        minutes: 60,
      },
    ]);
    expect(plan.overflowToNextWeek).toEqual([
      asWeeklyPoolEntryId('e-normal'),
      asWeeklyPoolEntryId('e-overflow'),
    ]);
    // Habit was never moved or overflowed
    expect(plan.moves.some((m) => m.entryId === asWeeklyPoolEntryId('e-habit'))).toBe(false);
    expect(plan.overflowToNextWeek).not.toContain(asWeeklyPoolEntryId('e-habit'));
  });
});

describe('filterLowEnergyTasks', () => {
  test('filters to <=25m, weight <=2, non-hard open tasks and sorts shortest first', () => {
    const tasks = [
      makeTask('quick-2', { estimatedMinutes: 20, taskWeight: 2, difficulty: 'medium' }),
      makeTask('quick-1', { estimatedMinutes: 10, taskWeight: 1, difficulty: 'easy' }),
      makeTask('too-long', { estimatedMinutes: 30, taskWeight: 1, difficulty: 'easy' }),
      makeTask('too-heavy', { estimatedMinutes: 15, taskWeight: 3, difficulty: 'easy' }),
      makeTask('too-hard', { estimatedMinutes: 15, taskWeight: 1, difficulty: 'hard' }),
      makeTask('already-done', { estimatedMinutes: 10, taskWeight: 1, status: 'done' }),
    ];

    const filtered = filterLowEnergyTasks(tasks);
    expect(filtered.map((t) => t.id)).toEqual([asTaskId('quick-1'), asTaskId('quick-2')]);
  });
});
