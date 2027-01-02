/* Fluid Cloud · 离线外壳
   策略：页面与脚本「网络优先 + 缓存兜底」，图片字体「缓存优先」。
   这样断网能开，联网永远拿最新，不会被旧缓存卡住版本。 */
var CACHE = 'liuti-v19-amll-styles';
var SHELL = [
  './',
  './index.html',
  './shelter.html',
  './assets/app.css',
  './assets/v13-ui.css',
  './assets/v15-qqimport.js',
  './assets/v4.css',
  './assets/wide.css',
  './assets/desktop-shell.css',
  './assets/pro.css',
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
  './assets/v12-2027.css',
  './assets/v115.css',
  './assets/v12-link.css',
  './assets/v16.css',
  './assets/app-core.js',
  './assets/app-ui.js',
  './assets/fx.js',
  './assets/v6.js',
  './assets/v7.js',
  './assets/cloud.js',
  './assets/log.js',
  './assets/v9.js',
  './assets/v12-2027.js',
  './assets/playtools.css',
  './assets/std-dark.css',
  './assets/v177-player.css',
  './assets/v13-std-newyear.css',
  './assets/v13-std-newyear.js',
  './assets/fc-mv.css',
  './assets/fc-mv.js',
  './assets/vendor/amll-core-v072.css',
  './assets/fc-amll-stage.css',
  './assets/vendor/amll-core-v072.js',
  './assets/fc-amll-stage.js',
  './assets/fc-v14-boot.css',
  './assets/fc-v14-search.css',
  './assets/fc-v14-search.js',
  './assets/fc-v18-stability.css',
  './assets/fc-v18-stability.js',
  './assets/fc-shelter-embed.css',
  './assets/fc-shelter-embed.js',
  './assets/fc-style-center.css',
  './assets/fc-style-center.js',
  './assets/style-previews/classic.jpg',
  './assets/style-previews/aurora.jpg',
  './assets/style-previews/titanium.jpg',
  './assets/style-previews/prism.jpg',
  './assets/style-previews/glass.jpg',
  './assets/style-previews/mono.jpg',
  './assets/style-previews/fireworks.jpg',
  './assets/fc-shelter.css',
  './assets/fc-shelter.js',
  './assets/fc-shelter-data.js',
  './assets/fc-v14-ui.css',
  './assets/playtools.js',
  './assets/v11-lyric.js',
  './assets/vendor/amll-core.js',
  './assets/amll-bridge.js',
  './assets/v11-player.js',
  './assets/v11-video.js',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png'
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
