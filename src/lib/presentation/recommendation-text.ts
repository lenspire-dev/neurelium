import type { StudyRecommendation } from '#lib/domain/models/analytics.js';
import type { MessageKey } from '#lib/i18n/en.js';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

function round(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** The recommendation's reason in the current language. */
export function recommendationText(recommendation: StudyRecommendation, t: Translate): string {
  const { reason, category } = recommendation;
  const importance = t(`importance.${reason.importance}`);
  if (reason.kind === 'rebalance') {
    return t('reason.rebalance', {
      focus: reason.focusCategoryName ?? '',
      focusWeight: round(reason.focusWeight),
      category: category.name,
      importance,
      activity:
        reason.completedWeight === 0
          ? t('reason.activityNone')
          : t('reason.activitySome', { n: round(reason.completedWeight) })
    });
  }
  if (reason.kind === 'fresh-week') {
    return t('reason.fresh', {
      category: category.name,
      importance,
      remaining: round(reason.remainingWeight)
    });
  }
  return t('reason.remaining', {
    category: category.name,
    importance,
    remaining: round(reason.remainingWeight),
    completed: round(reason.completedWeight)
  });
}
