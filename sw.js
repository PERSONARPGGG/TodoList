const CACHE_NAME = 'chronos-v0.6.1'; // keep in sync with js/config.js APP_VERSION (checked by tests)
const ASSETS = [
    './',
    './index.html',
    './style.css',
    './manifest.json',
    './icon.svg',
    './js/config.js',
    './js/i18n.js',
    './js/main.js',
    './js/store.js',
    './js/ui.js',
    './js/utils.js',
    './js/core/alerts.js',
    './js/core/briefing.js',
    './js/core/parser.js',
    './js/core/recurrence.js',
    './js/core/nlp/clauses.js',
    './js/core/nlp/clock-parse.js',
    './js/core/nlp/confidence.js',
    './js/core/nlp/explain.js',
    './js/core/nlp/facts.js',
    './js/core/nlp/intent.js',
    './js/core/nlp/lexicon.js',
    './js/core/nlp/normalize.js',
    './js/core/nlp/numerals.js',
    './js/core/nlp/patterns.js',
    './js/core/nlp/pipeline.js',
    './js/core/nlp/resolve/calendar.js',
    './js/core/nlp/resolve/clock.js',
    './js/core/nlp/resolve/index.js',
    './js/core/nlp/result.js',
    './js/core/nlp/rules/absolute-date.js',
    './js/core/nlp/rules/clocks.js',
    './js/core/nlp/rules/exclusions.js',
    './js/core/nlp/rules/index.js',
    './js/core/nlp/rules/month-edge.js',
    './js/core/nlp/rules/nth-weekday.js',
    './js/core/nlp/rules/period-only.js',
    './js/core/nlp/rules/relative-day-words.js',
    './js/core/nlp/rules/relative.js',
    './js/core/nlp/rules/repeat.js',
    './js/core/nlp/rules/span.js',
    './js/core/nlp/rules/vague-calendar.js',
    './js/core/nlp/rules/weekdays.js',
    './js/core/nlp/rules/year.js',
    './js/core/nlp/scanner.js',
    './js/core/nlp/title.js',
    './js/data/backup.js',
    './js/data/links.js',
    './js/data/migrations.js',
    './js/data/ics.js',
    './js/data/profile.js',
    './js/data/storage.js',
    './js/data/tasks.js',
    './js/i18n/en.js',
    './js/i18n/ja.js',
    './js/i18n/ko.js',
    './js/ui/calendar.js',
    './js/ui/countdown.js',
    './js/ui/dom.js',
    './js/ui/effects.js',
    './js/ui/intel.js',
    './js/ui/links.js',
    './js/ui/modals.js',
    './js/ui/navigation.js',
    './js/ui/notifications.js',
    './js/ui/settings.js',
    './js/ui/tasks.js',
    './js/ui/translate.js'
];
// Third-party runtime the page cannot render without (cached opportunistically).
const CDN_HOSTS = ['cdn.tailwindcss.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)));
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    const sameOrigin = url.origin === self.location.origin;
    if (!sameOrigin && !CDN_HOSTS.includes(url.hostname)) return;

    // Network-first so deploys show up immediately; cache is the offline fallback.
    event.respondWith(
        fetch(req)
            .then(response => {
                if (response.ok || response.type === 'opaque') {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(req, clone));
                }
                return response;
            })
            // ignoreSearch: assets are requested with ?v= cache-busting params.
            .catch(() => caches.match(req, { ignoreSearch: true })
                .then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
    );
});

// Remote push is optional today, but the worker is ready for a provider such as
// OneSignal, Firebase Cloud Messaging, or a VAPID Web Push backend.
self.addEventListener('push', event => {
    let data = {};
    try { data = event.data?.json() ?? {}; } catch { data = { body: event.data?.text() ?? '' }; }
    event.waitUntil(self.registration.showNotification(data.title ?? 'CHRONOS', {
        body: data.body ?? '',
        icon: data.icon ?? './icon.svg',
        badge: data.badge ?? './icon.svg',
        tag: data.tag ?? 'chronos-remote-alert',
        requireInteraction: data.requireInteraction ?? true,
        data: data.data ?? {}
    }));
});

// Focus (or open) the app when a CHRONOS notification is tapped.
self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
            const existing = list.find(c => 'focus' in c);
            return existing ? existing.focus() : self.clients.openWindow('./');
        })
    );
});
