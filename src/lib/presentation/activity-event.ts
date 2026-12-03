import type { ActivityAction, ActivityEntityType } from '../domain/models/activity';
import type { MessageKey } from '../i18n/en';

export function activityActionKey(action: ActivityAction): MessageKey {
  return `action.${action}`;
}

export function activityEntityKey(type: ActivityEntityType): MessageKey {
  return `entity.${type}`;
}

export function activityActionTone(action: ActivityAction): string {
  if (action === 'deleted' || action === 'uncompleted' || action === 'member_removed') {
    return 'text-destructive';
  }
  if (action === 'completed' || action === 'created') return 'text-primary';
  if (action === 'scheduled' || action === 'moved') return 'text-shell-foreground dark:text-shell';
  return 'text-muted-foreground';
}
