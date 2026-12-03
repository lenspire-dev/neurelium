import { en, type MessageKey } from './en';
import { tr } from './tr';

export type Locale = 'en' | 'tr';
export const LOCALES: readonly { value: Locale; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'tr', label: 'Türkçe' }
];

const STORAGE_KEY = 'neurelium.locale';
const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, tr };

function initialLocale(): Locale {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'tr') return stored;
  } catch {
    // Storage unavailable: fall back to the browser language.
  }
  const language = globalThis.navigator?.language?.toLowerCase() ?? 'en';
  return language.startsWith('tr') ? 'tr' : 'en';
}

class I18n {
  locale = $state<Locale>(initialLocale());

  setLocale(locale: Locale): void {
    this.locale = locale;
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, locale);
    } catch {
      // Not persisted; the choice still applies until reload.
    }
    if (typeof document !== 'undefined') document.documentElement.lang = locale;
  }

  /** Translates a key and fills `{name}` placeholders. */
  t = (key: MessageKey, params?: Record<string, string | number>): string => {
    const template = dictionaries[this.locale][key] ?? en[key];
    if (params === undefined) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
      name in params ? String(params[name]) : match
    );
  };

  /** BCP 47 tag used for Intl formatting. */
  get tag(): string {
    return this.locale === 'tr' ? 'tr-TR' : 'en-US';
  }

  /** Formats an ISO date (YYYY-MM-DD) in the current locale. */
  date = (value: string, options: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat(this.tag, {
      timeZone: 'UTC',
      ...options
    }).format(new Date(`${value}T00:00:00Z`));
}

export const i18n = new I18n();
export const t = i18n.t;
export type { MessageKey };
