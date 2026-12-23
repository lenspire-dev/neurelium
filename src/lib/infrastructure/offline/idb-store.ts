export const OFFLINE_DB_NAME = 'neurelium-offline-v1';
export const OFFLINE_DB_VERSION = 1;
export const SNAPSHOTS_STORE = 'snapshots';
export const OUTBOX_STORE = 'outbox';

export interface WorkspaceSnapshotRecord<T = unknown> {
  readonly workspaceId: string;
  readonly savedAt: number;
  readonly data: T;
}

export interface OfflineKeyValueStore {
  getSnapshot<T = unknown>(workspaceId: string): Promise<WorkspaceSnapshotRecord<T> | null>;
  putSnapshot<T = unknown>(record: WorkspaceSnapshotRecord<T>): Promise<void>;
  deleteSnapshot(workspaceId: string): Promise<void>;
  getAllOutbox<T = unknown>(): Promise<T[]>;
  putOutbox<T extends { readonly id: string }>(item: T): Promise<void>;
  deleteOutbox(id: string): Promise<void>;
  clearOutbox(): Promise<void>;
}

function cloneValue<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      /* fall through to JSON clone */
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export class MemoryOfflineStore implements OfflineKeyValueStore {
  #snapshots = new Map<string, WorkspaceSnapshotRecord>();
  #outbox = new Map<string, { readonly id: string }>();

  async getSnapshot<T = unknown>(workspaceId: string): Promise<WorkspaceSnapshotRecord<T> | null> {
    const found = this.#snapshots.get(workspaceId);
    return found === undefined ? null : (cloneValue(found) as WorkspaceSnapshotRecord<T>);
  }

  async putSnapshot<T = unknown>(record: WorkspaceSnapshotRecord<T>): Promise<void> {
    this.#snapshots.set(record.workspaceId, cloneValue(record));
  }

  async deleteSnapshot(workspaceId: string): Promise<void> {
    this.#snapshots.delete(workspaceId);
  }

  async getAllOutbox<T = unknown>(): Promise<T[]> {
    return [...this.#outbox.values()].map((item) => cloneValue(item) as unknown as T);
  }

  async putOutbox<T extends { readonly id: string }>(item: T): Promise<void> {
    this.#outbox.set(item.id, cloneValue(item));
  }

  async deleteOutbox(id: string): Promise<void> {
    this.#outbox.delete(id);
  }

  async clearOutbox(): Promise<void> {
    this.#outbox.clear();
  }
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export class IndexedDbOfflineStore implements OfflineKeyValueStore {
  #dbPromise: Promise<IDBDatabase> | null = null;
  readonly #dbName: string;
  readonly #version: number;

  constructor(dbName: string = OFFLINE_DB_NAME, version: number = OFFLINE_DB_VERSION) {
    this.#dbName = dbName;
    this.#version = version;
  }

  #open(): Promise<IDBDatabase> {
    if (this.#dbPromise !== null) return this.#dbPromise;
    this.#dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.#dbName, this.#version);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
          db.createObjectStore(SNAPSHOTS_STORE, { keyPath: 'workspaceId' });
        }
        if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
          db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        this.#dbPromise = null;
        reject(request.error ?? new Error('Failed to open IndexedDB'));
      };
    });
    return this.#dbPromise;
  }

  async getSnapshot<T = unknown>(workspaceId: string): Promise<WorkspaceSnapshotRecord<T> | null> {
    const db = await this.#open();
    const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
    const store = tx.objectStore(SNAPSHOTS_STORE);
    const result = await requestToPromise(
      store.get(workspaceId) as IDBRequest<WorkspaceSnapshotRecord<T> | undefined>
    );
    return result ?? null;
  }

  async putSnapshot<T = unknown>(record: WorkspaceSnapshotRecord<T>): Promise<void> {
    const db = await this.#open();
    const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
    tx.objectStore(SNAPSHOTS_STORE).put(record);
    await transactionDone(tx);
  }

  async deleteSnapshot(workspaceId: string): Promise<void> {
    const db = await this.#open();
    const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
    tx.objectStore(SNAPSHOTS_STORE).delete(workspaceId);
    await transactionDone(tx);
  }

  async getAllOutbox<T = unknown>(): Promise<T[]> {
    const db = await this.#open();
    const tx = db.transaction(OUTBOX_STORE, 'readonly');
    const result = await requestToPromise(tx.objectStore(OUTBOX_STORE).getAll() as IDBRequest<T[]>);
    return result ?? [];
  }

  async putOutbox<T extends { readonly id: string }>(item: T): Promise<void> {
    const db = await this.#open();
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    tx.objectStore(OUTBOX_STORE).put(item);
    await transactionDone(tx);
  }

  async deleteOutbox(id: string): Promise<void> {
    const db = await this.#open();
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    tx.objectStore(OUTBOX_STORE).delete(id);
    await transactionDone(tx);
  }

  async clearOutbox(): Promise<void> {
    const db = await this.#open();
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    tx.objectStore(OUTBOX_STORE).clear();
    await transactionDone(tx);
  }
}

export function createOfflineStore(): OfflineKeyValueStore {
  if (typeof indexedDB !== 'undefined') {
    return new IndexedDbOfflineStore();
  }
  return new MemoryOfflineStore();
}
