/* AMLL (Apple Music-like Lyrics) 适配层。
   只负责把流体云现有歌词数据喂给 AMLL，并把点击行转回 seek。
   若 window.AMLL 不存在，app-ui 会自动回退到旧歌词渲染。 */
(function () {
  'use strict';

  var host = null;
  var player = null;
  var mapped = [];
  var signature = '';
  var rafId = 0;
  var lastFrame = 0;
  var boundAudio = false;
  var lastPlaying = null;
  var lastRenderMs = -1;

  /* 用户手动拖动/滚动歌词时暂停自动跟随，松手 2.5s 后平滑回到当前行（V13.0 B04） */
  var followPaused = false;
  var followTimer = 0;
  var pointerDownY = null;
  var pointerMoved = false;

  function toMs(v) {
    var n = Number(v);
    if (!isFinite(n) || n < 0) n = 0;
    return Math.round(n * 1000);
  }

  function lineSignature(list) {
    return list.map(function (l) {
      var words = Array.isArray(l.w)
        ? l.w.map(function (w) { return w.t + ':' + w.d + ':' + w.s; }).join(',')
        : '';
      return [l.t, l.s, l.tr || '', l.ro || '', words].join('|');
    }).join('||');
  }

  /* 翻译/罗马音始终交给 AMLL，显隐由 #lyrBox 上的 class 控制，切换时不重建行、不闪白 */
  function mapLines(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var l = list[i];
      var start = toMs(l.t);
      var nextStart = i + 1 < list.length ? toMs(list[i + 1].t) : 0;
      var words = [];
      var lineEnd = start + 1200;

      if (Array.isArray(l.w) && l.w.length) {
        var lastWordEnd = start;
        l.w.forEach(function (w) {
          var ws = toMs(w.t);
          if (ws < start) ws = lastWordEnd;
          var duration = Number(w.d) > 0 ? toMs(w.d) : 320;
          var we = Math.max(ws + 80, ws + duration);
          words.push({ startTime: ws, endTime: we, word: String(w.s || '') });
          lastWordEnd = we;
        });
        lineEnd = Math.max(start + 800, lastWordEnd);
      } else {
        if (nextStart > start) {
          var span = nextStart - start;
          if (span >= 9500) {
            /* 无逐字歌词：按字数估一个合理句尾，给长间奏留出 >=7s 的空白，AMLL 才会画呼吸点 */
            var chars = String(l.s || '').length;
            var est = Math.max(1800, Math.min(7800, chars * 360));
            lineEnd = Math.min(nextStart - 7200, start + est);
            if (lineEnd < start + 900) lineEnd = Math.max(start + 900, nextStart - 7200);
          } else {
            lineEnd = nextStart;
          }
        } else {
          lineEnd = start + 5200;
        }
        words.push({ startTime: start, endTime: lineEnd, word: String(l.s || '♪') });
      }

      if (lineEnd <= start) lineEnd = start + 1000;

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

  function currentMs() {
    try {
      if (window.App && App.audio) return Math.round((App.audio.currentTime || 0) * 1000);
    } catch (e) {}
    return 0;
  }

  function viewActive() {
    var box = document.getElementById('lyrBox');
    var slide = document.getElementById('slideLyr');
    var p = document.getElementById('player');
    if (!box || !slide || !p) return false;
    if (!p.classList.contains('on')) return false;
    if (p.classList.contains('is-cmt')) return false;
    if (slide.hidden) return false;
    if (window.innerWidth < 820 && !p.classList.contains('page1')) return false;
    return box.offsetWidth > 0 && box.offsetHeight > 0;
  }

  function clearFollowTimer() {
    if (followTimer) { clearTimeout(followTimer); followTimer = 0; }
  }

  /* AMLL 触摸拖动后会把 isTouchScrolled 锁住，同一时间点直接 setCurrentTime 不会触发重排；
     先 resetScroll 解锁，再轻推 1ms 让 AMLL 判定为时间跳转，当前行才能可靠回正。 */
  function syncNow(ms) {
    if (!player) return;
    ms = Math.max(0, Math.round(Number(ms) || 0));
    lastRenderMs = ms;
    var playing = !!(window.App && App.audio && !App.audio.paused);
    if (typeof player.resetScroll === 'function') player.resetScroll();
    player.setCurrentTime(Math.max(0, ms - 1), true);
    player.setCurrentTime(ms, true);
    if (playing) player.resume();
    player.update(0);
  }

  function scheduleFollow(delay) {
    clearFollowTimer();
    followPaused = true;
    followTimer = setTimeout(function () {
      followTimer = 0;
      followPaused = false;
      if (!player) return;
      if (!viewActive()) return;
      syncNow(currentMs());
    }, typeof delay === 'number' ? delay : 2500);
  }

  function bindScrollGuard() {
    if (!host || host.dataset.fcScrollGuard) return;
    host.dataset.fcScrollGuard = '1';
    /* 事件挂在 window 捕获阶段：AMLL 内部可能 stopPropagation，挂宿主冒泡会收不到松手事件 */
    function inHost(e) {
      return !!(host && e.target && (e.target === host || host.contains(e.target)));
    }
    window.addEventListener('pointerdown', function (e) {
      if (!inHost(e)) return;
      pointerDownY = e.clientY;
      pointerMoved = false;
    }, true);
    window.addEventListener('pointermove', function (e) {
      if (pointerDownY == null) return;
      if (Math.abs(e.clientY - pointerDownY) > 6) {
        pointerMoved = true;
        if (!followPaused) {
          followPaused = true;
          clearFollowTimer();
        }
      }
    }, true);
    function endPointer() {
      if (pointerDownY == null) return;
      pointerDownY = null;
      if (pointerMoved) {
        pointerMoved = false;
        scheduleFollow(2500);
      } else {
        followPaused = false;
      }
    }
    window.addEventListener('pointerup', endPointer, true);
    window.addEventListener('pointercancel', endPointer, true);
    /* 触屏设备上部分 WebView 不派发 pointermove，补一套 touch 监听确保拖动时不被自动滚动抢回 */
    var touchStartY = null;
    var touchMoved = false;
    window.addEventListener('touchstart', function (e) {
      if (!inHost(e) || !e.touches || !e.touches.length) return;
      touchStartY = e.touches[0].clientY;
      touchMoved = false;
    }, { passive: true, capture: true });
    window.addEventListener('touchmove', function (e) {
      if (touchStartY == null || !e.touches || !e.touches.length) return;
      if (Math.abs(e.touches[0].clientY - touchStartY) > 6) {
        touchMoved = true;
        if (!followPaused) {
          followPaused = true;
          clearFollowTimer();
        }
      }
    }, { passive: true, capture: true });
    window.addEventListener('touchend', function () {
      if (touchStartY == null) return;
      touchStartY = null;
      if (touchMoved) {
        touchMoved = false;
        scheduleFollow(2500);
      } else {
        followPaused = false;
      }
    }, { passive: true, capture: true });
    window.addEventListener('touchcancel', function () {
      touchStartY = null;
      touchMoved = false;
    }, { passive: true, capture: true });
    window.addEventListener('wheel', function (e) {
      if (inHost(e)) scheduleFollow(2500);
    }, { passive: true, capture: true });
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    if (!player || !window.App || !App.audio) return;
    if (!viewActive()) { lastFrame = 0; return; }
    var audio = App.audio;
    var delta = lastFrame ? Math.min(50, now - lastFrame) : 0;
    lastFrame = now;

    if (!followPaused || !audio.paused) {
      if (!audio.paused && !followPaused) {
        var ms = Math.round(audio.currentTime * 1000);
        player.setCurrentTime(ms);
        lastRenderMs = ms;
      }
    }
    player.update(delta);
  }

  function bindAudio() {
    if (boundAudio || !window.App || !App.audio) return;
    var audio = App.audio;
    boundAudio = true;

    audio.addEventListener('play', function () {
      followPaused = false;
      clearFollowTimer();
      if (player) {
        if (typeof player.resetScroll === 'function') player.resetScroll();
        player.setCurrentTime(currentMs(), true);
        player.resume();
      }
    });
    audio.addEventListener('pause', function () {
      if (player) player.pause();
      if (!followPaused) syncNow(currentMs());
    });
    audio.addEventListener('seeked', function () {
      followPaused = false;
      clearFollowTimer();
      if (player) syncNow(currentMs());
    });
  }

  function ensure() {
    if (player) return true;
    if (!window.AMLL || !AMLL.LyricPlayer) return false;
    host = document.getElementById('amllHost');
    if (!host) return false;

    player = new AMLL.LyricPlayer();
    if (typeof player.setAlignPosition === 'function') {
      try { player.setAlignPosition(0.40); } catch (e) {}
    }
    host.appendChild(player.getElement());

    player.addEventListener('line-click', function (event) {
      if (Date.now() - (window.__lyrLongPressAt || 0) < 700) return;
      var index = event && event.lineIndex;
      var line = mapped[index];
      if (line && window.App && typeof App.setSeek === 'function') {
        App.setSeek(line.startTime / 1000);
      }
    });

    bindAudio();
    bindScrollGuard();
    if (!rafId) rafId = requestAnimationFrame(frame);
    return true;
  }

  function render(list, timeSec, opts) {
    if (!list || !list.length || !ensure()) return;
    opts = opts || {};

    var box = document.getElementById('lyrBox');
    var slideLyr = document.getElementById('slideLyr');
    var p = document.getElementById('player');
    if (!box || !slideLyr || slideLyr.hidden || !p || !p.classList.contains('on')) return;
    if (p.classList.contains('is-cmt')) return;
    if (window.innerWidth < 820 && !p.classList.contains('page1')) return;

    box.classList.add('amll-on');
    box.classList.toggle('amll-hide-trans', !opts.trans);
    box.classList.toggle('amll-hide-roma', !opts.roma);
    p.classList.add('amll-fluid');
    host.classList.add('on');

    var sig = lineSignature(list);
    if (sig !== signature) {
      mapped = mapLines(list);
      var initial = Math.round((Number(timeSec) || 0) * 1000);
      player.setLyricLines(mapped, initial);
      player.setCurrentTime(initial, true);
      player.update(0);
      signature = sig;
      lastRenderMs = initial;
      followPaused = false;
      clearFollowTimer();
    } else {
      /* 从封面页/评论页切回时把时间轴对齐到当前进度，但不重排歌词 */
      var nowMs = Math.round((Number(timeSec) || 0) * 1000);
      if (window.App && App.audio && App.audio.paused) {
        if (!followPaused) syncNow(nowMs);
      } else if (Math.abs(nowMs - lastRenderMs) > 120) {
        player.setCurrentTime(nowMs, true);
        player.update(0);
        lastRenderMs = nowMs;
      }
    }

    bindAudio();
    var playing = !!(App.audio && !App.audio.paused);
    if (playing !== lastPlaying) {
      if (playing) player.resume();
      else player.pause();
      lastPlaying = playing;
    }
  }

  function clear() {
    var box = document.getElementById('lyrBox');
    var p = document.getElementById('player');
    if (box) {
      box.classList.remove('amll-on', 'amll-hide-trans', 'amll-hide-roma');
    }
    if (p) p.classList.remove('amll-fluid');
    if (host) host.classList.remove('on');
    signature = '';
    mapped = [];
    lastPlaying = null;
    lastRenderMs = -1;
    lastFrame = 0;
    followPaused = false;
    clearFollowTimer();
  }

  window.AMLLBridge = {
    available: function () { return !!(window.AMLL && AMLL.LyricPlayer); },
    render: render,
    clear: clear,
    syncNow: function () { if (player) syncNow(currentMs()); }
  };
})();
