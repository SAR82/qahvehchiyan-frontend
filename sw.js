const CACHE_NAME = 'qahvehchiyan-v4';

const STATIC_ASSETS = [
    'css/style.css',
    'js/api.js',
    'js/auth.js',
    'js/ui.js',
    'js/jalali.js',
    'js/adminAuth.js',
    'icons/icon.svg',
    'manifest.json',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
        )
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // فقط GETهای هم‌مبدأ؛ API و درخواست‌های دامنه‌های دیگر دست‌نخورده می‌مانند
    if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
        return;
    }

    // اول شبکه (همیشه نسخه‌ی تازه)، اگر اینترنت نبود کش
    event.respondWith(
        fetch(event.request)
            .then((response) => {
                if (response && response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                }
                return response;
            })
            .catch(() => caches.match(event.request))
    );
});