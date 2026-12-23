import { describe, expect, test } from 'bun:test';
import { MemoryOfflineStore } from './idb-store.js';
import { OutboxManager, type OutboxOperation } from './outbox.js';

function createClock(start = 1_700_000_000_000): () => number {
  let current = start;
  return () => {
    current += 10;
    return current;
  };
}

describe('OutboxManager coalescing', () => {
  test('coalesces create + update into a single merged create op', async () => {
    const store = new MemoryOfflineStore();
    const outbox = new OutboxManager(store, { now: createClock() });

    await outbox.enqueue({
      table: 'tasks',
      rowId: 't-1',
      kind: 'create',
      payload: { name: 'Türev çalış', estimatedMinutes: 25 }
    });
    const merged = await outbox.enqueue({
      table: 'tasks',
      rowId: 't-1',
      kind: 'update',
      payload: { estimatedMinutes: 40, contextBookmark: 'Sayfa 12' }
    });

    expect(outbox.pendingCount).toBe(1);
    expect(merged?.kind).toBe('create');
    expect(merged?.payload).toEqual({
      name: 'Türev çalış',
      estimatedMinutes: 40,
      contextBookmark: 'Sayfa 12'
    });
  });

  test('coalesces create + delete by removing the operation completely', async () => {
    const store = new MemoryOfflineStore();
    const outbox = new OutboxManager(store, { now: createClock() });

    await outbox.enqueue({
      table: 'tasks',
      rowId: 't-2',
      kind: 'create',
      payload: { name: 'Geçici görev' }
    });
    const result = await outbox.enqueue({
      table: 'tasks',
      rowId: 't-2',
      kind: 'delete'
    });

    expect(result).toBeNull();
    expect(outbox.pendingCount).toBe(0);
    expect(await store.getAllOutbox()).toHaveLength(0);
  });

  test('coalesces update + update with id-based subtasks merge', async () => {
    const store = new MemoryOfflineStore();
    const outbox = new OutboxManager(store, { now: createClock() });

    await outbox.enqueue({
      table: 'tasks',
      rowId: 't-3',
      kind: 'update',
      payload: {
        name: 'İntegral',
        subtasks: [
          { id: 's1', title: 'Konu özeti', done: false },
          { id: 's2', title: '10 soru çöz', done: false }
        ]
      }
    });

    const merged = await outbox.enqueue({
      table: 'tasks',
      rowId: 't-3',
      kind: 'update',
      payload: {
        contextBookmark: 'Soru 5',
        subtasks: [
          { id: 's1', done: true },
          { id: 's3', title: 'Yanlışları incele', done: false }
        ]
      }
    });

    expect(outbox.pendingCount).toBe(1);
    expect(merged?.kind).toBe('update');
    expect(merged?.payload).toEqual({
      name: 'İntegral',
      contextBookmark: 'Soru 5',
      subtasks: [
        { id: 's1', title: 'Konu özeti', done: true },
        { id: 's2', title: '10 soru çöz', done: false },
        { id: 's3', title: 'Yanlışları incele', done: false }
      ]
    });
  });

  test('coalesces update + delete into a single delete op', async () => {
    const store = new MemoryOfflineStore();
    const outbox = new OutboxManager(store, { now: createClock() });

    await outbox.enqueue({
      table: 'tasks',
      rowId: 't-4',
      kind: 'update',
      payload: { name: 'Güncellendi' }
    });
    const replaced = await outbox.enqueue({
      table: 'tasks',
      rowId: 't-4',
      kind: 'delete'
    });

    expect(outbox.pendingCount).toBe(1);
    expect(replaced?.kind).toBe('delete');
    expect(replaced?.payload).toBeUndefined();
  });
});

describe('OutboxManager flush & error handling', () => {
  test('drops 404 operations silently and continues flushing remaining ops', async () => {
    const store = new MemoryOfflineStore();
    const outbox = new OutboxManager(store, { now: createClock() });

    await outbox.enqueue({ table: 'tasks', rowId: 'missing', kind: 'delete' });
    await outbox.enqueue({
      table: 'tasks',
      rowId: 'valid',
      kind: 'update',
      payload: { status: 'done' }
    });

    const executed: string[] = [];
    const result = await outbox.flush(async (op: OutboxOperation) => {
      executed.push(op.rowId);
      if (op.rowId === 'missing') {
        throw Object.assign(new Error('Document not found'), { code: 404 });
      }
    });

    expect(executed).toEqual(['missing', 'valid']);
    expect(result).toEqual({
      processed: 1,
      dropped: 1,
      failed: 0,
      paused: false,
      remaining: 0
    });
    expect(outbox.pendingCount).toBe(0);
    expect(outbox.failedOps).toHaveLength(0);
  });

  test('pauses flush on 401 without dropping or failing the operation', async () => {
    const store = new MemoryOfflineStore();
    const outbox = new OutboxManager(store, { now: createClock() });

    await outbox.enqueue({
      table: 'tasks',
      rowId: 't-1',
      kind: 'update',
      payload: { name: 'A' }
    });
    await outbox.enqueue({
      table: 'tasks',
      rowId: 't-2',
      kind: 'update',
      payload: { name: 'B' }
    });

    const executed: string[] = [];
    const result = await outbox.flush(async (op) => {
      executed.push(op.rowId);
      throw Object.assign(new Error('Unauthorized'), { status: 401 });
    });

    expect(executed).toEqual(['t-1']);
    expect(result).toEqual({
      processed: 0,
      dropped: 0,
      failed: 0,
      paused: true,
      remaining: 2
    });
    expect(outbox.pendingCount).toBe(2);
    expect(outbox.failedOps).toHaveLength(0);
  });

  test('retries network errors up to maxAttempts, then moves to failedOps until retryFailed()', async () => {
    const store = new MemoryOfflineStore();
    const outbox = new OutboxManager(store, { maxAttempts: 2, now: createClock() });

    await outbox.enqueue({
      table: 'tasks',
      rowId: 't-net',
      kind: 'update',
      payload: { name: 'Offline edit' }
    });

    const networkFail = async () => {
      throw new Error('Failed to fetch');
    };

    // Attempt 1: stays pending for retry
    const r1 = await outbox.flush(networkFail);
    expect(r1.failed).toBe(0);
    expect(r1.remaining).toBe(1);
    expect(outbox.pendingCount).toBe(1);
    expect(outbox.failedOps).toHaveLength(0);

    // Attempt 2: reaches maxAttempts -> marked failed
    const r2 = await outbox.flush(networkFail);
    expect(r2.failed).toBe(1);
    expect(r2.remaining).toBe(0);
    expect(outbox.pendingCount).toBe(0);
    expect(outbox.failedOps).toHaveLength(1);
    expect(outbox.failedOps[0]?.lastError).toBe('Failed to fetch');

    // retryFailed() resets back to pending, and next flush succeeds
    const resetCount = await outbox.retryFailed();
    expect(resetCount).toBe(1);
    expect(outbox.pendingCount).toBe(1);
    expect(outbox.failedOps).toHaveLength(0);

    const r3 = await outbox.flush(async () => undefined);
    expect(r3.processed).toBe(1);
    expect(outbox.pendingCount).toBe(0);
  });

  test('persists operations across reload and clears cleanly', async () => {
    const store = new MemoryOfflineStore();
    const outbox1 = new OutboxManager(store, { now: createClock() });
    await outbox1.enqueue({
      table: 'weekly_pool_entries',
      rowId: 'e-1',
      kind: 'create',
      payload: { plannedDate: '2026-12-24' }
    });

    const outbox2 = new OutboxManager(store, { now: createClock() });
    await outbox2.load();
    expect(outbox2.pendingCount).toBe(1);
    expect(outbox2.allOps[0]?.rowId).toBe('e-1');

    await outbox2.clear();
    expect(outbox2.pendingCount).toBe(0);
    expect(await store.getAllOutbox()).toHaveLength(0);
  });
});
