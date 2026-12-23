import { describe, expect, test } from 'bun:test';
import type { Milestone } from '../../domain/models/analytics';
import type { ActivityLog } from '../../domain/models/execution';
import type { Category, Task, Topic } from '../../domain/models/hierarchy';
import {
  asWorkspaceId,
  type CategoryId,
  type MilestoneId,
  type TaskId,
  type TopicId,
  type WeeklyPoolEntryId,
} from '../../domain/models/identifiers';
import type { WeeklyPoolEntry } from '../../domain/models/planning';
import type { ActivityLogRepository } from '../../domain/ports/activity-log-repository';
import type { CategoryRepository } from '../../domain/ports/category-repository';
import type { MilestoneRepository } from '../../domain/ports/milestone-repository';
import type { TaskRepository } from '../../domain/ports/task-repository';
import type { TopicRepository } from '../../domain/ports/topic-repository';
import type { WeeklyPoolRepository } from '../../domain/ports/weekly-pool-repository';
import { NotFoundError, ValidationError } from '../errors';
import {
  requireBookmark,
  requireDifficultyRating,
  requireEstimatedMinutes,
  requireMilestoneStatus,
  requireRecurrenceRule,
  requireRestDays,
  requireStudyLinks,
  requireSubtasks,
} from '../validation';
import { getStudyRecommendation } from './analytics';
import { completeTask, setWeeklyEntryStatus } from './execution';
import {
  createCategory,
  createTask,
  createTopic,
  setTaskStatus,
  updateTask,
} from './hierarchy';
import {
  createMilestone,
  scheduleMilestoneMissingTasks,
  updateMilestone,
} from './milestones';
import {
  addTaskToWeek,
  materializeWeekHabits,
  previewWeekRollover,
  rolloverWeek,
  setEntryPlannedDate,
} from './planning';

const workspaceId = asWorkspaceId('ws-v3');
const weekStart = '2026-10-26'; // Monday
const nextWeek = '2026-11-02'; // Monday
const sundayWeekStart = '2026-10-25'; // Sunday
const nextSundayWeekStart = '2026-11-01'; // Sunday

function createHarness() {
  const categories = new Map<CategoryId, Category>();
  const topics = new Map<TopicId, Topic>();
  const tasks = new Map<TaskId, Task>();
  const entries = new Map<WeeklyPoolEntryId, WeeklyPoolEntry>();
  const logs = new Map<string, ActivityLog>();
  const milestones = new Map<MilestoneId, Milestone>();

  let seq = 0;

  const categoryRepository: CategoryRepository = {
    async findById(workspace, id) {
      const item = categories.get(id);
      return item?.workspaceId === workspace ? item : null;
    },
    async listByWorkspace(workspace) {
      return [...categories.values()].filter((item) => item.workspaceId === workspace);
    },
    async listChildren(workspace, parentId) {
      return [...categories.values()].filter(
        (item) => item.workspaceId === workspace && item.parentId === parentId
      );
    },
    async save(item) {
      categories.set(item.id, item);
      return item;
    },
    async delete(workspace, id) {
      if (categories.get(id)?.workspaceId === workspace) categories.delete(id);
    },
  };

  const topicRepository: TopicRepository = {
    async findById(workspace, id) {
      const item = topics.get(id);
      return item?.workspaceId === workspace ? item : null;
    },
    async listByWorkspace(workspace) {
      return [...topics.values()].filter((item) => item.workspaceId === workspace);
    },
    async listByCategory(workspace, categoryId) {
      return [...topics.values()].filter(
        (item) => item.workspaceId === workspace && item.categoryId === categoryId
      );
    },
    async save(item) {
      topics.set(item.id, item);
      return item;
    },
    async delete(workspace, id) {
      if (topics.get(id)?.workspaceId === workspace) topics.delete(id);
    },
  };

  const taskRepository: TaskRepository = {
    async findById(workspace, id) {
      const item = tasks.get(id);
      return item?.workspaceId === workspace ? item : null;
    },
    async listByWorkspace(workspace) {
      return [...tasks.values()].filter((item) => item.workspaceId === workspace);
    },
    async listByTopic(workspace, topicId) {
      return [...tasks.values()].filter(
        (item) => item.workspaceId === workspace && item.topicId === topicId
      );
    },
    async save(item) {
      tasks.set(item.id, item);
      return item;
    },
    async delete(workspace, id) {
      if (tasks.get(id)?.workspaceId === workspace) tasks.delete(id);
    },
  };

  const weeklyPoolRepository: WeeklyPoolRepository = {
    async findById(workspace, id) {
      const item = entries.get(id);
      return item?.workspaceId === workspace ? item : null;
    },
    async listByWeek(workspace, targetWeek) {
      return [...entries.values()].filter(
        (item) => item.workspaceId === workspace && item.weekStart === targetWeek
      );
    },
    async listByWorkspace(workspace) {
      return [...entries.values()].filter((item) => item.workspaceId === workspace);
    },
    async listByTask(workspace, taskId) {
      return [...entries.values()].filter(
        (item) => item.workspaceId === workspace && item.taskId === taskId
      );
    },
    async save(item) {
      entries.set(item.id, item);
      return item;
    },
    async delete(workspace, id) {
      if (entries.get(id)?.workspaceId === workspace) entries.delete(id);
    },
  };

  const activityLogRepository: ActivityLogRepository = {
    async listByWorkspace(workspace) {
      return [...logs.values()].filter((item) => item.workspaceId === workspace);
    },
    async listByDateRange(workspace, from, to) {
      return [...logs.values()].filter(
        (item) =>
          item.workspaceId === workspace &&
          item.completedDate >= from &&
          item.completedDate <= to
      );
    },
    async listByTask(workspace, taskId) {
      return [...logs.values()].filter(
        (item) => item.workspaceId === workspace && item.taskId === taskId
      );
    },
    async save(item) {
      logs.set(item.id, item);
      return item;
    },
    async delete(workspace, id) {
      if (logs.get(id)?.workspaceId === workspace) logs.delete(id);
    },
  };

  const milestoneRepository: MilestoneRepository = {
    async findById(workspace, id) {
      const item = milestones.get(id);
      return item?.workspaceId === workspace ? item : null;
    },
    async listByWorkspace(workspace) {
      return [...milestones.values()].filter((item) => item.workspaceId === workspace);
    },
    async save(item) {
      milestones.set(item.id, item);
      return item;
    },
    async delete(workspace, id) {
      if (milestones.get(id)?.workspaceId === workspace) milestones.delete(id);
    },
  };

  const deps = {
    categories: categoryRepository,
    topics: topicRepository,
    tasks: taskRepository,
    weeklyPool: weeklyPoolRepository,
    activityLogs: activityLogRepository,
    milestones: milestoneRepository,
    clock: { now: () => new Date('2026-10-28T10:00:00.000Z') },
    ids: { next: () => `id-${++seq}` },
  };

  return { deps, tasks, entries, logs, milestones };
}

describe('v3 validation helpers', () => {
  test('requireEstimatedMinutes accepts 1..1440 and rejects out-of-range', () => {
    expect(requireEstimatedMinutes(1)).toBe(1);
    expect(requireEstimatedMinutes(45)).toBe(45);
    expect(requireEstimatedMinutes(1440)).toBe(1440);
    expect(() => requireEstimatedMinutes(0)).toThrow(ValidationError);
    expect(() => requireEstimatedMinutes(1441)).toThrow(ValidationError);
    expect(() => requireEstimatedMinutes(12.5)).toThrow(ValidationError);
  });

  test('requireRecurrenceRule validates daily, weekdays, and times_per_week', () => {
    expect(requireRecurrenceRule('daily')).toBe('daily');
    expect(requireRecurrenceRule('weekdays:1,3,5')).toBe('weekdays:1,3,5');
    expect(requireRecurrenceRule('weekdays:0,6')).toBe('weekdays:0,6');
    expect(requireRecurrenceRule('times_per_week:3')).toBe('times_per_week:3');

    expect(() => requireRecurrenceRule('')).toThrow(ValidationError);
    expect(() => requireRecurrenceRule('weekly')).toThrow(ValidationError);
    expect(() => requireRecurrenceRule('weekdays:7')).toThrow(ValidationError);
    expect(() => requireRecurrenceRule('weekdays:1,1')).toThrow(ValidationError);
    expect(() => requireRecurrenceRule('times_per_week:0')).toThrow(ValidationError);
    expect(() => requireRecurrenceRule('times_per_week:8')).toThrow(ValidationError);
  });

  test('requireDifficultyRating validates easy, medium, hard', () => {
    expect(requireDifficultyRating('easy')).toBe('easy');
    expect(requireDifficultyRating('medium')).toBe('medium');
    expect(requireDifficultyRating('hard')).toBe('hard');
    expect(() => requireDifficultyRating('extreme')).toThrow(ValidationError);
  });

  test('requireSubtasks enforces max 30 items and title length 1..200', () => {
    const valid = requireSubtasks([
      { id: ' s1 ', title: ' Read chapter 1 ', done: false, order: 0 },
    ]);
    expect(valid).toEqual([{ id: 's1', title: 'Read chapter 1', done: false, order: 0 }]);

    const tooMany = Array.from({ length: 31 }, (_, i) => ({
      id: `s-${i}`,
      title: `Step ${i}`,
      done: false,
      order: i,
    }));
    expect(() => requireSubtasks(tooMany)).toThrow(ValidationError);
    expect(() =>
      requireSubtasks([{ id: 's1', title: '   ', done: false, order: 0 }])
    ).toThrow(ValidationError);
    expect(() =>
      requireSubtasks([{ id: 's1', title: 'a'.repeat(201), done: false, order: 0 }])
    ).toThrow(ValidationError);
  });

  test('requireStudyLinks enforces max 10 items and http/https URLs only', () => {
    const valid = requireStudyLinks([
      { id: 'l1', title: 'MDN', url: 'https://developer.mozilla.org' },
      { id: 'l2', title: 'Local', url: 'http://example.com/docs' },
    ]);
    expect(valid).toHaveLength(2);

    const tooMany = Array.from({ length: 11 }, (_, i) => ({
      id: `l-${i}`,
      title: `Link ${i}`,
      url: `https://example.com/${i}`,
    }));
    expect(() => requireStudyLinks(tooMany)).toThrow(ValidationError);
    expect(() =>
      requireStudyLinks([{ id: 'l1', title: 'XSS', url: 'javascript:alert(1)' }])
    ).toThrow(ValidationError);
    expect(() =>
      requireStudyLinks([{ id: 'l1', title: 'Bad', url: 'not-a-url' }])
    ).toThrow(ValidationError);
  });

  test('requireBookmark enforces max 512 chars', () => {
    expect(requireBookmark('  Page 42, Q3  ')).toBe('Page 42, Q3');
    expect(requireBookmark('a'.repeat(512))).toHaveLength(512);
    expect(() => requireBookmark('a'.repeat(513))).toThrow(ValidationError);
  });

  test('requireMilestoneStatus and requireRestDays validate domains', () => {
    expect(requireMilestoneStatus('achieved')).toBe('achieved');
    expect(requireMilestoneStatus('paused')).toBe('paused');
    expect(() => requireMilestoneStatus('unknown')).toThrow(ValidationError);

    expect(requireRestDays([0, 6])).toEqual([0, 6]);
    expect(() => requireRestDays([7])).toThrow(ValidationError);
    expect(() => requireRestDays([0, 0])).toThrow(ValidationError);
  });
});

describe('v3 hierarchy use-cases (createTask & updateTask)', () => {
  test('creates and updates task with v3 metadata fields', async () => {
    const { deps } = createHarness();
    const cat = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Math',
      importanceWeight: 4,
    });
    const topic = await createTopic(deps, {
      workspaceId,
      categoryId: cat.id,
      name: 'Calculus',
    });

    const created = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Derivatives practice',
      taskWeight: 3,
      estimatedMinutes: 45,
      recurrenceRule: 'weekdays:1,3,5',
      srEnabled: true,
      difficulty: 'medium',
      contextBookmark: 'Page 42, Q3',
      subtasks: [{ id: 'st-1', title: 'Review rules', done: false, order: 0 }],
      studyLinks: [{ id: 'lk-1', title: 'Notes', url: 'https://example.com/calc' }],
    });

    expect(created.estimatedMinutes).toBe(45);
    expect(created.recurrenceRule).toBe('weekdays:1,3,5');
    expect(created.srEnabled).toBe(true);
    expect(created.difficulty).toBe('medium');
    expect(created.contextBookmark).toBe('Page 42, Q3');
    expect(created.subtasks).toHaveLength(1);
    expect(created.studyLinks).toHaveLength(1);

    const updated = await updateTask(deps, {
      workspaceId,
      taskId: created.id,
      estimatedMinutes: 30,
      contextBookmark: 'Page 50, done',
      difficulty: 'easy',
      recurrenceRule: null,
    });

    expect(updated.estimatedMinutes).toBe(30);
    expect(updated.contextBookmark).toBe('Page 50, done');
    expect(updated.difficulty).toBe('easy');
    expect(updated.recurrenceRule).toBeNull();
    expect(updated.srEnabled).toBe(true);
    expect(updated.subtasks).toHaveLength(1);
  });

  test('rejects invalid v3 task fields', async () => {
    const { deps } = createHarness();
    const cat = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Math',
      importanceWeight: 3,
    });
    const topic = await createTopic(deps, {
      workspaceId,
      categoryId: cat.id,
      name: 'Algebra',
    });

    await expect(
      createTask(deps, {
        workspaceId,
        topicId: topic.id,
        title: 'Bad link task',
        taskWeight: 2,
        studyLinks: [{ id: 'l1', title: 'Bad', url: 'javascript:void(0)' }],
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      createTask(deps, {
        workspaceId,
        topicId: topic.id,
        title: 'Bad recurrence',
        taskWeight: 2,
        recurrenceRule: 'every_tuesday',
      })
    ).rejects.toThrow(ValidationError);
  });
});

describe('v3 planning use-cases', () => {
  test('addTaskToWeek supports plannedDate, kind, and sunday weekStartsOn', async () => {
    const { deps } = createHarness();
    const cat = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Physics',
      importanceWeight: 4,
    });
    const topic = await createTopic(deps, {
      workspaceId,
      categoryId: cat.id,
      name: 'Optics',
    });
    const task = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Lenses',
      taskWeight: 2,
    });

    const entry = await addTaskToWeek(deps, {
      workspaceId,
      taskId: task.id,
      weekStart: sundayWeekStart,
      plannedDate: '2026-10-27',
      kind: 'review',
      weekStartsOn: 'sunday',
    });

    expect(entry.plannedDate).toBe('2026-10-27');
    expect(entry.kind).toBe('review');

    await expect(
      addTaskToWeek(deps, {
        workspaceId,
        taskId: task.id,
        weekStart,
        plannedDate: '2026-11-05',
      })
    ).rejects.toThrow(ValidationError);
  });

  test('setEntryPlannedDate updates and clears plannedDate with bounds check', async () => {
    const { deps } = createHarness();
    const cat = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'History',
      importanceWeight: 3,
    });
    const topic = await createTopic(deps, {
      workspaceId,
      categoryId: cat.id,
      name: 'Modern',
    });
    const task = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Timeline',
      taskWeight: 2,
    });
    const entry = await addTaskToWeek(deps, {
      workspaceId,
      taskId: task.id,
      weekStart,
    });

    const planned = await setEntryPlannedDate(deps, {
      workspaceId,
      entryId: entry.id,
      plannedDate: '2026-10-29',
    });
    expect(planned.plannedDate).toBe('2026-10-29');

    const cleared = await setEntryPlannedDate(deps, {
      workspaceId,
      entryId: entry.id,
      plannedDate: null,
    });
    expect(cleared.plannedDate).toBeNull();

    await expect(
      setEntryPlannedDate(deps, {
        workspaceId,
        entryId: entry.id,
        plannedDate: '2026-11-10',
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      setEntryPlannedDate(deps, {
        workspaceId,
        entryId: 'missing' as WeeklyPoolEntryId,
        plannedDate: '2026-10-29',
      })
    ).rejects.toThrow(NotFoundError);
  });

  test('materializeWeekHabits creates habit entries idempotently', async () => {
    const { deps } = createHarness();
    const cat = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Languages',
      importanceWeight: 3,
    });
    const topic = await createTopic(deps, {
      workspaceId,
      categoryId: cat.id,
      name: 'English',
    });

    await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Vocab cards',
      taskWeight: 1,
      recurrenceRule: 'weekdays:1,3,5',
    });
    await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Listening session',
      taskWeight: 2,
      recurrenceRule: 'times_per_week:2',
    });
    await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'One-off essay',
      taskWeight: 3,
    });

    const first = await materializeWeekHabits(deps, { workspaceId, weekStart });
    expect(first).toHaveLength(5);
    expect(first.every((e) => e.kind === 'habit')).toBe(true);
    expect(first.filter((e) => e.plannedDate !== null).map((e) => e.plannedDate)).toEqual([
      '2026-10-26',
      '2026-10-28',
      '2026-10-30',
    ]);
    expect(first.filter((e) => e.plannedDate === null)).toHaveLength(2);

    // Calling again is completely idempotent
    const second = await materializeWeekHabits(deps, { workspaceId, weekStart });
    expect(second).toHaveLength(0);
  });

  test('previewWeekRollover and rolloverWeek never roll over habit entries', async () => {
    const { deps } = createHarness();
    const cat = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'CS',
      importanceWeight: 5,
    });
    const topic = await createTopic(deps, {
      workspaceId,
      categoryId: cat.id,
      name: 'Algorithms',
    });

    const habitTask = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Daily Leetcode',
      taskWeight: 2,
      recurrenceRule: 'daily',
    });
    const oneOffTask = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Implement Dijkstra',
      taskWeight: 4,
    });

    await addTaskToWeek(deps, {
      workspaceId,
      taskId: habitTask.id,
      weekStart: sundayWeekStart,
      kind: 'habit',
      weekStartsOn: 'sunday',
    });
    await addTaskToWeek(deps, {
      workspaceId,
      taskId: oneOffTask.id,
      weekStart: sundayWeekStart,
      kind: 'one_off',
      weekStartsOn: 'sunday',
    });

    const preview = await previewWeekRollover(deps, {
      workspaceId,
      weekStart: sundayWeekStart,
      weekStartsOn: 'sunday',
    });
    expect(preview.incomplete.map((e) => e.taskId)).toEqual([oneOffTask.id]);

    const rolled = await rolloverWeek(deps, {
      workspaceId,
      fromWeekStart: sundayWeekStart,
      toWeekStart: nextSundayWeekStart,
      weekStartsOn: 'sunday',
    });
    expect(rolled.map((e) => e.taskId)).toEqual([oneOffTask.id]);
  });
});

describe('v3 execution use-cases (recurrence & spaced repetition)', () => {
  test('completing a recurring task keeps task.status non-done and records log metadata', async () => {
    const { deps, tasks } = createHarness();
    const cat = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Music',
      importanceWeight: 3,
    });
    const topic = await createTopic(deps, {
      workspaceId,
      categoryId: cat.id,
      name: 'Piano',
    });
    const habit = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Scales',
      taskWeight: 1,
      recurrenceRule: 'daily',
    });

    const entry = await addTaskToWeek(deps, {
      workspaceId,
      taskId: habit.id,
      weekStart,
      plannedDate: '2026-10-28',
      kind: 'habit',
    });

    const result = await setWeeklyEntryStatus(deps, {
      workspaceId,
      entryId: entry.id,
      status: 'done',
      completedDate: '2026-10-28',
      difficultyRating: 'easy',
      bookmarkSnapshot: 'C major 100bpm',
    });

    expect(result.entry.status).toBe('done');
    expect(result.log?.difficultyRating).toBe('easy');
    expect(result.log?.sessionKind).toBe('habit');
    expect(result.log?.bookmarkSnapshot).toBe('C major 100bpm');
    expect(tasks.get(habit.id)?.status).toBe('todo');
  });

  test('completing an srEnabled task advances spaced-repetition schedule', async () => {
    const { deps, tasks } = createHarness();
    const cat = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Biology',
      importanceWeight: 4,
    });
    const topic = await createTopic(deps, {
      workspaceId,
      categoryId: cat.id,
      name: 'Cells',
    });
    const srTask = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Mitosis phases',
      taskWeight: 3,
      srEnabled: true,
    });

    const entry1 = await addTaskToWeek(deps, {
      workspaceId,
      taskId: srTask.id,
      weekStart,
      kind: 'review',
    });

    await completeTask(deps, {
      workspaceId,
      taskId: srTask.id,
      weekStart,
      completedDate: '2026-10-28',
      entryId: entry1.id,
      difficultyRating: 'medium',
    });

    const afterFirst = tasks.get(srTask.id)!;
    expect(afterFirst.status).toBe('done');
    expect(afterFirst.srStage).toBe(0);
    expect(afterFirst.srIntervalDays).toBe(1);
    expect(afterFirst.srDueDate).toBe('2026-10-29');
    expect(afterFirst.difficulty).toBe('medium');

    // Second review rated 'easy' jumps +2 stages (0 -> 2 => 7 days)
    const entry2 = await addTaskToWeek(deps, {
      workspaceId,
      taskId: srTask.id,
      weekStart: nextWeek,
      kind: 'review',
    });
    await completeTask(deps, {
      workspaceId,
      taskId: srTask.id,
      weekStart: nextWeek,
      completedDate: '2026-11-02',
      entryId: entry2.id,
      difficultyRating: 'easy',
    });

    const afterSecond = tasks.get(srTask.id)!;
    expect(afterSecond.srStage).toBe(2);
    expect(afterSecond.srIntervalDays).toBe(7);
    expect(afterSecond.srDueDate).toBe('2026-11-09');
    expect(afterSecond.difficulty).toBe('easy');
  });
});

describe('v3 milestone use-cases', () => {
  test('createMilestone & updateMilestone support startDate and status', async () => {
    const { deps } = createHarness();
    const cat = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Exam',
      importanceWeight: 5,
    });

    const created = await createMilestone(deps, {
      workspaceId,
      title: 'Midterm ready',
      scope: { kind: 'category', categoryId: cat.id },
      targetPercentage: 80,
      startDate: '2026-10-01',
      dueDate: '2026-11-15',
      status: 'active',
    });

    expect(created.startDate).toBe('2026-10-01');
    expect(created.status).toBe('active');

    const updated = await updateMilestone(deps, {
      workspaceId,
      milestoneId: created.id,
      status: 'achieved',
    });
    expect(updated.status).toBe('achieved');

    await expect(
      createMilestone(deps, {
        workspaceId,
        title: 'Invalid dates',
        scope: { kind: 'category', categoryId: cat.id },
        targetPercentage: 50,
        startDate: '2026-12-01',
        dueDate: '2026-11-01',
      })
    ).rejects.toThrow(ValidationError);
  });

  test('scheduleMilestoneMissingTasks adds unscheduled incomplete tasks up to maxTasks', async () => {
    const { deps } = createHarness();
    const root = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Science',
      importanceWeight: 5,
    });
    const child = await createCategory(deps, {
      workspaceId,
      parentId: root.id,
      name: 'Chemistry',
      importanceWeight: 4,
    });
    const topic = await createTopic(deps, {
      workspaceId,
      categoryId: child.id,
      name: 'Organic',
    });

    const tDone = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Done task',
      taskWeight: 5,
    });
    await setTaskStatus(deps, { workspaceId, taskId: tDone.id, status: 'done' });

    const tSkipped = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Skipped task',
      taskWeight: 5,
    });
    await setTaskStatus(deps, { workspaceId, taskId: tSkipped.id, status: 'skipped' });

    const tAlready = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Already scheduled',
      taskWeight: 5,
    });
    await addTaskToWeek(deps, { workspaceId, taskId: tAlready.id, weekStart });

    const tLow = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Low weight',
      taskWeight: 1,
    });
    const tHigh = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'High weight',
      taskWeight: 4,
    });
    const tMed = await createTask(deps, {
      workspaceId,
      topicId: topic.id,
      title: 'Med weight',
      taskWeight: 3,
    });

    const milestone = await createMilestone(deps, {
      workspaceId,
      title: 'Finish Science',
      scope: { kind: 'category', categoryId: root.id },
      targetPercentage: 100,
      dueDate: '2026-11-20',
    });

    const added = await scheduleMilestoneMissingTasks(deps, {
      workspaceId,
      milestoneId: milestone.id,
      weekStart,
      maxTasks: 2,
    });

    expect(added.map((e) => e.taskId)).toEqual([tHigh.id, tMed.id]);

    // Second call picks up the remaining missing task
    const addedMore = await scheduleMilestoneMissingTasks(deps, {
      workspaceId,
      milestoneId: milestone.id,
      weekStart,
    });
    expect(addedMore.map((e) => e.taskId)).toEqual([tLow.id]);
  });
});

describe('v3 analytics use-cases (getStudyRecommendation)', () => {
  test('passes milestones, options, and weekStartsOn to recommendStudyTasks', async () => {
    const { deps } = createHarness();
    const math = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Math',
      importanceWeight: 3,
    });
    const lit = await createCategory(deps, {
      workspaceId,
      parentId: null,
      name: 'Literature',
      importanceWeight: 3,
    });
    const mathTopic = await createTopic(deps, {
      workspaceId,
      categoryId: math.id,
      name: 'Geometry',
    });
    const litTopic = await createTopic(deps, {
      workspaceId,
      categoryId: lit.id,
      name: 'Poetry',
    });

    const mathTask = await createTask(deps, {
      workspaceId,
      topicId: mathTopic.id,
      title: 'Triangles',
      taskWeight: 2,
      estimatedMinutes: 15,
    });
    const litTask = await createTask(deps, {
      workspaceId,
      topicId: litTopic.id,
      title: 'Sonnets',
      taskWeight: 2,
      estimatedMinutes: 60,
    });

    await addTaskToWeek(deps, {
      workspaceId,
      taskId: mathTask.id,
      weekStart: sundayWeekStart,
      weekStartsOn: 'sunday',
    });
    await addTaskToWeek(deps, {
      workspaceId,
      taskId: litTask.id,
      weekStart: sundayWeekStart,
      weekStartsOn: 'sunday',
    });

    const milestone = await createMilestone(deps, {
      workspaceId,
      title: 'Poetry Exam',
      scope: { kind: 'category', categoryId: lit.id },
      targetPercentage: 100,
      dueDate: '2026-10-30',
    });

    const deadlineRec = await getStudyRecommendation(deps, {
      workspaceId,
      weekStart: sundayWeekStart,
      today: '2026-10-28',
      weekStartsOn: 'sunday',
      milestones: [milestone],
      options: { strategy: 'deadline' },
    });
    expect(deadlineRec.primary?.task.id).toBe(litTask.id);

    const lowEnergyRec = await getStudyRecommendation(deps, {
      workspaceId,
      weekStart: sundayWeekStart,
      today: '2026-10-28',
      weekStartsOn: 'sunday',
      options: { lowEnergyMode: true },
    });
    expect(lowEnergyRec.primary?.task.id).toBe(mathTask.id);
    expect(lowEnergyRec.alternatives).toHaveLength(0);
  });
});
