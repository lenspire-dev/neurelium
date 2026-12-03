import { endOfWeek } from '#lib/domain/algorithms/week.js';
import type { IsoDate, WeekStart } from '#lib/domain/models/common.js';
import { i18n } from '#lib/i18n/index.svelte.js';

export function formatDate(value: IsoDate): string {
  return i18n.date(value, { month: 'short', day: 'numeric' });
}

export function formatLongDate(value: IsoDate): string {
  return i18n.date(value, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatWeekday(value: IsoDate): string {
  return i18n.date(value, { weekday: 'short' });
}

export function formatWeek(weekStart: WeekStart): string {
  return `${formatDate(weekStart)} – ${formatDate(endOfWeek(weekStart))}`;
}

export function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(i18n.tag, { dateStyle: 'medium' }).format(date);
}


export function formatPercent(value: number): string {
  const rounded = Math.round(value);
  return i18n.locale === 'tr' ? `%${rounded}` : `${rounded}%`;
}

export function formatWeight(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

