import { t } from '#lib/i18n/index.svelte.js';
import { entryLoss, latestRepeatLoss, undoNeedsConfirm } from '#lib/presentation/completion-loss.js';
import { taskDisplayName } from '#lib/presentation/task-display.js';
import type { TaskStatus } from '#lib/domain/models/task-status.js';
import { app } from './app.svelte.js';
import { askConfirm } from './confirm.svelte.js';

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
  await app.setEntryStatus(entryId, status);
  return true;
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
