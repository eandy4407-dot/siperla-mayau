/**
 * SIPERLA Service Worker (Offline App-Shell Support)
 * BLUD Puskesmas Mayau — Kota Ternate, Maluku Utara
 *
 * Catatan arsitektur:
 * Service Worker aktif ketika index.html, manifest.json, service-worker.js,
 * dan folder assets/ di-host pada domain HTTPS statis (GitHub Pages / Netlify / Vercel)
 * yang terhubung ke API Google Apps Script (Code.gs).
 */

var CACHE_NAME = 'siperla-mayau-shell-v3';
var STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png',
  './assets/favicon.png',
  './assets/logo-siperla-240.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(STATIC_ASSETS).catch(function () {
        // Tetap lanjutkan install bila sebagian aset opsional belum tersedia
        return Promise.resolve();
      });
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') {
    return;
  }

  var url = new URL(req.url);

  // Jangan pernah cache request API backend Google Apps Script
  if (
    url.hostname.indexOf('script.google.com') !== -1 ||
    url.hostname.indexOf('script.googleusercontent.com') !== -1 ||
    url.searchParams.has('action')
  ) {
    event.respondWith(fetch(req));
    return;
  }

  // Untuk navigasi halaman (index.html), gunakan network-first dengan fallback cache
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(function (networkRes) {
          if (networkRes && networkRes.ok) {
            var copy = networkRes.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put('./index.html', copy);
            });
          }
          return networkRes;
        })
        .catch(function () {
          return caches.match('./index.html').then(function (cached) {
            return cached || caches.match('./');
          });
        })
    );
    return;
  }

  // Aset statis: cache-first dengan pembaruan latar belakang
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then(function (cached) {
        var fetchPromise = fetch(req)
          .then(function (networkRes) {
            if (networkRes && networkRes.ok) {
              var copy = networkRes.clone();
              caches.open(CACHE_NAME).then(function (cache) {
                cache.put(req, copy);
              });
            }
            return networkRes;
          })
          .catch(function () {
            return cached;
          });
        return cached || fetchPromise;
      })
    );
  }
});
