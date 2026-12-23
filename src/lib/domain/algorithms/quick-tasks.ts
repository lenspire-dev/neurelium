import type { WeightGrade } from '../models/weight';

export interface QuickTaskDraft {
  readonly title: string;
  readonly weight?: WeightGrade;
  readonly estimatedMinutes?: number;
}

const LIST_MARKER_PATTERN = /^(?:[-*•]|\d+\.)(?:\s+|$)/;
const WEIGHT_TAG_PATTERN = /(?:^|\s+)#([1-5])$/;
const DURATION_TAG_PATTERN = /(?:^|\s+)~(\d+)m$/i;
const MAX_ESTIMATED_MINUTES = 1440;

/**
 * Parses multi-line quick-entry text into task drafts, stripping common list markers
 * and optional trailing `#1`..`#5` weight tags and `~30m` duration tags (in either order).
 */
export function parseQuickTaskLines(raw: string): readonly QuickTaskDraft[] {
  const results: QuickTaskDraft[] = [];

  for (const line of raw.split(/\r?\n/)) {
    let remaining = line.trim().replace(LIST_MARKER_PATTERN, '').trim();
    if (remaining === '') continue;

    let weight: WeightGrade | undefined;
    let estimatedMinutes: number | undefined;

    for (let pass = 0; pass < 2; pass += 1) {
      if (weight === undefined) {
        const weightMatch = WEIGHT_TAG_PATTERN.exec(remaining);
        if (weightMatch !== null && weightMatch[1] !== undefined) {
          weight = Number(weightMatch[1]) as WeightGrade;
          remaining = remaining.slice(0, weightMatch.index).trim();
          continue;
        }
      }
      if (estimatedMinutes === undefined) {
        const durationMatch = DURATION_TAG_PATTERN.exec(remaining);
        if (durationMatch !== null && durationMatch[1] !== undefined) {
          const parsedMinutes = Number(durationMatch[1]);
          if (parsedMinutes >= 1 && parsedMinutes <= MAX_ESTIMATED_MINUTES) {
            estimatedMinutes = parsedMinutes;
            remaining = remaining.slice(0, durationMatch.index).trim();
            continue;
          }
        }
      }
      break;
    }

    if (remaining === '') continue;

    const draft: { title: string; weight?: WeightGrade; estimatedMinutes?: number } = {
      title: remaining,
    };
    if (weight !== undefined) draft.weight = weight;
    if (estimatedMinutes !== undefined) draft.estimatedMinutes = estimatedMinutes;
    results.push(draft);
  }

  return results;
}
