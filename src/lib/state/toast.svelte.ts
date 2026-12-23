export type ToastKind = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  readonly id: string;
  readonly message: string;
  readonly kind: ToastKind;
  readonly canUndo: boolean;
  readonly createdAt: number;
  readonly durationMs: number;
}

export interface UndoToastOptions {
  readonly message: string;
  readonly durationMs?: number;
  readonly kind?: ToastKind;
  readonly onUndo?: () => void | Promise<void>;
  readonly onCommit?: () => void | Promise<void>;
}

interface PendingEntry {
  timer: ReturnType<typeof setTimeout> | null;
  readonly onUndo?: () => void | Promise<void>;
  readonly onCommit?: () => void | Promise<void>;
  settled: boolean;
}

const DEFAULT_TOAST_DURATION_MS = 4000;
const DEFAULT_UNDO_DURATION_MS = 5000;

export class ToastStore {
  items = $state<ToastItem[]>([]);

  #entries = new Map<string, PendingEntry>();
  #counter = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => {
        void this.flushPendingCommits();
      });
    }
  }

  show(
    message: string,
    kind: ToastKind = 'info',
    durationMs: number = DEFAULT_TOAST_DURATION_MS
  ): string {
    const id = this.#nextId();
    const safeDuration = Math.max(0, durationMs);
    const item: ToastItem = {
      id,
      message,
      kind,
      canUndo: false,
      createdAt: Date.now(),
      durationMs: safeDuration
    };

    const entry: PendingEntry = {
      timer: null,
      settled: false
    };

    if (safeDuration > 0) {
      entry.timer = setTimeout(() => {
        void this.dismiss(id);
      }, safeDuration);
    }

    this.#entries.set(id, entry);
    this.items = [...this.items, item];
    return id;
  }

  showUndo(options: UndoToastOptions): string {
    const id = this.#nextId();
    const durationMs = Math.max(0, options.durationMs ?? DEFAULT_UNDO_DURATION_MS);
    const item: ToastItem = {
      id,
      message: options.message,
      kind: options.kind ?? 'info',
      canUndo: true,
      createdAt: Date.now(),
      durationMs
    };

    const entry: PendingEntry = {
      timer: null,
      ...(options.onUndo !== undefined ? { onUndo: options.onUndo } : {}),
      ...(options.onCommit !== undefined ? { onCommit: options.onCommit } : {}),
      settled: false
    };

    if (durationMs > 0) {
      entry.timer = setTimeout(() => {
        void this.#commitEntry(id);
      }, durationMs);
    }

    this.#entries.set(id, entry);
    this.items = [...this.items, item];
    return id;
  }

  async undo(id: string): Promise<boolean> {
    const entry = this.#entries.get(id);
    if (entry === undefined || entry.settled) return false;

    entry.settled = true;
    this.#clearTimer(entry);
    this.#entries.delete(id);
    this.#removeItem(id);

    if (entry.onUndo !== undefined) {
      await entry.onUndo();
    }
    return true;
  }

  async dismiss(id: string): Promise<void> {
    const entry = this.#entries.get(id);
    if (entry === undefined) {
      this.#removeItem(id);
      return;
    }
    if (entry.settled) return;

    await this.#commitEntry(id);
  }

  async flushPendingCommits(): Promise<void> {
    const ids = [...this.#entries.keys()];
    await Promise.allSettled(ids.map((id) => this.#commitEntry(id)));
  }

  clear(): void {
    for (const entry of this.#entries.values()) {
      entry.settled = true;
      this.#clearTimer(entry);
    }
    this.#entries.clear();
    this.items = [];
  }

  async #commitEntry(id: string): Promise<void> {
    const entry = this.#entries.get(id);
    if (entry === undefined || entry.settled) return;

    entry.settled = true;
    this.#clearTimer(entry);
    this.#entries.delete(id);
    this.#removeItem(id);

    if (entry.onCommit !== undefined) {
      await entry.onCommit();
    }
  }

  #removeItem(id: string): void {
    this.items = this.items.filter((item) => item.id !== id);
  }

  #clearTimer(entry: PendingEntry): void {
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
  }

  #nextId(): string {
    this.#counter += 1;
    return `toast-${Date.now()}-${this.#counter}`;
  }
}

export const toast = new ToastStore();
