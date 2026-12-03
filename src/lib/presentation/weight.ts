import {
  DEFAULT_WEIGHT_GRADE,
  normalizeWeightGrade,
  type WeightGrade
} from '#lib/domain/models/weight.js';
import type { MessageKey } from '#lib/i18n/en.js';

export interface WeightGradeMeta {
  readonly value: WeightGrade;
  readonly labelKey: MessageKey;
  readonly descriptionKey: MessageKey;
  readonly color: string;
  readonly badgeClass: string;
  readonly segmentClass: string;
}

export const WEIGHT_GRADE_META: readonly WeightGradeMeta[] = [
  {
    value: 1,
    labelKey: 'weight.1.label',
    descriptionKey: 'weight.1.description',
    color: 'sky',
    badgeClass: 'bg-muted text-muted-foreground',
    segmentClass: 'data-[selected=true]:border-foreground/40 data-[selected=true]:bg-muted data-[selected=true]:text-foreground'
  },
  {
    value: 2,
    labelKey: 'weight.2.label',
    descriptionKey: 'weight.2.description',
    color: 'emerald',
    badgeClass: 'bg-primary/10 text-primary',
    segmentClass: 'data-[selected=true]:border-primary/50 data-[selected=true]:bg-primary/10 data-[selected=true]:text-primary'
  },
  {
    value: 3,
    labelKey: 'weight.3.label',
    descriptionKey: 'weight.3.description',
    color: 'amber',
    badgeClass: 'bg-primary/20 text-primary',
    segmentClass: 'data-[selected=true]:border-primary data-[selected=true]:bg-primary/20 data-[selected=true]:text-primary'
  },
  {
    value: 4,
    labelKey: 'weight.4.label',
    descriptionKey: 'weight.4.description',
    color: 'orange',
    badgeClass: 'bg-shell-muted text-shell-foreground dark:text-shell',
    segmentClass: 'data-[selected=true]:border-shell data-[selected=true]:bg-shell-muted data-[selected=true]:text-shell-foreground dark:data-[selected=true]:text-shell'
  },
  {
    value: 5,
    labelKey: 'weight.5.label',
    descriptionKey: 'weight.5.description',
    color: 'rose',
    badgeClass: 'bg-shell text-shell-foreground',
    segmentClass: 'data-[selected=true]:border-shell data-[selected=true]:bg-shell data-[selected=true]:text-shell-foreground'
  }
];

const gradeByValue = new Map(WEIGHT_GRADE_META.map((grade) => [grade.value, grade]));

export function weightMeta(value: number): WeightGradeMeta {
  return gradeByValue.get(normalizeWeightGrade(value)) ?? gradeByValue.get(DEFAULT_WEIGHT_GRADE)!;
}
