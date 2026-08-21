// ===== Service Worker (PWA 離線殼) =====
// JS 模組與導航請求：network-first（確保載入最新程式碼，避免舊快取導致 bug）；
// CSS / 圖片等靜態資源：cache-first；
// API 請求（/api/*）一律走網路，不快取。

const CACHE_NAME = 'emi-cache-v19';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/assets/css/tokens.css',
  '/assets/css/base.css',
  '/assets/css/components.css',
  '/assets/css/pages.css',
  '/assets/css/mobile.css',
  '/assets/js/app.js',
  '/assets/vendor/qrcode.js',
  '/assets/icons/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // API 請求：不快取，直接走網路
  if (url.pathname.startsWith('/api/')) return;
  if (event.request.method !== 'GET') return;

  // 導航請求：network-first，離線時回退快取的 index.html
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => { cachePut(event.request, response.clone()); return response; })
        .catch(() => caches.match('/index.html').then((r) => r || caches.match('/')))
    );
    return;
  }

  // JS 模組：network-first（確保載入最新程式碼）
  if (url.pathname.endsWith('.js') || url.pathname.includes('.js?')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => { cachePut(event.request, response.clone()); return response; })
        .catch(() => caches.match(event.request).then((cached) => cached || Response.error()))
    );
    return;
  }

  // 其餘靜態資源（CSS / 圖片等）：cache-first，回退網路
  event.respondWith(
    caches.match(event.request).then((cached) =>
      cached || fetch(event.request).then((response) => {
        cachePut(event.request, response.clone());
        return response;
      }).catch(() => cached)
    )
  );
});

function cachePut(request, response) {
  if (response && response.ok) {
    caches.open(CACHE_NAME).then((cache) => cache.put(request, response));
  }
}
