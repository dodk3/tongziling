/* Fluid Cloud V14 · 黑胶唱机 V1 独立播放器
   只读 App 播放状态并调用既有控制方法；不修改原版 #player 的 DOM 结构与播放内核。 */
(function () {
  'use strict';

  var STYLE_KEY = 'fc.playerStyle';
  var VINYL = 'vinyl-v14';
  var CLASSIC = 'classic';
  var paletteCache = {};
  var activeBg = 0;
  var lastCover = '';
  var seeking = false;
  var lastLyric = '';
  var ready = false;

  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  function pref() {
    try { return localStorage.getItem(STYLE_KEY) === VINYL ? VINYL : CLASSIC; }
    catch (e) { return CLASSIC; }
  }
  function setPref(v) {
    try { localStorage.setItem(STYLE_KEY, v); } catch (e) {}
  }
  function fmt(t) {
    if (window.App && App.fmt) return App.fmt(t);
    t = Math.max(0, Math.floor(Number(t) || 0));
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function coverUrl(s) {
    var u = s && (s.cover || s.pic || '');
    if (!u) return '';
    if (window.App && App.https) u = App.https(u);
    var host = '';
    try { host = new URL(u).hostname; } catch (e) {}
    if (/^https?:\/\//.test(u) && /(^|\.)music\.126\.net$/.test(host)) {
      try {
        var url = new URL(u);
        if (!/[?&]imageView=/.test(url.search)) url.searchParams.set('param', '400y400');
        return url.toString();
      } catch (e) {}
    }
    return u;
  }

  function loadImage(src, crossOrigin) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      if (crossOrigin) img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = reject;
      img.src = src;
    });
  }

  function rgbFromImage(img) {
    var n = 24, canvas = document.createElement('canvas');
    canvas.width = n; canvas.height = n;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, n, n);
    var data = ctx.getImageData(0, 0, n, n).data;
    var r = 0, g = 0, b = 0, count = data.length / 4;
    var best = [150, 145, 138], bestScore = -1;
    for (var i = 0; i < data.length; i += 4) {
      var R = data[i], G = data[i + 1], B = data[i + 2];
      r += R; g += G; b += B;
      var mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      var score = (mx - mn) * 1.4 + mx * 0.18;
      if (score > bestScore) { bestScore = score; best = [R, G, B]; }
    }
    var avg = [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
    return { avg: avg, vivid: best };
  }

  function mix(c1, c2, k) {
    return c1.map(function (v, i) { return Math.round(v * (1 - k) + c2[i] * k); });
  }
  function rgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }

  function extractPalette(url) {
    if (!url) return Promise.resolve(null);
    if (paletteCache[url]) return Promise.resolve(paletteCache[url]);
    var proxies = [url];
    if (/^https?:\/\//.test(url)) {
      proxies.push('https://images.weserv.nl/?url=' + encodeURIComponent(url) + '&output=jpg');
    }
    return proxies.reduce(function (p, src) {
      return p.catch(function () {
        return loadImage(src, true).then(function (img) {
          try {
            var c = rgbFromImage(img);
            var dark = mix(c.avg, [18, 17, 22], .48);
            var mid = mix(c.vivid, [210, 202, 192], .28);
            var deep = mix(c.vivid, [24, 22, 28], .62);
            var out = { a: rgb(dark), b: rgb(mid), c: rgb(deep) };
            paletteCache[url] = out;
            return out;
          } catch (e) { throw e; }
        });
      });
    }, Promise.reject()).catch(function () {
      var fallback = { a: '#81786f', b: '#c9c1b6', c: '#403b3a' };
      paletteCache[url] = fallback;
      return fallback;
    });
  }

  function lyricLine() {
    try {
      if (window.LiutiLyric && typeof LiutiLyric.currentLine === 'function') {
        var t = LiutiLyric.currentLine();
        if (t) return String(t);
      }
    } catch (e) {}
    try {
      if (window.App && typeof App.lyric === 'function') {
        var list = App.lyric() || [], time = App.audio ? App.audio.currentTime || 0 : 0, hit = '';
        for (var i = 0; i < list.length; i++) {
          if (list[i].t <= time + .05) hit = list[i].s || '';
          else break;
        }
        return String(hit || '');
      }
    } catch (e) {}
    return '';
  }

  function sourceName(s) {
    if (!s) return 'Fluid Cloud';
    if (s.src === 'qq') return 'QQ 音乐';
    if (s.src === 'netease' || s.src === 'ncm') return '网易云音乐';
    if (s.src === 'local') return '本地音乐';
    return s.sourceName || 'Fluid Cloud';
  }

  function build() {
    if ($('#fv14')) return;
    var root = document.createElement('section');
    root.id = 'fv14';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML =
      '<div class="fv-bg">' +
        '<div class="fv-bg-layer fv-bg-a"></div>' +
        '<div class="fv-bg-layer fv-bg-b"></div>' +
        '<div class="fv-veil"></div>' +
      '</div>' +
      '<div class="fv-top">' +
        '<button class="fv-icon fv-back" aria-label="返回原版播放器">' +
          '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>' +
        '</button>' +
        '<div class="fv-source">FLUID VINYL V1</div>' +
        '<div class="fv-switch" role="tablist" aria-label="播放器样式切换">' +
          '<button type="button" data-fv-style="vinyl" class="on">黑胶 V1</button>' +
          '<button type="button" data-fv-style="classic">原版</button>' +
        '</div>' +
      '</div>' +
      '<div class="fv-main">' +
        '<div class="fv-stage">' +
          '<div class="fv-sleeve">' +
            '<span class="fv-sleeve-ph">♪</span>' +
            '<div class="fv-sleeve-img"></div>' +
            '<div class="fv-sleeve-title"></div>' +
          '</div>' +
          '<div class="fv-deck">' +
            '<div class="fv-vinyl">' +
              '<div class="fv-label-img"></div>' +
              '<div class="fv-label"><b></b></div>' +
            '</div>' +
            '<div class="fv-arm"><i class="fv-arm-base"></i><i class="fv-arm-rod"></i><i class="fv-arm-head"></i></div>' +
          '</div>' +
        '</div>' +
        '<div class="fv-info">' +
          '<div class="fv-title-row">' +
            '<div class="fv-title"><h2>未播放</h2><p>选一首歌开始</p></div>' +
            '<button class="fv-fav" type="button" aria-label="收藏">' +
              '<svg viewBox="0 0 24 24"><path d="M12 21s-7-4.5-9-9c-1.2-2.8.7-6 3.8-6 2 0 3.4 1.1 4.2 2.4C11.8 7.1 13.2 6 15.2 6c3.1 0 5 3.2 3.8 6-2 4.5-7 9-7 9Z"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="fv-badges"><span class="fv-src">Fluid Cloud</span><span>黑胶 V1</span><span>AMLL 同步</span></div>' +
          '<div class="fv-lyric is-empty">播放后显示当前歌词</div>' +
          '<div class="fv-progress">' +
            '<input class="fv-range" type="range" min="0" max="100" step="0.1" value="0" aria-label="播放进度">' +
            '<div class="fv-times"><span class="fv-cur">00:00</span><span class="fv-dur">00:00</span></div>' +
          '</div>' +
          '<div class="fv-controls">' +
            '<button class="fv-ctl small fv-loop" type="button" title="循环模式">' +
              '<svg viewBox="0 0 24 24"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>' +
            '</button>' +
            '<button class="fv-ctl fv-prev" type="button" aria-label="上一首"><svg viewBox="0 0 24 24"><path d="M7 6h2.5v12H7zM19 6.2 9.5 12 19 17.8z"/></svg></button>' +
            '<button class="fv-play" type="button" aria-label="播放/暂停"><svg viewBox="0 0 24 24"><path class="fv-play-icon" d="M8 5v14l11-7z"/></svg></button>' +
            '<button class="fv-ctl fv-next" type="button" aria-label="下一首"><svg viewBox="0 0 24 24"><path d="M14.5 6H17v12h-2.5zM5 6.2 14.5 12 5 17.8z"/></svg></button>' +
            '<button class="fv-ctl small fv-amll" type="button" title="回到原版 AMLL 歌词"><span>词</span></button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);

    $('.fv-back', root).addEventListener('click', switchToClassic);
    $all('[data-fv-style]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.fvStyle === 'classic') switchToClassic();
        else { setPref(VINYL); show(); }
      });
    });
    $('.fv-play', root).addEventListener('click', function () { if (App.toggle) App.toggle(); });
    $('.fv-prev', root).addEventListener('click', function () { if (App.prev) App.prev(); });
    $('.fv-next', root).addEventListener('click', function () { if (App.next) App.next(false); });
    $('.fv-fav', root).addEventListener('click', function () {
      if (window.LiutiUI && LiutiUI.toggleFav) LiutiUI.toggleFav();
    });
    $('.fv-loop', root).addEventListener('click', function () {
      if (!App.setLoop || !App.S) return;
      var order = ['seq', 'one', 'rand'];
      var i = order.indexOf(App.S.loop);
      App.setLoop(order[(i + 1 + order.length) % order.length]);
      updateLoop();
    });
    $('.fv-amll', root).addEventListener('click', openAmll);

    var range = $('.fv-range', root);
    range.addEventListener('pointerdown', function () { seeking = true; });
    range.addEventListener('input', function () {
      var max = Number(range.max) || 0, v = Number(range.value) || 0;
      $('.fv-cur', root).textContent = fmt(v);
      paintRange(v, max);
    });
    range.addEventListener('change', function () {
      if (App.setSeek) App.setSeek(Number(range.value) || 0);
      seeking = false;
    });
    range.addEventListener('pointerup', function () { setTimeout(function () { seeking = false; }, 80); });
  }

  function paintRange(t, d) {
    var root = $('#fv14'); if (!root) return;
    var pct = d > 0 ? Math.max(0, Math.min(100, t / d * 100)) : 0;
    var range = $('.fv-range', root);
    range.style.setProperty('--fv-p', pct + '%');
    range.value = String(t || 0);
  }

  function setBg(url, palette) {
    var root = $('#fv14'); if (!root) return;
    if (palette) {
      root.style.setProperty('--fv-a', palette.a);
      root.style.setProperty('--fv-b', palette.b);
      root.style.setProperty('--fv-c', palette.c);
    }
    var layers = $all('.fv-bg-layer', root);
    if (!url) {
      layers.forEach(function (l) { l.classList.remove('on'); l.style.backgroundImage = ''; });
      return;
    }
    var next = activeBg ? 0 : 1;
    var old = layers[activeBg], cur = layers[next];
    cur.style.backgroundImage = 'url("' + url + '")';
    void cur.offsetWidth;
    cur.classList.add('on');
    if (old && old !== cur) setTimeout(function () { old.classList.remove('on'); }, 680);
    activeBg = next;
  }

  function updateFav() {
    var root = $('#fv14'); if (!root || !window.LiutiUI || !LiutiUI.isFav) return;
    var on = false;
    try { on = LiutiUI.isFav(App.current()); } catch (e) {}
    $('.fv-fav', root).classList.toggle('on', !!on);
  }

  function updateLoop() {
    var btn = $('#fv14 .fv-loop'); if (!btn || !App.S) return;
    var mode = App.S.loop || 'seq';
    btn.title = mode === 'one' ? '单曲循环' : mode === 'rand' ? '随机播放' : '顺序播放';
    btn.style.color = mode === 'seq' ? 'rgba(255,255,255,.72)' : '#fff';
    btn.style.background = mode === 'seq' ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.24)';
  }

  function renderSong(s) {
    var root = $('#fv14'); if (!root || !s) return;
    var url = coverUrl(s);
    $('.fv-title h2', root).textContent = s.name || '未播放';
    $('.fv-title p', root).textContent = s.artist || s.singer || '选一首歌开始';
    $('.fv-src', root).textContent = sourceName(s);
    $('.fv-sleeve-title', root).textContent = s.name || 'Fluid Cloud';

    var sleeve = $('.fv-sleeve', root), sImg = $('.fv-sleeve-img', root), ph = $('.fv-sleeve-ph', root);
    var lImg = $('.fv-label-img', root), labelB = $('.fv-label b', root);
    labelB.textContent = s.name || 'Fluid';
    if (url) {
      var cssUrl = 'url("' + url.replace(/"/g, '%22') + '")';
      sImg.style.backgroundImage = cssUrl;
      lImg.style.backgroundImage = cssUrl;
      loadImage(url, false).then(function () {
        if (lastCover === url) {
          sleeve.classList.add('has-cover');
          ph.style.display = 'none';
        }
      }).catch(function () {
        if (lastCover === url) {
          sleeve.classList.add('has-cover');
          ph.style.display = 'none';
        }
      });
    } else {
      sleeve.classList.remove('has-cover');
      sImg.style.backgroundImage = '';
      ph.style.display = '';
      lImg.style.backgroundImage = '';
    }

    if (url !== lastCover) {
      lastCover = url;
      extractPalette(url).then(function (p) {
        if (lastCover !== url) return;
        setBg(url, p);
      });
    }
    updateFav();
    updateLyric(true);
    updateTime({ t: App.audio ? App.audio.currentTime || 0 : 0, d: App.audio ? App.audio.duration || 0 : 0 });
  }

  function updateTime(d) {
    var root = $('#fv14'); if (!root || !root.classList.contains('show')) return;
    var t = d && isFinite(d.t) ? d.t : (App.audio ? App.audio.currentTime || 0 : 0);
    var dur = d && isFinite(d.d) && d.d > 0 ? d.d : (App.audio ? App.audio.duration || 0 : 0);
    if (App.S && App.S.trial && App.S.cap) dur = Math.min(dur || App.S.cap, App.S.cap);
    if (!seeking) {
      $('.fv-cur', root).textContent = fmt(t);
      paintRange(t, dur);
    }
    $('.fv-dur', root).textContent = fmt(dur);
    var range = $('.fv-range', root);
    range.max = String(dur > 0 ? dur : 100);
  }

  function setPlaying(on) {
    var root = $('#fv14'); if (!root) return;
    root.classList.toggle('is-playing', !!on);
    var icon = $('.fv-play-icon', root);
    if (!icon) return;
    icon.setAttribute('d', on ? 'M7 5h3.4v14H7zM13.6 5H17v14h-3.4z' : 'M8 5v14l11-7z');
  }

  function updateLyric(force) {
    var root = $('#fv14'); if (!root) return;
    var txt = lyricLine();
    if (!force && txt === lastLyric) return;
    lastLyric = txt;
    var box = $('.fv-lyric', root);
    box.textContent = txt || '纯音乐，请欣赏';
    box.classList.toggle('is-empty', !txt);
  }

  function show() {
    var root = $('#fv14'); if (!root) return;
    root.classList.add('show');
    root.setAttribute('aria-hidden', 'false');
    document.body.classList.add('fv14-open');
    var entry = $('#fv14Entry'); if (entry) entry.classList.add('on');
    var s = App.current();
    if (s) renderSong(s);
    setPlaying(App.audio ? !App.audio.paused : false);
    updateLoop();
    updateTime();
    updateLyric(true);
  }
  function hide() {
    var root = $('#fv14'); if (!root) return;
    root.classList.remove('show');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('fv14-open');
    var entry = $('#fv14Entry'); if (entry) entry.classList.remove('on');
  }

  function switchToClassic() {
    setPref(CLASSIC);
    hide();
  }

  function openAmll() {
    setPref(CLASSIC);
    hide();
    try {
      var seg = document.querySelector('#segLyr');
      if (seg) seg.click();
      else {
        var lyricTab = document.querySelector('[data-panel="lyr"]');
        if (lyricTab) lyricTab.click();
      }
      requestAnimationFrame(function () {
        try { if (window.LiutiLyric && LiutiLyric.paint) LiutiLyric.paint(App.audio.currentTime || 0); } catch (e) {}
      });
    } catch (e) {}
  }

  function injectEntry() {
    var top = document.querySelector('#player .p-top');
    if (!top || $('#fv14Entry')) return;
    var btn = document.createElement('button');
    btn.id = 'fv14Entry';
    btn.type = 'button';
    btn.className = 'fv14-entry';
    btn.textContent = '黑胶 V1';
    btn.addEventListener('click', function () {
      setPref(VINYL);
      show();
    });
    top.insertBefore(btn, top.firstChild);
  }

  function bindEvents() {
    if (!window.App || ready) return;
    ready = true;
    App.on('song', renderSong);
    App.on('meta', function () { renderSong(App.current()); });
    App.on('time', updateTime);
    App.on('playing', setPlaying);
    App.on('pause', function () { setPlaying(false); });
    App.on('lyric', function () { updateLyric(true); });
    App.on('favchange', updateFav);
    App.on('loop', updateLoop);

    var player = $('#player');
    if (player && window.MutationObserver) {
      new MutationObserver(function () {
        injectEntry();
        if (player.classList.contains('on')) {
          if (pref() === VINYL) show();
          else hide();
        } else {
          hide();
        }
      }).observe(player, { attributes: true, attributeFilter: ['class'] });
    }
    injectEntry();
    if (player && player.classList.contains('on') && pref() === VINYL) show();
  }

  function boot() {
    if (!window.App || !$('#player')) { setTimeout(boot, 120); return; }
    build();
    bindEvents();
    window.FluidVinylV14 = { show: show, hide: hide, toggle: function () { $('#fv14.show') ? hide() : show(); } };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
