/* Fluid Cloud · 离线外壳
   策略：页面与脚本「网络优先 + 缓存兜底」，图片字体「缓存优先」。
   这样断网能开，联网永远拿最新，不会被旧缓存卡住版本。 */
var CACHE = 'liuti-v27-278';
var SHELL = [
  './',
  './index.html',
  './assets/app.css',
  './assets/v13-ui.css',
  './assets/v14-social.css',
  './assets/v14-social.js',
  './assets/v15-qqimport.js',
  './assets/v4.css',
  './assets/wide.css',
  './assets/pro.css',
  './assets/boot.css',
  './assets/fx.css',
  './assets/v6.css',
  './assets/v7.css',
  './assets/vh.css',
  './assets/v8.css',
  './assets/v9.css',
  './assets/v11-lyric.css',
  './assets/vendor/amll-core.css',
  './assets/amll-bridge.css',
  './assets/v11-player.css',
  './assets/v11-browse.css',
  './assets/v11-video.css',
  './assets/auth.css',
  './assets/v12-cinema.css',
  './assets/v12-boot.css',
  './assets/v12-2027.css',
  './assets/v115.css',
  './assets/v12-link.css',
  './assets/v16.css',
  './assets/tide.css',
  './assets/app-core.js',
  './assets/app-ui.js',
  './assets/fx.js',
  './assets/v6.js',
  './assets/v7.js',
  './assets/cloud.js',
  './assets/room.js',
  './assets/log.js',
  './assets/v9.js',
  './assets/v12-boot.js',
  './assets/v12-2027.js',
  './assets/tide.js',
  './assets/time.css',
  './assets/time.js',
  './assets/offline.css',
  './assets/offline.js',
  './assets/studio.css',
  './assets/studio.js',
  './assets/beat.css',
  './assets/beat.js',
  './assets/beat-entry.js',
  './assets/playtools.css',
  './assets/std-dark.css',
  './assets/v177-player.css',
  './assets/v27-2027.css',
  './assets/v27-2027.js',
  './assets/playtools.js',
  './assets/beat-hit-tap.ogg',
  './assets/beat-hit-drag.ogg',
  './assets/beat-hit-flick.ogg',
  './beat.html',
  './assets/v11-lyric.js',
  './assets/vendor/amll-core.js',
  './assets/amll-bridge.js',
  './assets/v11-player.js',
  './assets/v11-video.js',
  './assets/v12-cinema.js',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './_nuxt/BjHdBb8x.js',
  './_nuxt/CfSGV3_d.js',
  './_nuxt/QSCmwuBe.js',
  './_nuxt/ak0u_cz5.js',
  './_nuxt/builds/latest.json',
  './_nuxt/builds/meta/c57bc2c0-7600-47ca-9954-4c2f7116ccab.json',
  './_nuxt/error-404.DpKY_dMl.css',
  './_nuxt/error-500.CmR4p1fc.css',
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (ks) {
      return Promise.all(ks.map(function (k) { if (k !== CACHE) return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) {
    /* 网易云封面统一拉 500px 缩略图省流量；QQ 源/音频/接口不动，异常回退原图 */
    if (req.destination === 'image' &&
        /(^|\.)music\.126\.net$/.test(url.hostname) &&
        !/[?&](param|imageView)=/.test(url.search)) {
      var thumbURL = new URL(req.url);
      thumbURL.searchParams.set('param', '500y500');
      e.respondWith(
        fetch(thumbURL.toString(), { mode: 'no-cors' })
          .then(function (r) { return (r && (r.ok || r.type === 'opaque')) ? r : fetch(req); })
          .catch(function () { return fetch(req); })
      );
      return;
    }
    return;                                            // 其余跨域走原逻辑
  }
  if (/\.(mp3|m4a|flac|aac|ogg|wav)$/i.test(url.pathname)) return;

  var isDoc = req.mode === 'navigate' || /\.(html|js|css|json)$/i.test(url.pathname);

  if (isDoc) {
    e.respondWith(
      fetch(req).then(function (r) {
        var cp = r.clone();
        caches.open(CACHE).then(function (c) { c.put(req, cp); });
        return r;
      }).catch(function () {
        return caches.match(req).then(function (m) { return m || caches.match('./index.html'); });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (m) {
      if (m) {
        fetch(req).then(function (r) {
          if (r && r.ok) caches.open(CACHE).then(function (c) { c.put(req, r.clone()); });
        }).catch(function () {});
        return m;
      }
      return fetch(req).then(function (r) {
        if (r && r.ok) {
          var cp = r.clone();
          caches.open(CACHE).then(function (c) { c.put(req, cp); });
        }
        return r;
      }).catch(function () { return new Response('', { status: 504 }); });
    })
  );
});
