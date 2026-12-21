import { clampFocusDuration } from '#lib/domain/algorithms/focus-timer.js';
import { i18n } from '#lib/i18n/index.svelte.js';
import { app } from './app.svelte.js';
import {
  addMinutesSnapshot,
  createIdleTimerSnapshot,
  DEFAULT_FOCUS_MINUTES,
  FOCUS_TIMER_STORAGE_KEY,
  openForTaskSnapshot,
  openQuickSnapshot,
  parseStoredTimerSnapshot,
  pauseTimerSnapshot,
  resumeTimerSnapshot,
  serializeTimerSnapshot,
  startTimerSnapshot,
  tickTimerSnapshot,
  type FocusTimerSnapshot,
  type FocusTimerStatus
} from './timer-logic.js';

export type { FocusTimerStatus };

function readStorage(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(FOCUS_TIMER_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStorage(snapshot: FocusTimerSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    if (snapshot.status === 'idle' && !snapshot.open) {
      localStorage.removeItem(FOCUS_TIMER_STORAGE_KEY);
    } else {
      localStorage.setItem(FOCUS_TIMER_STORAGE_KEY, serializeTimerSnapshot(snapshot));
    }
  } catch {
    /* storage can be unavailable in private mode */
  }
}

function playGentleBeep(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (typeof AudioCtx !== 'function') return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
    osc.onended = () => {
      void ctx.close().catch(() => undefined);
    };
  } catch {
    /* audio can be blocked before gesture or unavailable */
  }
}

function notifyFinished(taskTitle: string): void {
  playGentleBeep();
  try {
    globalThis.navigator?.vibrate?.([200, 100, 200]);
  } catch {
    /* vibrate unavailable */
  }
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const title = i18n.locale === 'tr' ? 'Odak süresi tamamlandı!' : 'Focus session complete!';
      const body =
        taskTitle.trim() !== ''
          ? taskTitle
          : i18n.locale === 'tr'
            ? 'Mola verebilir veya görevi tamamlayabilirsin.'
            : 'Take a break or complete your task.';
      new Notification(title, {
        body,
        icon: '/favicon.svg',
        tag: 'neurelium-focus-timer'
      });
    }
  } catch {
    /* Notification API unavailable or restricted */
  }
}

export class FocusTimerStore {
  open = $state(false);
  minimized = $state(false);
  status = $state<FocusTimerStatus>('idle');
  taskId = $state<string | null>(null);
  entryId = $state<string | null>(null);
  taskTitle = $state('');
  plannedMinutes = $state(DEFAULT_FOCUS_MINUTES);
  remainingSeconds = $state(DEFAULT_FOCUS_MINUTES * 60);
  elapsedSeconds = $state(0);

  #targetEndMs: number | null = null;
  #lastTickMs: number | null = null;
  #intervalId: ReturnType<typeof setInterval> | null = null;
  #restored = false;

  constructor() {
    this.restoreFromStorage();
  }

  restoreFromStorage(): void {
    if (this.#restored || typeof window === 'undefined') return;
    this.#restored = true;
    const restored = parseStoredTimerSnapshot(readStorage(), Date.now());
    if (restored === null) return;
    this.#apply(restored.state, false);
    if (restored.state.status === 'running') {
      this.#startInterval();
    } else if (restored.justFinished) {
      this.#persist();
      notifyFinished(this.taskTitle);
    }
  }

  openForTask(task: { id: string; title: string; entryId?: string | null }): void {
    this.#apply(openForTaskSnapshot(this.#snapshot(), task));
  }

  openQuick(): void {
    this.#apply(openQuickSnapshot(this.#snapshot()));
  }

  start(minutes: number): void {
    const next = startTimerSnapshot(this.#snapshot(), minutes, Date.now());
    this.#apply(next);
    this.#startInterval();
  }

  pause(): void {
    const next = pauseTimerSnapshot(this.#snapshot(), Date.now());
    this.#stopInterval();
    this.#apply(next);
  }

  resume(): void {
    const next = resumeTimerSnapshot(this.#snapshot(), Date.now());
    if (next.status !== 'running') return;
    this.#apply(next);
    this.#startInterval();
  }

  addMinutes(extra: number): void {
    const next = addMinutesSnapshot(this.#snapshot(), extra, Date.now());
    this.#apply(next);
    if (next.status === 'running') {
      this.#startInterval();
    }
  }

  async finishAndComplete(): Promise<boolean> {
    this.#stopInterval();
    const { state } = tickTimerSnapshot(this.#snapshot(), Date.now());
    const taskId = state.taskId;
    const entryId = state.entryId;
    const durationMinutes = clampFocusDuration(state.elapsedSeconds, state.plannedMinutes);

    let ok = true;
    if (taskId !== null) {
      ok = await app.completeTask(taskId, {
        durationMinutes,
        ...(entryId !== null ? { entryId } : {})
      });
    }
    this.#apply(createIdleTimerSnapshot());
    return ok;
  }

  cancel(): void {
    this.#stopInterval();
    this.#apply(createIdleTimerSnapshot());
  }

  minimize(): void {
    this.open = false;
    this.minimized = true;
    this.#persist();
  }

  restore(): void {
    this.open = true;
    this.minimized = false;
    this.#persist();
  }

  #tick(): void {
    const { state, justFinished } = tickTimerSnapshot(this.#snapshot(), Date.now());
    this.#apply(state);
    if (justFinished) {
      this.#stopInterval();
      notifyFinished(this.taskTitle);
    }
  }

  #startInterval(): void {
    if (typeof window === 'undefined' || this.#intervalId !== null) return;
    this.#intervalId = setInterval(() => this.#tick(), 1000);
  }

  #stopInterval(): void {
    if (this.#intervalId !== null) {
      clearInterval(this.#intervalId);
      this.#intervalId = null;
    }
  }

  #snapshot(): FocusTimerSnapshot {
    return {
      open: this.open,
      minimized: this.minimized,
      status: this.status,
      taskId: this.taskId,
      entryId: this.entryId,
      taskTitle: this.taskTitle,
      plannedMinutes: this.plannedMinutes,
      remainingSeconds: this.remainingSeconds,
      elapsedSeconds: this.elapsedSeconds,
      targetEndMs: this.#targetEndMs,
      lastTickMs: this.#lastTickMs
    };
  }

  #apply(snapshot: FocusTimerSnapshot, persist = true): void {
    this.open = snapshot.open;
    this.minimized = snapshot.minimized;
    this.status = snapshot.status;
    this.taskId = snapshot.taskId;
    this.entryId = snapshot.entryId;
    this.taskTitle = snapshot.taskTitle;
    this.plannedMinutes = snapshot.plannedMinutes;
    this.remainingSeconds = snapshot.remainingSeconds;
    this.elapsedSeconds = snapshot.elapsedSeconds;
    this.#targetEndMs = snapshot.targetEndMs;
    this.#lastTickMs = snapshot.lastTickMs;
    if (persist) this.#persist();
  }

  #persist(): void {
    writeStorage(this.#snapshot());
  }
}

export const timer = new FocusTimerStore();
