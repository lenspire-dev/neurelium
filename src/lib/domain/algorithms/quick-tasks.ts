import type { WeightGrade } from '../models/weight';

export interface QuickTaskDraft {
  readonly title: string;
  readonly weight?: WeightGrade;
}

const LIST_MARKER_PATTERN = /^(?:[-*•]|\d+\.)(?:\s+|$)/;
const WEIGHT_TAG_PATTERN = /(?:^|\s+)#([1-5])$/;

/**
 * Parses multi-line quick-entry text into task drafts, stripping common list markers
 * and optional trailing `#1`..`#5` weight tags.
 */
export function parseQuickTaskLines(raw: string): readonly QuickTaskDraft[] {
  const results: QuickTaskDraft[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const cleaned = line.trim().replace(LIST_MARKER_PATTERN, '').trim();
    if (cleaned === '') continue;

    const match = WEIGHT_TAG_PATTERN.exec(cleaned);
    if (match !== null && match[1] !== undefined) {
      const title = cleaned.slice(0, match.index).trim();
      if (title === '') continue;
      results.push({ title, weight: Number(match[1]) as WeightGrade });
    } else {
      results.push({ title: cleaned });
    }
  }

  return results;
}
