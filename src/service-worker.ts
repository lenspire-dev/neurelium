import { self } from '$app/service-worker';
import { assets, immutable, prerendered } from '$app/manifest';
import { version } from '$app/env';

const CACHE = `neurelium-${version}`;
const scope = self.registration.scope;
const url = (path: string) => new URL(path, scope).href;
const ASSETS = new Set([
  ...immutable.map((file) => url(file.path)),
  ...assets.map((file) => url(file.path)),
  ...prerendered.map((file) => url(file.path)),
  scope
]);

self.addEventListener('install', (event: ExtendableEvent) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await Promise.allSettled([...ASSETS].map((asset) => cache.add(asset)));
    })
  );
});

self.addEventListener('message', (event: ExtendableMessageEvent) => {
  if (
    event.data !== null &&
    typeof event.data === 'object' &&
    'type' in event.data &&
    event.data.type === 'SKIP_WAITING'
  ) {
    void self.skipWaiting();
  }
});

self.addEventListener('activate', (event: ExtendableEvent) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event: FetchEvent) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const target = new URL(request.url);
  if (target.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(scope)) ?? Response.error();
      })
    );
    return;
  }

  if (ASSETS.has(target.href)) {
    event.respondWith(
      caches
        .open(CACHE)
        .then((cache) => cache.match(request))
        .then((cached) => cached ?? fetch(request))
    );
  }
});

interface PushPayload {
  readonly title?: string;
  readonly body?: string;
  readonly url?: string;
  readonly tag?: string;
  readonly icon?: string;
  readonly badge?: string;
}

function parsePushPayload(event: PushEvent): PushPayload {
  if (event.data === null) return {};
  try {
    const parsed: unknown = event.data.json();
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as PushPayload;
    }
    return {};
  } catch {
    try {
      const text = event.data.text().trim();
      return text.length > 0 ? { body: text } : {};
    } catch {
      return {};
    }
  }
}

function resolveNotificationUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') return scope;
  try {
    const resolved = new URL(rawUrl, scope);
    return resolved.origin === self.location.origin ? resolved.href : scope;
  } catch {
    return scope;
  }
}

self.addEventListener('push', (event: PushEvent) => {
  const payload = parsePushPayload(event);
  const title =
    typeof payload.title === 'string' && payload.title.trim() !== ''
      ? payload.title.trim()
      : 'Neurelium';
  const targetUrl = resolveNotificationUrl(payload.url);

  const options: NotificationOptions = {
    body: typeof payload.body === 'string' ? payload.body : '',
    icon: typeof payload.icon === 'string' ? payload.icon : url('favicon.svg'),
    badge: typeof payload.badge === 'string' ? payload.badge : url('favicon.svg'),
    data: { url: targetUrl }
  };
  if (typeof payload.tag === 'string' && payload.tag.trim() !== '') {
    options.tag = payload.tag.trim();
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const rawUrl =
    event.notification.data !== null &&
    typeof event.notification.data === 'object' &&
    'url' in event.notification.data
      ? event.notification.data.url
      : undefined;
  const targetUrl = resolveNotificationUrl(rawUrl);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (client.url === targetUrl && 'focus' in client) {
          return client.focus();
        }
      }
      const sameOrigin = clients.find((client) => {
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });
      if (sameOrigin !== undefined) {
        if ('navigate' in sameOrigin) {
          await sameOrigin.navigate(targetUrl).catch(() => undefined);
        }
        return sameOrigin.focus();
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
