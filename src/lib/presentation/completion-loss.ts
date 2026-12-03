import type { ActivityLog } from '#lib/domain/models/execution.js';

export interface CompletionLoss {
  readonly completions: number;
  readonly notes: number;
}

/** What is deleted with an entry's completion history. */
export function entryLoss(logs: readonly ActivityLog[], entryId: string): CompletionLoss {
  const own = logs.filter((log) => log.entryId === entryId);
  return { completions: own.length, notes: own.filter((log) => log.note).length };
}

/** A single completion without a note is one tap to redo; anything more is not. */
export function undoNeedsConfirm(loss: CompletionLoss): boolean {
  return loss.notes > 0 || loss.completions > 1;
}

/** The note that disappears when the newest repeat is removed, if any. */
export function latestRepeatLoss(logs: readonly ActivityLog[], entryId: string): string | null {
  const own = logs
    .filter((log) => log.entryId === entryId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  if (own.length <= 1) return null;
  return own.at(-1)?.note || null;
}
