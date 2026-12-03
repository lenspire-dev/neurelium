import { describe, expect, test } from 'bun:test';
import { en } from '../i18n/en';
import { activityActionKey, activityEntityKey } from './activity-event';

describe('activity event labels', () => {
  test('labels known actions', () => {
    expect(en[activityActionKey('completed')]).toBe('Completed');
    expect(en[activityActionKey('member_invited')]).toBe('Invited member');
  });

  test('labels entity types', () => {
    expect(en[activityEntityKey('weekly_entry')]).toBe('week entry');
    expect(en[activityEntityKey('completion')]).toBe('completion');
  });
});
