import type { MessageKey } from '#lib/i18n/en.js';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

const ROLES = ['owner', 'admin', 'member', 'learner', 'viewer'];
const STATUSES = ['todo', 'in_progress', 'done', 'skipped'];

/**
 * Event details are stored as plain English or as raw values (role, status,
 * date). This turns the known shapes into the current language.
 */
export function activityDetailText(
  detail: string,
  t: Translate,
  formatDate: (iso: string) => string
): string {
  if (ROLES.includes(detail)) return t(`role.${detail}` as MessageKey);
  if (STATUSES.includes(detail)) return t(`status.${detail}` as MessageKey);
  if (/^\d{4}-\d{2}-\d{2}$/.test(detail)) return formatDate(detail);
  if (detail === 'Automatic status') return t('logs.detailAutoStatus');
  const status = /^Status set to (\w+)$/.exec(detail);
  if (status !== null && STATUSES.includes(status[1] ?? '')) {
    return t('logs.detailStatusSet', { status: t(`status.${status[1]}` as MessageKey) });
  }
  const added = /^(\d+) tasks? added to the week$/.exec(detail);
  if (added !== null) return t('logs.detailAddedToWeek', { n: Number(added[1]) });
  return detail;
}
