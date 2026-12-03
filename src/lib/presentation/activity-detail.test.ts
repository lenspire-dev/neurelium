import { describe, expect, test } from 'bun:test';
import { activityDetailText } from './activity-detail';

const echo = (key: string, params?: Record<string, string | number>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`;
const date = (iso: string) => `date(${iso})`;

describe('activityDetailText', () => {
  test('translates stored English sentences', () => {
    expect(activityDetailText('Status set to done', echo, date)).toBe(
      'logs.detailStatusSet {"status":"status.done"}'
    );
    expect(activityDetailText('Automatic status', echo, date)).toBe('logs.detailAutoStatus');
    expect(activityDetailText('3 tasks added to the week', echo, date)).toBe(
      'logs.detailAddedToWeek {"n":3}'
    );
    expect(activityDetailText('1 task added to the week', echo, date)).toBe(
      'logs.detailAddedToWeek {"n":1}'
    );
  });

  test('translates raw roles, statuses and dates', () => {
    expect(activityDetailText('learner', echo, date)).toBe('role.learner');
    expect(activityDetailText('in_progress', echo, date)).toBe('status.in_progress');
    expect(activityDetailText('2026-12-01', echo, date)).toBe('date(2026-12-01)');
  });

  test('leaves anything else as it is', () => {
    expect(activityDetailText('Something new', echo, date)).toBe('Something new');
  });
});
