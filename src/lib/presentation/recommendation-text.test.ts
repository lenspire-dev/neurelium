import { describe, expect, test } from 'bun:test';
import type { StudyRecommendation } from '#lib/domain/models/analytics.js';
import { recommendationText } from './recommendation-text';

const echo = (key: string, params?: Record<string, string | number>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`;

function recommendation(importanceWeight: number): StudyRecommendation {
  return {
    category: { name: 'Math', importanceWeight },
    reason: {
      kind: 'fresh-week',
      importance: 'low',
      completedWeight: 0,
      remainingWeight: 4,
      focusCategoryName: null,
      focusWhen: null,
      focusWeight: 0
    }
  } as unknown as StudyRecommendation;
}

describe('recommendationText', () => {
  test('names the importance like the category weight badge, not relative to other categories', () => {
    expect(recommendationText(recommendation(2), echo)).toContain('"importance":"importance.2"');
    expect(recommendationText(recommendation(5), echo)).toContain('"importance":"importance.5"');
  });

  test('writes weights with the locale decimal separator', () => {
    const item = recommendation(3);
    (item.reason as { remainingWeight: number }).remainingWeight = 1.5;
    expect(recommendationText(item, echo, 'tr-TR')).toContain('"remaining":"1,5"');
  });

  test('clamps legacy weights to a grade', () => {
    expect(recommendationText(recommendation(8), echo)).toContain('"importance":"importance.5"');
  });
});
