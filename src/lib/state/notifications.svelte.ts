import { i18n } from '#lib/i18n/index.svelte.js';

export type NotificationType =
  | 'behind'
  | 'streak'
  | 'week_close'
  | 'learner_activity'
  | 'learner_behind';

export const NOTIFICATION_TYPES: readonly NotificationType[] = [
  'behind',
  'streak',
  'week_close',
  'learner_activity',
  'learner_behind'
];

const STORAGE_KEY = 'neurelium.notifications';
const DEFAULT_EVENING_TIME = '20:00';
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function defaultTypes(): Record<NotificationType, boolean> {
  return {
    behind: true,
    streak: true,
    week_close: true,
    learner_activity: true,
    learner_behind: true
  };
}

interface StoredNotificationPrefs {
  readonly subscribed?: boolean;
  readonly eveningTime?: string;
  readonly types?: Partial<Record<NotificationType, boolean>>;
}

function readStoredPrefs(): {
  subscribed: boolean;
  eveningTime: string;
  types: Record<NotificationType, boolean>;
} {
  const fallback = {
    subscribed: false,
    eveningTime: DEFAULT_EVENING_TIME,
    types: defaultTypes()
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as StoredNotificationPrefs;
    if (parsed === null || typeof parsed !== 'object') return fallback;

    const types = defaultTypes();
    if (parsed.types !== undefined && parsed.types !== null && typeof parsed.types === 'object') {
      for (const key of NOTIFICATION_TYPES) {
        if (typeof parsed.types[key] === 'boolean') {
          types[key] = parsed.types[key];
        }
      }
    }

    return {
      subscribed: parsed.subscribed === true,
      eveningTime:
        typeof parsed.eveningTime === 'string' && TIME_PATTERN.test(parsed.eveningTime)
          ? parsed.eveningTime
          : DEFAULT_EVENING_TIME,
      types
    };
  } catch {
    return fallback;
  }
}

function writeStoredPrefs(prefs: {
  subscribed: boolean;
  eveningTime: string;
  types: Record<NotificationType, boolean>;
}): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* storage can be unavailable in private mode */
  }
}

function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function currentPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

class NotificationsStore {
  supported = $state(false);
  permission = $state<NotificationPermission | 'unsupported'>('unsupported');
  subscribed = $state(false);
  loading = $state(false);
  error = $state<string | null>(null);
  eveningTime = $state(DEFAULT_EVENING_TIME);
  types = $state<Record<NotificationType, boolean>>(defaultTypes());

  load(): void {
    this.supported = isNotificationSupported();
    this.permission = currentPermission();
    const prefs = readStoredPrefs();
    this.eveningTime = prefs.eveningTime;
    this.types = prefs.types;
    this.subscribed = this.supported && this.permission === 'granted' && prefs.subscribed;
    this.error = null;
  }

  async enable(): Promise<boolean> {
    this.error = null;
    this.supported = isNotificationSupported();
    if (!this.supported) {
      this.permission = 'unsupported';
      this.subscribed = false;
      this.error =
        i18n.locale === 'tr'
          ? 'Bu tarayıcı bildirimleri desteklemiyor.'
          : 'This browser does not support notifications.';
      return false;
    }

    this.loading = true;
    try {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
      this.permission = perm;
      if (perm !== 'granted') {
        this.subscribed = false;
        this.persist();
        this.error =
          i18n.locale === 'tr'
            ? 'Bildirim izni verilmedi.'
            : 'Notification permission was not granted.';
        return false;
      }

      this.subscribed = true;
      this.persist();
      return true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      return false;
    } finally {
      this.loading = false;
    }
  }

  async disable(): Promise<boolean> {
    this.error = null;
    this.loading = true;
    try {
      this.subscribed = false;
      this.persist();
      return true;
    } finally {
      this.loading = false;
    }
  }

  setEveningTime(time: string): void {
    if (!TIME_PATTERN.test(time)) return;
    this.eveningTime = time;
    this.persist();
  }

  toggleType(type: NotificationType): void {
    this.types = {
      ...this.types,
      [type]: !this.types[type]
    };
    this.persist();
  }

  async sendTest(): Promise<boolean> {
    this.error = null;
    this.supported = isNotificationSupported();
    this.permission = currentPermission();

    if (!this.supported) {
      this.error =
        i18n.locale === 'tr'
          ? 'Bu tarayıcı bildirimleri desteklemiyor.'
          : 'This browser does not support notifications.';
      return false;
    }

    if (this.permission !== 'granted') {
      const ok = await this.enable();
      if (!ok) return false;
    }

    const title = 'Neurelium';
    const body =
      i18n.locale === 'tr'
        ? 'Harika! Hatırlatmalar ve bildirimler çalışıyor.'
        : 'Great! Reminders and notifications are working.';
    const options: NotificationOptions = {
      body,
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      tag: 'neurelium-test',
      data: { url: '/' }
    };

    try {
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.ready.catch(() => null);
        if (registration !== null && typeof registration.showNotification === 'function') {
          await registration.showNotification(title, options);
          return true;
        }
      }
      new Notification(title, options);
      return true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  private persist(): void {
    writeStoredPrefs({
      subscribed: this.subscribed,
      eveningTime: this.eveningTime,
      types: { ...this.types }
    });
  }
}

export const notifications = new NotificationsStore();
