import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

import { isSameOriginUrl, resolveSafeNotificationUrl } from '../../shared/safeUrl';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
};

interface ExtendedNotificationOptions extends NotificationOptions {
  vibrate?: number[];
  renotify?: boolean;
  timestamp?: number;
}

interface PushMessagePayload {
  data?: {
    title?: string;
    body?: string;
    url?: string;
    tag?: string;
    priority?: string;
  };
  notification?: {
    title?: string;
    body?: string;
  };
}

/*
 * Register push & notificationclick synchronously at top-level initial evaluation.
 * Workbox generateSW + importScripts defers imported scripts behind an async AMD
 * Promise, which causes Chrome on Android to miss cold-start `push` events.
 */
self.addEventListener('push', (event) => {
  let payload: PushMessagePayload = {};
  try {
    payload = event.data ? (event.data.json() as PushMessagePayload) : {};
  } catch {
    payload = { data: { body: event.data ? event.data.text() : '' } };
  }

  const data = payload.data ?? {};
  const fallback = payload.notification ?? {};
  const title = data.title || fallback.title || 'Lumos';
  const tag = data.tag || '';
  const isHighPriority = data.priority !== 'normal';

  const safeUrl = resolveSafeNotificationUrl(data.url, self.location.origin);

  const options: ExtendedNotificationOptions = {
    body: data.body || fallback.body || '',
    icon: '/icon.svg',
    badge: '/favicon.svg',
    silent: false,
    requireInteraction: isHighPriority,
    vibrate: isHighPriority ? [200, 100, 200, 100, 200] : [80, 40, 80],
    timestamp: Date.now(),
    data: { url: safeUrl },
  };

  if (tag) {
    options.tag = tag;
    options.renotify = true;
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl = (event.notification.data as { url?: unknown } | undefined)?.url;
  const target = resolveSafeNotificationUrl(rawUrl, self.location.origin);

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windows) {
        if (isSameOriginUrl(client.url, self.location.origin)) {
          await client.focus();
          if (client.url !== target && 'navigate' in client) {
            try {
              await client.navigate(target);
            } catch {
              // Uncontrolled client: focusing is enough.
            }
          }
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});

void self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Never intercept Firebase Auth redirect handler routes (`/__/auth/*`).
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/__/],
  }),
);

registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-stylesheets',
    plugins: [new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 })],
  }),
  'GET',
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-webfonts',
    plugins: [
      new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
  'GET',
);
