import { describe, expect, test } from 'bun:test';
import type { ActivityLog } from '#lib/domain/models/execution.js';
import { entryLoss, latestRepeatLoss, undoNeedsConfirm } from './completion-loss';

function log(id: string, entryId: string, note: string | null, createdAt = id): ActivityLog {
  return { id, entryId, note, createdAt } as unknown as ActivityLog;
}

describe('entryLoss', () => {
  test('counts the completions and notes of one entry only', () => {
    const logs = [log('1', 'a', 'hard'), log('2', 'a', null), log('3', 'b', 'other')];

    expect(entryLoss(logs, 'a')).toEqual({ completions: 2, notes: 1 });
    expect(entryLoss(logs, 'c')).toEqual({ completions: 0, notes: 0 });
  });
});

describe('undoNeedsConfirm', () => {
  test('lets a single completion without a note be undone directly', () => {
    expect(undoNeedsConfirm({ completions: 1, notes: 0 })).toBe(false);
    expect(undoNeedsConfirm({ completions: 0, notes: 0 })).toBe(false);
  });

  test('asks when a note or repeats would be lost', () => {
    expect(undoNeedsConfirm({ completions: 1, notes: 1 })).toBe(true);
    expect(undoNeedsConfirm({ completions: 2, notes: 0 })).toBe(true);
  });
});

describe('latestRepeatLoss', () => {
  test('returns the note of the newest repeat, which is the one removed', () => {
    const logs = [log('2', 'a', 'newest', '2026-10-28'), log('1', 'a', null, '2026-10-27')];

    expect(latestRepeatLoss(logs, 'a')).toBe('newest');
  });

  test('is null when the newest repeat has no note or nothing can be removed', () => {
    const logs = [log('1', 'a', 'old', '2026-10-27'), log('2', 'a', null, '2026-10-28')];

    expect(latestRepeatLoss(logs, 'a')).toBeNull();
    expect(latestRepeatLoss([log('1', 'a', 'only')], 'a')).toBeNull();
  });
});
