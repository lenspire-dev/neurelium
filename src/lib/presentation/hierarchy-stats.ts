import { resolveEstimatedMinutes } from '#lib/domain/algorithms/capacity.js';
import type { Category, Task, Topic } from '#lib/domain/models/hierarchy.js';
import { asCategoryId, type CategoryId } from '#lib/domain/models/identifiers.js';
import { categoryDescendantIds } from './tree.js';

export interface CategorySummaryStats {
  readonly totalTasks: number;
  readonly doneTasks: number;
  readonly remainingTasks: number;
  readonly remainingMinutes: number;
  readonly progressPercent: number;
  readonly topicCount: number;
  readonly subcategoryCount: number;
}

export interface TopicSummaryStats {
  readonly totalTasks: number;
  readonly doneTasks: number;
  readonly remainingMinutes: number;
  readonly progressPercent: number;
}

export interface FlatTreeNode {
  readonly category: Category;
  readonly depth: number;
  readonly hasChildren: boolean;
}

export function categorySummaryStats(
  categoryId: string,
  categories: readonly Category[],
  topics: readonly Topic[],
  tasks: readonly Task[]
): CategorySummaryStats {
  const descendantIds = categoryDescendantIds(categories, asCategoryId(categoryId));
  const scopedTopicIds = new Set<string>();

  for (const topic of topics) {
    if (descendantIds.has(topic.categoryId)) {
      scopedTopicIds.add(topic.id);
    }
  }

  let totalTasks = 0;
  let doneTasks = 0;
  let remainingMinutes = 0;

  for (const task of tasks) {
    if (!scopedTopicIds.has(task.topicId)) continue;
    if (task.status === 'skipped') continue;

    totalTasks += 1;
    if (task.status === 'done') {
      doneTasks += 1;
    } else {
      remainingMinutes += resolveEstimatedMinutes(task);
    }
  }

  const remainingTasks = totalTasks - doneTasks;
  const progressPercent = totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);

  return {
    totalTasks,
    doneTasks,
    remainingTasks,
    remainingMinutes,
    progressPercent,
    topicCount: scopedTopicIds.size,
    subcategoryCount: descendantIds.size - 1
  };
}

export function topicSummaryStats(
  topicId: string,
  tasks: readonly Task[]
): TopicSummaryStats {
  let totalTasks = 0;
  let doneTasks = 0;
  let remainingMinutes = 0;

  for (const task of tasks) {
    if (task.topicId !== topicId) continue;
    if (task.status === 'skipped') continue;

    totalTasks += 1;
    if (task.status === 'done') {
      doneTasks += 1;
    } else {
      remainingMinutes += resolveEstimatedMinutes(task);
    }
  }

  const progressPercent = totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);

  return {
    totalTasks,
    doneTasks,
    remainingMinutes,
    progressPercent
  };
}

export function buildFlatCategoryTree(
  categories: readonly Category[],
  expandedIds: ReadonlySet<string>,
  localeTag = 'tr'
): readonly FlatTreeNode[] {
  const childrenByParent = new Map<CategoryId | null, Category[]>();

  for (const category of categories) {
    const siblings = childrenByParent.get(category.parentId) ?? [];
    siblings.push(category);
    childrenByParent.set(category.parentId, siblings);
  }

  const compare = (a: Category, b: Category): number =>
    a.name.localeCompare(b.name, localeTag) || a.id.localeCompare(b.id);

  for (const siblings of childrenByParent.values()) {
    siblings.sort(compare);
  }

  const result: FlatTreeNode[] = [];
  const visited = new Set<string>();

  function visit(parentId: CategoryId | null, depth: number): void {
    const children = childrenByParent.get(parentId);
    if (children === undefined) return;

    for (const category of children) {
      if (visited.has(category.id)) continue;
      visited.add(category.id);

      const grandchildren = childrenByParent.get(category.id) ?? [];
      const hasChildren = grandchildren.some((child) => !visited.has(child.id));

      result.push({ category, depth, hasChildren });

      if (hasChildren && expandedIds.has(category.id)) {
        visit(category.id, depth + 1);
      }
    }
  }

  visit(null, 0);
  return result;
}
