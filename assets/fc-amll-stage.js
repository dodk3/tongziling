/* Fluid Cloud V19 · AMLL 多皮肤播放器舞台
   使用官方 AMLL 组件：LyricPlayer / BackgroundRender（MeshGradient、Titanium、Pixi、Isolation 渲染器）。
   独立覆盖层，不改原版 #player 内核，不创建第二音频实例。 */
(function () {
  'use strict';

  var STYLE_KEY = 'fc.playerStyle';
  var STAGE_ID = 'fcStage';
  var ENTRY_ID = 'fcStyleEntry';

  var SKINS = {
    aurora: {
      name: '流光', en: 'Aurora', renderer: 'MeshGradientRenderer', tech: 'AMLL · MESH GRADIENT',
      accent: '#ffb27a', align: 0.44, fallback: ['#ff7a59', '#7c5cff', '#22c8ff']
    },
    titanium: {
      name: '钛空', en: 'Titanium', renderer: 'TitaniumRenderer', tech: 'AMLL · TITANIUM',
      accent: '#b8c8ea', align: 0.46, fallback: ['#4c6b9c', '#9db6db', '#131e33']
    },
    prism: {
      name: '幻彩', en: 'Prism', renderer: 'PixiRenderer', tech: 'AMLL · PIXI',
      accent: '#ff86bd', align: 0.5, fallback: ['#ff4d8d', '#7b61ff', '#00c2ff']
    },
    glass: {
      name: '浮窗', en: 'Glass', renderer: 'IsolationRenderer', tech: 'AMLL · ISOLATION',
      accent: '#93d8ff', align: 0.46, fallback: ['#4d7dff', '#7ad8ff', '#b68cff']
    },
    mono: {
      name: '墨白', en: 'Mono', renderer: null, tech: 'AMLL · LYRIC ONLY',
      accent: '#f4f4f5', align: 0.5, fallback: ['#3b3b40', '#1b1b1f', '#09090b']
    }
  };
  var CLASSIC = 'classic';
  var FIREWORKS = 'fireworks';

  var paletteCache = {};
  var bgIndex = 0;
  var lastCover = '';
  var lastCoverUrl = '';
  var lastSongKey = '';
  var seeking = false;
  var rafId = 0;
  var lastFrame = 0;
  var ready = false;

  var amllPlayer = null;
  var mapped = [];
  var lyricSig = '';
  var lyricLoaded = false;
  var lastPlaying = null;

  var bgWrap = null;
  var bgRendererKey = '';

  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function root() { return document.getElementById(STAGE_ID); }
  function stageShown() { var r = root(); return !!(r && r.classList.contains('show')); }

  function normalizeMode(v) {
    if (v === 'vinyl-v14') return 'aurora';
    if (v === CLASSIC || v === FIREWORKS) return v;
    return SKINS[v] ? v : CLASSIC;
  }
  function pref() {
    var raw = '';
    try { raw = localStorage.getItem(STYLE_KEY) || ''; } catch (e) {}
    if (raw === 'vinyl-v14') raw = 'aurora';
    return normalizeMode(raw);
  }
  function setPref(v) {
    try { localStorage.setItem(STYLE_KEY, normalizeMode(v)); } catch (e) {}
  }
  function isSkin(mode) { return !!SKINS[mode]; }

  function fmt(t) {
    t = Math.max(0, Math.floor(Number(t) || 0));
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function coverUrl(s) {
    var u = s && (s.cover || s.pic || s.albPic || '');
    if (!u) return '';
    if (window.App && App.https) u = App.https(u);
    try {
      var url = new URL(u, location.href);
      if (/(^|\.)music\.126\.net$/.test(url.hostname) && !/[?&](imageView|param)=/.test(url.search)) {
        url.searchParams.set('param', '500y500');
      }
      return url.toString();
    } catch (e) { return u; }
  }
  function sourceName(s) {
    if (!s) return 'Fluid Cloud';
    if (s.src === 'qq') return 'QQ 音乐';
    if (s.src === 'netease' || s.src === 'ncm') return '网易云音乐';
    if (s.src === 'local') return '本地音乐';
    return s.sourceName || 'Fluid Cloud';
  }

  /* ---------- 封面取色（CSS 降级背景与高光用） ---------- */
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
    var best = [120, 130, 220], bestScore = -1;
    for (var i = 0; i < data.length; i += 4) {
      var R = data[i], G = data[i + 1], B = data[i + 2];
      r += R; g += G; b += B;
      var mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      var score = (mx - mn) * 1.5 + mx * 0.12;
      if (score > bestScore) { bestScore = score; best = [R, G, B]; }
    }
    return { avg: [Math.round(r / count), Math.round(g / count), Math.round(b / count)], vivid: best };
  }
  function mix(a, b, k) { return a.map(function (v, i) { return Math.round(v * (1 - k) + b[i] * k); }); }
  function cssRgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
  function hashPalette(key) {
    var h = 0;
    String(key || '').split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; });
    var hue = h % 360;
    function hsl(H, S, L) {
      return 'hsl(' + ((H + 360) % 360) + ',' + S + '%,' + L + '%)';
    }
    return { a: hsl(hue, 82, 62), b: hsl(hue + 70, 76, 56), c: hsl(hue + 150, 78, 38), vivid: [120, 130, 220] };
  }
  function extractPalette(url, fallbackKey) {
    var fallback = hashPalette(fallbackKey || url || 'fluid');
    if (!url) return Promise.resolve(fallback);
    if (paletteCache[url]) return Promise.resolve(paletteCache[url]);
    var proxies = [url];
    if (/^https?:\/\//.test(url)) {
      proxies.push('https://images.weserv.nl/?url=' + encodeURIComponent(url) + '&output=jpg');
    }
    return proxies.reduce(function (chain, src) {
      return chain.catch(function () {
        return loadImage(src, true).then(function (img) {
          var c = rgbFromImage(img);
          var out = {
            a: cssRgb(mix(c.vivid, [255, 255, 255], .12)),
            b: cssRgb(mix(c.avg, c.vivid, .55)),
            c: cssRgb(mix(c.avg, [8, 10, 22], .72)),
            vivid: c.vivid
          };
          paletteCache[url] = out;
          return out;
        });
      });
    }, Promise.reject()).catch(function () {
      paletteCache[url] = fallback;
      return fallback;
    });
  }
  function applyPalette(p) {
    var r = root(); if (!r || !p) return;
    r.style.setProperty('--fcs-a', p.a);
    r.style.setProperty('--fcs-b', p.b);
    r.style.setProperty('--fcs-c', p.c);
  }

  /* ---------- 歌词处理 ---------- */
  function lyricOffsetMs() {
    try {
      var raw = localStorage.getItem('fc3.lyrset');
      if (!raw) return 0;
      var cfg = JSON.parse(raw);
      return Number(cfg.offset) || 0;
    } catch (e) { return 0; }
  }
  function placeholderLyric(t) {
    var n = String(t || '').replace(/[\s.,!?;:，。！？；：、~～…\-—_()（）\[\]【】"'’“”|/\\]+/g, '').toLowerCase();
    return !n || /^(暂无歌词|歌词暂无|暂无歌词文本|歌词加载中|纯音乐|器乐|轻音乐)$/.test(n) ||
      (n.indexOf('纯音乐') !== -1 && n.length <= 30);
  }
  function isCreditLine(t) {
    return /^(作词|填词|作曲|谱曲|编曲|制作人|音乐制作人|监制|混音|母带|录音|和声|吉他|贝斯|键盘|鼓|弦乐|发行|出品|企划|统筹|制作团队)\s*[:：]/.test(String(t || ''));
  }
  function safeList() {
    var list = [];
    try { list = (window.App && App.lyric ? App.lyric() : []) || []; } catch (e) { list = []; }
    return list.filter(function (l) {
      return l && l.s && !placeholderLyric(l.s) && !isCreditLine(l.s);
    });
  }
  function mapLyrics(list) {
    var off = Math.round(lyricOffsetMs());
    var out = [];
    var starts = list.map(function (l) { return Math.max(0, Math.round((Number(l.t) || 0) * 1000) + off); });
    for (var i = 0; i < list.length; i++) {
      var l = list[i];
      var start = starts[i];
      var nextStart = i + 1 < list.length ? starts[i + 1] : 0;
      var words = [];
      var lineEnd = start + 1200;
      if (Array.isArray(l.w) && l.w.length) {
        var lastEnd = start;
        l.w.forEach(function (w) {
          var ws = Math.max(start, Math.round((Number(w.t) || 0) * 1000) + off);
          if (ws < lastEnd) ws = lastEnd;
          var duration = Number(w.d) > 0 ? Math.round(Number(w.d)) : 320;
          var we = Math.max(ws + 80, ws + duration);
          words.push({ startTime: ws, endTime: we, word: String(w.s || '') });
          lastEnd = we;
        });
        lineEnd = Math.max(start + 800, lastEnd);
      } else {
        if (nextStart > start) {
          var span = nextStart - start;
          if (span >= 9500) {
            var chars = String(l.s || '').length;
            var est = Math.max(1800, Math.min(7800, chars * 360));
            lineEnd = Math.min(nextStart - 7000, start + est);
            if (lineEnd < start + 900) lineEnd = Math.max(start + 900, nextStart - 5000);
          } else {
            lineEnd = nextStart;
          }
        } else {
          lineEnd = start + 5200;
        }
        if (lineEnd <= start) lineEnd = start + 1500;
        words.push({ startTime: start, endTime: lineEnd, word: String(l.s || '♪') });
      }
      if (lineEnd <= start) lineEnd = start + 1000;
      /* 修正单词结束时间不超过句子结束，避免 AMLL 校验失败 */
      words.forEach(function (w) {
        if (w.endTime > lineEnd) w.endTime = lineEnd;
        if (w.endTime < w.startTime + 40) w.endTime = w.startTime + 40;
        if (w.startTime > w.endTime) w.startTime = w.endTime - 40;
      });
      if (words.length) {
        var lastW = words[words.length - 1];
        if (lineEnd < lastW.endTime) lineEnd = lastW.endTime;
      }
      out.push({
        words: words,
        translatedLyric: String(l.tr || ''),
        romanLyric: String(l.ro || ''),
        startTime: start,
        endTime: lineEnd,
        isBG: false,
        isDuet: false
      });
    }
    return out;
  }
  function lyricSignature(m) {
    var parts = [];
    for (var i = 0; i < m.length; i++) {
      var x = m[i];
      parts.push(x.startTime + ':' + x.endTime + ':' + x.words.map(function (w) {
        return w.startTime + '-' + w.endTime + '-' + w.word;
      }).join(',') + ':' + x.translatedLyric + ':' + x.romanLyric);
    }
    return m.length + '|' + parts.join('||');
  }
  function currentMs() {
    var a = window.App && App.audio;
    return Math.max(0, Math.round((a && a.currentTime || 0) * 1000));
  }

  function ensureLyricPlayer() {
    if (amllPlayer) return amllPlayer;
    if (!window.AMLLFull || !window.AMLLFull.LyricPlayer) return null;
    var host = $('#fcsLyricHost', root());
    if (!host) return null;
    try {
      amllPlayer = new AMLLFull.LyricPlayer();
      var el = amllPlayer.getElement();
      el.style.width = '100%';
      el.style.height = '100%';
      host.appendChild(el);
      if (amllPlayer.setAlignAnchor) amllPlayer.setAlignAnchor('center');
      if (amllPlayer.setAlignPosition) amllPlayer.setAlignPosition(0.42);
      if (amllPlayer.setWordFadeWidth) amllPlayer.setWordFadeWidth(0.5);
      if (amllPlayer.setEnableBlur) amllPlayer.setEnableBlur(true);
      if (amllPlayer.setEnableScale) amllPlayer.setEnableScale(true);
      amllPlayer.addEventListener('line-click', function (ev) {
        var idx = ev && ev.lineIndex;
        var line = mapped[idx];
        if (line && window.App && typeof App.setSeek === 'function') {
          App.setSeek(Math.max(0, line.startTime / 1000));
        }
      });
    } catch (e) {
      amllPlayer = null;
    }
    return amllPlayer;
  }

  function renderLyrics(force) {
    var r = root(); if (!r) return;
    var empty = $('[data-fcs-empty]', r);
    var list = safeList();
    if (list.length) lyricLoaded = true;
    var next = mapLyrics(list);
    var has = next.length > 0;
    r.classList.toggle('no-lyrics', !has);
    if (empty) {
      if (has) empty.hidden = true;
      else {
        empty.hidden = false;
        var s = window.App && App.current ? App.current() : null;
        if (!s) empty.textContent = '选一首歌开始';
        else if (!lyricLoaded) empty.textContent = '歌词加载中…';
        else empty.textContent = '纯音乐 · 请欣赏';
      }
    }
    if (!has) {
      if (amllPlayer) { try { amllPlayer.pause(); } catch (e) {} }
      return;
    }
    var p = ensureLyricPlayer();
    if (!p) {
      if (empty) { empty.hidden = false; empty.textContent = '歌词组件加载中…'; }
      return;
    }
    var sig = lyricSignature(next);
    var audio = window.App && App.audio;
    var ms = currentMs();
    if (force || sig !== lyricSig) {
      lyricSig = sig;
      mapped = next;
      try {
        p.setLyricLines(mapped, ms);
        p.setCurrentTime(ms, true);
        var playing = !!(audio && !audio.paused);
        /* AMLL 0.7.2 需要 resume 一次才会生成歌词行 DOM；暂停时随后再 pause 即可保留静态歌词 */
        p.resume();
        p.update(0);
        if (!playing) {
          p.pause();
          p.update(0);
        }
        lastPlaying = playing;
      } catch (e) {}
      if (bgWrap && bgWrap.setHasLyric) { try { bgWrap.setHasLyric(true); } catch (e2) {} }
    } else if (audio && audio.paused) {
      try { p.setCurrentTime(ms, true); p.pause(); p.update(0); } catch (e3) {}
    }
  }

  /* ---------- 背景渲染器（AMLL BackgroundRender） ---------- */
  function disposeBg() {
    if (bgWrap) {
      try { bgWrap.pause(); } catch (e) {}
      try { bgWrap.dispose(); } catch (e2) {}
      bgWrap = null;
    }
    var host = $('#fcsBgHost', root());
    if (host) host.innerHTML = '';
    bgRendererKey = '';
  }
  function setBgAlbum(url) {
    if (!bgWrap || !url) return;
    var w = bgWrap, target = url;
    try {
      var p = w.setAlbum(target);
      if (p && p.catch) p.catch(function () { albumViaImage(w, target); });
    } catch (e) { albumViaImage(w, target); }
  }
  function albumViaImage(w, url) {
    if (!w || !url) return;
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      try { var p = w.setAlbum(img); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    };
    img.onerror = function () {};
    img.src = url;
  }
  function setupBg(mode, url) {
    var r = root(); if (!r) return;
    var meta = SKINS[mode] || SKINS.aurora;
    var key = meta.renderer || 'none';
    if (key === bgRendererKey) {
      if (bgWrap) { setBgAlbum(url); }
      r.classList.toggle('fcs-bg-fallback', !bgWrap);
      return;
    }
    disposeBg();
    bgRendererKey = key;
    if (key === 'none' || !window.AMLLFull || !AMLLFull.BackgroundRender || !AMLLFull[key]) {
      r.classList.add('fcs-bg-fallback');
      r.classList.remove('fcs-bg-live');
      return;
    }
    var R = AMLLFull[key];
    var supported = false;
    try { supported = typeof R.isSupported === 'function' ? R.isSupported() : true; } catch (e) { supported = false; }
    if (!supported) {
      r.classList.add('fcs-bg-fallback');
      r.classList.remove('fcs-bg-live');
      return;
    }
    var host = $('#fcsBgHost', r);
    try {
      bgWrap = AMLLFull.BackgroundRender.new(R);
      var el = bgWrap.getElement();
      el.classList.add('fcs-bg-canvas');
      if (el.tagName === 'CANVAS') {
        el.style.width = '100%'; el.style.height = '100%'; el.style.display = 'block';
      }
      host.appendChild(el);
      if (bgWrap.setFPS) bgWrap.setFPS(30);
      if (bgWrap.setRenderScale) bgWrap.setRenderScale(0.82);
      if (bgWrap.setFlowSpeed) bgWrap.setFlowSpeed(0.55);
      if (url) setBgAlbum(url);
      r.classList.remove('fcs-bg-fallback');
      r.classList.add('fcs-bg-live');
      var playing = !!(window.App && App.audio && !App.audio.paused && stageShown());
      if (playing) { try { bgWrap.resume(); } catch (e4) {} } else { try { bgWrap.pause(); } catch (e5) {} }
    } catch (e6) {
      bgWrap = null; bgRendererKey = '';
      if (host) host.innerHTML = '';
      r.classList.add('fcs-bg-fallback');
      r.classList.remove('fcs-bg-live');
    }
  }

  /* ---------- 构建舞台 ---------- */
  function build() {
    if (root()) return;
    var el = document.createElement('section');
    el.id = STAGE_ID;
    el.className = 'fcs-stage';
    el.dataset.skin = 'aurora';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML =
      '<div class="fcs-bg" aria-hidden="true">' +
        '<div class="fcs-bg-css"><i></i><i></i><i></i><i></i></div>' +
        '<div class="fcs-bg-cover" data-fcs-bgcover></div>' +
        '<div class="fcs-bg-host" id="fcsBgHost"></div>' +
        '<div class="fcs-bg-scrim"></div>' +
        '<div class="fcs-bg-noise"></div>' +
      '</div>' +
      '<header class="fv-top fcs-top">' +
        '<button class="fcs-icon fcs-back" type="button" aria-label="收起播放器">' +
          '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>' +
        '</button>' +
        '<div class="fcs-brand">' +
          '<span class="fcs-brand-mark">✦</span>' +
          '<div><b>FLUID STAGE</b><small data-fcs-tech>AMLL · MESH GRADIENT</small></div>' +
        '</div>' +
        '<button class="fcs-style-pill" type="button" aria-label="选择播放器样式">' +
          '<span class="fcs-pill-dot"></span><span data-style-name>流光</span>' +
          '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>' +
        '</button>' +
        '<button class="fcs-icon fcs-fav" type="button" aria-label="收藏当前歌曲">' +
          '<svg viewBox="0 0 24 24"><path d="M12 21s-7-4.5-9-9c-1.2-2.8.7-6 3.8-6 2 0 3.4 1.1 4.2 2.4C11.8 7.1 13.2 6 15.2 6c3.1 0 5 3.2 3.8 6-2 4.5-7 9-7 9Z"/></svg>' +
        '</button>' +
      '</header>' +
      '<main class="fcs-main">' +
        '<div class="fv-info fcs-info">' +
          '<div class="fcs-headrow">' +
            '<div class="fcs-cover-wrap">' +
              '<div class="fcs-cover-halo"></div>' +
              '<div class="fcs-cover">' +
                '<img class="fcs-cover-img" alt="专辑封面">' +
                '<span class="fcs-cover-ph">♪</span>' +
                '<span class="fcs-cover-shine"></span>' +
              '</div>' +
              '<div class="fcs-cover-badge"><i></i><span data-fcs-source>Fluid Cloud</span></div>' +
            '</div>' +
            '<div class="fv-title-row fcs-title-row">' +
              '<div class="fcs-title"><h2>未播放</h2><p>选一首歌开始</p></div>' +
            '</div>' +
          '</div>' +
          '<div class="fcs-lyric-shell">' +
            '<div class="fcs-lyric-host" id="fcsLyricHost"></div>' +
            '<div class="fcs-lyric-empty" data-fcs-empty>选一首歌开始</div>' +
          '</div>' +
          '<div class="fcs-dock">' +
            '<div class="fv-progress fcs-progress">' +
              '<input class="fcs-range" type="range" min="0" max="100" step="0.1" value="0" aria-label="播放进度">' +
              '<div class="fcs-times"><span class="fcs-cur">00:00</span><span class="fcs-dur">00:00</span></div>' +
            '</div>' +
            '<div class="fcs-controls">' +
              '<div class="fcs-side">' +
                '<button class="fcs-ctl fcs-loop" type="button" aria-label="循环模式" title="循环模式">' +
                  '<svg viewBox="0 0 24 24"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>' +
                '</button>' +
              '</div>' +
              '<div class="fcs-mid">' +
                '<button class="fcs-ctl fcs-prev" type="button" aria-label="上一首">' +
                  '<svg viewBox="0 0 24 24"><path d="M7 6h2.4v12H7zM19 6.2 9.6 12 19 17.8z"/></svg>' +
                '</button>' +
                '<button class="fcs-play" type="button" aria-label="播放或暂停">' +
                  '<svg viewBox="0 0 24 24"><path class="fcs-play-icon" d="M8 5v14l11-7z"/></svg>' +
                '</button>' +
                '<button class="fcs-ctl fcs-next" type="button" aria-label="下一首">' +
                  '<svg viewBox="0 0 24 24"><path d="M14.6 6H17v12h-2.4zM5 6.2 14.4 12 5 17.8z"/></svg>' +
                '</button>' +
              '</div>' +
              '<div class="fcs-side end">' +
                '<button class="fcs-ctl fcs-tool" type="button" aria-label="播放工具" title="播放工具">' +
                  '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/></svg>' +
                '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</main>';
    document.body.appendChild(el);

    $('.fcs-back', el).addEventListener('click', switchToClassic);
    $('.fcs-style-pill', el).addEventListener('click', openStyleCenter);
    $('.fcs-fav', el).addEventListener('click', function () {
      if (window.LiutiUI && LiutiUI.toggleFav) LiutiUI.toggleFav();
    });
    $('.fcs-play', el).addEventListener('click', function () { if (window.App && App.toggle) App.toggle(); });
    $('.fcs-prev', el).addEventListener('click', function () { if (window.App && App.prev) App.prev(); });
    $('.fcs-next', el).addEventListener('click', function () { if (window.App && App.next) App.next(false); });
    $('.fcs-tool', el).addEventListener('click', function () {
      var injected = document.getElementById('fv18ToolsBtn');
      if (injected) { injected.click(); return; }
      if (window.FluidPlay && FluidPlay.open) { try { FluidPlay.open(); } catch (e) {} }
    });
    $('.fcs-loop', el).addEventListener('click', function () {
      if (!window.App || !App.setLoop || !App.S) return;
      var order = ['seq', 'one', 'rand'];
      var i = order.indexOf(App.S.loop);
      App.setLoop(order[(i + 1 + order.length) % order.length]);
      updateLoop();
    });

    var range = $('.fcs-range', el);
    range.addEventListener('pointerdown', function () { seeking = true; });
    range.addEventListener('input', function () {
      var max = Number(range.max) || 0, v = Number(range.value) || 0;
      $('.fcs-cur', el).textContent = fmt(v);
      paintRange(v, max);
    });
    range.addEventListener('change', function () {
      var v = Number(range.value) || 0;
      if (window.App && App.setSeek) App.setSeek(v);
      setTimeout(function () { seeking = false; }, 140);
      if (amllPlayer) {
        try {
          if (amllPlayer.resetScroll) amllPlayer.resetScroll();
          var ms = Math.round(v * 1000);
          amllPlayer.setCurrentTime(Math.max(0, ms - 1), true);
          amllPlayer.setCurrentTime(ms, true);
          amllPlayer.update(0);
        } catch (e) {}
      }
    });
    range.addEventListener('pointercancel', function () { seeking = false; });
  }

  function paintRange(t, d) {
    var r = root(); if (!r) return;
    var pct = d > 0 ? Math.max(0, Math.min(100, t / d * 100)) : 0;
    var range = $('.fcs-range', r);
    if (!range) return;
    range.style.setProperty('--fcs-p', pct + '%');
    if (!seeking) range.value = String(t || 0);
  }
  function effectiveDuration() {
    var a = window.App && App.audio;
    var raw = a && isFinite(a.duration) ? a.duration : 0;
    if (App.S && App.S.trial && App.S.cap) return Math.min(raw || App.S.cap, App.S.cap);
    return raw;
  }
  function effectiveTime() {
    var a = window.App && App.audio;
    var t = a ? a.currentTime || 0 : 0;
    if (App.S && App.S.trial && App.S.cap) return Math.max(0, Math.min(t, App.S.cap));
    return t;
  }
  function updateProgress() {
    var r = root(); if (!r || !r.classList.contains('show')) return;
    var t = effectiveTime(), d = effectiveDuration();
    if (!seeking) {
      var cur = $('.fcs-cur', r); if (cur) cur.textContent = fmt(t);
      paintRange(t, d);
    }
    var dur = $('.fcs-dur', r); if (dur) dur.textContent = fmt(d);
    var range = $('.fcs-range', r);
    if (range) range.max = String(d > 0 ? d : 100);
  }

  function setPlaying(on) {
    var r = root(); if (!r) return;
    on = !!on;
    r.classList.toggle('is-playing', on);
    var icon = $('.fcs-play-icon', r);
    if (icon) icon.setAttribute('d', on ? 'M7 5h3.4v14H7zM13.6 5H17v14h-3.4z' : 'M8 5v14l11-7z');
    var playBtn = $('.fcs-play', r);
    if (playBtn) playBtn.setAttribute('aria-label', on ? '暂停' : '播放');
    if (amllPlayer && mapped.length) {
      try { if (on) amllPlayer.resume(); else amllPlayer.pause(); } catch (e) {}
    }
    if (bgWrap) {
      try { if (on && stageShown()) bgWrap.resume(); else bgWrap.pause(); } catch (e2) {}
    }
    lastPlaying = on;
  }

  function updateFav() {
    var r = root(); if (!r || !window.LiutiUI || !LiutiUI.isFav) return;
    var on = false;
    try { on = LiutiUI.isFav(App.current()); } catch (e) {}
    var btn = $('.fcs-fav', r);
    if (btn) btn.classList.toggle('on', !!on);
  }
  function updateLoop() {
    var r = root(); if (!r || !App.S) return;
    var btn = $('.fcs-loop', r);
    if (!btn) return;
    var mode = App.S.loop || 'seq';
    btn.title = mode === 'one' ? '单曲循环' : mode === 'rand' ? '随机播放' : '顺序播放';
    btn.classList.toggle('active', mode !== 'seq');
    btn.dataset.loop = mode;
  }

  function setCover(url) {
    var r = root(); if (!r) return;
    var s = window.App && App.current ? App.current() : null;
    var img = $('.fcs-cover-img', r);
    var bgCover = $('[data-fcs-bgcover]', r);
    var initial = String((s && s.name) || 'Fluid').trim()[0] || '♪';
    var ph = $('.fcs-cover-ph', r);
    if (ph) ph.textContent = initial;
    lastCoverUrl = url || '';
    if (bgCover) bgCover.style.backgroundImage = url ? 'url("' + url.replace(/"/g, '%22') + '")' : '';
    if (!img) return;
    if (url) {
      img.onload = function () {
        if (lastCoverUrl !== url) return;
        r.classList.remove('no-cover'); r.classList.add('has-cover');
      };
      img.onerror = function () {
        if (lastCoverUrl !== url) return;
        r.classList.remove('has-cover'); r.classList.add('no-cover');
      };
      img.src = url;
    } else {
      img.removeAttribute('src');
      r.classList.remove('has-cover'); r.classList.add('no-cover');
    }
  }

  function renderSong(s) {
    var r = root(); if (!r) return;
    if (!s) {
      $('.fcs-title h2', r).textContent = '未播放';
      $('.fcs-title p', r).textContent = '选一首歌开始';
      setCover('');
      return;
    }
    var key = String(s.src || '') + ':' + String(s.id || '') + ':' + String(s.name || '');
    var url = coverUrl(s);
    $('.fcs-title h2', r).textContent = s.name || '未播放';
    $('.fcs-title p', r).textContent = (s.artist || s.singer || '选一首歌开始') + (s.album ? ' · ' + s.album : '');
    var srcTag = $('[data-fcs-source]', r);
    if (srcTag) srcTag.textContent = sourceName(s);
    if (key !== lastSongKey) {
      lastSongKey = key;
      setCover(url);
      lastCover = url;
      lyricSig = '';
      lyricLoaded = false;
      renderLyrics(true);
      if (bgWrap) { setBgAlbum(url); if (bgWrap.setHasLyric) { try { bgWrap.setHasLyric(true); } catch (e) {} } }
      extractPalette(url, key).then(function (p) {
        if (lastCover === url) applyPalette(p);
      });
    } else if (url && url !== lastCover) {
      setCover(url);
      lastCover = url;
      if (bgWrap) setBgAlbum(url);
    }
    updateFav();
    updateLoop();
    updateProgress();
  }

  function syncStyleLabel() {
    var r = root(); if (!r) return;
    var mode = pref();
    var name = mode === CLASSIC ? '原版' : mode === FIREWORKS ? '烟花' : (SKINS[mode] ? SKINS[mode].name : '流光');
    var el = $('[data-style-name]', r);
    if (el) el.textContent = name;
    var tech = $('[data-fcs-tech]', r);
    if (tech) tech.textContent = mode === CLASSIC ? 'CLASSIC PLAYER' : mode === FIREWORKS ? 'FIREWORKS STAGE' : (SKINS[mode] ? SKINS[mode].tech : 'AMLL · LYRIC PLAYER');
  }
  function openStyleCenter() {
    if (window.FluidStyleCenter && FluidStyleCenter.open) FluidStyleCenter.open();
  }
  function closeFireworks() {
    try { if (window.FluidStd2027 && FluidStd2027.closeFireworks) FluidStd2027.closeFireworks(); } catch (e) {}
  }
  function openFireworks() {
    try { if (window.FluidStd2027 && FluidStd2027.openFireworks) FluidStd2027.openFireworks(); } catch (e) {}
  }

  function applySkin(mode) {
    var r = root(); if (!r) return;
    var meta = SKINS[mode] || SKINS.aurora;
    r.dataset.skin = mode;
    r.style.setProperty('--fcs-accent', meta.accent);
    /* 未取到封面色前先给皮肤自己的降级色 */
    if (!lastCover) {
      r.style.setProperty('--fcs-a', meta.fallback[0]);
      r.style.setProperty('--fcs-b', meta.fallback[1]);
      r.style.setProperty('--fcs-c', meta.fallback[2]);
    }
    syncStyleLabel();
    setupBg(mode, lastCoverUrl);
    var p = ensureLyricPlayer();
    if (p) {
      if (p.setAlignPosition) { try { p.setAlignPosition(0.42); } catch (e) {} }
      requestAnimationFrame(function () {
        try {
          if (p.onResize) p.onResize();
          if (mapped.length && lyricSig) p.rebuildLyricView(currentMs());
          else if (lyricSig) p.update(0);
        } catch (e2) {}
      });
    }
  }

  function selectStyle(mode) {
    mode = normalizeMode(mode);
    setPref(mode);
    syncStyleLabel();
    if (mode === FIREWORKS) {
      openFireworks();
      hide();
      return;
    }
    if (mode === CLASSIC) {
      closeFireworks();
      hide();
      return;
    }
    closeFireworks();
    applySkin(mode);
    show();
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    if (!stageShown()) { lastFrame = 0; return; }
    var delta = lastFrame ? Math.min(50, now - lastFrame) : 0;
    lastFrame = now;
    updateProgress();
    if (!amllPlayer || !mapped.length) return;
    var audio = window.App && App.audio;
    try {
      if (audio && !audio.paused) {
        amllPlayer.setCurrentTime(Math.round((audio.currentTime || 0) * 1000));
      }
      amllPlayer.update(delta);
    } catch (e) {}
  }

  function show() {
    var r = root(); if (!r) return;
    closeFireworks();
    var mode = pref();
    if (!isSkin(mode)) mode = 'aurora';
    applySkin(mode);
    r.classList.add('show');
    r.setAttribute('aria-hidden', 'false');
    document.body.classList.add('fc-stage-open');
    var entry = document.getElementById(ENTRY_ID); if (entry) entry.classList.add('on');
    var s = window.App && App.current ? App.current() : null;
    if (s) renderSong(s);
    setPlaying(window.App && App.audio ? !App.audio.paused : false);
    updateLoop();
    updateFav();
    renderLyrics(true);
    updateProgress();
    lastFrame = 0;
    if (!rafId) rafId = requestAnimationFrame(frame);
  }

  function hide() {
    var r = root(); if (!r) return;
    r.classList.remove('show');
    r.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('fc-stage-open');
    var entry = document.getElementById(ENTRY_ID); if (entry) entry.classList.remove('on');
    seeking = false;
    if (bgWrap) { try { bgWrap.pause(); } catch (e) {} }
    if (amllPlayer) { try { amllPlayer.pause(); } catch (e2) {} }
    lastFrame = 0;
  }

  function switchToClassic() {
    setPref(CLASSIC);
    closeFireworks();
    hide();
  }

  function injectEntry() {
    var top = document.querySelector('#player .p-top');
    if (!top || document.getElementById(ENTRY_ID)) return;
    var btn = document.createElement('button');
    btn.id = ENTRY_ID;
    btn.type = 'button';
    btn.className = 'fc-style-entry';
    btn.textContent = '播放样式';
    btn.addEventListener('click', function () { openStyleCenter(); });
    top.insertBefore(btn, top.firstChild);
  }

  function bindEvents() {
    if (!window.App || ready) return;
    ready = true;
    App.on('song', function (s) {
      if (!s) return;
      lyricLoaded = false;
      renderSong(s);
    });
    App.on('meta', function () { var s = App.current(); if (s) renderSong(s); });
    App.on('time', function () { if (stageShown()) updateProgress(); });
    App.on('playing', function () { setPlaying(true); });
    App.on('pause', function () { setPlaying(false); });
    App.on('lyric', function () {
      lyricLoaded = true;
      lyricSig = '';
      if (stageShown()) renderLyrics(true);
    });
    App.on('favchange', updateFav);
    App.on('loop', updateLoop);

    if (App.audio) {
      App.audio.addEventListener('durationchange', function () { if (stageShown()) updateProgress(); });
      App.audio.addEventListener('seeked', function () {
        seeking = false;
        updateProgress();
        if (stageShown() && amllPlayer) {
          try {
            if (amllPlayer.resetScroll) amllPlayer.resetScroll();
            var ms = currentMs();
            amllPlayer.setCurrentTime(Math.max(0, ms - 1), true);
            amllPlayer.setCurrentTime(ms, true);
            amllPlayer.update(0);
          } catch (e) {}
        }
      });
    }

    var player = document.getElementById('player');
    var wasPlayerOn = !!(player && player.classList.contains('on'));
    if (player && window.MutationObserver) {
      new MutationObserver(function () {
        injectEntry();
        var on = player.classList.contains('on');
        var mode = pref();
        if (on && !wasPlayerOn && mode === FIREWORKS) openFireworks();
        if (on && isSkin(mode)) {
          if (!stageShown()) show();
        } else if (mode !== FIREWORKS) {
          hide();
        }
        if (!on) hide();
        if (!on && mode === FIREWORKS) closeFireworks();
        wasPlayerOn = on;
      }).observe(player, { attributes: true, attributeFilter: ['class'] });
    }
    injectEntry();
    if (player && player.classList.contains('on')) {
      if (isSkin(pref())) show();
      if (pref() === FIREWORKS) openFireworks();
    }
  }

  function boot() {
    if (!window.App || !document.getElementById('player')) { setTimeout(boot, 120); return; }
    build();
    bindEvents();
    window.FluidStage = {
      show: function () { setPref(pref() === CLASSIC ? 'aurora' : pref()); show(); },
      hide: hide,
      toggle: function () { stageShown() ? hide() : show(); },
      selectStyle: selectStyle,
      currentStyle: pref,
      openStyleCenter: openStyleCenter,
      skins: Object.keys(SKINS)
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
