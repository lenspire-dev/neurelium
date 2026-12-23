import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import type { ActivityLog } from '#lib/domain/models/execution.js';
import type { Task, Topic } from '#lib/domain/models/hierarchy.js';
import type { WeeklyPoolEntry } from '#lib/domain/models/planning.js';
import type { TaskStatus } from '#lib/domain/models/task-status.js';
import { en, type MessageKey } from '#lib/i18n/en.js';
import type { ConfirmOptions } from './confirm.svelte.js';
import type { UndoToastOptions } from './toast.svelte.js';

const globalRecord = globalThis as Record<string, unknown>;
if (typeof globalRecord.$state !== 'function') {
  globalRecord.$state = <T>(initial: T): T => initial;
}

function translate(key: MessageKey, params?: Record<string, string | number>): string {
  const template = en[key];
  if (params === undefined) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match
  );
}

const mockApp = {
  weekEntries: [] as WeeklyPoolEntry[],
  tasks: [] as Task[],
  activityLogs: [] as ActivityLog[],
  topicForTask: mock((_task: Task): Topic | undefined => undefined),
  removeEntry: mock(async (_entryId: string): Promise<void> => {}),
  setEntryStatus: mock(async (_entryId: string, _status: TaskStatus): Promise<boolean> => true),
  removeEntryRepeat: mock(async (_entryId: string): Promise<void> => {})
};

const mockAskConfirm = mock(async (_options: ConfirmOptions): Promise<boolean> => true);
const mockShowUndo = mock((_options: UndoToastOptions): string => 'toast-1');

mock.module('#lib/i18n/index.svelte.js', () => ({
  t: translate
}));

mock.module('./app.svelte.js', () => ({
  app: mockApp
}));

mock.module('./confirm.svelte.js', () => ({
  askConfirm: mockAskConfirm
}));

const { toast } = await import('./toast.svelte.js');
const showUndoSpy = spyOn(toast, 'showUndo').mockImplementation(mockShowUndo);
afterAll(() => {
  showUndoSpy.mockRestore();
});

const {
  removeEntryGuarded,
  removeEntryRepeatGuarded,
  removeEntryWithUndo,
  setEntryStatusGuarded,
  setEntryStatusWithUndo
} = await import('./guarded-actions');

function makeEntry(id: string, taskId: string): WeeklyPoolEntry {
  return { id, taskId } as unknown as WeeklyPoolEntry;
}

function makeTask(id: string, title: string, topicId = 'topic-1'): Task {
  return { id, title, topicId } as unknown as Task;
}

function makeTopic(id: string, name: string): Topic {
  return { id, name } as unknown as Topic;
}

function makeLog(
  id: string,
  entryId: string,
  note: string | null,
  createdAt = `2026-12-01T10:00:00.000Z`
): ActivityLog {
  return { id, entryId, note, createdAt } as unknown as ActivityLog;
}

beforeEach(() => {
  mockApp.weekEntries = [makeEntry('entry-1', 'task-1')];
  mockApp.tasks = [makeTask('task-1', 'Solve quadratics')];
  mockApp.activityLogs = [];

  mockApp.topicForTask.mockReset();
  mockApp.topicForTask.mockImplementation(() => makeTopic('topic-1', 'Algebra'));

  mockApp.removeEntry.mockReset();
  mockApp.removeEntry.mockResolvedValue(undefined);

  mockApp.setEntryStatus.mockReset();
  mockApp.setEntryStatus.mockResolvedValue(true);

  mockApp.removeEntryRepeat.mockReset();
  mockApp.removeEntryRepeat.mockResolvedValue(undefined);

  mockAskConfirm.mockReset();
  mockAskConfirm.mockResolvedValue(true);

  mockShowUndo.mockReset();
  mockShowUndo.mockReturnValue('toast-1');
});

describe('removeEntryGuarded', () => {
  test('removes directly when entry has no completion logs', async () => {
    await removeEntryGuarded('entry-1');

    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockApp.removeEntry).toHaveBeenCalledTimes(1);
    expect(mockApp.removeEntry).toHaveBeenCalledWith('entry-1');
  });

  test('does not remove when confirmation is cancelled', async () => {
    mockApp.activityLogs = [makeLog('l1', 'entry-1', 'focused'), makeLog('l2', 'entry-1', null)];
    mockAskConfirm.mockResolvedValue(false);

    await removeEntryGuarded('entry-1');

    expect(mockAskConfirm).toHaveBeenCalledTimes(1);
    expect(mockAskConfirm).toHaveBeenCalledWith({
      title: en['confirm.removeEntryTitle'],
      description: translate('confirm.completionLoss', {
        name: 'Algebra · Solve quadratics',
        completions: 2,
        notes: 1
      }),
      confirmLabel: en['common.delete'],
      destructive: true
    });
    expect(mockApp.removeEntry).not.toHaveBeenCalled();
  });

  test('removes after confirmation and handles missing task/topic names', async () => {
    mockApp.weekEntries = [];
    mockApp.activityLogs = [makeLog('l1', 'entry-1', null)];
    mockAskConfirm.mockResolvedValue(true);

    await removeEntryGuarded('entry-1');

    expect(mockAskConfirm).toHaveBeenCalledWith({
      title: en['confirm.removeEntryTitle'],
      description: translate('confirm.completionLoss', {
        name: '',
        completions: 1,
        notes: 0
      }),
      confirmLabel: en['common.delete'],
      destructive: true
    });
    expect(mockApp.removeEntry).toHaveBeenCalledWith('entry-1');
  });

  test('uses bare task title when topic is undefined', async () => {
    mockApp.topicForTask.mockImplementation(() => undefined);
    mockApp.activityLogs = [makeLog('l1', 'entry-1', null)];

    await removeEntryGuarded('entry-1');

    expect(mockAskConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        description: translate('confirm.completionLoss', {
          name: 'Solve quadratics',
          completions: 1,
          notes: 0
        })
      })
    );
  });
});

describe('setEntryStatusGuarded', () => {
  test('never prompts when setting status to done', async () => {
    mockApp.activityLogs = [makeLog('l1', 'entry-1', 'important'), makeLog('l2', 'entry-1', 'more')];

    const result = await setEntryStatusGuarded('entry-1', 'done');

    expect(result).toBe(true);
    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockApp.setEntryStatus).toHaveBeenCalledWith('entry-1', 'done');
  });

  test('does not prompt for a single completion without a note', async () => {
    mockApp.activityLogs = [makeLog('l1', 'entry-1', null)];

    const result = await setEntryStatusGuarded('entry-1', 'todo');

    expect(result).toBe(true);
    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockApp.setEntryStatus).toHaveBeenCalledWith('entry-1', 'todo');
  });

  test('returns false without mutating when undoing a completion with a note is cancelled', async () => {
    mockApp.activityLogs = [makeLog('l1', 'entry-1', 'Chapter 3 done')];
    mockAskConfirm.mockResolvedValue(false);

    const result = await setEntryStatusGuarded('entry-1', 'todo');

    expect(result).toBe(false);
    expect(mockAskConfirm).toHaveBeenCalledTimes(1);
    expect(mockAskConfirm).toHaveBeenCalledWith({
      title: en['confirm.undoTitle'],
      description: translate('confirm.completionLoss', {
        name: 'Algebra · Solve quadratics',
        completions: 1,
        notes: 1
      }),
      confirmLabel: en['confirm.undo'],
      destructive: true
    });
    expect(mockApp.setEntryStatus).not.toHaveBeenCalled();
  });

  test('prompts for multiple completions even without notes and forwards app result on confirm', async () => {
    mockApp.activityLogs = [
      makeLog('l1', 'entry-1', null, '2026-12-01T10:00:00.000Z'),
      makeLog('l2', 'entry-1', null, '2026-12-02T10:00:00.000Z')
    ];
    mockAskConfirm.mockResolvedValue(true);
    mockApp.setEntryStatus.mockResolvedValue(false);

    const result = await setEntryStatusGuarded('entry-1', 'in_progress');

    expect(result).toBe(false);
    expect(mockAskConfirm).toHaveBeenCalledTimes(1);
    expect(mockApp.setEntryStatus).toHaveBeenCalledWith('entry-1', 'in_progress');
  });
});

describe('removeEntryRepeatGuarded', () => {
  test('removes repeat directly when only one log exists or newest has no note', async () => {
    mockApp.activityLogs = [makeLog('l1', 'entry-1', 'first note')];
    await removeEntryRepeatGuarded('entry-1');

    mockApp.activityLogs = [
      makeLog('l1', 'entry-1', 'old note', '2026-12-01T10:00:00.000Z'),
      makeLog('l2', 'entry-1', null, '2026-12-02T10:00:00.000Z')
    ];
    await removeEntryRepeatGuarded('entry-1');

    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockApp.removeEntryRepeat).toHaveBeenCalledTimes(2);
  });

  test('cancels when newest repeat has a note and user declines', async () => {
    mockApp.activityLogs = [
      makeLog('l1', 'entry-1', null, '2026-12-01T10:00:00.000Z'),
      makeLog('l2', 'entry-1', 'Keep this note', '2026-12-02T10:00:00.000Z')
    ];
    mockAskConfirm.mockResolvedValue(false);

    await removeEntryRepeatGuarded('entry-1');

    expect(mockAskConfirm).toHaveBeenCalledTimes(1);
    expect(mockAskConfirm).toHaveBeenCalledWith({
      title: en['confirm.removeRepeatTitle'],
      description: translate('confirm.repeatNoteLoss', { note: 'Keep this note' }),
      confirmLabel: en['common.delete'],
      destructive: true
    });
    expect(mockApp.removeEntryRepeat).not.toHaveBeenCalled();
  });

  test('removes newest repeat with note when user confirms', async () => {
    mockApp.activityLogs = [
      makeLog('l1', 'entry-1', null, '2026-12-01T10:00:00.000Z'),
      makeLog('l2', 'entry-1', 'Delete me', '2026-12-02T10:00:00.000Z')
    ];
    mockAskConfirm.mockResolvedValue(true);

    await removeEntryRepeatGuarded('entry-1');

    expect(mockAskConfirm).toHaveBeenCalledTimes(1);
    expect(mockApp.removeEntryRepeat).toHaveBeenCalledWith('entry-1');
  });
});

describe('removeEntryWithUndo', () => {
  test('defers removal behind a 5s undo toast and commits via onCommit', async () => {
    const id = removeEntryWithUndo(mockApp, 'entry-1', 'Solve quadratics');

    expect(id).toBe('toast-1');
    expect(mockApp.removeEntry).not.toHaveBeenCalled();
    expect(mockShowUndo).toHaveBeenCalledTimes(1);

    const options = mockShowUndo.mock.calls[0]?.[0];
    expect(options).toBeDefined();
    expect(options?.durationMs).toBe(5000);
    expect(options?.kind).toBe('warning');
    expect(options?.message).toBe(`${en['action.deleted']}: Solve quadratics`);
    expect(options?.onCommit).toBeDefined();

    await options?.onCommit?.();
    expect(mockApp.removeEntry).toHaveBeenCalledTimes(1);
    expect(mockApp.removeEntry).toHaveBeenCalledWith('entry-1');
  });

  test('falls back to generic deleted label when taskTitle is blank', () => {
    removeEntryWithUndo(mockApp, 'entry-2', '   ');

    const options = mockShowUndo.mock.calls[0]?.[0];
    expect(options?.message).toBe(en['action.deleted']);
  });
});

describe('setEntryStatusWithUndo', () => {
  test('immediately updates status and restores prevStatus when onUndo runs', async () => {
    const ok = await setEntryStatusWithUndo(mockApp, 'entry-1', 'done', 'todo', 'Solve quadratics');

    expect(ok).toBe(true);
    expect(mockApp.setEntryStatus).toHaveBeenCalledTimes(1);
    expect(mockApp.setEntryStatus).toHaveBeenCalledWith('entry-1', 'done');
    expect(mockShowUndo).toHaveBeenCalledTimes(1);

    const options = mockShowUndo.mock.calls[0]?.[0];
    expect(options).toBeDefined();
    expect(options?.durationMs).toBe(5000);
    expect(options?.kind).toBe('success');
    expect(options?.message).toBe(`Solve quadratics · ${en['status.done']}`);
    expect(options?.onUndo).toBeDefined();

    await options?.onUndo?.();
    expect(mockApp.setEntryStatus).toHaveBeenCalledTimes(2);
    expect(mockApp.setEntryStatus).toHaveBeenLastCalledWith('entry-1', 'todo');
  });

  test('does not show undo toast when setEntryStatus returns false', async () => {
    mockApp.setEntryStatus.mockResolvedValue(false);

    const ok = await setEntryStatusWithUndo(mockApp, 'entry-1', 'skipped', 'in_progress', 'Task A');

    expect(ok).toBe(false);
    expect(mockApp.setEntryStatus).toHaveBeenCalledWith('entry-1', 'skipped');
    expect(mockShowUndo).not.toHaveBeenCalled();
  });

  test('uses info kind and bare status label when taskTitle is blank for non-done status', async () => {
    await setEntryStatusWithUndo(mockApp, 'entry-1', 'in_progress', 'todo', '');

    const options = mockShowUndo.mock.calls[0]?.[0];
    expect(options?.kind).toBe('info');
    expect(options?.message).toBe(en['status.in_progress']);
  });
});
