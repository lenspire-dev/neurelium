export const MAX_DURATION_MINUTES = 1440;
export const FOCUS_OVERRUN_BUFFER_MINUTES = 60;

/**
 * Rounds elapsed focus seconds to minutes and clamps to `[1, min(1440, planned + 60)]`
 * so forgotten timers do not skew study logs.
 */
export function clampFocusDuration(elapsedSeconds: number, plannedMinutes: number): number {
  const safePlanned = Number.isFinite(plannedMinutes)
    ? Math.max(1, Math.round(plannedMinutes))
    : 1;
  const maxMinutes = Math.min(MAX_DURATION_MINUTES, safePlanned + FOCUS_OVERRUN_BUFFER_MINUTES);

  if (elapsedSeconds === Infinity) return maxMinutes;
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return 1;

  const rounded = Math.max(1, Math.round(elapsedSeconds / 60));
  return Math.min(maxMinutes, rounded);
}

/** Formats seconds as `MM:SS`, or `H:MM:SS` when at least one hour. */
export function formatTimerClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';

  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');

  if (hours > 0) return `${hours}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}
