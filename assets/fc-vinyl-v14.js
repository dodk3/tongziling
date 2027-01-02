/* Fluid Cloud V15 · 黑胶 V1 独立播放器
   只做独立覆盖层与状态渲染：复用同一个 App/audio，不创建第二音频实例，不改原版 #player 内核。 */
(function () {
  'use strict';

  var STYLE_KEY = 'fc.playerStyle';
  var VINYL = 'vinyl-v14';
  var CLASSIC = 'classic';
  var FIREWORKS = 'fireworks';

  var paletteCache = {};
  var bgIndex = 0;
  var lastCover = '';
  var lastSongKey = '';
  var seeking = false;
  var lastLyricText = '';
  var lyricSig = '';
  var lyricIdxState = -2;
  var userLyricScrollUntil = 0;
  var lastLyricTick = 0;
  var rafId = 0;
  var ready = false;

  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  function pref() {
    try {
      var v = localStorage.getItem(STYLE_KEY);
      return v === VINYL || v === FIREWORKS || v === CLASSIC ? v : CLASSIC;
    } catch (e) { return CLASSIC; }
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
      var score = (mx - mn) * 1.35 + mx * 0.16;
      if (score > bestScore) { bestScore = score; best = [R, G, B]; }
    }
    return {
      avg: [Math.round(r / count), Math.round(g / count), Math.round(b / count)],
      vivid: best
    };
  }

  function mix(a, b, k) {
    return a.map(function (v, i) { return Math.round(v * (1 - k) + b[i] * k); });
  }
  function rgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }

  function extractPalette(url) {
    if (!url) return Promise.resolve(null);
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
            a: rgb(mix(c.vivid, [190, 122, 31], .24)),
            b: rgb(mix(c.vivid, [248, 224, 178], .48)),
            c: rgb(mix(c.vivid, [83, 45, 8], .58)),
            record: rgb(mix(c.vivid, [255, 171, 66], .34))
          };
          paletteCache[url] = out;
          return out;
        });
      });
    }, Promise.reject()).catch(function () {
      var fallback = { a: '#c98a2e', b: '#f0d39a', c: '#6d3d0b', record: '#ee9b38' };
      paletteCache[url] = fallback;
      return fallback;
    });
  }

  function lyricOffset() {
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

  function lyricList() {
    try {
      var list = (window.App && App.lyric ? App.lyric() : []) || [];
      return list.filter(function (l) {
        return l && l.s && !placeholderLyric(l.s) && !isCreditLine(l.s);
      });
    } catch (e) { return []; }
  }

  function currentLyricText(list, idx) {
    if (window.LiutiLyric && typeof LiutiLyric.currentLine === 'function') {
      try {
        var t = LiutiLyric.currentLine();
        if (t) return String(t);
      } catch (e) {}
    }
    return idx >= 0 && list[idx] ? String(list[idx].s || '') : '';
  }

  function findLyricIndex(list, timeSec) {
    if (!list.length) return -1;
    var eff = timeSec - lyricOffset() / 1000;
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if ((Number(list[i].t) || 0) <= eff + .03) idx = i;
      else break;
    }
    if (idx < 0) idx = 0;
    return idx;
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
        '<button class="fv-icon fv-back" type="button" aria-label="收起黑胶播放器">' +
          '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>' +
        '</button>' +
        '<button class="fv-style-open" type="button" aria-label="选择播放器样式">' +
          '<svg viewBox="0 0 24 24"><path d="M20.4 13.5 13.5 20.4a2 2 0 0 1-2.8 0l-7.1-7.1V4h9.3l7.5 7.5a1.4 1.4 0 0 1 0 2Z"/><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/></svg>' +
          '<span data-style-name>黑胶</span>' +
        '</button>' +
      '</div>' +
      '<div class="fv-main">' +
        '<div class="fv-stage">' +
          '<div class="fv-sleeve no-cover">' +
            '<span class="fv-sleeve-ph">♪</span>' +
            '<div class="fv-sleeve-img"></div>' +
            '<div class="fv-sleeve-title"></div>' +
          '</div>' +
          '<div class="fv-deck">' +
            '<div class="fv-vinyl">' +
              '<div class="fv-label-img"></div>' +
              '<div class="fv-label"><b></b><i></i></div>' +
            '</div>' +
            '<div class="fv-arm"><i class="fv-arm-base"></i><i class="fv-arm-rod"></i><i class="fv-arm-head"></i></div>' +
            '<div class="fv-speed">33⅓</div>' +
          '</div>' +
        '</div>' +
        '<div class="fv-info">' +
          '<div class="fv-title-row">' +
            '<div class="fv-title"><h2>未播放</h2><p>选一首歌开始</p></div>' +
            '<button class="fv-fav" type="button" aria-label="收藏当前歌曲">' +
              '<svg viewBox="0 0 24 24"><path d="M12 21s-7-4.5-9-9c-1.2-2.8.7-6 3.8-6 2 0 3.4 1.1 4.2 2.4C11.8 7.1 13.2 6 15.2 6c3.1 0 5 3.2 3.8 6-2 4.5-7 9-7 9Z"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="fv-lyric is-empty"></div>' +
          '<div class="fv-lrc" hidden>' +
            '<div class="fv-lrc-scroll"></div>' +
          '</div>' +
          '<div class="fv-progress">' +
            '<input class="fv-range" type="range" min="0" max="100" step="0.1" value="0" aria-label="播放进度">' +
            '<div class="fv-times"><span class="fv-cur">00:00</span><span class="fv-dur">00:00</span></div>' +
          '</div>' +
          '<div class="fv-controls">' +
            '<button class="fv-ctl small fv-loop" type="button" title="循环模式" aria-label="循环模式">' +
              '<svg viewBox="0 0 24 24"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>' +
            '</button>' +
            '<button class="fv-ctl fv-prev" type="button" aria-label="上一首"><svg viewBox="0 0 24 24"><path d="M7 6h2.5v12H7zM19 6.2 9.5 12 19 17.8z"/></svg></button>' +
            '<button class="fv-play" type="button" aria-label="播放或暂停"><svg viewBox="0 0 24 24"><path class="fv-play-icon" d="M8 5v14l11-7z"/></svg></button>' +
            '<button class="fv-ctl fv-next" type="button" aria-label="下一首"><svg viewBox="0 0 24 24"><path d="M14.5 6H17v12h-2.5zM5 6.2 14.5 12 5 17.8z"/></svg></button>' +
            '<button class="fv-ctl small fv-lrc-toggle" type="button" title="展开歌词" aria-label="展开歌词"><span>词</span></button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="fv-sheet-mask" hidden>' +
        '<div class="fv-sheet" role="dialog" aria-modal="true" aria-label="播放器样式选择">' +
          '<div class="fv-sheet-grip"></div>' +
          '<div class="fv-sheet-title">播放器样式</div>' +
          '<button type="button" class="fv-sheet-item" data-style="classic"><b>原版播放器</b><span>保留现有歌词、评论和全部控制</span></button>' +
          '<button type="button" class="fv-sheet-item" data-style="vinyl-v14"><b>黑胶</b><span>唱机场景与应用内歌词</span></button>' +
          '<button type="button" class="fv-sheet-item" data-style="fireworks"><b>烟花播放器</b><span>城市烟花沉浸播放场景</span></button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);

    $('.fv-back', root).addEventListener('click', switchToClassic);
    $('.fv-style-open', root).addEventListener('click', function () { setSheet(true); });
    $('.fv-sheet-mask', root).addEventListener('click', function (e) {
      if (e.target === $('.fv-sheet-mask', root) || e.target.closest('.fv-sheet-grip')) setSheet(false);
      var item = e.target.closest('[data-style]');
      if (item) selectStyle(item.dataset.style);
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
    $('.fv-lrc-toggle', root).addEventListener('click', toggleLyrics);

    var range = $('.fv-range', root);
    range.addEventListener('pointerdown', function () { seeking = true; });
    range.addEventListener('input', function () {
      var max = Number(range.max) || 0, v = Number(range.value) || 0;
      $('.fv-cur', root).textContent = fmt(v);
      paintRange(v, max);
    });
    range.addEventListener('change', function () {
      var v = Number(range.value) || 0;
      if (App.setSeek) App.setSeek(v);
      setTimeout(function () { seeking = false; }, 160);
    });
    range.addEventListener('pointercancel', function () { seeking = false; });

    var scroll = $('.fv-lrc-scroll', root);
    scroll.addEventListener('pointerdown', function () { userLyricScrollUntil = Date.now() + 3500; });
    scroll.addEventListener('wheel', function () { userLyricScrollUntil = Date.now() + 3500; }, { passive: true });
  }

  function paintRange(t, d) {
    var root = $('#fv14'); if (!root) return;
    var pct = d > 0 ? Math.max(0, Math.min(100, t / d * 100)) : 0;
    var range = $('.fv-range', root);
    range.style.setProperty('--fv-p', pct + '%');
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

  function setBg(url, palette) {
    var root = $('#fv14'); if (!root) return;
    if (palette) {
      root.style.setProperty('--fv-a', palette.a);
      root.style.setProperty('--fv-b', palette.b);
      root.style.setProperty('--fv-c', palette.c);
      root.style.setProperty('--fv-record', palette.record || '#ee9b38');
    }
    var layers = $all('.fv-bg-layer', root);
    if (!url) {
      layers.forEach(function (l) { l.classList.remove('on'); l.style.backgroundImage = ''; });
      return;
    }
    var next = bgIndex ? 0 : 1;
    var old = layers[bgIndex], cur = layers[next];
    cur.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
    void cur.offsetWidth;
    cur.classList.add('on');
    if (old && old !== cur) setTimeout(function () { old.classList.remove('on'); }, 720);
    bgIndex = next;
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
    btn.classList.toggle('active', mode !== 'seq');
  }

  function renderLyrics(forceScroll) {
    var root = $('#fv14'); if (!root) return;
    var box = $('.fv-lrc-scroll', root);
    var list = lyricList();
    var sig = list.length + '|' + (list[0] && list[0].s) + '|' + (list[list.length - 1] && list[list.length - 1].s);
    if (sig !== lyricSig) {
      lyricSig = sig;
      lyricIdxState = -2;
      if (!list.length) {
        box.innerHTML = '';
      } else {
        box.innerHTML = list.map(function (l, i) {
          return '<button type="button" class="fv-lrc-line" data-i="' + i + '" data-t="' + (Number(l.t) || 0) + '">' +
            '<span>' + esc(l.s) + '</span>' +
            (l.tr ? '<em>' + esc(l.tr) + '</em>' : '') +
          '</button>';
        }).join('');
        $all('.fv-lrc-line', box).forEach(function (el) {
          el.addEventListener('click', function () {
            if (App.setSeek) App.setSeek(Number(el.dataset.t) || 0);
            userLyricScrollUntil = 0;
          });
        });
      }
    }
    var t = effectiveTime();
    var idx = findLyricIndex(list, t);
    if (idx !== lyricIdxState || forceScroll) {
      lyricIdxState = idx;
      var lines = $all('.fv-lrc-line', box);
      lines.forEach(function (el, i) { el.classList.toggle('on', i === idx); });
      var active = lines[idx];
      if (active && (forceScroll || Date.now() > userLyricScrollUntil)) {
        var top = active.offsetTop - box.clientHeight * .42;
        box.scrollTo({ top: Math.max(0, top), behavior: forceScroll ? 'auto' : 'smooth' });
      }
    }
  }

  function updateLyric(force) {
    var root = $('#fv14'); if (!root) return;
    var list = lyricList();
    var idx = findLyricIndex(list, effectiveTime());
    var txt = currentLyricText(list, idx) || (list.length ? '' : '');
    if (force || txt !== lastLyricText) {
      lastLyricText = txt;
      var box = $('.fv-lyric', root);
      box.textContent = txt || '';
      box.classList.toggle('is-empty', !txt);
    }
    if (!$('.fv-lrc', root).hidden) renderLyrics(false);
  }

  function renderSong(s) {
    var root = $('#fv14'); if (!root || !s) return;
    var key = String(s.src || '') + ':' + String(s.id || '') + ':' + String(s.name || '');
    var url = coverUrl(s);
    $('.fv-title h2', root).textContent = s.name || '未播放';
    $('.fv-title p', root).textContent = s.artist || s.singer || '选一首歌开始';
    var displayName = s.name || 'Fluid Cloud';
    var initial = (displayName.trim()[0] || '♪');
    $('.fv-sleeve-title', root).textContent = displayName;
    $('.fv-sleeve-ph', root).textContent = initial;
    $('.fv-label b', root).textContent = displayName;

    if (key !== lastSongKey) {
      lastSongKey = key;
      var sleeve = $('.fv-sleeve', root);
      var sImg = $('.fv-sleeve-img', root);
      var lImg = $('.fv-label-img', root);
      if (url) {
        loadImage(url, false).then(function () {
          if (lastCover !== url) return;
          sImg.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
          lImg.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
          sleeve.classList.remove('no-cover');
          sleeve.classList.add('has-cover');
        }).catch(function () {
          if (lastCover !== url) return;
          sImg.style.backgroundImage = '';
          lImg.style.backgroundImage = '';
          sleeve.classList.remove('has-cover');
          sleeve.classList.add('no-cover');
        });
      } else {
        sleeve.classList.remove('has-cover');
        sleeve.classList.add('no-cover');
        sImg.style.backgroundImage = '';
        lImg.style.backgroundImage = '';
      }
      lastCover = url;
      extractPalette(url).then(function (p) {
        if (lastCover === url) setBg(url, p);
      });
      lyricSig = '';
      lyricIdxState = -2;
      updateLyric(true);
    }

    updateFav();
    updateLoop();
    updateProgressNow();
  }

  function updateProgressNow() {
    var root = $('#fv14'); if (!root || !root.classList.contains('show')) return;
    var t = effectiveTime(), d = effectiveDuration();
    if (!seeking) {
      $('.fv-cur', root).textContent = fmt(t);
      paintRange(t, d);
    }
    $('.fv-dur', root).textContent = fmt(d);
    $('.fv-range', root).max = String(d > 0 ? d : 100);
  }

  function setPlaying(on) {
    var root = $('#fv14'); if (!root) return;
    root.classList.toggle('is-playing', !!on);
    var icon = $('.fv-play-icon', root);
    if (!icon) return;
    icon.setAttribute('d', on ? 'M7 5h3.4v14H7zM13.6 5H17v14h-3.4z' : 'M8 5v14l11-7z');
  }

  function toggleLyrics() {
    var root = $('#fv14'); if (!root) return;
    var open = root.classList.toggle('lyrics-open');
    var panel = $('.fv-lrc', root);
    panel.hidden = !open;
    $('.fv-lrc-toggle', root).classList.toggle('active', open);
    if (open) {
      lyricSig = '';
      renderLyrics(true);
    }
  }

  function setSheet(open) {
    var root = $('#fv14'); if (!root) return;
    var mask = $('.fv-sheet-mask', root);
    if (!mask) return;
    mask.hidden = !open;
    root.classList.toggle('sheet-open', open);
    if (open) updateStyleSheet();
  }

  function styleLabel(mode) {
    return mode === CLASSIC ? '原版' : mode === FIREWORKS ? '烟花' : '黑胶';
  }

  function updateStyleSheet() {
    var root = $('#fv14'); if (!root) return;
    var mode = pref();
    var name = $('[data-style-name]', root);
    if (name) name.textContent = styleLabel(mode);
    $all('.fv-sheet-item', root).forEach(function (b) {
      b.classList.toggle('on', b.dataset.style === mode);
    });
  }

  function closeFireworks() {
    try {
      if (window.FluidStd2027 && FluidStd2027.closeFireworks) FluidStd2027.closeFireworks();
    } catch (e) {}
  }

  function openFireworks() {
    try {
      if (window.FluidStd2027 && FluidStd2027.openFireworks) FluidStd2027.openFireworks();
    } catch (e) {}
  }

  function selectStyle(mode) {
    setPref(mode);
    setSheet(false);
    updateStyleSheet();
    if (mode === CLASSIC) {
      switchToClassic();
    } else if (mode === FIREWORKS) {
      hide();
      openFireworks();
    } else {
      closeFireworks();
      show();
    }
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    var root = $('#fv14');
    if (!root || !root.classList.contains('show')) return;
    updateProgressNow();
    if (now - lastLyricTick > 220) {
      lastLyricTick = now;
      updateLyric(false);
    }
  }

  function show() {
    var root = $('#fv14'); if (!root) return;
    closeFireworks();
    updateStyleSheet();
    root.classList.add('show');
    root.setAttribute('aria-hidden', 'false');
    document.body.classList.add('fv14-open');
    var entry = $('#fv14Entry'); if (entry) entry.classList.add('on');
    var s = App.current();
    if (s) renderSong(s);
    setPlaying(App.audio ? !App.audio.paused : false);
    updateLoop();
    updateProgressNow();
    updateLyric(true);
    if (!rafId) rafId = requestAnimationFrame(frame);
  }

  function hide() {
    var root = $('#fv14'); if (!root) return;
    setSheet(false);
    root.classList.remove('show', 'lyrics-open');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('fv14-open');
    var panel = $('.fv-lrc', root); if (panel) panel.hidden = true;
    var btn = $('.fv-lrc-toggle', root); if (btn) btn.classList.remove('active');
    var entry = $('#fv14Entry'); if (entry) entry.classList.remove('on');
    seeking = false;
  }

  function switchToClassic() {
    setPref(CLASSIC);
    closeFireworks();
    hide();
  }

  function openAmll() {
    switchToClassic();
    setTimeout(function () {
      try {
        var seg = document.querySelector('#segLyr');
        if (seg) seg.click();
        else {
          var tab = document.querySelector('[data-panel="lyr"]');
          if (tab) tab.click();
        }
        requestAnimationFrame(function () {
          if (window.LiutiLyric && LiutiLyric.paint) LiutiLyric.paint(App.audio.currentTime || 0);
          if (window.AMLLBridge && AMLLBridge.syncNow) AMLLBridge.syncNow();
        });
      } catch (e) {}
    }, 40);
  }

  function injectEntry() {
    var top = document.querySelector('#player .p-top');
    if (!top || $('#fv14Entry')) return;
    var btn = document.createElement('button');
    btn.id = 'fv14Entry';
    btn.type = 'button';
    btn.className = 'fv14-entry';
    btn.textContent = '播放样式';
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
    App.on('meta', function () { var s = App.current(); if (s) renderSong(s); });
    App.on('time', updateProgressNow);
    App.on('playing', function () { setPlaying(true); });
    App.on('pause', function () { setPlaying(false); });
    App.on('lyric', function () { lyricSig = ''; updateLyric(true); });
    App.on('favchange', updateFav);
    App.on('loop', updateLoop);

    if (App.audio) {
      App.audio.addEventListener('durationchange', updateProgressNow);
      App.audio.addEventListener('seeked', function () {
        seeking = false;
        updateProgressNow();
      });
    }

    var player = $('#player');
    var wasPlayerOn = !!(player && player.classList.contains('on'));
    if (player && window.MutationObserver) {
      new MutationObserver(function () {
        injectEntry();
        var on = player.classList.contains('on');
        var mode = pref();
        if (on && !wasPlayerOn && mode === FIREWORKS) openFireworks();
        if (on && mode === VINYL) show();
        else if (mode !== VINYL) hide();
        if (!on) hide();
        wasPlayerOn = on;
      }).observe(player, { attributes: true, attributeFilter: ['class'] });
    }
    injectEntry();
    if (player && player.classList.contains('on')) {
      if (pref() === VINYL) show();
      if (pref() === FIREWORKS) openFireworks();
    }
  }

  function boot() {
    if (!window.App || !$('#player')) { setTimeout(boot, 120); return; }
    build();
    bindEvents();
    window.FluidVinylV14 = {
      show: function () { setPref(VINYL); show(); },
      hide: hide,
      toggle: function () { $('#fv14.show') ? hide() : show(); }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
