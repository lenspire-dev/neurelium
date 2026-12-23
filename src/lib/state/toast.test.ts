import { describe, expect, test } from 'bun:test';

// Provide a minimal $state rune shim so Svelte 5 rune modules can be unit-tested in Bun.
const globalRecord = globalThis as Record<string, unknown>;
if (typeof globalRecord.$state !== 'function') {
  globalRecord.$state = <T>(initial: T): T => initial;
}

const { ToastStore } = await import('./toast.svelte.js');

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('ToastStore', () => {
  test('show() displays a toast and auto-dismisses after duration', async () => {
    const store = new ToastStore();
    const id = store.show('Kaydedildi', 'success', 30);

    expect(store.items).toHaveLength(1);
    expect(store.items[0]?.id).toBe(id);
    expect(store.items[0]?.message).toBe('Kaydedildi');
    expect(store.items[0]?.kind).toBe('success');
    expect(store.items[0]?.canUndo).toBe(false);

    await wait(55);
    expect(store.items).toHaveLength(0);
  });

  test('delayed-commit flow: runs onCommit after timeout if not undone', async () => {
    const store = new ToastStore();
    let committed = 0;
    let undone = 0;

    store.showUndo({
      message: 'Görev silindi',
      durationMs: 30,
      onCommit: () => {
        committed += 1;
      },
      onUndo: () => {
        undone += 1;
      }
    });

    expect(store.items).toHaveLength(1);
    expect(store.items[0]?.canUndo).toBe(true);

    await wait(55);
    expect(store.items).toHaveLength(0);
    expect(committed).toBe(1);
    expect(undone).toBe(0);
  });

  test('delayed-commit flow: undo() cancels timer, skips onCommit, and runs onUndo once', async () => {
    const store = new ToastStore();
    let committed = 0;
    let undone = 0;

    const id = store.showUndo({
      message: 'Görev silindi',
      durationMs: 40,
      onCommit: () => {
        committed += 1;
      },
      onUndo: () => {
        undone += 1;
      }
    });

    const first = await store.undo(id);
    const second = await store.undo(id);

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(store.items).toHaveLength(0);
    expect(undone).toBe(1);

    await wait(65);
    expect(committed).toBe(0);
  });

  test('delayed-commit flow: flushPendingCommits() commits immediately and only once', async () => {
    const store = new ToastStore();
    let committed = 0;

    store.showUndo({
      message: 'Kayıt silindi',
      durationMs: 100,
      onCommit: async () => {
        committed += 1;
      }
    });

    await store.flushPendingCommits();
    expect(store.items).toHaveLength(0);
    expect(committed).toBe(1);

    await wait(120);
    expect(committed).toBe(1);
  });

  test('compensating-action flow: undo() runs compensating callback, timeout leaves it alone', async () => {
    const store = new ToastStore();
    let reverted = 0;

    const id1 = store.showUndo({
      message: 'Görev tamamlandı',
      kind: 'success',
      durationMs: 200,
      onUndo: () => {
        reverted += 1;
      }
    });

    expect(await store.undo(id1)).toBe(true);
    expect(reverted).toBe(1);
    expect(store.items).toHaveLength(0);

    store.showUndo({
      message: 'Görev tamamlandı',
      durationMs: 25,
      onUndo: () => {
        reverted += 1;
      }
    });

    await wait(50);
    expect(store.items).toHaveLength(0);
    expect(reverted).toBe(1);
  });

  test('dismiss() settles a delayed-commit toast immediately', async () => {
    const store = new ToastStore();
    let committed = 0;

    const id = store.showUndo({
      message: 'Hedef silindi',
      durationMs: 200,
      onCommit: () => {
        committed += 1;
      }
    });

    await store.dismiss(id);
    expect(store.items).toHaveLength(0);
    expect(committed).toBe(1);
  });
});
