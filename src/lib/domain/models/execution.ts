import type { IsoDate, IsoDateTime, WorkspaceScoped } from './common';
import type { DifficultyRating } from './hierarchy';
import type { ActivityLogId, TaskId, WeeklyPoolEntryId } from './identifiers';
import type { PoolEntryKind } from './planning';

/** Immutable record that a task was completed. */
export interface ActivityLog extends WorkspaceScoped {
  readonly id: ActivityLogId;
  readonly taskId: TaskId;
  /** The weekly occurrence this completion belongs to, when known. */
  readonly entryId: WeeklyPoolEntryId | null;
  readonly completedDate: IsoDate;
  readonly note: string | null;
  readonly durationMinutes?: number | null;
  /** Names captured so history survives edits and deletion. */
  readonly taskName: string | null;
  readonly topicName: string | null;
  readonly categoryName: string | null;
  readonly createdAt: IsoDateTime;
  readonly difficultyRating?: DifficultyRating | null;
  readonly sessionKind?: PoolEntryKind;
  readonly bookmarkSnapshot?: string | null;
}
