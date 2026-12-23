import { describe, expect, test } from 'bun:test';
import type { ActivityEvent } from '../../domain/models/activity';
import type { Milestone } from '../../domain/models/analytics';
import type { ActivityLog } from '../../domain/models/execution';
import type { Category, Task, Topic } from '../../domain/models/hierarchy';
import {
  asActivityEventId,
  asActivityLogId,
  asCategoryId,
  asMilestoneId,
  asTaskId,
  asTopicId,
  asUserId,
  asWeeklyPoolEntryId,
  asWorkspaceId
} from '../../domain/models/identifiers';
import type { WeeklyPoolEntry } from '../../domain/models/planning';
import type { Workspace } from '../../domain/models/workspace';
import {
  activityEventToData,
  activityLogToData,
  categoryToData,
  milestoneToData,
  parseJsonArray,
  rowToActivityEvent,
  rowToActivityLog,
  rowToCategory,
  rowToMilestone,
  rowToTask,
  rowToTopic,
  rowToWeeklyPoolEntry,
  rowToWorkspace,
  taskToData,
  topicToData,
  weeklyPoolEntryToData,
  workspaceToData,
  type StoredRow
} from './mappers';
import { APPWRITE_SCHEMA } from './schema';

const workspaceId = asWorkspaceId('workspace-a');
const createdAt = '2026-10-30T12:00:00.000Z';

function row(id: string, data: Record<string, unknown>): StoredRow {
  return {
    $id: id,
    $sequence: '1',
    $tableId: 'table',
    $databaseId: 'test',
    $createdAt: createdAt,
    $updatedAt: createdAt,
    $permissions: [],
    ...data
  };
}

describe('row mappers', () => {
  test('round-trips a workspace', () => {
    const workspace: Workspace = {
      id: workspaceId,
      name: 'Study',
      ownerId: asUserId('user-a'),
      weekStartsOn: 'monday',
      categoryOverrideMode: 'any',
      dailyTargetPercent: 20,
      createdAt,
      updatedAt: createdAt
    };
    expect(rowToWorkspace(row(workspace.id, workspaceToData(workspace)))).toEqual(
      workspace
    );
  });

  test('defaults and clamps the daily target percent', () => {
    const data = {
      name: 'Study',
      ownerId: 'user-a',
      createdAt,
      updatedAt: createdAt
    };
    expect(rowToWorkspace(row('ws-old', data)).dailyTargetPercent).toBe(15);
    expect(
      rowToWorkspace(row('ws-big', { ...data, dailyTargetPercent: 300 })).dailyTargetPercent
    ).toBe(100);
  });

  test('round-trips root and child categories', () => {
    const root: Category = {
      id: asCategoryId('category-a'),
      workspaceId,
      parentId: null,
      name: 'Math',
      icon: '📐',
      color: 'teal',
      importanceWeight: 5,
      statusOverride: null,
      createdAt,
      updatedAt: createdAt
    };
    const child: Category = { ...root, parentId: root.id };

    expect(rowToCategory(row(root.id, categoryToData(root)))).toEqual(root);
    expect(rowToCategory(row(child.id, categoryToData(child)))).toEqual(child);
  });

  test('round-trips topics, tasks, and weekly pool entries', () => {
    const topic: Topic = {
      id: asTopicId('topic-a'),
      workspaceId,
      categoryId: asCategoryId('category-a'),
      name: 'Algebra',
      createdAt,
      updatedAt: createdAt
    };
    const task: Task = {
      id: asTaskId('task-a'),
      workspaceId,
      topicId: topic.id,
      title: 'Solve exercises',
      icon: '🧮',
      taskWeight: 3,
      status: 'todo',
      statusChangedAt: null,
      doneDate: null,
      createdAt,
      updatedAt: createdAt
    };
    const entry: WeeklyPoolEntry = {
      id: asWeeklyPoolEntryId('entry-a'),
      workspaceId,
      taskId: task.id,
      weekStart: '2026-10-26',
      status: 'todo',
      completedDate: null,
      createdAt
    };

    expect(rowToTopic(row(topic.id, topicToData(topic)))).toEqual(topic);
    expect(rowToTask(row(task.id, taskToData(task)))).toEqual(task);
    expect(
      rowToWeeklyPoolEntry(row(entry.id, weeklyPoolEntryToData(entry)))
    ).toEqual(entry);
  });

  test('round-trips an activity log with and without a note and duration', () => {
    const log: ActivityLog = {
      id: asActivityLogId('log-a'),
      workspaceId,
      taskId: asTaskId('task-a'),
      entryId: null,
      completedDate: '2026-10-30',
      note: null,
      durationMinutes: null,
      taskName: null,
      topicName: null,
      categoryName: null,
      createdAt
    };
    const noted: ActivityLog = { ...log, note: 'finished chapter 3', durationMinutes: 25 };

    expect(rowToActivityLog(row(log.id, activityLogToData(log)))).toEqual(log);
    expect(rowToActivityLog(row(noted.id, activityLogToData(noted)))).toEqual(noted);

    const legacy = activityLogToData(log);
    delete legacy.durationMinutes;
    expect(rowToActivityLog(row('log-legacy', legacy)).durationMinutes).toBeNull();
  });

  test('round-trips an activity event with snapshots', () => {
    const event: ActivityEvent = {
      id: asActivityEventId('event-a'),
      workspaceId,
      actorId: asUserId('user-a'),
      actorName: 'Ada',
      action: 'moved',
      entityType: 'task',
      entityId: 'task-a',
      entityName: 'Solve exercises',
      contextName: 'Math · Algebra',
      detail: 'Week of 2026-11-02',
      createdAt
    };

    expect(rowToActivityEvent(row(event.id, activityEventToData(event)))).toEqual(event);
  });

  test('rejects unknown activity actions instead of guessing', () => {
    expect(() =>
      rowToActivityEvent(
        row('event-a', {
          workspaceId,
          actorId: 'user-a',
          actorName: 'Ada',
          action: 'exploded',
          entityType: 'task',
          entityId: 'task-a',
          entityName: 'Task',
          createdAt
        })
      )
    ).toThrow('unknown activity action');
  });

  test('round-trips both milestone scopes', () => {
    const base: Milestone = {
      id: asMilestoneId('milestone-a'),
      workspaceId,
      title: 'Finish Math',
      scope: { kind: 'category', categoryId: asCategoryId('category-a') },
      targetPercentage: 80,
      dueDate: '2026-12-31',
      createdAt,
      updatedAt: createdAt
    };
    const topicScoped: Milestone = {
      ...base,
      scope: { kind: 'topic', topicId: asTopicId('topic-a') }
    };

    expect(rowToMilestone(row(base.id, milestoneToData(base)))).toEqual(base);
    expect(
      rowToMilestone(row(topicScoped.id, milestoneToData(topicScoped)))
    ).toEqual(topicScoped);
  });

  test('rejects unknown milestone scopes instead of guessing', () => {
    expect(() =>
      rowToMilestone(
        row('milestone-a', {
          workspaceId,
          title: 'Bad',
          scopeKind: 'workspace',
          scopeId: 'other',
          targetPercentage: 50,
          dueDate: '2026-12-31',
          createdAt,
          updatedAt: createdAt
        })
      )
    ).toThrow('unknown milestone scope');
  });

  test('parseJsonArray safely parses valid arrays and never throws on malformed JSON', () => {
    const isNum = (v: unknown): v is number => typeof v === 'number';
    expect(parseJsonArray('[1, 2, "x", 3]', isNum)).toEqual([1, 2, 3]);
    expect(parseJsonArray([1, 'bad', 2], isNum)).toEqual([1, 2]);
    expect(parseJsonArray('{broken-json', isNum)).toEqual([]);
    expect(parseJsonArray('{"not":"array"}', isNum)).toEqual([]);
    expect(parseJsonArray('', isNum)).toEqual([]);
    expect(parseJsonArray(null, isNum)).toEqual([]);
  });

  test('round-trips V3 optional fields across workspace, task, entry, log, and milestone', () => {
    const workspace = {
      id: workspaceId,
      name: 'Solo Study',
      ownerId: asUserId('user-a'),
      weekStartsOn: 'monday' as const,
      categoryOverrideMode: 'any' as const,
      dailyTargetPercent: 20,
      dailyCapacityWeekday: 120,
      dailyCapacityWeekend: 240,
      restDays: [0, 6],
      holidayDates: ['2026-01-01', '2026-04-23'],
      frozenDates: ['2026-10-29'],
      streakFreezesRemaining: 2,
      inboxTopicId: asTopicId('topic-inbox'),
      simpleMode: true,
      createdAt,
      updatedAt: createdAt
    } as Workspace;
    expect(rowToWorkspace(row(workspace.id, workspaceToData(workspace)))).toEqual(workspace);

    const task = {
      id: asTaskId('task-v3'),
      workspaceId,
      topicId: asTopicId('topic-a'),
      title: 'Calculus Review',
      icon: '📐',
      taskWeight: 3,
      status: 'in_progress' as const,
      statusChangedAt: createdAt,
      doneDate: null,
      estimatedMinutes: 45,
      recurrenceRule: 'weekdays:1,3,5',
      srEnabled: true,
      srStage: 2,
      srIntervalDays: 7,
      srDueDate: '2026-11-05',
      difficulty: 'medium' as const,
      contextBookmark: 'Page 42, problem 3',
      subtasks: [
        { id: 'st-1', title: 'Read theorem', done: true, order: 0 },
        { id: 'st-2', title: 'Solve 5 exercises', done: false, order: 1 }
      ],
      studyLinks: [
        { id: 'lnk-1', title: 'Khan Academy', url: 'https://www.khanacademy.org/math' }
      ],
      createdAt,
      updatedAt: createdAt
    } as Task;
    expect(rowToTask(row(task.id, taskToData(task)))).toEqual(task);

    const entry = {
      id: asWeeklyPoolEntryId('entry-v3'),
      workspaceId,
      taskId: task.id,
      weekStart: '2026-10-26',
      status: 'todo' as const,
      completedDate: null,
      plannedDate: '2026-10-28',
      kind: 'habit' as const,
      createdAt
    } as WeeklyPoolEntry;
    expect(rowToWeeklyPoolEntry(row(entry.id, weeklyPoolEntryToData(entry)))).toEqual(entry);

    const log = {
      id: asActivityLogId('log-v3'),
      workspaceId,
      taskId: task.id,
      entryId: entry.id,
      completedDate: '2026-10-28',
      note: 'Good session',
      durationMinutes: 40,
      difficultyRating: 'hard' as const,
      sessionKind: 'review' as const,
      bookmarkSnapshot: 'Page 45, problem 1',
      taskName: 'Calculus Review',
      topicName: 'Integrals',
      categoryName: 'Math',
      createdAt
    } as ActivityLog;
    expect(rowToActivityLog(row(log.id, activityLogToData(log)))).toEqual(log);

    const milestone = {
      id: asMilestoneId('milestone-v3'),
      workspaceId,
      title: 'Midterm Exam',
      scope: { kind: 'category' as const, categoryId: asCategoryId('category-a') },
      targetPercentage: 90,
      dueDate: '2026-12-15',
      startDate: '2026-10-01',
      status: 'achieved' as const,
      createdAt,
      updatedAt: createdAt
    } as Milestone;
    expect(rowToMilestone(row(milestone.id, milestoneToData(milestone)))).toEqual(milestone);
  });

  test('handles malformed JSON array columns gracefully without throwing', () => {
    const ws = rowToWorkspace(
      row('ws-bad-json', {
        name: 'Study',
        ownerId: 'user-a',
        restDays: '{invalid',
        holidayDates: 'not-json',
        frozenDates: '123',
        createdAt,
        updatedAt: createdAt
      })
    ) as unknown as Record<string, unknown>;
    expect(ws.restDays).toEqual([]);
    expect(ws.holidayDates).toEqual([]);
    expect(ws.frozenDates).toEqual([]);

    const task = rowToTask(
      row('task-bad-json', {
        workspaceId,
        topicId: 'topic-a',
        title: 'Task',
        taskWeight: 2,
        subtasks: '{{{',
        studyLinks: '"string"',
        createdAt,
        updatedAt: createdAt
      })
    ) as unknown as Record<string, unknown>;
    expect(task.subtasks).toEqual([]);
    expect(task.studyLinks).toEqual([]);
  });
});

describe('Appwrite schema', () => {
  test('uses unique table and column keys with workspace scoping', () => {
    const tableIds = APPWRITE_SCHEMA.map((table) => table.id);
    expect(new Set(tableIds).size).toBe(tableIds.length);

    for (const table of APPWRITE_SCHEMA) {
      const keys = table.columns.map((column) => column.key);
      expect(new Set(keys).size).toBe(keys.length);
      if (table.id !== 'workspaces' && table.id !== 'subscriptions') {
        expect(keys).toContain('workspaceId');
      }
    }
  });

  test('creates indexes only on existing columns', () => {
    for (const table of APPWRITE_SCHEMA) {
      const keys = new Set(table.columns.map((column) => column.key));
      for (const index of table.indexes) {
        for (const attribute of index.attributes) expect(keys.has(attribute)).toBe(true);
      }
    }
  });
});
