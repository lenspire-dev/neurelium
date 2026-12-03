import type { Task } from '../models/hierarchy';

/** The tasks a bulk "add to week" puts in the pool: open ones that are not there yet. */
export function tasksToSchedule(
  tasks: readonly Task[],
  scheduled: ReadonlySet<Task['id']>
): Task[] {
  return tasks.filter(
    (task) => task.status !== 'done' && task.status !== 'skipped' && !scheduled.has(task.id)
  );
}

export type ScheduleState = 'add' | 'scheduled' | 'none';

/** What a topic or category can still offer for the week. */
export function scheduleState(
  tasks: readonly Task[],
  scheduled: ReadonlySet<Task['id']>
): ScheduleState {
  if (tasksToSchedule(tasks, scheduled).length > 0) return 'add';
  return tasks.some((task) => scheduled.has(task.id)) ? 'scheduled' : 'none';
}
