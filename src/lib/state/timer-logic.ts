export const FOCUS_TIMER_STORAGE_KEY = 'neurelium.focusTimer';
export const DEFAULT_FOCUS_MINUTES = 25;

export type FocusTimerStatus = 'idle' | 'running' | 'paused' | 'finished';

export interface FocusTimerSnapshot {
  readonly open: boolean;
  readonly minimized: boolean;
  readonly status: FocusTimerStatus;
  readonly taskId: string | null;
  readonly entryId: string | null;
  readonly taskTitle: string;
  readonly plannedMinutes: number;
  readonly remainingSeconds: number;
  readonly elapsedSeconds: number;
  /** Wall-clock anchor used while running so background tabs stay accurate. */
  readonly targetEndMs: number | null;
  readonly lastTickMs: number | null;
}

export function createIdleTimerSnapshot(): FocusTimerSnapshot {
  return {
    open: false,
    minimized: false,
    status: 'idle',
    taskId: null,
    entryId: null,
    taskTitle: '',
    plannedMinutes: DEFAULT_FOCUS_MINUTES,
    remainingSeconds: DEFAULT_FOCUS_MINUTES * 60,
    elapsedSeconds: 0,
    targetEndMs: null,
    lastTickMs: null
  };
}

export function normalizeMinutes(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 1;
  return Math.max(1, Math.round(minutes));
}

export function openForTaskSnapshot(
  current: FocusTimerSnapshot,
  task: { readonly id: string; readonly title: string; readonly entryId?: string | null }
): FocusTimerSnapshot {
  // If the same task is already running/paused, just reopen the sheet.
  if (
    (current.status === 'running' || current.status === 'paused') &&
    current.taskId === task.id
  ) {
    return {
      ...current,
      open: true,
      minimized: false,
      entryId: task.entryId ?? current.entryId,
      taskTitle: task.title || current.taskTitle
    };
  }
  const planned = normalizeMinutes(current.plannedMinutes);
  return {
    open: true,
    minimized: false,
    status: 'idle',
    taskId: task.id,
    entryId: task.entryId ?? null,
    taskTitle: task.title,
    plannedMinutes: planned,
    remainingSeconds: planned * 60,
    elapsedSeconds: 0,
    targetEndMs: null,
    lastTickMs: null
  };
}

export function openQuickSnapshot(current: FocusTimerSnapshot): FocusTimerSnapshot {
  if (current.status === 'running' || current.status === 'paused') {
    return { ...current, open: true, minimized: false };
  }
  const planned = normalizeMinutes(current.plannedMinutes);
  return {
    open: true,
    minimized: false,
    status: 'idle',
    taskId: null,
    entryId: null,
    taskTitle: '',
    plannedMinutes: planned,
    remainingSeconds: planned * 60,
    elapsedSeconds: 0,
    targetEndMs: null,
    lastTickMs: null
  };
}

export function startTimerSnapshot(
  current: FocusTimerSnapshot,
  minutes: number,
  nowMs: number
): FocusTimerSnapshot {
  const planned = normalizeMinutes(minutes);
  const totalSeconds = planned * 60;
  return {
    ...current,
    open: true,
    minimized: false,
    status: 'running',
    plannedMinutes: planned,
    remainingSeconds: totalSeconds,
    elapsedSeconds: 0,
    targetEndMs: nowMs + totalSeconds * 1000,
    lastTickMs: nowMs
  };
}

export function tickTimerSnapshot(
  current: FocusTimerSnapshot,
  nowMs: number
): { readonly state: FocusTimerSnapshot; readonly justFinished: boolean } {
  if (current.status !== 'running' || current.targetEndMs === null) {
    return { state: current, justFinished: false };
  }

  const lastMs = current.lastTickMs ?? nowMs;
  const deltaSeconds = Math.max(0, Math.floor((nowMs - lastMs) / 1000));
  const nextElapsed = current.elapsedSeconds + deltaSeconds;
  const nextRemaining = Math.max(0, Math.ceil((current.targetEndMs - nowMs) / 1000));
  const nextLastTick = deltaSeconds > 0 ? lastMs + deltaSeconds * 1000 : lastMs;

  if (nextRemaining <= 0) {
    return {
      state: {
        ...current,
        status: 'finished',
        remainingSeconds: 0,
        elapsedSeconds: Math.max(nextElapsed, current.plannedMinutes * 60),
        targetEndMs: null,
        lastTickMs: null
      },
      justFinished: true
    };
  }

  return {
    state: {
      ...current,
      remainingSeconds: nextRemaining,
      elapsedSeconds: nextElapsed,
      lastTickMs: nextLastTick
    },
    justFinished: false
  };
}

export function pauseTimerSnapshot(
  current: FocusTimerSnapshot,
  nowMs: number
): FocusTimerSnapshot {
  if (current.status !== 'running') return current;
  const { state } = tickTimerSnapshot(current, nowMs);
  if (state.status !== 'running') return state;
  return {
    ...state,
    status: 'paused',
    targetEndMs: null,
    lastTickMs: null
  };
}

export function resumeTimerSnapshot(
  current: FocusTimerSnapshot,
  nowMs: number
): FocusTimerSnapshot {
  if (current.status !== 'paused' || current.remainingSeconds <= 0) return current;
  return {
    ...current,
    status: 'running',
    targetEndMs: nowMs + current.remainingSeconds * 1000,
    lastTickMs: nowMs
  };
}

export function addMinutesSnapshot(
  current: FocusTimerSnapshot,
  extra: number,
  nowMs: number
): FocusTimerSnapshot {
  if (!Number.isFinite(extra) || extra <= 0) return current;
  const extraMinutes = Math.round(extra);
  if (extraMinutes <= 0) return current;
  const extraSeconds = extraMinutes * 60;
  const nextPlanned = current.plannedMinutes + extraMinutes;

  if (current.status === 'idle') {
    return {
      ...current,
      plannedMinutes: nextPlanned,
      remainingSeconds: nextPlanned * 60
    };
  }

  if (current.status === 'running') {
    const baseTarget = current.targetEndMs ?? nowMs;
    return {
      ...current,
      plannedMinutes: nextPlanned,
      remainingSeconds: current.remainingSeconds + extraSeconds,
      targetEndMs: baseTarget + extraSeconds * 1000
    };
  }

  if (current.status === 'paused') {
    return {
      ...current,
      plannedMinutes: nextPlanned,
      remainingSeconds: current.remainingSeconds + extraSeconds
    };
  }

  // finished -> restart countdown for the added minutes while keeping elapsed seconds
  return {
    ...current,
    status: 'running',
    plannedMinutes: nextPlanned,
    remainingSeconds: extraSeconds,
    targetEndMs: nowMs + extraSeconds * 1000,
    lastTickMs: nowMs
  };
}

export function serializeTimerSnapshot(snapshot: FocusTimerSnapshot): string {
  return JSON.stringify(snapshot);
}

export function parseStoredTimerSnapshot(
  raw: string | null,
  nowMs: number
): { readonly state: FocusTimerSnapshot; readonly justFinished: boolean } | null {
  if (raw === null || raw.trim() === '') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    const status = obj.status;
    if (status !== 'idle' && status !== 'running' && status !== 'paused' && status !== 'finished') {
      return null;
    }

    const plannedMinutes =
      typeof obj.plannedMinutes === 'number' ? normalizeMinutes(obj.plannedMinutes) : DEFAULT_FOCUS_MINUTES;
    const remainingSeconds =
      typeof obj.remainingSeconds === 'number' && Number.isFinite(obj.remainingSeconds)
        ? Math.max(0, Math.floor(obj.remainingSeconds))
        : plannedMinutes * 60;
    const elapsedSeconds =
      typeof obj.elapsedSeconds === 'number' && Number.isFinite(obj.elapsedSeconds)
        ? Math.max(0, Math.floor(obj.elapsedSeconds))
        : 0;

    const restored: FocusTimerSnapshot = {
      open: obj.open === true,
      minimized: obj.minimized === true,
      status,
      taskId: typeof obj.taskId === 'string' && obj.taskId.length > 0 ? obj.taskId : null,
      entryId: typeof obj.entryId === 'string' && obj.entryId.length > 0 ? obj.entryId : null,
      taskTitle: typeof obj.taskTitle === 'string' ? obj.taskTitle : '',
      plannedMinutes,
      remainingSeconds,
      elapsedSeconds,
      targetEndMs:
        typeof obj.targetEndMs === 'number' && Number.isFinite(obj.targetEndMs)
          ? obj.targetEndMs
          : null,
      lastTickMs:
        typeof obj.lastTickMs === 'number' && Number.isFinite(obj.lastTickMs)
          ? obj.lastTickMs
          : null
    };

    if (restored.status === 'running') {
      return tickTimerSnapshot(restored, nowMs);
    }
    return { state: restored, justFinished: false };
  } catch {
    return null;
  }
}
