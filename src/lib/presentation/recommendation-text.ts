import type { StudyRecommendation } from '#lib/domain/models/analytics.js';
import { normalizeWeightGrade } from '#lib/domain/models/weight.js';
import type { MessageKey } from '#lib/i18n/en.js';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

function round(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** The recommendation's reason in the current language. */
export function recommendationText(recommendation: StudyRecommendation, t: Translate): string {
  const { reason, category } = recommendation;
  // Same scale as the category's weight badge, so the two never disagree.
  const importance = t(`importance.${normalizeWeightGrade(category.importanceWeight)}`);
  if (reason.kind === 'rebalance') {
    return t('reason.rebalance', {
      focus: reason.focusCategoryName ?? '',
      when: t(`reason.when.${reason.focusWhen ?? 'recently'}`),
      category: category.name,
      importance,
      activity:
        reason.completedWeight === 0
          ? t('reason.activityNone')
          : t('reason.activitySome')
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
