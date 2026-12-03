/** Rounds to one decimal and writes it with the locale's decimal separator. */
export function formatDecimal(value: number, tag: string): string {
  const rounded = Math.round(value * 10) / 10;
  return new Intl.NumberFormat(tag, { maximumFractionDigits: 1, useGrouping: false }).format(rounded);
}

/** Whole percent: "%22" in Turkish, "22%" otherwise. */
export function percentText(value: number, locale: string): string {
  const rounded = Math.round(value);
  return locale === 'tr' ? `%${rounded}` : `${rounded}%`;
}
