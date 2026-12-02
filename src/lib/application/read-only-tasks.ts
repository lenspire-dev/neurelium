import type { Task } from '../domain/models/hierarchy';
import type { TaskRepository } from '../domain/ports/task-repository';

/**
 * Task repository for roles that may record progress but not edit the plan
 * (learner). Reads pass through; writes are skipped so completion flows still
 * update the weekly entry and logs without touching task rows, which the
 * server would reject anyway.
 */
export function readOnlyTasks(inner: TaskRepository): TaskRepository {
  return {
    findById: (workspaceId, taskId) => inner.findById(workspaceId, taskId),
    listByWorkspace: (workspaceId) => inner.listByWorkspace(workspaceId),
    listByTopic: (workspaceId, topicId) => inner.listByTopic(workspaceId, topicId),
    async save(task: Task) {
      return task;
    },
    async delete() {
      throw new Error('This role cannot delete tasks.');
    }
  };
}
