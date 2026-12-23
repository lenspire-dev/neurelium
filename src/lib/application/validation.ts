import { isIsoDate, isWeekStart } from '../domain/algorithms/week';
import type { MilestoneStatus } from '../domain/models/analytics';
import {
  isCategoryStatus,
  type CategoryStatus
} from '../domain/models/category-status';
import { isCategoryColor, type CategoryColor } from '../domain/models/category-color';
import type { IsoDate, WeekStart } from '../domain/models/common';
import type {
  DifficultyRating,
  StudyResource,
  TaskStep,
  Weekday,
} from '../domain/models/hierarchy';
import type { PoolEntryKind } from '../domain/models/planning';
import { isTaskStatus, type TaskStatus } from '../domain/models/task-status';
import type { WeightGrade } from '../domain/models/weight';
import type { WorkspaceWeekStart } from '../domain/models/workspace';
import { ValidationError } from './errors';

export function requireNonEmpty(value: string, field: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new ValidationError(`${field} is required.`);
  return trimmed;
}

export function requireWeightGrade(value: number, field: string): WeightGrade {
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw new ValidationError(`${field} must be a grade from 1 to 5.`);
  }
  return value as WeightGrade;
}

export function optionalIcon(value: string | null | undefined, field: string): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if ([...trimmed].length > 16) {
    throw new ValidationError(`${field} must be a short emoji.`);
  }
  return trimmed;
}

export function optionalCategoryColor(
  value: string | null | undefined,
  field: string
): CategoryColor | null {
  if (value === null || value === undefined || value === '') return null;
  if (!isCategoryColor(value)) {
    throw new ValidationError(`${field} must be a supported category color.`);
  }
  return value;
}

export function optionalCategoryStatus(
  value: string | null | undefined,
  field: string
): CategoryStatus | null {
  if (value === null || value === undefined || value === '') return null;
  if (!isCategoryStatus(value)) {
    throw new ValidationError(`${field} must be todo, in_progress, or done.`);
  }
  return value;
}

export function requirePercentage(value: number, field: string): number {
  if (!Number.isFinite(value) || value <= 0 || value > 100) {
    throw new ValidationError(`${field} must be greater than zero and at most 100.`);
  }
  return value;
}

export function requireIsoDate(value: string, field: string): IsoDate {
  if (!isIsoDate(value)) throw new ValidationError(`${field} must be a valid YYYY-MM-DD date.`);
  return value;
}

export function optionalIsoDate(
  value: string | null | undefined,
  field: string
): IsoDate | null {
  if (value === null || value === undefined || value === '') return null;
  return requireIsoDate(value, field);
}

export function requireTaskStatus(value: string, field: string): TaskStatus {
  if (!isTaskStatus(value)) {
    throw new ValidationError(`${field} must be todo, in_progress, done, or skipped.`);
  }
  return value;
}

export function requireWeekStart(
  value: string,
  field: string,
  weekStartsOn: WorkspaceWeekStart = 'monday'
): WeekStart {
  if (!isIsoDate(value) || !isWeekStart(value, weekStartsOn)) {
    const label = weekStartsOn === 'sunday' ? 'Sunday' : 'Monday';
    throw new ValidationError(`${field} must be a ${label} in YYYY-MM-DD format.`);
  }
  return value;
}

export function optionalNote(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export type TaskSubtaskInput = TaskStep;
export type StudyLinkInput = StudyResource;

export const MAX_ESTIMATED_MINUTES = 1440;
export const MAX_SUBTASKS = 30;
export const MAX_SUBTASK_TITLE_LENGTH = 200;
export const MAX_STUDY_LINKS = 10;
export const MAX_BOOKMARK_LENGTH = 512;

const DIFFICULTY_RATINGS = new Set<string>(['easy', 'medium', 'hard']);
const POOL_ENTRY_KINDS = new Set<string>(['one_off', 'habit', 'review']);
const MILESTONE_STATUSES = new Set<string>([
  'active',
  'achieved',
  'missed',
  'paused',
  'archived',
]);

export function requireEstimatedMinutes(
  value: number,
  field = 'Estimated minutes'
): number {
  if (!Number.isInteger(value) || value < 1 || value > MAX_ESTIMATED_MINUTES) {
    throw new ValidationError(
      `${field} must be a whole number between 1 and ${MAX_ESTIMATED_MINUTES}.`
    );
  }
  return value;
}

export function requireRecurrenceRule(
  value: string,
  field = 'Recurrence rule'
): string {
  const trimmed = value.trim();
  if (trimmed === 'daily') return trimmed;

  if (trimmed.startsWith('weekdays:')) {
    const parts = trimmed.slice('weekdays:'.length).split(',');
    if (parts.length >= 1 && parts.length <= 7) {
      const seen = new Set<string>();
      const valid = parts.every((part) => {
        if (!/^[0-6]$/.test(part) || seen.has(part)) return false;
        seen.add(part);
        return true;
      });
      if (valid) return trimmed;
    }
  }

  if (trimmed.startsWith('times_per_week:')) {
    const count = trimmed.slice('times_per_week:'.length);
    if (/^[1-7]$/.test(count)) return trimmed;
  }

  throw new ValidationError(
    `${field} must be daily, weekdays:0..6, or times_per_week:1..7.`
  );
}

export function requireDifficultyRating(
  value: string,
  field = 'Difficulty rating'
): DifficultyRating {
  if (!DIFFICULTY_RATINGS.has(value)) {
    throw new ValidationError(`${field} must be easy, medium, or hard.`);
  }
  return value as DifficultyRating;
}

export function requirePoolEntryKind(
  value: string,
  field = 'Weekly entry kind'
): PoolEntryKind {
  if (!POOL_ENTRY_KINDS.has(value)) {
    throw new ValidationError(`${field} must be one_off, habit, or review.`);
  }
  return value as PoolEntryKind;
}

export function requireSubtasks(
  value: readonly TaskSubtaskInput[],
  field = 'Subtasks'
): readonly TaskSubtaskInput[] {
  if (!Array.isArray(value)) {
    throw new ValidationError(`${field} must be a list.`);
  }
  if (value.length > MAX_SUBTASKS) {
    throw new ValidationError(`${field} can have at most ${MAX_SUBTASKS} items.`);
  }

  return value.map((item, index) => {
    const id = typeof item?.id === 'string' ? item.id.trim() : '';
    if (id.length === 0) {
      throw new ValidationError(`${field}[${index}].id is required.`);
    }
    const title = typeof item?.title === 'string' ? item.title.trim() : '';
    if (title.length === 0 || title.length > MAX_SUBTASK_TITLE_LENGTH) {
      throw new ValidationError(
        `${field}[${index}].title must be between 1 and ${MAX_SUBTASK_TITLE_LENGTH} characters.`
      );
    }
    if (typeof item?.done !== 'boolean') {
      throw new ValidationError(`${field}[${index}].done must be a boolean.`);
    }
    if (!Number.isInteger(item?.order) || item.order < 0) {
      throw new ValidationError(`${field}[${index}].order must be a non-negative integer.`);
    }
    return {
      id,
      title,
      done: item.done,
      order: item.order,
    };
  });
}

export function requireStudyLinks(
  value: readonly StudyLinkInput[],
  field = 'Study links'
): readonly StudyLinkInput[] {
  if (!Array.isArray(value)) {
    throw new ValidationError(`${field} must be a list.`);
  }
  if (value.length > MAX_STUDY_LINKS) {
    throw new ValidationError(`${field} can have at most ${MAX_STUDY_LINKS} items.`);
  }

  return value.map((item, index) => {
    const id = typeof item?.id === 'string' ? item.id.trim() : '';
    if (id.length === 0) {
      throw new ValidationError(`${field}[${index}].id is required.`);
    }
    const title = typeof item?.title === 'string' ? item.title.trim() : '';
    if (title.length === 0 || title.length > MAX_SUBTASK_TITLE_LENGTH) {
      throw new ValidationError(
        `${field}[${index}].title must be between 1 and ${MAX_SUBTASK_TITLE_LENGTH} characters.`
      );
    }
    const url = typeof item?.url === 'string' ? item.url.trim() : '';
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new ValidationError(`${field}[${index}].url must be a valid http or https URL.`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new ValidationError(`${field}[${index}].url must use http or https.`);
    }
    return {
      id,
      title,
      url,
    };
  });
}

export function requireBookmark(
  value: string,
  field = 'Context bookmark'
): string {
  const trimmed = value.trim();
  if (trimmed.length > MAX_BOOKMARK_LENGTH) {
    throw new ValidationError(`${field} can be at most ${MAX_BOOKMARK_LENGTH} characters.`);
  }
  return trimmed;
}

export function optionalBookmark(
  value: string | null | undefined,
  field = 'Context bookmark'
): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = requireBookmark(value, field);
  return trimmed.length === 0 ? null : trimmed;
}

export function requireMilestoneStatus(
  value: string,
  field = 'Milestone status'
): MilestoneStatus {
  if (!MILESTONE_STATUSES.has(value)) {
    throw new ValidationError(
      `${field} must be active, achieved, missed, paused, or archived.`
    );
  }
  return value as MilestoneStatus;
}

export function requireRestDays(
  value: readonly number[],
  field = 'Rest days'
): readonly Weekday[] {
  if (!Array.isArray(value)) {
    throw new ValidationError(`${field} must be a list of weekdays (0-6).`);
  }
  const seen = new Set<number>();
  for (const day of value) {
    if (!Number.isInteger(day) || day < 0 || day > 6) {
      throw new ValidationError(`${field} must contain whole numbers from 0 to 6.`);
    }
    if (seen.has(day)) {
      throw new ValidationError(`${field} cannot contain duplicate weekdays.`);
    }
    seen.add(day);
  }
  return [...value] as readonly Weekday[];
}
