import type { IsoDate, Timestamps } from './common';
import type { CategoryOverrideMode } from './category-status';
import type { Weekday } from './hierarchy';
import type { TopicId, UserId, WorkspaceId } from './identifiers';

export type WorkspaceWeekStart = 'monday' | 'sunday';

/**
 * Tenant boundary. Every other entity carries `workspaceId`, so team
 * membership can be introduced later without migrating existing rows.
 */
export interface Workspace extends Timestamps {
  readonly id: WorkspaceId;
  readonly name: string;
  readonly ownerId: UserId;
  readonly weekStartsOn?: WorkspaceWeekStart;
  readonly categoryOverrideMode?: CategoryOverrideMode;
  /** Share of the weekly pool (by weight) expected per day, 1-100. */
  readonly dailyTargetPercent?: number;
  readonly dailyCapacityWeekday?: number | null;
  readonly dailyCapacityWeekend?: number | null;
  readonly restDays?: readonly Weekday[];
  readonly holidayDates?: readonly IsoDate[];
  readonly frozenDates?: readonly IsoDate[];
  readonly streakFreezesRemaining?: number | null;
  readonly inboxTopicId?: TopicId | null;
  readonly simpleMode?: boolean;
}
