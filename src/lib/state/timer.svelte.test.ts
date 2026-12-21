import { describe, expect, test } from 'bun:test';
import { clampFocusDuration } from '#lib/domain/algorithms/focus-timer.js';
import {
  addMinutesSnapshot,
  createIdleTimerSnapshot,
  openForTaskSnapshot,
  openQuickSnapshot,
  parseStoredTimerSnapshot,
  pauseTimerSnapshot,
  resumeTimerSnapshot,
  serializeTimerSnapshot,
  startTimerSnapshot,
  tickTimerSnapshot
} from './timer-logic';

describe('focus timer logic', () => {
  test('opens for a task or quick session and resets idle state', () => {
    const idle = createIdleTimerSnapshot();
    const taskTimer = openForTaskSnapshot(idle, {
      id: 'task-1',
      title: 'Solve derivatives',
      entryId: 'entry-1'
    });
    expect(taskTimer.open).toBe(true);
    expect(taskTimer.minimized).toBe(false);
    expect(taskTimer.status).toBe('idle');
    expect(taskTimer.taskId).toBe('task-1');
    expect(taskTimer.entryId).toBe('entry-1');
    expect(taskTimer.taskTitle).toBe('Solve derivatives');

    const quickTimer = openQuickSnapshot(idle);
    expect(quickTimer.open).toBe(true);
    expect(quickTimer.taskId).toBeNull();
    expect(quickTimer.taskTitle).toBe('');
  });

  test('starts, ticks, pauses, resumes, adds minutes, and finishes cleanly', () => {
    const t0 = 1_700_000_000_000;
    const opened = openForTaskSnapshot(createIdleTimerSnapshot(), {
      id: 'task-1',
      title: 'Read chapter 4'
    });

    const running = startTimerSnapshot(opened, 25, t0);
    expect(running.status).toBe('running');
    expect(running.remainingSeconds).toBe(25 * 60);
    expect(running.elapsedSeconds).toBe(0);

    const ticked = tickTimerSnapshot(running, t0 + 90_000);
    expect(ticked.justFinished).toBe(false);
    expect(ticked.state.remainingSeconds).toBe(25 * 60 - 90);
    expect(ticked.state.elapsedSeconds).toBe(90);

    const paused = pauseTimerSnapshot(ticked.state, t0 + 120_000);
    expect(paused.status).toBe('paused');
    expect(paused.elapsedSeconds).toBe(120);
    expect(paused.remainingSeconds).toBe(25 * 60 - 120);
    expect(paused.targetEndMs).toBeNull();

    const extended = addMinutesSnapshot(paused, 5, t0 + 150_000);
    expect(extended.plannedMinutes).toBe(30);
    expect(extended.remainingSeconds).toBe(25 * 60 - 120 + 300);

    const resumed = resumeTimerSnapshot(extended, t0 + 180_000);
    expect(resumed.status).toBe('running');

    const finished = tickTimerSnapshot(resumed, t0 + 180_000 + resumed.remainingSeconds * 1000);
    expect(finished.justFinished).toBe(true);
    expect(finished.state.status).toBe('finished');
    expect(finished.state.remainingSeconds).toBe(0);
    expect(clampFocusDuration(finished.state.elapsedSeconds, finished.state.plannedMinutes)).toBe(30);
  });

  test('adding minutes after finish resumes countdown and keeps elapsed seconds', () => {
    const t0 = 1_700_000_000_000;
    const running = startTimerSnapshot(createIdleTimerSnapshot(), 1, t0);
    const done = tickTimerSnapshot(running, t0 + 60_000).state;
    expect(done.status).toBe('finished');

    const extended = addMinutesSnapshot(done, 5, t0 + 65_000);
    expect(extended.status).toBe('running');
    expect(extended.plannedMinutes).toBe(6);
    expect(extended.remainingSeconds).toBe(300);
    expect(extended.elapsedSeconds).toBe(60);
  });

  test('serializes and restores running timer catching up elapsed time', () => {
    const t0 = 1_700_000_000_000;
    const running = startTimerSnapshot(
      openForTaskSnapshot(createIdleTimerSnapshot(), { id: 'task-2', title: 'Write tests' }),
      10,
      t0
    );
    const raw = serializeTimerSnapshot(running);

    const mid = parseStoredTimerSnapshot(raw, t0 + 150_000);
    expect(mid?.justFinished).toBe(false);
    expect(mid?.state.status).toBe('running');
    expect(mid?.state.elapsedSeconds).toBe(150);
    expect(mid?.state.remainingSeconds).toBe(450);

    const pastEnd = parseStoredTimerSnapshot(raw, t0 + 700_000);
    expect(pastEnd?.justFinished).toBe(true);
    expect(pastEnd?.state.status).toBe('finished');
    expect(pastEnd?.state.remainingSeconds).toBe(0);

    expect(parseStoredTimerSnapshot('{invalid', t0)).toBeNull();
    expect(parseStoredTimerSnapshot(null, t0)).toBeNull();
  });

  test('reopening for the same active task restores sheet without resetting elapsed time', () => {
    const t0 = 1_700_000_000_000;
    const started = startTimerSnapshot(
      openForTaskSnapshot(createIdleTimerSnapshot(), { id: 'task-1', title: 'Study' }),
      15,
      t0
    );
    const minimized = { ...tickTimerSnapshot(started, t0 + 60_000).state, open: false, minimized: true };
    const reopened = openForTaskSnapshot(minimized, { id: 'task-1', title: 'Study' });
    expect(reopened.open).toBe(true);
    expect(reopened.minimized).toBe(false);
    expect(reopened.status).toBe('running');
    expect(reopened.elapsedSeconds).toBe(60);
  });
});
