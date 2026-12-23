import { t } from '#lib/i18n/index.svelte.js';
import { entryLoss, latestRepeatLoss, undoNeedsConfirm } from '#lib/presentation/completion-loss.js';
import { taskDisplayName } from '#lib/presentation/task-display.js';
import type { TaskStatus } from '#lib/domain/models/task-status.js';
import { toast } from '#lib/state/toast.svelte.js';
import { app } from './app.svelte.js';
import { askConfirm } from './confirm.svelte.js';

const UNDO_TOAST_DURATION_MS = 5000;

export interface UndoEntryApp {
  removeEntry(entryId: string): void | Promise<void>;
}

export interface UndoStatusApp {
  setEntryStatus(entryId: string, status: TaskStatus): boolean | Promise<boolean>;
}

/** Week entry actions that ask first when they would delete completion history or notes. */

function entryName(entryId: string): string {
  const entry = app.weekEntries.find((item) => item.id === entryId);
  const task = app.tasks.find((item) => item.id === entry?.taskId);
  return task === undefined ? '' : taskDisplayName(task, app.topicForTask(task));
}

export async function removeEntryGuarded(entryId: string): Promise<void> {
  const loss = entryLoss(app.activityLogs, entryId);
  if (loss.completions > 0) {
    const ok = await askConfirm({
      title: t('confirm.removeEntryTitle'),
      description: t('confirm.completionLoss', { name: entryName(entryId), ...loss }),
      confirmLabel: t('common.delete'),
      destructive: true
    });
    if (!ok) return;
  }
  await app.removeEntry(entryId);
}

/** Resolves to false when the user keeps the completion. */
export async function setEntryStatusGuarded(entryId: string, status: TaskStatus): Promise<boolean> {
  const loss = entryLoss(app.activityLogs, entryId);
  if (status !== 'done' && undoNeedsConfirm(loss)) {
    const ok = await askConfirm({
      title: t('confirm.undoTitle'),
      description: t('confirm.completionLoss', { name: entryName(entryId), ...loss }),
      confirmLabel: t('confirm.undo'),
      destructive: true
    });
    if (!ok) return false;
  }
  return app.setEntryStatus(entryId, status);
}

export async function removeEntryRepeatGuarded(entryId: string): Promise<void> {
  const note = latestRepeatLoss(app.activityLogs, entryId);
  if (note !== null) {
    const ok = await askConfirm({
      title: t('confirm.removeRepeatTitle'),
      description: t('confirm.repeatNoteLoss', { note }),
      confirmLabel: t('common.delete'),
      destructive: true
    });
    if (!ok) return;
  }
  await app.removeEntryRepeat(entryId);
}

/** Shows a 5s undo toast and defers entry removal until the toast commits. */
export function removeEntryWithUndo(
  targetApp: UndoEntryApp,
  entryId: string,
  taskTitle: string
): string {
  const label = taskTitle.trim();
  const message = label !== '' ? `${t('action.deleted')}: ${label}` : t('action.deleted');

  return toast.showUndo({
    message,
    durationMs: UNDO_TOAST_DURATION_MS,
    kind: 'warning',
    onCommit: async () => {
      await targetApp.removeEntry(entryId);
    }
  });
}

/** Immediately updates status and offers a 5s undo toast that restores prevStatus. */
export async function setEntryStatusWithUndo(
  targetApp: UndoStatusApp,
  entryId: string,
  nextStatus: TaskStatus,
  prevStatus: TaskStatus,
  taskTitle: string
): Promise<boolean> {
  const ok = await targetApp.setEntryStatus(entryId, nextStatus);
  if (!ok) return false;

  const statusLabel = t(`status.${nextStatus}`);
  const label = taskTitle.trim();
  const message = label !== '' ? `${label} · ${statusLabel}` : statusLabel;

  toast.showUndo({
    message,
    durationMs: UNDO_TOAST_DURATION_MS,
    kind: nextStatus === 'done' ? 'success' : 'info',
    onUndo: async () => {
      await targetApp.setEntryStatus(entryId, prevStatus);
    }
  });

  return true;
}
