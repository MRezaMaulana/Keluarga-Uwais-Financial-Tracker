// Service Worker - Keluarga Uwais Financial Tracker
const CACHE_NAME = 'kuft-v1';
const STATIC_ASSETS = [
  '/Keluarga-Uwais-Financial-Tracker/',
  '/Keluarga-Uwais-Financial-Tracker/index.html',
  '/Keluarga-Uwais-Financial-Tracker/css/styles.css',
  '/Keluarga-Uwais-Financial-Tracker/js/app.js',
  '/Keluarga-Uwais-Financial-Tracker/js/auth.js',
  '/Keluarga-Uwais-Financial-Tracker/js/data.js',
  '/Keluarga-Uwais-Financial-Tracker/js/supabase-client.js',
  '/Keluarga-Uwais-Financial-Tracker/js/supabase-config.js',
  '/Keluarga-Uwais-Financial-Tracker/assets/icons/icon-192x192.png',
  '/Keluarga-Uwais-Financial-Tracker/assets/icons/icon-512x512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/sweetalert2@11'
];

// Install: cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Some assets failed to cache:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate: clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch: network-first for API calls, cache-first for static assets
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Skip non-GET requests
  if (event.request.method !== 'GET') return;

  // Skip Supabase API calls (always need fresh data)
  if (url.hostname.includes('supabase.co')) return;

  // Skip chrome-extension and other non-http requests
  if (!url.protocol.startsWith('http')) return;

  // For HTML pages: network-first, fallback to cache
  if (event.request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // For static assets: cache-first, fallback to network
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
