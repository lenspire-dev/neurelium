import { createOfflineStore, type OfflineKeyValueStore } from './idb-store.js';

export type OutboxOpKind = 'create' | 'update' | 'delete';
export type OutboxOpStatus = 'pending' | 'failed';

export interface OutboxOperation {
  readonly id: string;
  readonly table: string;
  readonly rowId: string;
  readonly kind: OutboxOpKind;
  readonly payload?: Record<string, unknown>;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly attempts: number;
  readonly status: OutboxOpStatus;
  readonly lastError?: string;
}

export interface EnqueueOperationInput {
  readonly id?: string;
  readonly table: string;
  readonly rowId: string;
  readonly kind: OutboxOpKind;
  readonly payload?: Record<string, unknown>;
}

export type OutboxExecutor = (op: OutboxOperation) => Promise<void>;

export interface FlushResult {
  readonly processed: number;
  readonly dropped: number;
  readonly failed: number;
  readonly paused: boolean;
  readonly remaining: number;
}

export interface OutboxManagerOptions {
  readonly maxAttempts?: number;
  readonly now?: () => number;
}

interface SubtaskLike {
  readonly id: string;
  readonly [key: string]: unknown;
}

function isSubtaskArray(value: unknown): value is readonly SubtaskLike[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        typeof (item as Record<string, unknown>).id === 'string'
    )
  );
}

/**
 * Merges two `subtasks` arrays by `id`, preserving existing order,
 * applying incoming updates onto matching `id`s, and appending new items.
 */
export function mergeSubtasksById(
  base: readonly SubtaskLike[],
  incoming: readonly SubtaskLike[]
): SubtaskLike[] {
  const byId = new Map<string, SubtaskLike>();
  const order: string[] = [];

  for (const item of base) {
    if (!byId.has(item.id)) order.push(item.id);
    byId.set(item.id, { ...item });
  }

  for (const item of incoming) {
    const prev = byId.get(item.id);
    if (prev !== undefined) {
      byId.set(item.id, { ...prev, ...item });
    } else {
      order.push(item.id);
      byId.set(item.id, { ...item });
    }
  }

  return order.map((id) => byId.get(id)!);
}

export function mergePayloads(
  base: Record<string, unknown> | undefined,
  incoming: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (base === undefined && incoming === undefined) return undefined;
  if (base === undefined) return { ...incoming };
  if (incoming === undefined) return { ...base };

  const merged: Record<string, unknown> = { ...base, ...incoming };
  if (isSubtaskArray(base.subtasks) && isSubtaskArray(incoming.subtasks)) {
    merged.subtasks = mergeSubtasksById(base.subtasks, incoming.subtasks);
  }
  return merged;
}

function extractHttpStatus(error: unknown): number | null {
  if (error === null || typeof error !== 'object') return null;
  const record = error as Record<string, unknown>;
  if (typeof record.code === 'number') return record.code;
  if (typeof record.status === 'number') return record.status;
  if (record.response !== null && typeof record.response === 'object') {
    const resp = record.response as Record<string, unknown>;
    if (typeof resp.status === 'number') return resp.status;
  }
  return null;
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Unknown outbox error';
}

export class OutboxManager {
  readonly #store: OfflineKeyValueStore;
  readonly #maxAttempts: number;
  readonly #now: () => number;
  #ops: OutboxOperation[] = [];
  #counter = 0;
  #flushing = false;

  constructor(store?: OfflineKeyValueStore, options?: OutboxManagerOptions) {
    this.#store = store ?? createOfflineStore();
    this.#maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
    this.#now = options?.now ?? (() => Date.now());
  }

  get pendingCount(): number {
    let count = 0;
    for (const op of this.#ops) {
      if (op.status === 'pending') count += 1;
    }
    return count;
  }

  get failedOps(): readonly OutboxOperation[] {
    return this.#ops.filter((op) => op.status === 'failed');
  }

  get allOps(): readonly OutboxOperation[] {
    return this.#ops;
  }

  get isFlushing(): boolean {
    return this.#flushing;
  }

  async load(): Promise<void> {
    const stored = await this.#store.getAllOutbox<OutboxOperation>();
    this.#ops = [...stored].sort((a, b) => a.createdAt - b.createdAt);
  }

  async enqueue(input: EnqueueOperationInput): Promise<OutboxOperation | null> {
    const timestamp = this.#now();
    const existingIndex = this.#ops.findIndex(
      (op) => op.status === 'pending' && op.table === input.table && op.rowId === input.rowId
    );

    if (existingIndex !== -1) {
      const existing = this.#ops[existingIndex]!;

      // create + update -> merged create
      if (existing.kind === 'create' && input.kind === 'update') {
        const mergedPayload = mergePayloads(existing.payload, input.payload);
        const updated: OutboxOperation = {
          ...existing,
          ...(mergedPayload !== undefined ? { payload: mergedPayload } : {}),
          updatedAt: timestamp
        };
        this.#ops[existingIndex] = updated;
        await this.#store.putOutbox(updated);
        return updated;
      }

      // create + delete -> cancel both out
      if (existing.kind === 'create' && input.kind === 'delete') {
        this.#ops.splice(existingIndex, 1);
        await this.#store.deleteOutbox(existing.id);
        return null;
      }

      // update + update -> merged patch (with id-based subtasks merge)
      if (existing.kind === 'update' && input.kind === 'update') {
        const mergedPayload = mergePayloads(existing.payload, input.payload);
        const updated: OutboxOperation = {
          ...existing,
          ...(mergedPayload !== undefined ? { payload: mergedPayload } : {}),
          updatedAt: timestamp
        };
        this.#ops[existingIndex] = updated;
        await this.#store.putOutbox(updated);
        return updated;
      }

      // update + delete -> replace with delete
      if (existing.kind === 'update' && input.kind === 'delete') {
        const replaced: OutboxOperation = {
          id: existing.id,
          table: existing.table,
          rowId: existing.rowId,
          kind: 'delete',
          createdAt: existing.createdAt,
          updatedAt: timestamp,
          attempts: 0,
          status: 'pending'
        };
        this.#ops[existingIndex] = replaced;
        await this.#store.putOutbox(replaced);
        return replaced;
      }

      // delete + delete -> idempotent
      if (existing.kind === 'delete' && input.kind === 'delete') {
        return existing;
      }

      // create + create -> replace payload
      if (existing.kind === 'create' && input.kind === 'create') {
        const updated: OutboxOperation = {
          ...existing,
          ...(input.payload !== undefined ? { payload: { ...input.payload } } : {}),
          updatedAt: timestamp
        };
        this.#ops[existingIndex] = updated;
        await this.#store.putOutbox(updated);
        return updated;
      }
    }

    const op: OutboxOperation = {
      id: input.id ?? this.#nextId(),
      table: input.table,
      rowId: input.rowId,
      kind: input.kind,
      ...(input.payload !== undefined ? { payload: { ...input.payload } } : {}),
      createdAt: timestamp,
      updatedAt: timestamp,
      attempts: 0,
      status: 'pending'
    };

    this.#ops.push(op);
    await this.#store.putOutbox(op);
    return op;
  }

  async flush(executor: OutboxExecutor): Promise<FlushResult> {
    if (this.#flushing) {
      return {
        processed: 0,
        dropped: 0,
        failed: 0,
        paused: false,
        remaining: this.pendingCount
      };
    }

    this.#flushing = true;
    let processed = 0;
    let dropped = 0;
    let failed = 0;
    let paused = false;

    try {
      const pendingIds = this.#ops.filter((op) => op.status === 'pending').map((op) => op.id);

      for (const opId of pendingIds) {
        const index = this.#ops.findIndex((item) => item.id === opId);
        if (index === -1) continue;
        const op = this.#ops[index]!;
        if (op.status !== 'pending') continue;

        try {
          await executor(op);
          this.#ops.splice(index, 1);
          await this.#store.deleteOutbox(op.id);
          processed += 1;
        } catch (error: unknown) {
          const status = extractHttpStatus(error);

          // 404: resource gone on server -> silently drop
          if (status === 404) {
            this.#ops.splice(index, 1);
            await this.#store.deleteOutbox(op.id);
            dropped += 1;
            continue;
          }

          // 401 / 403: auth required -> pause queue without dropping
          if (status === 401 || status === 403) {
            paused = true;
            break;
          }

          // Network / 5xx / transient error -> increment attempts, mark failed once maxAttempts reached
          const nextAttempts = op.attempts + 1;
          const nextStatus: OutboxOpStatus =
            nextAttempts >= this.#maxAttempts ? 'failed' : 'pending';
          const updated: OutboxOperation = {
            ...op,
            attempts: nextAttempts,
            status: nextStatus,
            updatedAt: this.#now(),
            lastError: extractErrorMessage(error)
          };
          this.#ops[index] = updated;
          await this.#store.putOutbox(updated);

          if (nextStatus === 'failed') {
            failed += 1;
          } else {
            // Stop flushing on transient network/server failure so it retries cleanly on next flush
            break;
          }
        }
      }
    } finally {
      this.#flushing = false;
    }

    return {
      processed,
      dropped,
      failed,
      paused,
      remaining: this.pendingCount
    };
  }

  async retryFailed(): Promise<number> {
    let count = 0;
    const timestamp = this.#now();
    for (let i = 0; i < this.#ops.length; i += 1) {
      const op = this.#ops[i]!;
      if (op.status !== 'failed') continue;
      const reset: OutboxOperation = {
        id: op.id,
        table: op.table,
        rowId: op.rowId,
        kind: op.kind,
        ...(op.payload !== undefined ? { payload: op.payload } : {}),
        createdAt: op.createdAt,
        updatedAt: timestamp,
        attempts: 0,
        status: 'pending'
      };
      this.#ops[i] = reset;
      await this.#store.putOutbox(reset);
      count += 1;
    }
    return count;
  }

  async clear(): Promise<void> {
    this.#ops = [];
    await this.#store.clearOutbox();
  }

  #nextId(): string {
    this.#counter += 1;
    return `outbox-${this.#now()}-${this.#counter}`;
  }
}
