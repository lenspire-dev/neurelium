import { describe, expect, test } from 'bun:test';
import type { Category, Task, Topic } from '#lib/domain/models/hierarchy.js';
import {
  asCategoryId,
  asTaskId,
  asTopicId,
  asWorkspaceId
} from '#lib/domain/models/identifiers.js';
import type { TaskStatus } from '#lib/domain/models/task-status.js';
import {
  buildFlatCategoryTree,
  categorySummaryStats,
  topicSummaryStats
} from './hierarchy-stats.js';

const workspaceId = asWorkspaceId('ws-1');
const timestamp = '2026-10-01T00:00:00.000Z';

function makeCategory(
  id: string,
  name: string,
  parentId: string | null = null
): Category {
  return {
    id: asCategoryId(id),
    workspaceId,
    parentId: parentId === null ? null : asCategoryId(parentId),
    name,
    icon: null,
    color: null,
    importanceWeight: 1,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function makeTopic(id: string, categoryId: string, name = id): Topic {
  return {
    id: asTopicId(id),
    workspaceId,
    categoryId: asCategoryId(categoryId),
    name,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function makeTask(
  id: string,
  topicId: string,
  options: {
    status?: TaskStatus;
    taskWeight?: number;
    estimatedMinutes?: number | null;
  } = {}
): Task {
  return {
    id: asTaskId(id),
    workspaceId,
    topicId: asTopicId(topicId),
    title: id,
    icon: null,
    taskWeight: options.taskWeight ?? 1,
    status: options.status ?? 'todo',
    statusChangedAt: null,
    doneDate: null,
    ...(options.estimatedMinutes !== undefined ? { estimatedMinutes: options.estimatedMinutes } : {}),
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

describe('categorySummaryStats', () => {
  test('aggregates tasks, topics, and subcategories across nested descendants and excludes skipped tasks', () => {
    const categories = [
      makeCategory('math', 'Matematik'),
      makeCategory('algebra', 'Cebir', 'math'),
      makeCategory('linear', 'Lineer Cebir', 'algebra'),
      makeCategory('physics', 'Fizik')
    ];
    const topics = [
      makeTopic('t-math', 'math'),
      makeTopic('t-algebra', 'algebra'),
      makeTopic('t-linear', 'linear'),
      makeTopic('t-physics', 'physics')
    ];
    const tasks = [
      makeTask('task-1', 't-math', { status: 'done', estimatedMinutes: 45 }),
      makeTask('task-2', 't-algebra', { status: 'in_progress', estimatedMinutes: 30 }),
      // Falls back to taskWeight * 20 = 40 minutes
      makeTask('task-3', 't-linear', { status: 'todo', taskWeight: 2, estimatedMinutes: null }),
      // Skipped tasks are completely excluded
      makeTask('task-4', 't-linear', { status: 'skipped', estimatedMinutes: 90 }),
      // Unrelated category task is ignored
      makeTask('task-5', 't-physics', { status: 'todo', estimatedMinutes: 60 })
    ];

    expect(categorySummaryStats('math', categories, topics, tasks)).toEqual({
      totalTasks: 3,
      doneTasks: 1,
      remainingTasks: 2,
      remainingMinutes: 70,
      progressPercent: 33,
      topicCount: 3,
      subcategoryCount: 2
    });
  });

  test('returns zeroed task stats for leaf category with no active tasks', () => {
    const categories = [makeCategory('empty', 'Boş')];
    const topics = [makeTopic('t-empty', 'empty')];
    const tasks = [makeTask('task-skip', 't-empty', { status: 'skipped', estimatedMinutes: 25 })];

    expect(categorySummaryStats('empty', categories, topics, tasks)).toEqual({
      totalTasks: 0,
      doneTasks: 0,
      remainingTasks: 0,
      remainingMinutes: 0,
      progressPercent: 0,
      topicCount: 1,
      subcategoryCount: 0
    });
  });

  test('rounds progressPercent and handles 100% completion', () => {
    const categories = [makeCategory('bio', 'Biyoloji')];
    const topics = [makeTopic('t-bio', 'bio')];
    const twoOfThree = [
      makeTask('t1', 't-bio', { status: 'done', estimatedMinutes: 20 }),
      makeTask('t2', 't-bio', { status: 'done', estimatedMinutes: 20 }),
      makeTask('t3', 't-bio', { status: 'todo', estimatedMinutes: 15 })
    ];

    expect(categorySummaryStats('bio', categories, topics, twoOfThree)).toEqual({
      totalTasks: 3,
      doneTasks: 2,
      remainingTasks: 1,
      remainingMinutes: 15,
      progressPercent: 67,
      topicCount: 1,
      subcategoryCount: 0
    });

    const allDone = [
      makeTask('t1', 't-bio', { status: 'done', estimatedMinutes: 20 }),
      makeTask('t2', 't-bio', { status: 'done', estimatedMinutes: 30 })
    ];
    expect(categorySummaryStats('bio', categories, topics, allDone)).toEqual({
      totalTasks: 2,
      doneTasks: 2,
      remainingTasks: 0,
      remainingMinutes: 0,
      progressPercent: 100,
      topicCount: 1,
      subcategoryCount: 0
    });
  });
});

describe('topicSummaryStats', () => {
  test('computes stats for a single topic excluding skipped tasks and using weight fallback', () => {
    const tasks = [
      makeTask('t1', 'topic-1', { status: 'done', estimatedMinutes: 20 }),
      makeTask('t2', 'topic-1', { status: 'todo', estimatedMinutes: 15 }),
      makeTask('t3', 'topic-1', { status: 'in_progress', taskWeight: 3 }),
      makeTask('t4', 'topic-1', { status: 'skipped', estimatedMinutes: 100 }),
      makeTask('t5', 'topic-2', { status: 'todo', estimatedMinutes: 50 })
    ];

    expect(topicSummaryStats('topic-1', tasks)).toEqual({
      totalTasks: 3,
      doneTasks: 1,
      remainingMinutes: 75,
      progressPercent: 33
    });
  });

  test('returns zeros when topic has no tasks or only skipped tasks', () => {
    expect(topicSummaryStats('topic-empty', [])).toEqual({
      totalTasks: 0,
      doneTasks: 0,
      remainingMinutes: 0,
      progressPercent: 0
    });

    expect(
      topicSummaryStats('topic-skip', [
        makeTask('t1', 'topic-skip', { status: 'skipped', estimatedMinutes: 40 })
      ])
    ).toEqual({
      totalTasks: 0,
      doneTasks: 0,
      remainingMinutes: 0,
      progressPercent: 0
    });
  });
});

describe('buildFlatCategoryTree', () => {
  test('returns sorted roots only when nothing is expanded and marks hasChildren', () => {
    const categories = [
      makeCategory('phys', 'Fizik'),
      makeCategory('math', 'Matematik'),
      makeCategory('alg', 'Cebir', 'math'),
      makeCategory('bio', 'Biyoloji')
    ];

    const nodes = buildFlatCategoryTree(categories, new Set());
    expect(
      nodes.map((node) => ({
        id: node.category.id,
        depth: node.depth,
        hasChildren: node.hasChildren
      }))
    ).toEqual([
      { id: asCategoryId('bio'), depth: 0, hasChildren: false },
      { id: asCategoryId('phys'), depth: 0, hasChildren: false },
      { id: asCategoryId('math'), depth: 0, hasChildren: true }
    ]);
  });

  test('expands nested descendants depth-first only when ancestors are expanded', () => {
    const categories = [
      makeCategory('math', 'Matematik'),
      makeCategory('geom', 'Geometri', 'math'),
      makeCategory('alg', 'Cebir', 'math'),
      makeCategory('lin', 'Lineer', 'alg'),
      makeCategory('phys', 'Fizik'),
      makeCategory('mech', 'Mekanik', 'phys')
    ];

    // 'alg' is expanded, 'math' is expanded, 'phys' is collapsed
    const expanded = new Set(['math', 'alg']);
    const nodes = buildFlatCategoryTree(categories, expanded);

    expect(
      nodes.map((node) => `${node.depth}:${node.category.name}:${node.hasChildren}`)
    ).toEqual([
      '0:Fizik:true',
      '0:Matematik:true',
      '1:Cebir:true',
      '2:Lineer:false',
      '1:Geometri:false'
    ]);

    // If 'math' is collapsed while 'alg' is still in expandedIds, 'alg' and 'lin' stay hidden
    const collapsedRoot = buildFlatCategoryTree(categories, new Set(['alg']));
    expect(collapsedRoot.map((node) => node.category.name)).toEqual(['Fizik', 'Matematik']);
  });

  test('sorts siblings using Turkish locale collation by default', () => {
    const categories = [
      makeCategory('d', 'Ders'),
      makeCategory('c-cedilla', 'Çalışma'),
      makeCategory('c', 'Cebir')
    ];

    const nodes = buildFlatCategoryTree(categories, new Set());
    expect(nodes.map((node) => node.category.name)).toEqual(['Cebir', 'Çalışma', 'Ders']);
  });

  test('guards against cycles and ignores orphaned categories', () => {
    const categories = [
      makeCategory('root', 'Kök'),
      makeCategory('a', 'A', 'root'),
      // Cycle back-edge to already visited 'root'
      makeCategory('root', 'Kök Döngü', 'a'),
      // Orphaned cycle (neither has parentId === null)
      makeCategory('c1', 'C1', 'c2'),
      makeCategory('c2', 'C2', 'c1')
    ];

    const nodes = buildFlatCategoryTree(categories, new Set(['root', 'a', 'c1', 'c2']));
    expect(nodes.map((node) => `${node.depth}:${node.category.id}:${node.hasChildren}`)).toEqual([
      '0:root:true',
      '1:a:false'
    ]);
  });

  test('handles empty category list', () => {
    expect(buildFlatCategoryTree([], new Set())).toEqual([]);
  });
});
