import { describe, expect, test } from 'bun:test';
import type { Task } from '../models/hierarchy';
import type { TaskStatus } from '../models/task-status';
import { scheduleState, tasksToSchedule } from './week-selection';

function task(id: string, status: TaskStatus = 'todo'): Task {
  return { id, status } as unknown as Task;
}

const ids = (...values: string[]) => new Set(values) as unknown as ReadonlySet<Task['id']>;

describe('tasksToSchedule', () => {
  test('picks the open tasks that are not in the week yet', () => {
    const tasks = [task('a'), task('b', 'in_progress'), task('c')];

    expect(tasksToSchedule(tasks, ids('c')).map((item) => String(item.id))).toEqual(['a', 'b']);
  });

  test('leaves out finished and skipped tasks when adding in bulk', () => {
    expect(tasksToSchedule([task('a', 'done'), task('b', 'skipped')], ids())).toEqual([]);
  });
});

describe('scheduleState', () => {
  test('offers adding while an open task is missing from the week', () => {
    expect(scheduleState([task('a'), task('b')], ids('a'))).toBe('add');
  });

  test('reports scheduled once every open task is in the week', () => {
    expect(scheduleState([task('a'), task('b', 'done')], ids('a'))).toBe('scheduled');
  });

  test('has nothing to offer for empty or fully finished groups', () => {
    expect(scheduleState([], ids())).toBe('none');
    expect(scheduleState([task('a', 'done')], ids())).toBe('none');
  });
});
