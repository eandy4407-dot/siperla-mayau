/**
 * SIPERLA Service Worker (Offline App-Shell Support)
 * BLUD Puskesmas Mayau — Kota Ternate, Maluku Utara
 *
 * Perbaikan v4:
 * - Caching per-aset (tidak memakai cache.addAll yang gagal total jika 1 ikon 404).
 * - Menyimpan index.html di tiga key: './index.html', './', dan scope penuh agar
 *   pembukaan ulang offline di GitHub Pages / Vercel / HP Android selalu cocok.
 * - Pencocokan cache dengan { ignoreSearch: true } dan halaman fallback aman.
 */

var CACHE_NAME = 'siperla-mayau-shell-v8';
var CORE_ASSETS = [
  './index.html',
  './manifest.json'
];
var OPTIONAL_ASSETS = [
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png',
  './assets/favicon.png',
  './assets/logo-siperla-240.png'
];

function cacheSingleAsset_(cache, assetUrl) {
  return fetch(assetUrl, { cache: 'reload' })
    .then(function (res) {
      if (res && res.ok) {
        return cache.put(assetUrl, res.clone()).then(function () {
          return res;
        });
      }
      return null;
    })
    .catch(function () {
      return null;
    });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      var corePromises = CORE_ASSETS.map(function (u) {
        return cacheSingleAsset_(cache, u).then(function (res) {
          if (u === './index.html' && res && res.ok) {
            // Simpan salinan pada './' dan scope penuh agar URL root selalu bisa dibuka offline
            return Promise.all([
              cache.put('./', res.clone()),
              cache.put(self.registration.scope, res.clone())
            ]).catch(function () { return null; });
          }
          return null;
        });
      });

      var optPromises = OPTIONAL_ASSETS.map(function (u) {
        return cacheSingleAsset_(cache, u);
      });

      return Promise.all(corePromises.concat(optPromises));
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

function matchAppShell_() {
  return caches.match('./index.html', { ignoreSearch: true }).then(function (res) {
    if (res) return res;
    return caches.match('./', { ignoreSearch: true });
  }).then(function (res) {
    if (res) return res;
    return caches.match(self.registration.scope, { ignoreSearch: true });
  }).then(function (res) {
    if (res) return res;
    return new Response(
      '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SIPERLA Offline</title></head>' +
      '<body style="font-family:sans-serif;padding:24px;text-align:center;color:#0F2942;">' +
      '<h2>SIPERLA — Mode Offline</h2>' +
      '<p>Cache halaman belum tersimpan di perangkat ini. Hubungkan ke internet satu kali, buka aplikasi dari GitHub Pages / Vercel, lalu tunggu hingga status <b>SIAP OFFLINE</b>.</p>' +
      '</body></html>',
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  });
}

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

  // Untuk navigasi halaman (index.html), gunakan network-first dengan fallback cache yang pasti
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(function (networkRes) {
          if (networkRes && networkRes.ok) {
            var copy1 = networkRes.clone();
            var copy2 = networkRes.clone();
            var copy3 = networkRes.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put('./index.html', copy1);
              cache.put('./', copy2);
              cache.put(self.registration.scope, copy3);
            });
          }
          return networkRes;
        })
        .catch(function () {
          return matchAppShell_();
        })
    );
    return;
  }

  // Aset statis satu origin: cache-first dengan pembaruan latar belakang
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then(function (cached) {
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
            return cached || Response.error();
          });
        return cached || fetchPromise;
      })
    );
  }
});
