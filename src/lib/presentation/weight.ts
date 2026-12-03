import {
  DEFAULT_WEIGHT_GRADE,
  normalizeWeightGrade,
  type WeightGrade
} from '#lib/domain/models/weight.js';

export interface WeightGradeMeta {
  readonly value: WeightGrade;
  readonly label: string;
  readonly description: string;
  readonly color: string;
  readonly badgeClass: string;
  readonly segmentClass: string;
}

export const WEIGHT_GRADE_META: readonly WeightGradeMeta[] = [
  {
    value: 1,
    label: 'Low',
    description: 'Quick review or optional work',
    color: 'sky',
    badgeClass: 'bg-muted text-muted-foreground',
    segmentClass: 'data-[selected=true]:border-foreground/40 data-[selected=true]:bg-muted data-[selected=true]:text-foreground'
  },
  {
    value: 2,
    label: 'Moderate',
    description: 'Normal weekly effort',
    color: 'emerald',
    badgeClass: 'bg-primary/10 text-primary',
    segmentClass: 'data-[selected=true]:border-primary/50 data-[selected=true]:bg-primary/10 data-[selected=true]:text-primary'
  },
  {
    value: 3,
    label: 'High',
    description: 'Significant effort or importance',
    color: 'amber',
    badgeClass: 'bg-primary/20 text-primary',
    segmentClass: 'data-[selected=true]:border-primary data-[selected=true]:bg-primary/20 data-[selected=true]:text-primary'
  },
  {
    value: 4,
    label: 'Very high',
    description: 'Important; prioritize this',
    color: 'orange',
    badgeClass: 'bg-shell-muted text-shell-foreground dark:text-shell',
    segmentClass: 'data-[selected=true]:border-shell data-[selected=true]:bg-shell-muted data-[selected=true]:text-shell-foreground dark:data-[selected=true]:text-shell'
  },
  {
    value: 5,
    label: 'Critical',
    description: 'Must-do; top priority',
    color: 'rose',
    badgeClass: 'bg-shell text-shell-foreground',
    segmentClass: 'data-[selected=true]:border-shell data-[selected=true]:bg-shell data-[selected=true]:text-shell-foreground'
  }
];

const gradeByValue = new Map(WEIGHT_GRADE_META.map((grade) => [grade.value, grade]));

export function weightMeta(value: number): WeightGradeMeta {
  return gradeByValue.get(normalizeWeightGrade(value)) ?? gradeByValue.get(DEFAULT_WEIGHT_GRADE)!;
}
